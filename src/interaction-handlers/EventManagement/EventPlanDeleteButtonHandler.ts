import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { EventEdition, EventEditionManager } from '../../managers/EventEditionManager';
import { EventTemplate, EventTemplateManager } from '../../managers/EventTemplateManager';
import {
    DISCORD_LIMITS,
    EVENT_EDITION_SELECT_INPUT_ID,
    EVENT_PLAN_DELETE_BUTTON_ID,
    EVENT_PLAN_DELETE_SELECT_MODAL_ID,
    EventManagementManager,
    NO_PERMISSION_MESSAGE,
    SELECT_MAX_OPTIONS,
} from '../../managers/EventManagementManager';
import { EventModalManager } from '../../managers/EventModalManager';
import { EventScheduleManager } from '../../managers/EventScheduleManager';

/**
 * Pulsante "Cancella Pianificazione": apre la modale per scegliere l'edizione da cancellare fra quelle da oggi in
 * poi, in ordine di data. Riservato agli amministratori.
 */
@autoInjectable()
export class EventPlanDeleteButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected eventEditionManager?: EventEditionManager,
        protected eventTemplateManager?: EventTemplateManager,
        protected eventManagementManager?: EventManagementManager,
        protected eventModalManager?: EventModalManager,
        protected eventScheduleManager?: EventScheduleManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        return interaction.customId === EVENT_PLAN_DELETE_BUTTON_ID ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction)) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        let editions: EventEdition[];
        let templates: EventTemplate[];
        try {
            // Anche le edizioni di oggi già iniziate, così un evento in corso si può ancora annullare
            [editions, templates] = await Promise.all([
                this.eventEditionManager!.listAll({
                    from: this.eventScheduleManager!.startOfZonedDay(new Date()).toISOString(),
                    sort: 'plannedAt,asc',
                }),
                this.eventTemplateManager!.listAll(),
            ]);
        } catch (error) {
            console.error('[EventPlanDeleteButtonHandler] Errore durante il caricamento delle edizioni:', error);
            await interaction.reply({ content: '❌ Non è stato possibile caricare gli eventi pianificati, riprova più tardi.', flags: MessageFlags.Ephemeral });
            return;
        }

        if (editions.length === 0) {
            await interaction.reply({ content: '❌ Non è presente nessun evento pianificato.', flags: MessageFlags.Ephemeral });
            return;
        }
        if (editions.length > SELECT_MAX_OPTIONS) {
            console.warn(`[EventPlanDeleteButtonHandler] ${editions.length} edizioni pianificate, mostrate solo le prime ${SELECT_MAX_OPTIONS}.`);
        }

        await interaction.showModal(this.eventModalManager!.buildSelectionModal({
            customId: EVENT_PLAN_DELETE_SELECT_MODAL_ID,
            title: 'Cancella Pianificazione',
            selectId: EVENT_EDITION_SELECT_INPUT_ID,
            label: 'Evento pianificato',
            description: 'Verranno eliminati anche l\'evento Discord, la notizia e il suo thread',
            options: this.editionOptions(editions, templates),
        }));
    }

    /** Opzioni della select: nome del template, con data e ora come descrizione. */
    protected editionOptions(editions: EventEdition[], templates: EventTemplate[]) {
        const names = new Map(templates.map(({ id, name }) => [id, name]));

        return editions.slice(0, SELECT_MAX_OPTIONS).map((edition) => {
            const date = this.eventScheduleManager!.formatZonedDateTime(new Date(edition.plannedAt));
            const news = edition.discordNewsThreadId ? ' · notizia pubblicata' : '';

            return {
                value: String(edition.id),
                label: this.eventManagementManager!.truncate(names.get(edition.eventTemplateId) ?? `Template #${edition.eventTemplateId}`, DISCORD_LIMITS.selectLabel),
                description: `📅 ${date}${news}`,
            };
        });
    }
}
