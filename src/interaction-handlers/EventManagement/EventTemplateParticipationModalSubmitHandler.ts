import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import {
    EVENT_TEMPLATE_DRAFT_EXPIRED_MESSAGE,
    EVENT_TEMPLATE_FIELD_LABELS,
    EVENT_TEMPLATE_IS_OPEN_INPUT_ID,
    EVENT_TEMPLATE_MAX_PARTICIPANTS_INPUT_ID,
    EVENT_TEMPLATE_PARTICIPATION_MODAL_ID,
    EventManagementManager,
    EventTemplateDraft,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';

/**
 * Partecipazione della bozza di un template (numero di partecipanti e accesso): salva i valori nella bozza e aggiorna
 * il messaggio con i pulsanti. Il numero di partecipanti viene verificato subito: se non è valido resta quello
 * precedente e il messaggio riporta l'errore, mentre l'accesso viene comunque salvato.
 */
@autoInjectable()
export class EventTemplateParticipationModalSubmitHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected eventManagementManager?: EventManagementManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.ModalSubmit,
        });
    }

    public override parse(interaction: ModalSubmitInteraction) {
        return interaction.customId === EVENT_TEMPLATE_PARTICIPATION_MODAL_ID ? this.some() : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction) || !interaction.isFromMessage()) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        // La modale nasce dal messaggio con i pulsanti: lo si aggiorna al posto di rispondere
        await interaction.deferUpdate();

        const draft = this.eventManagementManager!.getEventTemplateDraft(interaction.user.id);
        if (!draft) {
            await interaction.editReply({ content: EVENT_TEMPLATE_DRAFT_EXPIRED_MESSAGE, components: [] });
            return;
        }

        const [isOpenValue] = interaction.fields.getStringSelectValues(EVENT_TEMPLATE_IS_OPEN_INPUT_ID);
        const values: Partial<EventTemplateDraft> = { isOpen: isOpenValue === 'yes' };
        let notice = '✅ Partecipazione salvata.';

        const maxParticipantsValue = interaction.fields.getTextInputValue(EVENT_TEMPLATE_MAX_PARTICIPANTS_INPUT_ID).trim() || '0';
        const maxParticipants = Number(maxParticipantsValue);
        if (/^\d+$/.test(maxParticipantsValue) && Number.isSafeInteger(maxParticipants)) {
            values.maxParticipants = maxParticipants;
        } else {
            notice = this.eventManagementManager!.validationError(EVENT_TEMPLATE_FIELD_LABELS.maxParticipants, 'deve essere un numero intero maggiore o uguale a 0');
        }

        const updated = this.eventManagementManager!.updateEventTemplateDraft(interaction.user.id, values) ?? draft;
        await interaction.editReply(this.eventManagementManager!.buildEventTemplateDraftMessage(updated, notice));
    }
}
