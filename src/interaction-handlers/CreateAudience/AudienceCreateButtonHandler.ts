import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import {
    AUDIENCE_CREATE_BUTTON_ID,
    AUDIENCE_CREATE_MODAL_ID,
    CreateAudienceManager,
} from '../../managers/CreateAudienceManager';

/** Pulsante "Crea Pubblico": apre la modale per scegliere nome e membri del nuovo pubblico. */
@autoInjectable()
export class AudienceCreateButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected createAudienceManager?: CreateAudienceManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        return interaction.customId === AUDIENCE_CREATE_BUTTON_ID ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        await interaction.showModal(this.createAudienceManager!.buildAudienceModal(AUDIENCE_CREATE_MODAL_ID, 'Crea Pubblico'));
    }
}
