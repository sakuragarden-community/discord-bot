import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, channelMention, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { EventTemplateManager, EventTemplateRequest } from '../../managers/EventTemplateManager';
import {
    EVENT_TEMPLATE_DRAFT_EXPIRED_MESSAGE,
    EVENT_TEMPLATE_FIELD_LABELS,
    EVENT_TEMPLATE_SAVE_BUTTON_ID,
    EventManagementManager,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';

/**
 * Pulsante "Salva" della bozza di un template: se mancano dei campi obbligatori ripropone i pulsanti con l'elenco dei
 * campi da compilare, altrimenti manda la bozza alle API (creazione, o aggiornamento se la bozza riporta un template).
 */
@autoInjectable()
export class EventTemplateSaveButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected eventTemplateManager?: EventTemplateManager,
        protected eventManagementManager?: EventManagementManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        return interaction.customId === EVENT_TEMPLATE_SAVE_BUTTON_ID ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction)) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        const draft = this.eventManagementManager!.getEventTemplateDraft(interaction.user.id);
        if (!draft) {
            await interaction.update({ content: EVENT_TEMPLATE_DRAFT_EXPIRED_MESSAGE, components: [] });
            return;
        }

        // Stato di caricamento immediato, con i pulsanti disattivati fino alla risposta delle API
        await interaction.update(this.eventManagementManager!.buildEventTemplateDraftMessage(draft, undefined, { loading: true }));

        const missing = this.eventManagementManager!.getMissingEventTemplateFields(draft);
        if (missing.length > 0) {
            const notice = ['❌ Mancano dei dati obbligatori:', ...missing.map((label) => `- **${label}**`)].join('\n');
            await interaction.editReply(this.eventManagementManager!.buildEventTemplateDraftMessage(draft, notice));
            return;
        }

        const { existing } = draft;
        try {
            const request: EventTemplateRequest = {
                eventId: draft.eventId,
                name: draft.name!,
                discordEventTitle: draft.discordEventTitle!,
                discordEventDescription: draft.discordEventDescription!,
                // In modifica, senza una nuova immagine si conserva quella attuale
                discordEventImage: draft.discordEventImage ?? await this.eventTemplateManager!.getImageDataUri(existing!.id),
                discordNewsChannel: draft.discordNewsChannel!,
                discordNewsContent: draft.discordNewsContent!,
                discordThreadPost: draft.discordThreadPost ?? null,
                maxParticipants: draft.maxParticipants!,
                isOpen: draft.isOpen!,
            };

            const template = existing
                ? await this.eventTemplateManager!.update(existing.id, request)
                : await this.eventTemplateManager!.create(request);
            this.eventManagementManager!.deleteEventTemplateDraft(interaction.user.id);

            await interaction.editReply({
                content: `✅ Template **${template.name}** ${existing ? 'aggiornato' : 'creato'} per l'evento **${template.eventName}**; `
                    + `le notizie verranno pubblicate in ${channelMention(template.discordNewsChannel)}.`,
                components: [],
            });
        } catch (error) {
            // La bozza resta disponibile: l'utente può correggere i dati e premere di nuovo "Salva"
            console.error(`[EventTemplateSaveButtonHandler] Errore durante il salvataggio del template ${existing?.id ?? '(nuovo)'}:`, error);
            const fallback = existing
                ? '❌ Non è stato possibile aggiornare il template, riprova più tardi.'
                : '❌ Non è stato possibile creare il template, riprova più tardi.';
            const notice = this.eventManagementManager!.formatApiError(error, EVENT_TEMPLATE_FIELD_LABELS, fallback);
            await interaction.editReply(this.eventManagementManager!.buildEventTemplateDraftMessage(draft, notice));
        }
    }
}
