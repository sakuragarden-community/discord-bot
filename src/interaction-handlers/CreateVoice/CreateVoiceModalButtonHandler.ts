import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import {
    CREATE_VOICE_MODAL_BUTTON_ID,
    CREATE_VOICE_MODAL_ID,
    CreateVoiceManager,
} from '../../managers/CreateVoiceManager';
import { MemberVoiceChannelAudience, MemberVoiceChannelAudienceManager } from '../../managers/MemberVoiceChannelAudienceManager';

/**
 * Apre la modale per la creazione di una stanza vocale al click del pulsante "Crea Vocale", a meno che l'utente non
 * abbia già una stanza vuota. Fra i pubblici selezionabili compaiono, dopo "Tutti", quelli creati dall'utente.
 */
@autoInjectable()
export class CreateVoiceModalButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected createVoiceManager?: CreateVoiceManager,
        protected memberVoiceChannelAudienceManager?: MemberVoiceChannelAudienceManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        return interaction.customId === CREATE_VOICE_MODAL_BUTTON_ID ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        if (!interaction.inCachedGuild()) return;

        let audiences: MemberVoiceChannelAudience[];
        try {
            const [emptyRooms, memberAudiences] = await Promise.all([
                this.createVoiceManager!.findEmptyVoiceRooms(interaction.guild, interaction.user.id),
                this.memberVoiceChannelAudienceManager!.listByMember(interaction.user.id),
            ]);
            if (emptyRooms.length > 0) {
                await interaction.reply({ content: this.createVoiceManager!.emptyVoiceRoomError(emptyRooms[0]), flags: MessageFlags.Ephemeral });
                return;
            }
            audiences = memberAudiences;
        } catch (error) {
            console.error('[CreateVoiceModalButtonHandler] Errore durante la verifica delle stanze vuote:', error);
            await interaction.reply({ content: '❌ Non è stato possibile aprire il modulo, riprova più tardi.', flags: MessageFlags.Ephemeral });
            return;
        }

        await interaction.showModal(this.createVoiceManager!.buildVoiceModal({
            customId: CREATE_VOICE_MODAL_ID,
            title: 'Crea la tua vocale',
            audiences,
        }));
    }
}
