import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import {
    ButtonInteraction,
    LabelBuilder,
    MessageFlags,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
} from 'discord.js';
import { autoInjectable } from 'tsyringe';
import {
    FindGroupManager,
    LFG_DESCRIPTION_INPUT_ID,
    LFG_DESCRIPTION_MAX_LENGTH,
    LFG_EDIT_BUTTON_ID,
    LFG_EDIT_MODAL_PREFIX,
} from '../../managers/FindGroupManager';
import { MemberGroupPost } from '../../managers/MemberGroupPostManager';

/** Apre la modale per modificare il contenuto dell'annuncio attivo dell'utente, l'unico campo modificabile. */
@autoInjectable()
export class LfgEditButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected findGroupManager?: FindGroupManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        return interaction.customId === LFG_EDIT_BUTTON_ID ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        let post: MemberGroupPost | null;
        try {
            const channel = await this.findGroupManager!.fetchFindGroupChannel();
            post = await this.findGroupManager!.findActiveAnnouncement(channel, interaction.user.id);
        } catch (error) {
            console.error('[LfgEditButtonHandler] Errore durante la ricerca dell\'annuncio attivo:', error);
            await interaction.reply({ content: '❌ Non è stato possibile aprire il modulo, riprova più tardi.', flags: MessageFlags.Ephemeral });
            return;
        }

        if (!post) {
            await interaction.reply({ content: '❌ Non hai nessun annuncio attivo da modificare.', flags: MessageFlags.Ephemeral });
            return;
        }

        await interaction.showModal(this.buildModal(post));
    }

    protected buildModal(post: MemberGroupPost): ModalBuilder {
        const description = new TextInputBuilder()
            .setCustomId(LFG_DESCRIPTION_INPUT_ID)
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(LFG_DESCRIPTION_MAX_LENGTH)
            .setRequired(true)
            .setValue(post.content.slice(0, LFG_DESCRIPTION_MAX_LENGTH));

        return new ModalBuilder()
            .setCustomId(`${LFG_EDIT_MODAL_PREFIX}${post.id}`)
            .setTitle('Modifica Annuncio')
            .addLabelComponents(
                new LabelBuilder()
                    .setLabel('Descrivi il tuo annuncio')
                    .setTextInputComponent(description),
            );
    }
}
