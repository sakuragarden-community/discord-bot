import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { Event, EventManager } from '../../managers/EventManager';
import {
    EVENT_TEMPLATE_CREATE_BUTTON_ID,
    EVENT_TEMPLATE_CREATE_SELECT_MODAL_ID,
    EVENT_TEMPLATE_EVENT_INPUT_ID,
    EventManagementManager,
    NO_PERMISSION_MESSAGE,
    SELECT_MAX_OPTIONS,
} from '../../managers/EventManagementManager';
import { EventModalManager } from '../../managers/EventModalManager';

/**
 * Apre la modale in cui scegliere l'evento a cui associare il nuovo template, con gli eventi caricati dalle API.
 * Riservato agli amministratori.
 */
@autoInjectable()
export class EventTemplateCreateButtonHandler extends InteractionHandler {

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
        return interaction.customId === EVENT_TEMPLATE_CREATE_BUTTON_ID ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction)) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        let events: Event[];
        try {
            events = await this.eventManager!.listAll({ sort: 'name,asc' });
        } catch (error) {
            console.error('[EventTemplateCreateButtonHandler] Errore durante il caricamento degli eventi:', error);
            await interaction.reply({ content: '❌ Non è stato possibile caricare gli eventi, riprova più tardi.', flags: MessageFlags.Ephemeral });
            return;
        }

        if (events.length === 0) {
            await interaction.reply({ content: '❌ Non è presente nessun evento: premi prima "Crea Evento".', flags: MessageFlags.Ephemeral });
            return;
        }
        if (events.length > SELECT_MAX_OPTIONS) {
            console.warn(`[EventTemplateCreateButtonHandler] ${events.length} eventi presenti, mostrati solo i primi ${SELECT_MAX_OPTIONS}.`);
        }

        await interaction.showModal(this.eventModalManager!.buildSelectionModal({
            customId: EVENT_TEMPLATE_CREATE_SELECT_MODAL_ID,
            title: 'Crea Template Evento',
            selectId: EVENT_TEMPLATE_EVENT_INPUT_ID,
            label: 'Evento',
            description: 'Dopo la conferma potrai compilare i dati del template',
            options: this.eventManagementManager!.eventOptions(events),
        }));
    }
}
