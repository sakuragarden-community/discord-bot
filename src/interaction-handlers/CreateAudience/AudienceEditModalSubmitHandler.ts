import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { KodamaApiError } from '../../managers/ApiManager';
import { AUDIENCE_EDIT_MODAL_PREFIX, CreateAudienceManager } from '../../managers/CreateAudienceManager';
import { CreateVoiceManager } from '../../managers/CreateVoiceManager';
import { MemberVoiceChannelAudienceManager } from '../../managers/MemberVoiceChannelAudienceManager';

/**
 * Salva sulle API il nuovo nome e i nuovi membri del pubblico e aggiorna i permessi delle stanze vocali che lo usano. Il messaggio con
 * la select da cui è stata aperta la modale viene sostituito dall'esito.
 */
@autoInjectable()
export class AudienceEditModalSubmitHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected createAudienceManager?: CreateAudienceManager,
        protected createVoiceManager?: CreateVoiceManager,
        protected memberVoiceChannelAudienceManager?: MemberVoiceChannelAudienceManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.ModalSubmit,
        });
    }

    public override parse(interaction: ModalSubmitInteraction) {
        if (!interaction.customId.startsWith(AUDIENCE_EDIT_MODAL_PREFIX)) return this.none();

        const audienceId = Number(interaction.customId.slice(AUDIENCE_EDIT_MODAL_PREFIX.length));
        return Number.isInteger(audienceId) ? this.some(audienceId) : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction, audienceId: number) {
        if (!interaction.inCachedGuild()) return;

        if (interaction.isFromMessage()) {
            await interaction.deferUpdate();
        } else {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        }
        const reply = (content: string) => interaction.editReply({ content, components: [] });

        const { label, usernames } = this.createAudienceManager!.readAudienceModal(interaction);
        if (!label) {
            await reply('❌ Il pubblico non è stato modificato: dagli un nome.');
            return;
        }
        if (usernames.length === 0) {
            await reply('❌ Il pubblico non è stato modificato: scegli almeno un membro della community diverso da te.');
            return;
        }

        try {
            const audience = await this.memberVoiceChannelAudienceManager!.update(audienceId, {
                memberDiscordId: interaction.user.id,
                memberUsername: interaction.user.username,
                label,
                usernames,
            });

            const { members } = await this.createAudienceManager!.resolveMembers(interaction.guild, audience.usernames);
            const rooms = await this.createVoiceManager!.refreshAudienceRooms(interaction.guild, audience, members);

            await reply(`✅ Pubblico modificato: ${this.createAudienceManager!.formatAudience(audience)}.`
                + (rooms > 0 ? `\n🔊 Aggiornati i permessi di ${rooms === 1 ? 'una tua stanza vocale' : `${rooms} tue stanze vocali`}.` : ''));
        } catch (error) {
            if (error instanceof KodamaApiError && error.status === 404) {
                await reply('❌ Il pubblico scelto non esiste più.');
                return;
            }

            console.error('[AudienceEditModalSubmitHandler] Errore durante la modifica del pubblico:', error);
            await reply('❌ Non è stato possibile modificare il pubblico, riprova più tardi.');
        }
    }
}
