import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import {
    CREATE_VOICE_EDIT_BUTTON_ID,
    CREATE_VOICE_EDIT_MODAL_PREFIX,
    CreateVoiceManager,
    VoiceRoom,
} from '../../managers/CreateVoiceManager';
import { MemberVoiceChannelAudience, MemberVoiceChannelAudienceManager } from '../../managers/MemberVoiceChannelAudienceManager';

/**
 * Apre la modale per modificare tipo, numero massimo di persone e pubblico della stanza dell'utente, con i valori
 * attuali preselezionati. Se l'utente ha più stanze si modifica quella in cui si trova, altrimenti la più recente.
 */
@autoInjectable()
export class CreateVoiceEditButtonHandler extends InteractionHandler {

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
        return interaction.customId === CREATE_VOICE_EDIT_BUTTON_ID ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        if (!interaction.inCachedGuild()) return;

        let room: VoiceRoom | undefined;
        let audiences: MemberVoiceChannelAudience[];
        try {
            const [rooms, memberAudiences] = await Promise.all([
                this.createVoiceManager!.findOwnedVoiceRooms(interaction.guild, interaction.user.id),
                this.memberVoiceChannelAudienceManager!.listByMember(interaction.user.id),
            ]);
            room = rooms.find(({ channel }) => channel.id === interaction.member.voice.channelId) ?? rooms[0];
            audiences = memberAudiences;
        } catch (error) {
            console.error('[CreateVoiceEditButtonHandler] Errore durante la ricerca della stanza:', error);
            await interaction.reply({ content: '❌ Non è stato possibile aprire il modulo, riprova più tardi.', flags: MessageFlags.Ephemeral });
            return;
        }

        if (!room) {
            await interaction.reply({ content: '❌ Non hai nessuna stanza vocale da modificare.', flags: MessageFlags.Ephemeral });
            return;
        }

        await interaction.showModal(this.createVoiceManager!.buildVoiceModal({
            customId: `${CREATE_VOICE_EDIT_MODAL_PREFIX}${room.record.id}`,
            title: 'Modifica la tua vocale',
            audiences,
            type: room.record.type,
            userLimit: room.record.maxParticipants,
            audienceId: room.record.audienceId,
        }));
    }
}
