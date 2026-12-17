import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { KodamaApiError } from '../../managers/ApiManager';
import {
    AUDIENCE_EDIT_MODAL_PREFIX,
    AudienceAction,
    CreateAudienceManager,
} from '../../managers/CreateAudienceManager';
import { MemberVoiceChannelAudienceManager } from '../../managers/MemberVoiceChannelAudienceManager';

/**
 * Pulsante "Conferma" della risposta di "Modifica/Elimina Pubblico". In modifica apre la modale con nome e membri attuali
 * preselezionati; in eliminazione elimina il pubblico, a meno che una stanza vocale non lo stia usando. Le API
 * verificano comunque che il pubblico sia di chi preme il pulsante.
 */
@autoInjectable()
export class AudienceConfirmButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected createAudienceManager?: CreateAudienceManager,
        protected memberVoiceChannelAudienceManager?: MemberVoiceChannelAudienceManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        const confirm = this.createAudienceManager!.parseConfirm(interaction.customId);
        return confirm ? this.some(confirm) : this.none();
    }

    public override async run(interaction: ButtonInteraction, { action, audienceId }: { action: AudienceAction; audienceId: number }) {
        if (action === 'edit') {
            await this.openEditModal(interaction, audienceId);
        } else {
            await this.deleteAudience(interaction, audienceId);
        }
    }

    protected async openEditModal(interaction: ButtonInteraction, audienceId: number) {
        if (!interaction.inCachedGuild()) return;

        try {
            const audience = await this.memberVoiceChannelAudienceManager!.findById(audienceId);
            if (!audience || audience.memberDiscordId !== interaction.user.id) {
                await interaction.update({ content: '❌ Il pubblico scelto non esiste più.', components: [] });
                return;
            }

            const resolved = await this.createAudienceManager!.resolveMembers(interaction.guild, audience.usernames);
            await interaction.showModal(this.createAudienceManager!.buildAudienceModal(
                `${AUDIENCE_EDIT_MODAL_PREFIX}${audience.id}`,
                'Modifica Pubblico',
                { audience, resolved },
            ));
        } catch (error) {
            console.error('[AudienceConfirmButtonHandler] Errore durante l\'apertura della modifica del pubblico:', error);
            await interaction.update({ content: '❌ Non è stato possibile aprire il modulo, riprova più tardi.', components: [] });
        }
    }

    protected async deleteAudience(interaction: ButtonInteraction, audienceId: number) {
        await interaction.deferUpdate();

        try {
            await this.memberVoiceChannelAudienceManager!.delete(audienceId, interaction.user.id);
            await interaction.editReply({ content: '🗑️ Il pubblico è stato eliminato.', components: [] });
        } catch (error) {
            if (error instanceof KodamaApiError && error.status === 404) {
                await interaction.editReply({ content: '❌ Il pubblico scelto non esiste più.', components: [] });
                return;
            }
            if (error instanceof KodamaApiError && error.status === 409) {
                await interaction.editReply({
                    content: '❌ Il pubblico è usato da una tua stanza vocale: modifica il pubblico della stanza, '
                        + 'oppure attendi che venga eliminata, prima di eliminarlo.',
                    components: [],
                });
                return;
            }

            console.error('[AudienceConfirmButtonHandler] Errore durante l\'eliminazione del pubblico:', error);
            await interaction.editReply({ content: '❌ Non è stato possibile eliminare il pubblico, riprova più tardi.', components: [] });
        }
    }
}
