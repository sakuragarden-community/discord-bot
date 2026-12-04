import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { Section, SectionManager } from '../../managers/SectionManager';
import {
    EVENT_DETAILS_BUTTON_ID,
    EVENT_DRAFT_EXPIRED_MESSAGE,
    EventManagementManager,
    NO_PERMISSION_MESSAGE,
    SELECT_MAX_OPTIONS,
} from '../../managers/EventManagementManager';
import { EventModalManager } from '../../managers/EventModalManager';

/**
 * Pulsante "Dati evento" della bozza di un evento: apre la modale dei dati, precompilata con i valori già inseriti e
 * con le sezioni caricate dalle API.
 */
@autoInjectable()
export class EventDraftButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected sectionManager?: SectionManager,
        protected eventManagementManager?: EventManagementManager,
        protected eventModalManager?: EventModalManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        return interaction.customId === EVENT_DETAILS_BUTTON_ID ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction)) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        const draft = this.eventManagementManager!.getEventDraft(interaction.user.id);
        if (!draft) {
            await interaction.update({ content: EVENT_DRAFT_EXPIRED_MESSAGE, components: [] });
            return;
        }

        let sections: Section[];
        try {
            sections = await this.sectionManager!.listAll({ sort: 'name,asc' });
        } catch (error) {
            console.error('[EventDraftButtonHandler] Errore durante il caricamento delle sezioni:', error);
            await interaction.reply({ content: '❌ Non è stato possibile caricare le sezioni, riprova più tardi.', flags: MessageFlags.Ephemeral });
            return;
        }

        if (sections.length === 0) {
            await interaction.reply({ content: '❌ Non è presente nessuna sezione: creane almeno una prima di creare un evento.', flags: MessageFlags.Ephemeral });
            return;
        }
        if (sections.length > SELECT_MAX_OPTIONS) {
            console.warn(`[EventDraftButtonHandler] ${sections.length} sezioni presenti, mostrate solo le prime ${SELECT_MAX_OPTIONS}.`);
        }

        await interaction.showModal(this.eventModalManager!.buildEventModal(sections, draft));
    }
}
