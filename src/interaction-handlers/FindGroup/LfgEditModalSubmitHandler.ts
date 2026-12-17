import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { FindGroupManager, LFG_DESCRIPTION_INPUT_ID, LFG_EDIT_MODAL_PREFIX } from '../../managers/FindGroupManager';
import { MemberGroupPostManager } from '../../managers/MemberGroupPostManager';

/** Salva il nuovo contenuto dell'annuncio sulle API e lo riporta nell'embed del messaggio. */
@autoInjectable()
export class LfgEditModalSubmitHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected findGroupManager?: FindGroupManager,
        protected memberGroupPostManager?: MemberGroupPostManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.ModalSubmit,
        });
    }

    public override parse(interaction: ModalSubmitInteraction) {
        if (!interaction.customId.startsWith(LFG_EDIT_MODAL_PREFIX)) return this.none();

        const postId = Number(interaction.customId.slice(LFG_EDIT_MODAL_PREFIX.length));
        return Number.isInteger(postId) ? this.some(postId) : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction, postId: number) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        try {
            // L'annuncio potrebbe essere scaduto o stato eliminato mentre la modale era aperta
            const post = await this.memberGroupPostManager!.findById(postId);
            if (!post || post.memberDiscordId !== interaction.user.id
                || this.findGroupManager!.expirationOf(post).getTime() <= Date.now()) {
                await interaction.editReply('❌ Il tuo annuncio non è più attivo: potrebbe essere scaduto o stato eliminato.');
                return;
            }

            const content = interaction.fields.getTextInputValue(LFG_DESCRIPTION_INPUT_ID).trim();
            const channel = await this.findGroupManager!.fetchFindGroupChannel();
            const updated = await this.findGroupManager!.updateAnnouncementContent(channel, post, content);
            if (!updated) {
                await interaction.editReply('❌ Il messaggio del tuo annuncio non esiste più: l\'annuncio è stato eliminato.');
                return;
            }

            await interaction.editReply(`✅ Annuncio modificato: ${this.findGroupManager!.announcementUrl(channel, updated)}`);
        } catch (error) {
            console.error('[LfgEditModalSubmitHandler] Errore durante la modifica dell\'annuncio:', error);
            await interaction.editReply('❌ Non è stato possibile modificare l\'annuncio, riprova più tardi.');
        }
    }
}
