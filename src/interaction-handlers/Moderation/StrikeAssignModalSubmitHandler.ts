import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import {
    MODERATION_NO_PERMISSION_MESSAGE,
    ModerationManager,
    PENALTY_OPTIONS,
    SEVERITY_LABELS,
    STRIKE_DRAFT_EXPIRED_MESSAGE,
    STRIKE_PENALTIES_INPUT_ID,
    STRIKE_PENALTIES_MODAL_ID,
    STRIKE_REASON_INPUT_ID,
    STRIKE_REASON_MODAL_ID,
    STRIKE_RULES_INPUT_PREFIX,
    STRIKE_RULES_MODAL_ID,
    STRIKE_SEVERITY_INPUT_ID,
    StrikeAssignDraft,
} from '../../managers/ModerationManager';
import { StrikeSeverity } from '../../managers/StrikeManager';

const MODAL_IDS = [STRIKE_REASON_MODAL_ID, STRIKE_RULES_MODAL_ID, STRIKE_PENALTIES_MODAL_ID];

/** Modali di `/strike assign`: salvano i valori nella bozza e aggiornano il messaggio con i pulsanti. */
@autoInjectable()
export class StrikeAssignModalSubmitHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected moderationManager?: ModerationManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.ModalSubmit,
        });
    }

    public override parse(interaction: ModalSubmitInteraction) {
        return MODAL_IDS.includes(interaction.customId) ? this.some() : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction) {
        if (!(await this.moderationManager!.isModerationMaster(interaction)) || !interaction.isFromMessage()) {
            await interaction.reply({ content: MODERATION_NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        // La modale nasce dal messaggio con i pulsanti: lo si aggiorna al posto di rispondere
        await interaction.deferUpdate();

        if (!this.moderationManager!.getDraft(interaction.user.id)) {
            await interaction.editReply({ content: STRIKE_DRAFT_EXPIRED_MESSAGE, components: [] });
            return;
        }

        let values: Partial<StrikeAssignDraft>;
        let notice: string;
        switch (interaction.customId) {
            case STRIKE_REASON_MODAL_ID: {
                const [severity] = interaction.fields.getStringSelectValues(STRIKE_SEVERITY_INPUT_ID);
                values = {
                    reason: interaction.fields.getTextInputValue(STRIKE_REASON_INPUT_ID).trim(),
                    severity: severity as StrikeSeverity,
                };
                notice = `✅ Motivazione salvata, gravità ${SEVERITY_LABELS[severity as StrikeSeverity] ?? severity}.`;
                break;
            }
            case STRIKE_RULES_MODAL_ID: {
                // Una o più select per set: si raccolgono i valori di tutte
                const ruleIds = [...interaction.fields.fields.keys()]
                    .filter((customId) => customId.startsWith(STRIKE_RULES_INPUT_PREFIX))
                    .flatMap((customId) => interaction.fields.getStringSelectValues(customId))
                    .map(Number)
                    .filter(Number.isInteger);
                values = { ruleIds, ruleLabels: ruleIds.map((id) => this.moderationManager!.getRuleLabel(id)) };
                notice = ruleIds.length > 0 ? `✅ Regole infrante salvate: ${ruleIds.length}.` : '✅ Nessuna regola infranta indicata.';
                break;
            }
            default: {
                const selected = interaction.fields.getStringSelectValues(STRIKE_PENALTIES_INPUT_ID);
                values = { penalties: PENALTY_OPTIONS.map(({ value }) => value).filter((value) => selected.includes(value)) };
                notice = '✅ Penalità salvate.';
            }
        }

        const updated = this.moderationManager!.updateDraft(interaction.user.id, values)!;
        await interaction.editReply(this.moderationManager!.buildDraftMessage(updated, notice));
    }
}
