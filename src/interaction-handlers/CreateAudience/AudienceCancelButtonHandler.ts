import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction } from 'discord.js';
import { AUDIENCE_CANCEL_BUTTON_ID } from '../../managers/CreateAudienceManager';

/** Pulsante "Annulla" della risposta di "Modifica/Elimina Pubblico". */
export class AudienceCancelButtonHandler extends InteractionHandler {

    public constructor(context: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        return interaction.customId === AUDIENCE_CANCEL_BUTTON_ID ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        await interaction.update({ content: '↩️ Operazione annullata.', components: [] });
    }
}
