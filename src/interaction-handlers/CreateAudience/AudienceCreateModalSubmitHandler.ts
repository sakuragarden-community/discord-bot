import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { AUDIENCE_CREATE_MODAL_ID, CreateAudienceManager } from '../../managers/CreateAudienceManager';
import { MemberVoiceChannelAudienceManager } from '../../managers/MemberVoiceChannelAudienceManager';

/** Salva sulle API il pubblico con il nome e gli username dei membri scelti nella modale. */
@autoInjectable()
export class AudienceCreateModalSubmitHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected createAudienceManager?: CreateAudienceManager,
        protected memberVoiceChannelAudienceManager?: MemberVoiceChannelAudienceManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.ModalSubmit,
        });
    }

    public override parse(interaction: ModalSubmitInteraction) {
        return interaction.customId === AUDIENCE_CREATE_MODAL_ID ? this.some() : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const { label, usernames } = this.createAudienceManager!.readAudienceModal(interaction);
        if (!label) {
            await interaction.editReply('❌ Il pubblico non è stato creato: dagli un nome.');
            return;
        }
        if (usernames.length === 0) {
            await interaction.editReply('❌ Il pubblico non è stato creato: scegli almeno un membro della community diverso da te.');
            return;
        }

        try {
            const audience = await this.memberVoiceChannelAudienceManager!.create({
                memberDiscordId: interaction.user.id,
                memberUsername: interaction.user.username,
                label,
                usernames,
            });

            await interaction.editReply(
                `✅ Pubblico creato: ${this.createAudienceManager!.formatAudience(audience)}.\n`
                + 'Sceglilo come pubblico quando crei o modifichi la tua vocale: potranno entrare solo questi membri.',
            );
        } catch (error) {
            console.error('[AudienceCreateModalSubmitHandler] Errore durante la creazione del pubblico:', error);
            await interaction.editReply('❌ Non è stato possibile creare il pubblico, riprova più tardi.');
        }
    }
}
