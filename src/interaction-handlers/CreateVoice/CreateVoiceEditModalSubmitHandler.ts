import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ChannelType, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { CREATE_VOICE_EDIT_MODAL_PREFIX, CreateVoiceManager } from '../../managers/CreateVoiceManager';
import { CreateAudienceManager } from '../../managers/CreateAudienceManager';
import { MemberVoiceChannelManager } from '../../managers/MemberVoiceChannelManager';
import { MemberVoiceChannelAudienceManager } from '../../managers/MemberVoiceChannelAudienceManager';

/**
 * Salva sulle API tipo, numero massimo di persone e pubblico della stanza, poi li applica al canale: nome (solo se il
 * tipo cambia, perché Discord limita le rinomine), limite e permessi di accesso.
 */
@autoInjectable()
export class CreateVoiceEditModalSubmitHandler extends InteractionHandler {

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
        if (!interaction.customId.startsWith(CREATE_VOICE_EDIT_MODAL_PREFIX)) return this.none();

        const recordId = Number(interaction.customId.slice(CREATE_VOICE_EDIT_MODAL_PREFIX.length));
        return Number.isInteger(recordId) ? this.some(recordId) : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction, recordId: number) {
        if (!interaction.inCachedGuild()) return;

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        try {
            const guild = interaction.guild;
            const member = interaction.member;

            // La stanza potrebbe essere stata eliminata mentre la modale era aperta
            const record = await this.memberVoiceChannelManager!.findById(recordId);
            const channel = record ? guild.channels.cache.get(record.discordChannelId) : undefined;
            if (!record || record.memberDiscordId !== member.id || channel?.type !== ChannelType.GuildVoice) {
                await interaction.editReply('❌ La tua stanza vocale non esiste più: potrebbe essere stata eliminata perché vuota.');
                return;
            }

            const audiences = await this.memberVoiceChannelAudienceManager!.listByMember(member.id);
            const { type, userLimit, audience } = this.createVoiceManager!.readVoiceModal(interaction, audiences);

            const updated = await this.memberVoiceChannelManager!.update(record.id, {
                type: type.type,
                maxParticipants: userLimit,
                audienceId: audience?.id ?? null,
            });

            const resolved = audience ? await this.createAudienceManager!.resolveMembers(guild, audience.usernames) : null;
            const categoryId = await this.createVoiceManager!.fetchVoicesCategoryId();

            await channel.edit({
                ...(updated.type !== record.type ? { name: this.createVoiceManager!.buildVoiceRoomName(type, member.displayName) } : {}),
                userLimit,
                permissionOverwrites: this.createVoiceManager!.buildPermissionOverwrites(guild, categoryId, member.id, resolved?.members ?? null),
                reason: `Stanza vocale modificata da ${interaction.user.username}`,
            });

            const audienceNotice = audience
                ? `\n👥 Pubblico ${this.createAudienceManager!.formatAudience(audience)}: possono entrare solo questi membri.`
                    + this.createVoiceManager!.missingMembersNotice(resolved!.missing)
                : '\n🌐 Può entrare tutta la community.';
            await interaction.editReply(`✅ La tua stanza vocale è stata modificata: ${channel}${audienceNotice}`);
        } catch (error) {
            console.error('[CreateVoiceEditModalSubmitHandler] Errore durante la modifica della stanza vocale:', error);
            await interaction.editReply('❌ Non è stato possibile modificare la stanza vocale, riprova più tardi.');
        }
    }
}
