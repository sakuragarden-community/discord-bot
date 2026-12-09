import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { KodamaApiError } from '../../managers/ApiManager';
import { EventEdition, EventEditionManager } from '../../managers/EventEditionManager';
import { EventNewsManager } from '../../managers/EventNewsManager';
import { EventTemplate, EventTemplateManager } from '../../managers/EventTemplateManager';
import {
    EVENT_EDITION_SELECT_INPUT_ID,
    EVENT_PLAN_DELETE_SELECT_MODAL_ID,
    EventManagementManager,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';
import { EventScheduleManager } from '../../managers/EventScheduleManager';

/**
 * Cancella l'edizione scelta in "Cancella Pianificazione": prima l'evento programmato su Discord, la notizia della
 * settimana prima e il suo thread, poi l'edizione tramite le API.
 *
 * Le risorse Discord già eliminate a mano vengono ignorate. Se un'eliminazione su Discord fallisce l'edizione resta,
 * così l'operazione si può ripetere; viceversa, se fallisce solo l'eliminazione dell'edizione, il cron non pubblicherà
 * comunque nulla perché l'evento Discord non esiste più.
 */
@autoInjectable()
export class EventPlanDeleteModalSubmitHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected eventEditionManager?: EventEditionManager,
        protected eventTemplateManager?: EventTemplateManager,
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
        return interaction.customId === EVENT_PLAN_DELETE_SELECT_MODAL_ID ? this.some() : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction) || !interaction.inCachedGuild()) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const [editionValue] = interaction.fields.getStringSelectValues(EVENT_EDITION_SELECT_INPUT_ID);

        let edition: EventEdition;
        try {
            edition = await this.eventEditionManager!.getById(Number(editionValue));
        } catch (error) {
            console.error(`[EventPlanDeleteModalSubmitHandler] Errore durante il caricamento dell'edizione ${editionValue}:`, error);
            await interaction.editReply(error instanceof KodamaApiError && error.status === 404
                ? '❌ La pianificazione non esiste più: potrebbe essere già stata cancellata.'
                : '❌ Non è stato possibile caricare la pianificazione, riprova più tardi.');
            return;
        }

        // Il template serve per il nome nel messaggio e per ritrovare la notizia se il thread non esiste più
        const template: EventTemplate | null = await this.eventTemplateManager!.getById(edition.eventTemplateId).catch((error) => {
            console.error(`[EventPlanDeleteModalSubmitHandler] Errore durante il caricamento del template ${edition.eventTemplateId}:`, error);
            return null;
        });
        const label = `**${template?.name ?? `Template #${edition.eventTemplateId}`}** del **${this.eventScheduleManager!.formatZonedDateTime(new Date(edition.plannedAt))}**`;

        let scheduledEventDeleted: boolean;
        let newsDeleted: boolean;
        try {
            scheduledEventDeleted = await this.eventNewsManager!.deleteScheduledEvent(interaction.guild, edition);
            newsDeleted = await this.eventNewsManager!.deleteNews(interaction.client, edition, template);
        } catch (error) {
            console.error(`[EventPlanDeleteModalSubmitHandler] Errore durante l'eliminazione delle risorse Discord dell'edizione ${edition.id}:`, error);
            await interaction.editReply(`❌ Non è stato possibile eliminare da Discord l'evento o la notizia di ${label}: `
                + `${error instanceof Error ? error.message : 'errore sconosciuto'}. La pianificazione non è stata cancellata, riprova.`);
            return;
        }

        try {
            await this.eventEditionManager!.delete(edition.id);
        } catch (error) {
            console.error(`[EventPlanDeleteModalSubmitHandler] Errore durante la cancellazione dell'edizione ${edition.id}:`, error);
            await interaction.editReply(`⚠️ Evento e notizia di ${label} eliminati da Discord, ma non è stato possibile `
                + 'cancellare la pianificazione: riprova più tardi.');
            return;
        }

        const details = [
            scheduledEventDeleted ? 'evento Discord eliminato' : 'nessun evento Discord da eliminare',
            newsDeleted ? 'notizia e thread eliminati' : 'nessuna notizia da eliminare',
        ].join(', ');
        await interaction.editReply(`🗑️ Pianificazione di ${label} cancellata: ${details}.`);
    }
}
