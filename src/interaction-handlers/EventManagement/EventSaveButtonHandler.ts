import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, MessageFlags, roleMention } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { EventManager, EventRequest } from '../../managers/EventManager';
import {
    EVENT_DRAFT_EXPIRED_MESSAGE,
    EVENT_FIELD_LABELS,
    EVENT_SAVE_BUTTON_ID,
    EventManagementManager,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';

/**
 * Pulsante "Salva" della bozza di un evento: se mancano dei campi obbligatori ripropone i pulsanti con l'elenco dei
 * campi da compilare, altrimenti manda la bozza alle API (creazione, o aggiornamento se la bozza riporta un evento).
 */
@autoInjectable()
export class EventSaveButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected eventManager?: EventManager,
        protected eventManagementManager?: EventManagementManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        return interaction.customId === EVENT_SAVE_BUTTON_ID ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction)) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        const draft = this.eventManagementManager!.getEventDraft(interaction.user.id);
        if (!draft) {
            await interaction.update({ content: EVENT_DRAFT_EXPIRED_MESSAGE, components: [] });
            return;
        }

        // Stato di caricamento immediato, con i pulsanti disattivati fino alla risposta delle API
        await interaction.update(this.eventManagementManager!.buildEventDraftMessage(draft, undefined, { loading: true }));

        const missing = this.eventManagementManager!.getMissingEventFields(draft);
        if (missing.length > 0) {
            const notice = ['❌ Mancano dei dati obbligatori:', ...missing.map((label) => `- **${label}**`)].join('\n');
            await interaction.editReply(this.eventManagementManager!.buildEventDraftMessage(draft, notice));
            return;
        }

        const { existing } = draft;
        const request: EventRequest = {
            sectionId: draft.sectionId!,
            name: draft.name!,
            interest: draft.interest!,
            maxParticipants: draft.maxParticipants!,
            isOpen: draft.isOpen!,
        };

        try {
            const event = existing
                ? await this.eventManager!.update(existing.id, request)
                : await this.eventManager!.create(request);
            this.eventManagementManager!.deleteEventDraft(interaction.user.id);

            await interaction.editReply({
                content: `✅ Evento **${event.name}** ${existing ? 'aggiornato' : 'creato'} nella sezione `
                    + `**${event.sectionName}** (interesse: ${roleMention(event.interest)}).`,
                components: [],
                allowedMentions: { parse: [] },
            });
        } catch (error) {
            // La bozza resta disponibile: l'utente può correggere i dati e premere di nuovo "Salva"
            console.error(`[EventSaveButtonHandler] Errore durante il salvataggio dell'evento ${existing?.id ?? '(nuovo)'}:`, error);
            const fallback = existing
                ? '❌ Non è stato possibile aggiornare l\'evento, riprova più tardi.'
                : '❌ Non è stato possibile creare l\'evento, riprova più tardi.';
            const notice = this.eventManagementManager!.formatApiError(error, EVENT_FIELD_LABELS, fallback);
            await interaction.editReply(this.eventManagementManager!.buildEventDraftMessage(draft, notice));
        }
    }
}
