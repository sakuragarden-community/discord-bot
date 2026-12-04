import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import {
    ChannelType,
    Client,
    Guild,
    GuildScheduledEvent,
    GuildScheduledEventEntityType,
    GuildScheduledEventPrivacyLevel,
    MessageFlags,
    ModalSubmitInteraction,
} from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { EventEdition, EventEditionManager } from '../../managers/EventEditionManager';
import { EventManager } from '../../managers/EventManager';
import { EVENT_NEWS_KINDS, EventNewsKind, EventNewsManager } from '../../managers/EventNewsManager';
import { EventTemplateManager } from '../../managers/EventTemplateManager';
import { SettingsManager } from '../../managers/SettingsManager';
import {
    EVENT_PLAN_DATE_INPUT_ID,
    EVENT_PLAN_MODAL_ID,
    EVENT_PLAN_TEMPLATE_INPUT_ID,
    EventManagementManager,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';
import { EventScheduleManager } from '../../managers/EventScheduleManager';

/** Nomi delle notizie nei messaggi della modalità di test. */
const NEWS_KIND_LABELS: Record<EventNewsKind, string> = {
    'week-before': 'Settimana prima',
    'same-day': 'Giorno stesso',
};

/** Etichette dei campi della modale, usate nei messaggi di validazione delle API. */
const FIELD_LABELS: Record<string, string> = {
    eventTemplateId: 'Template Evento',
    plannedAt: 'Data e Ora',
};

/**
 * Salva tramite le API l'edizione evento compilata nella modale "Pianifica Evento" e crea il corrispondente
 * evento programmato su Discord. Se la creazione su Discord fallisce l'edizione viene eliminata, così da non
 * lasciare in database date senza evento (e senza link per le notizie).
 *
 * Se la pianificazione avviene dopo le 12:00 di 7 giorni prima dell'evento, la notizia della settimana prima viene
 * pubblicata subito; il promemoria del giorno stesso resta al cron, che però lo salta se le 12:00 del giorno
 * dell'evento sono già passate.
 *
 * Con `TEST_EVENT_REMINDER=1` nel `.env` le notizie della settimana prima e del giorno stesso vengono pubblicate
 * subito, per provarle senza attendere il cron delle 12:00.
 */
@autoInjectable()
export class EventPlanModalSubmitHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected eventEditionManager?: EventEditionManager,
        protected eventTemplateManager?: EventTemplateManager,
        protected eventManager?: EventManager,
        protected settingsManager?: SettingsManager,
        protected eventNewsManager?: EventNewsManager,
        protected eventManagementManager?: EventManagementManager,
        protected eventScheduleManager?: EventScheduleManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.ModalSubmit,
        });
    }

    public override parse(interaction: ModalSubmitInteraction) {
        return interaction.customId === EVENT_PLAN_MODAL_ID ? this.some() : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction) || !interaction.inCachedGuild()) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const [templateValue] = interaction.fields.getStringSelectValues(EVENT_PLAN_TEMPLATE_INPUT_ID);
        const dateValue = interaction.fields.getTextInputValue(EVENT_PLAN_DATE_INPUT_ID);

        const plannedAt = this.eventScheduleManager!.parsePlannedAt(dateValue);
        if (!plannedAt) {
            await interaction.editReply(this.eventManagementManager!.validationError(
                FIELD_LABELS.plannedAt,
                `"${dateValue.trim()}" non è una data valida nel formato GG/MM/AAAA HH:MM`,
            ));
            return;
        }

        let edition: EventEdition;
        try {
            edition = await this.eventEditionManager!.create({
                eventTemplateId: Number(templateValue),
                plannedAt: plannedAt.toISOString(),
            });
        } catch (error) {
            console.error('[EventPlanModalSubmitHandler] Errore durante il salvataggio dell\'edizione:', error);
            await interaction.editReply(this.eventManagementManager!.formatApiError(error, FIELD_LABELS, '❌ Non è stato possibile pianificare l\'evento, riprova più tardi.'));
            return;
        }

        let scheduledEvent: GuildScheduledEvent | null = null;
        try {
            scheduledEvent = await this.createDiscordEvent(interaction.guild, edition, plannedAt);
            await this.eventEditionManager!.update(edition.id, {
                eventTemplateId: edition.eventTemplateId,
                plannedAt: edition.plannedAt,
                discordEventId: scheduledEvent.id,
                discordNewsThreadId: edition.discordNewsThreadId,
            });
        } catch (error) {
            console.error('[EventPlanModalSubmitHandler] Errore durante la creazione dell\'evento Discord:', error);
            await this.rollback(edition, scheduledEvent);
            await interaction.editReply(`❌ Non è stato possibile creare l'evento su Discord: ${this.describeError(error)}`);
            return;
        }

        const planned = `✅ Evento pianificato per il **${this.eventScheduleManager!.formatZonedDateTime(plannedAt)}**: ${scheduledEvent.url}\n`;

        const plannedEdition = { ...edition, discordEventId: scheduledEvent.id };

        if (EventNewsManager.isTestReminderEnabled()) {
            const testReport = await this.publishTestNews(interaction.client, plannedEdition);
            await interaction.editReply(`${planned}🧪 \`TEST_EVENT_REMINDER=1\`: ${testReport}`);
            return;
        }

        const now = new Date();
        if (now < this.eventScheduleManager!.getWeekBeforeNewsTime(plannedAt)) {
            await interaction.editReply(`${planned}Le notizie verranno pubblicate alle 12:00 una settimana prima e il giorno stesso.`);
            return;
        }

        const weekBeforeReport = await this.publishWeekBeforeNewsNow(interaction.client, plannedEdition);
        const sameDayReport = now < this.eventScheduleManager!.getSameDayNewsTime(plannedAt)
            ? 'Il promemoria verrà pubblicato alle 12:00 del giorno stesso.'
            : 'Il promemoria del giorno stesso non verrà pubblicato: le 12:00 di oggi sono già passate.';
        await interaction.editReply(`${planned}${weekBeforeReport}\n${sameDayReport}`);
    }

    /**
     * Pianificazione dopo le 12:00 di 7 giorni prima dell'evento: il cron non raggiungerà più l'edizione per la
     * notizia della settimana prima, che va quindi pubblicata subito. Un errore non annulla la pianificazione,
     * viene solo riportato nella risposta.
     */
    protected async publishWeekBeforeNewsNow(client: Client, edition: EventEdition): Promise<string> {
        try {
            const published = await this.eventNewsManager!.publishNews(client, edition, 'week-before');
            return published
                ? '📰 Mancano meno di 7 giorni: la notizia della settimana prima è stata pubblicata subito.'
                : '⚠️ La notizia della settimana prima non è stata pubblicata: l\'evento Discord risulta eliminato.';
        } catch (error) {
            console.error(`[EventPlanModalSubmitHandler] Errore durante la pubblicazione immediata della notizia (week-before) dell'edizione ${edition.id}:`, error);
            return `⚠️ Mancano meno di 7 giorni, ma non è stato possibile pubblicare subito la notizia della settimana prima: ${this.describeError(error)}`;
        }
    }

    /**
     * Modalità di test: pubblica subito entrambe le notizie dell'edizione. Gli errori non annullano la pianificazione,
     * vengono solo riportati nella risposta.
     */
    protected async publishTestNews(client: Client, edition: EventEdition): Promise<string> {
        const failures: string[] = [];

        for (const kind of EVENT_NEWS_KINDS) {
            try {
                await this.eventNewsManager!.publishNews(client, edition, kind);
            } catch (error) {
                console.error(`[EventPlanModalSubmitHandler] Errore durante la pubblicazione di test della notizia (${kind}) dell'edizione ${edition.id}:`, error);
                failures.push(`- **${NEWS_KIND_LABELS[kind]}**: ${this.describeError(error)}`);
            }
        }

        return failures.length === 0
            ? 'notizie della settimana prima e del giorno stesso pubblicate subito.'
            : ['alcune notizie non sono state pubblicate:', ...failures].join('\n');
    }

    /** Crea l'evento programmato nel canale vocale degli eventi, a partire da template ed evento dell'edizione. */
    protected async createDiscordEvent(guild: Guild, edition: EventEdition, plannedAt: Date): Promise<GuildScheduledEvent> {
        const template = await this.eventTemplateManager!.getById(edition.eventTemplateId);
        const [event, image] = await Promise.all([
            this.eventManager!.getById(template.eventId),
            this.eventTemplateManager!.getImage(template.id),
        ]);

        const role = await guild.roles.fetch(event.interest).catch(() => null);
        if (!role) {
            throw new Error(`il ruolo di interesse ${event.interest} dell'evento "${event.name}" non esiste più`);
        }

        const channelId = await this.settingsManager!.getEventsRoomChannelId();
        if (!channelId) {
            throw new Error("configurazione 'general/channels/events_room' non definita");
        }
        const channel = await guild.channels.fetch(channelId).catch(() => null);
        if (channel?.type !== ChannelType.GuildVoice && channel?.type !== ChannelType.GuildStageVoice) {
            throw new Error(`il canale ${channelId} della configurazione 'general/channels/events_room' non è un canale vocale`);
        }

        return guild.scheduledEvents.create({
            name: template.discordEventTitle,
            description: this.eventManagementManager!.buildDiscordEventDescription(event, role, template.discordEventDescription),
            image,
            scheduledStartTime: plannedAt,
            privacyLevel: GuildScheduledEventPrivacyLevel.GuildOnly,
            entityType: channel.type === ChannelType.GuildStageVoice
                ? GuildScheduledEventEntityType.StageInstance
                : GuildScheduledEventEntityType.Voice,
            channel,
            reason: `Evento pianificato tramite il pannello di gestione eventi`,
        });
    }

    /** Annulla quanto creato finora; gli errori vengono solo registrati, per non nascondere quello originale. */
    protected async rollback(edition: EventEdition, scheduledEvent: GuildScheduledEvent | null): Promise<void> {
        if (scheduledEvent) {
            await scheduledEvent.delete().catch((error) =>
                console.error(`[EventPlanModalSubmitHandler] Errore durante l'eliminazione dell'evento Discord ${scheduledEvent.id}:`, error),
            );
        }
        await this.eventEditionManager!.delete(edition.id).catch((error) =>
            console.error(`[EventPlanModalSubmitHandler] Errore durante l'eliminazione dell'edizione ${edition.id}:`, error),
        );
    }

    protected describeError(error: unknown): string {
        return error instanceof Error ? error.message : 'errore sconosciuto, controlla i log.';
    }
}
