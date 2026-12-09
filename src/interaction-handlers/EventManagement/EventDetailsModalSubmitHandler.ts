import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import {
    EVENT_DETAILS_MODAL_ID,
    EVENT_DRAFT_EXPIRED_MESSAGE,
    EVENT_FIELD_LABELS,
    EVENT_INTEREST_INPUT_ID,
    EVENT_NAME_INPUT_ID,
    EVENT_SECTION_INPUT_ID,
    EventDraft,
    EventManagementManager,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';

/**
 * Modale dei dati dell'evento: salva i valori nella bozza e aggiorna il messaggio con i pulsanti. Il ruolo di
 * interesse viene verificato subito: se non è valido resta quello precedente e il messaggio riporta l'errore, mentre
 * gli altri campi vengono comunque salvati.
 */
@autoInjectable()
export class EventDetailsModalSubmitHandler extends InteractionHandler {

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
        return interaction.customId === EVENT_DETAILS_MODAL_ID ? this.some() : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction) || !interaction.inCachedGuild() || !interaction.isFromMessage()) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        // La modale nasce dal messaggio con i pulsanti: lo si aggiorna al posto di rispondere
        await interaction.deferUpdate();

        const draft = this.eventManagementManager!.getEventDraft(interaction.user.id);
        if (!draft) {
            await interaction.editReply({ content: EVENT_DRAFT_EXPIRED_MESSAGE, components: [] });
            return;
        }

        const [sectionValue] = interaction.fields.getStringSelectValues(EVENT_SECTION_INPUT_ID);
        const values: Partial<EventDraft> = {
            name: interaction.fields.getTextInputValue(EVENT_NAME_INPUT_ID).trim(),
            sectionId: Number(sectionValue),
        };
        const errors: string[] = [];

        // Il ruolo è necessario per comporre la descrizione dell'evento Discord: va verificato subito
        const interest = interaction.fields.getTextInputValue(EVENT_INTEREST_INPUT_ID).trim();
        const role = /^\d+$/.test(interest) ? await interaction.guild.roles.fetch(interest).catch(() => null) : null;
        if (role) {
            values.interest = interest;
        } else {
            errors.push(this.eventManagementManager!.validationError(EVENT_FIELD_LABELS.interest, `nessun ruolo trovato con ID "${interest}"`));
        }

        const updated = this.eventManagementManager!.updateEventDraft(interaction.user.id, values) ?? draft;
        const notice = errors.length > 0 ? errors.join('\n') : '✅ Dati dell\'evento salvati.';
        await interaction.editReply(this.eventManagementManager!.buildEventDraftMessage(updated, notice));
    }
}
