import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { Event, EventManager } from '../../managers/EventManager';
import {
    EVENT_TEMPLATE_CREATE_SELECT_MODAL_ID,
    EVENT_TEMPLATE_EVENT_INPUT_ID,
    EventManagementManager,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';

/**
 * Evento scelto in "Crea Template Evento": apre una bozza vuota per quell'evento e risponde con i pulsanti per
 * compilare il template e salvarlo.
 */
@autoInjectable()
export class EventTemplateCreateSelectModalSubmitHandler extends InteractionHandler {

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
        return interaction.customId === EVENT_TEMPLATE_CREATE_SELECT_MODAL_ID ? this.some() : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction)) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const [eventValue] = interaction.fields.getStringSelectValues(EVENT_TEMPLATE_EVENT_INPUT_ID);

        let event: Event;
        try {
            event = await this.eventManager!.getById(Number(eventValue));
        } catch (error) {
            console.error(`[EventTemplateCreateSelectModalSubmitHandler] Errore durante il caricamento dell'evento ${eventValue}:`, error);
            await interaction.editReply('❌ Non è stato possibile caricare l\'evento: potrebbe essere stato cancellato.');
            return;
        }

        const draft = { eventId: event.id, eventName: event.name };
        this.eventManagementManager!.saveEventTemplateDraft(interaction.user.id, draft);

        await interaction.editReply(this.eventManagementManager!.buildEventTemplateDraftMessage(draft));
    }
}
