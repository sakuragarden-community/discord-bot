import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { Event, EventManager } from '../../managers/EventManager';
import {
    EVENT_EDIT_SELECT_MODAL_ID,
    EVENT_SELECT_INPUT_ID,
    EventDraft,
    EventManagementManager,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';

/**
 * Evento scelto in "Modifica Evento": apre una bozza con i valori attuali dell'evento e risponde con i pulsanti per
 * modificarlo e salvarlo.
 */
@autoInjectable()
export class EventEditSelectModalSubmitHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected eventManager?: EventManager,
        protected eventManagementManager?: EventManagementManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.ModalSubmit,
        });
    }

    public override parse(interaction: ModalSubmitInteraction) {
        return interaction.customId === EVENT_EDIT_SELECT_MODAL_ID ? this.some() : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction)) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const [eventValue] = interaction.fields.getStringSelectValues(EVENT_SELECT_INPUT_ID);

        let event: Event;
        try {
            event = await this.eventManager!.getById(Number(eventValue));
        } catch (error) {
            console.error(`[EventEditSelectModalSubmitHandler] Errore durante il caricamento dell'evento ${eventValue}:`, error);
            await interaction.editReply('❌ Non è stato possibile caricare l\'evento: potrebbe essere stato cancellato.');
            return;
        }

        const draft: EventDraft = {
            existing: event,
            name: event.name,
            sectionId: event.sectionId,
            interest: event.interest,
            maxParticipants: event.maxParticipants,
            isOpen: event.isOpen,
        };
        this.eventManagementManager!.saveEventDraft(interaction.user.id, draft);

        await interaction.editReply(this.eventManagementManager!.buildEventDraftMessage(draft));
    }
}
