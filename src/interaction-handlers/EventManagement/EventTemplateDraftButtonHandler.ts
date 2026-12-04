import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { Event, EventManager } from '../../managers/EventManager';
import {
    EVENT_TEMPLATE_DETAILS_BUTTON_ID,
    EVENT_TEMPLATE_DRAFT_EXPIRED_MESSAGE,
    EVENT_TEMPLATE_NEWS_BUTTON_ID,
    EventManagementManager,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';
import { EventModalManager } from '../../managers/EventModalManager';

/**
 * Pulsanti "Evento Discord" e "Notizia e thread" della bozza di un template: aprono la modale della parte scelta,
 * precompilata con i valori già inseriti.
 */
@autoInjectable()
export class EventTemplateDraftButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected eventManager?: EventManager,
        protected eventManagementManager?: EventManagementManager,
        protected eventModalManager?: EventModalManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        return interaction.customId === EVENT_TEMPLATE_DETAILS_BUTTON_ID || interaction.customId === EVENT_TEMPLATE_NEWS_BUTTON_ID
            ? this.some()
            : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction)) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        const draft = this.eventManagementManager!.getEventTemplateDraft(interaction.user.id);
        if (!draft) {
            await interaction.update({ content: EVENT_TEMPLATE_DRAFT_EXPIRED_MESSAGE, components: [] });
            return;
        }

        if (interaction.customId === EVENT_TEMPLATE_NEWS_BUTTON_ID) {
            await interaction.showModal(this.eventModalManager!.buildEventTemplateNewsModal(draft));
            return;
        }

        // In modifica la prima parte permette anche di cambiare l'evento associato
        let events: Event[] = [];
        if (draft.existing) {
            try {
                events = await this.eventManager!.listAll({ sort: 'name,asc' });
            } catch (error) {
                console.error('[EventTemplateDraftButtonHandler] Errore durante il caricamento degli eventi:', error);
                await interaction.reply({ content: '❌ Non è stato possibile caricare gli eventi, riprova più tardi.', flags: MessageFlags.Ephemeral });
                return;
            }
        }

        await interaction.showModal(this.eventModalManager!.buildEventTemplateModal(draft, events));
    }
}
