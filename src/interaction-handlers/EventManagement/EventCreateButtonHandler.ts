import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import {
    EVENT_CREATE_BUTTON_ID,
    EventDraft,
    EventManagementManager,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';

/**
 * Pulsante "Crea Evento": apre una bozza vuota e risponde con i pulsanti per compilare i dati e salvare.
 * Riservato agli amministratori.
 */
@autoInjectable()
export class EventCreateButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected eventManagementManager?: EventManagementManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        return interaction.customId === EVENT_CREATE_BUTTON_ID ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction)) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const draft: EventDraft = {};
        this.eventManagementManager!.saveEventDraft(interaction.user.id, draft);

        await interaction.editReply(this.eventManagementManager!.buildEventDraftMessage(draft));
    }
}
