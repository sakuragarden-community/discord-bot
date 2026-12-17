import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ChannelType, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import {
    CREATE_VOICE_MODAL_ID,
    CreateVoiceManager,
    VOICE_EMPTY_TIMEOUT_MS,
} from '../../managers/CreateVoiceManager';
import { CreateAudienceManager } from '../../managers/CreateAudienceManager';
import { MemberVoiceChannelManager } from '../../managers/MemberVoiceChannelManager';
import { MemberVoiceChannelAudienceManager } from '../../managers/MemberVoiceChannelAudienceManager';

/**
 * Crea la stanza vocale dell'utente nella categoria delle vocali, con il tipo, il limite e il pubblico scelti nella
 * modale, e la registra sulle API. Se la registrazione fallisce la stanza viene eliminata: una stanza senza record non
 * verrebbe mai ritrovata né ripulita.
 */
@autoInjectable()
export class CreateVoiceModalSubmitHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected createVoiceManager?: CreateVoiceManager,
        protected createAudienceManager?: CreateAudienceManager,
        protected memberVoiceChannelManager?: MemberVoiceChannelManager,
        protected memberVoiceChannelAudienceManager?: MemberVoiceChannelAudienceManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.ModalSubmit,
        });
    }

    public override parse(interaction: ModalSubmitInteraction) {
        return interaction.customId === CREATE_VOICE_MODAL_ID ? this.some() : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction) {
        if (!interaction.inCachedGuild()) return;

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        try {
            const guild = interaction.guild;
            const member = interaction.member;

            const audiences = await this.memberVoiceChannelAudienceManager!.listByMember(member.id);
            const { type, userLimit, audience } = this.createVoiceManager!.readVoiceModal(interaction, audiences);

            // Verifica ripetuta all'invio: la modale potrebbe essere stata aperta più volte prima di confermare
            const [emptyRoom] = await this.createVoiceManager!.findEmptyVoiceRooms(guild, member.id);
            if (emptyRoom) {
                await interaction.editReply(this.createVoiceManager!.emptyVoiceRoomError(emptyRoom));
                return;
            }

            const resolved = audience ? await this.createAudienceManager!.resolveMembers(guild, audience.usernames) : null;
            const categoryId = await this.createVoiceManager!.fetchVoicesCategoryId();

            const room = await guild.channels.create({
                name: this.createVoiceManager!.buildVoiceRoomName(type, member.displayName),
                type: ChannelType.GuildVoice,
                parent: categoryId,
                userLimit,
                permissionOverwrites: this.createVoiceManager!.buildPermissionOverwrites(guild, categoryId, member.id, resolved?.members ?? null),
                reason: `Stanza vocale creata da ${interaction.user.username}`,
            });

            try {
                await this.memberVoiceChannelManager!.create({
                    memberDiscordId: member.id,
                    memberUsername: interaction.user.username,
                    type: type.type,
                    maxParticipants: userLimit,
                    audienceId: audience?.id ?? null,
                    discordChannelId: room.id,
                });
            } catch (error) {
                await room.delete('Registrazione della stanza vocale non riuscita').catch(() => undefined);
                throw error;
            }

            // Chi è già in vocale viene spostato nella stanza; altrimenti la stanza viene eliminata se resta vuota
            if (member.voice.channelId) {
                await member.voice.setChannel(room);
            }
            setTimeout(() => {
                this.createVoiceManager!.deleteVoiceRoomIfEmpty(room).catch((error) =>
                    console.error('[CreateVoiceModalSubmitHandler] Errore durante l\'eliminazione della stanza vuota:', error),
                );
            }, VOICE_EMPTY_TIMEOUT_MS);

            const audienceNotice = audience
                ? `\n👥 Pubblico ${this.createAudienceManager!.formatAudience(audience)}: possono entrare solo questi membri.`
                    + this.createVoiceManager!.missingMembersNotice(resolved!.missing)
                : '';
            await interaction.editReply(`✅ La tua stanza vocale è pronta: ${room}${audienceNotice}`);
        } catch (error) {
            console.error('[CreateVoiceModalSubmitHandler] Errore durante la creazione della stanza vocale:', error);
            await interaction.editReply('❌ Non è stato possibile creare la stanza vocale, riprova più tardi.');
        }
    }
}
