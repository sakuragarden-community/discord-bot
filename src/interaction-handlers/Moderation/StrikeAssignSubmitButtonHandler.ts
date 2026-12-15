import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { KodamaApiError } from '../../managers/ApiManager';
import {
    MODERATION_NO_PERMISSION_MESSAGE,
    ModerationManager,
    STRIKE_ASSIGN_SUBMIT_BUTTON_ID,
    STRIKE_DRAFT_EXPIRED_MESSAGE,
} from '../../managers/ModerationManager';
import { PenaltyEnforcementManager, PenaltyOutcome } from '../../managers/PenaltyEnforcementManager';
import { StrikeManager } from '../../managers/StrikeManager';

/**
 * Pulsante "Invia" di `/strike assign`: se mancano dati obbligatori li elenca, altrimenti salva infrazione e penalità
 * sulle API, applica le penalità su Discord e pubblica l'infrazione nel canale del log di moderazione.
 */
@autoInjectable()
export class StrikeAssignSubmitButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected moderationManager?: ModerationManager,
        protected strikeManager?: StrikeManager,
        protected penaltyEnforcementManager?: PenaltyEnforcementManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        return interaction.customId === STRIKE_ASSIGN_SUBMIT_BUTTON_ID ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        if (!(await this.moderationManager!.isModerationMaster(interaction)) || !interaction.inCachedGuild()) {
            await interaction.reply({ content: MODERATION_NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        const draft = this.moderationManager!.getDraft(interaction.user.id);
        if (!draft) {
            await interaction.update({ content: STRIKE_DRAFT_EXPIRED_MESSAGE, components: [] });
            return;
        }

        const missing = this.moderationManager!.getMissingFields(draft);
        if (missing.length > 0) {
            const notice = ['❌ Mancano dei dati obbligatori:', ...missing.map((label) => `- **${label}**`)].join('\n');
            await interaction.update(this.moderationManager!.buildDraftMessage(draft, notice));
            return;
        }

        // Stato di caricamento immediato, con i pulsanti disattivati fino alla risposta delle API
        await interaction.update(this.moderationManager!.buildDraftMessage(draft, undefined, { loading: true }));

        let strike;
        try {
            strike = await this.strikeManager!.create(this.moderationManager!.toStrikeRequest(draft, interaction.user));
        } catch (error) {
            // La bozza resta disponibile: si può correggere e premere di nuovo "Invia"
            console.error('[StrikeAssignSubmitButtonHandler] Errore durante il salvataggio dell\'infrazione:', error);
            const notice = error instanceof KodamaApiError && error.status !== undefined && error.status < 500
                ? `❌ ${error.violations.map(({ field, message }) => `${field}: ${message}`).join('; ') || error.message}`
                : '❌ Non è stato possibile salvare l\'infrazione, riprova più tardi.';
            await interaction.editReply(this.moderationManager!.buildDraftMessage(draft, notice));
            return;
        }

        this.moderationManager!.deleteDraft(interaction.user.id);

        // Le penalità si applicano solo a infrazione salvata: il log resta la fonte di verità anche se Discord fallisce
        let outcomes: PenaltyOutcome[];
        try {
            outcomes = await this.penaltyEnforcementManager!.applyPenalties(interaction.guild, strike, draft.messages);
        } catch (error) {
            console.error(`[StrikeAssignSubmitButtonHandler] Errore durante l'applicazione delle penalità dell'infrazione ${strike.id}:`, error);
            outcomes = [{ label: 'Provvedimenti', status: 'failed', detail: 'errore imprevisto, applicali a mano' }];
        }

        const lines = [`Infrazione #${strike.id} di **${strike.memberUsername}** registrata.`];
        try {
            const message = await this.moderationManager!.publishStrike(interaction.guild, strike);
            lines.push(`📋 Pubblicata nel log: ${message.url}`);
        } catch (error) {
            console.error(`[StrikeAssignSubmitButtonHandler] Errore durante la pubblicazione dell'infrazione ${strike.id}:`, error);
            lines.push('⚠️ Non è stato possibile pubblicarla nel log: verrà ripubblicata con `/setup entity:strikes`.');
        }

        const failed = outcomes.some((outcome) => outcome.status === 'failed');
        lines.push('', '**Provvedimenti su Discord**', this.penaltyEnforcementManager!.formatOutcomes(outcomes));
        if (failed) lines.push('', '⚠️ Alcuni provvedimenti non sono stati applicati: completali a mano.');

        await interaction.editReply({
            content: `${failed ? '⚠️' : '✅'} ${lines.join('\n')}`.slice(0, 2000),
            components: [],
            allowedMentions: { parse: [] },
        });
    }
}
