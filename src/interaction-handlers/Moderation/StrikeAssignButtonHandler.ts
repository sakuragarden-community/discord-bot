import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import {
    MODERATION_NO_PERMISSION_MESSAGE,
    ModerationManager,
    RECORD_MESSAGE_COMMAND_NAME,
    STRIKE_ASSIGN_CANCEL_BUTTON_ID,
    STRIKE_ASSIGN_PENALTIES_BUTTON_ID,
    STRIKE_ASSIGN_REASON_BUTTON_ID,
    STRIKE_ASSIGN_RECORD_BUTTON_ID,
    STRIKE_ASSIGN_RULES_BUTTON_ID,
    STRIKE_DRAFT_EXPIRED_MESSAGE,
} from '../../managers/ModerationManager';
import { RuleSetManager } from '../../managers/RuleSetManager';

const BUTTON_IDS = [
    STRIKE_ASSIGN_REASON_BUTTON_ID,
    STRIKE_ASSIGN_RULES_BUTTON_ID,
    STRIKE_ASSIGN_RECORD_BUTTON_ID,
    STRIKE_ASSIGN_PENALTIES_BUTTON_ID,
    STRIKE_ASSIGN_CANCEL_BUTTON_ID,
];

/**
 * Pulsanti del messaggio di `/strike assign`: "Motivazione", "Regole infrante" e "Penalità" aprono la rispettiva
 * modale precompilata, "Registra messaggi" avvia o interrompe la registrazione, "Annulla" scarta la bozza.
 */
@autoInjectable()
export class StrikeAssignButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected moderationManager?: ModerationManager,
        protected ruleSetManager?: RuleSetManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        return BUTTON_IDS.includes(interaction.customId) ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        if (!(await this.moderationManager!.isModerationMaster(interaction))) {
            await interaction.reply({ content: MODERATION_NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        const draft = this.moderationManager!.getDraft(interaction.user.id);
        if (!draft) {
            await interaction.update({ content: STRIKE_DRAFT_EXPIRED_MESSAGE, components: [] });
            return;
        }

        switch (interaction.customId) {
            case STRIKE_ASSIGN_REASON_BUTTON_ID:
                await interaction.showModal(this.moderationManager!.buildReasonModal(draft));
                return;
            case STRIKE_ASSIGN_PENALTIES_BUTTON_ID:
                await interaction.showModal(this.moderationManager!.buildPenaltiesModal(draft));
                return;
            case STRIKE_ASSIGN_RULES_BUTTON_ID:
                await this.showRulesModal(interaction);
                return;
            case STRIKE_ASSIGN_RECORD_BUTTON_ID: {
                const recording = !draft.recording;
                const updated = this.moderationManager!.updateDraft(interaction.user.id, { recording })!;
                const notice = recording
                    ? `🔴 Registrazione avviata: usa **${RECORD_MESSAGE_COMMAND_NAME}** dal menu **App** dei messaggi.`
                    : `⏹️ Registrazione interrotta: ${updated.messages.length} messaggi registrati.`;
                await interaction.update(this.moderationManager!.buildDraftMessage(updated, notice));
                return;
            }
            case STRIKE_ASSIGN_CANCEL_BUTTON_ID:
                this.moderationManager!.deleteDraft(interaction.user.id);
                await interaction.update({ content: '✖️ Assegnazione dell\'infrazione annullata.', components: [] });
                return;
        }
    }

    /** Carica i set di regole dalle API: la modale va mostrata entro 3 secondi, senza poter rimandare la risposta. */
    protected async showRulesModal(interaction: ButtonInteraction) {
        const draft = this.moderationManager!.getDraft(interaction.user.id)!;

        let modal;
        try {
            modal = this.moderationManager!.buildRulesModal(await this.ruleSetManager!.listAll(), draft);
        } catch (error) {
            console.error('[StrikeAssignButtonHandler] Errore durante il caricamento delle regole:', error);
            await interaction.reply({ content: '❌ Non è stato possibile caricare le regole, riprova più tardi.', flags: MessageFlags.Ephemeral });
            return;
        }

        if (!modal) {
            await interaction.reply({
                content: '❌ Non ci sono regole da selezionare, oppure sono troppe per una sola modale: esegui `/setup entity:rules`.',
                flags: MessageFlags.Ephemeral,
            });
            return;
        }
        await interaction.showModal(modal);
    }
}
