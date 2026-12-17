import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import {
    AUDIENCE_DELETE_BUTTON_ID,
    AUDIENCE_EDIT_BUTTON_ID,
    AudienceAction,
    CreateAudienceManager,
    SELECT_MAX_OPTIONS,
} from '../../managers/CreateAudienceManager';
import { MemberVoiceChannelAudienceManager } from '../../managers/MemberVoiceChannelAudienceManager';

/**
 * Pulsanti "Modifica Pubblico" ed "Elimina Pubblico": rispondono con la select dei pubblici creati dall'utente, gli
 * unici che può modificare o eliminare, e i pulsanti per confermare o annullare.
 */
@autoInjectable()
export class AudienceManageButtonHandler extends InteractionHandler {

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
        switch (interaction.customId) {
            case AUDIENCE_EDIT_BUTTON_ID:
                return this.some<AudienceAction>('edit');
            case AUDIENCE_DELETE_BUTTON_ID:
                return this.some<AudienceAction>('delete');
            default:
                return this.none();
        }
    }

    public override async run(interaction: ButtonInteraction, action: AudienceAction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        try {
            const audiences = await this.memberVoiceChannelAudienceManager!.listByMember(interaction.user.id);
            if (audiences.length === 0) {
                await interaction.editReply('❌ Non hai ancora creato nessun pubblico: usa prima "Crea Pubblico".');
                return;
            }
            if (audiences.length > SELECT_MAX_OPTIONS) {
                console.warn(`[AudienceManageButtonHandler] ${audiences.length} pubblici, mostrati solo i primi ${SELECT_MAX_OPTIONS}.`);
            }

            await interaction.editReply(this.createAudienceManager!.buildManageMessage(action, audiences));
        } catch (error) {
            console.error('[AudienceManageButtonHandler] Errore durante il caricamento dei pubblici:', error);
            await interaction.editReply('❌ Non è stato possibile caricare i tuoi pubblici, riprova più tardi.');
        }
    }
}
