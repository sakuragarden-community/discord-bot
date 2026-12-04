import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { Attachment, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import axios from 'axios';
import { autoInjectable } from 'tsyringe';
import { EventManager } from '../../managers/EventManager';
import { EVENT_TEMPLATE_LIMITS } from '../../managers/EventTemplateManager';
import {
    EVENT_IMAGE_TYPES,
    EVENT_TEMPLATE_DESCRIPTION_INPUT_ID,
    EVENT_TEMPLATE_DETAILS_MODAL_ID,
    EVENT_TEMPLATE_DRAFT_EXPIRED_MESSAGE,
    EVENT_TEMPLATE_EVENT_INPUT_ID,
    EVENT_TEMPLATE_FIELD_LABELS,
    EVENT_TEMPLATE_IMAGE_INPUT_ID,
    EVENT_TEMPLATE_NAME_INPUT_ID,
    EVENT_TEMPLATE_TITLE_INPUT_ID,
    EventManagementManager,
    EventTemplateDraft,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';

/**
 * Prima parte del template (dati dell'evento Discord): salva i valori nella bozza e aggiorna il messaggio con i
 * pulsanti. L'immagine, se caricata, viene scaricata subito perché l'URL dell'allegato scade.
 */
@autoInjectable()
export class EventTemplateDetailsModalSubmitHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected eventManager?: EventManager,
        protected eventManagementManager?: EventManagementManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.ModalSubmit,
        });
    }

    public override parse(interaction: ModalSubmitInteraction) {
        return interaction.customId === EVENT_TEMPLATE_DETAILS_MODAL_ID ? this.some() : this.none();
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

        const values: Partial<EventTemplateDraft> = {
            name: interaction.fields.getTextInputValue(EVENT_TEMPLATE_NAME_INPUT_ID).trim(),
            discordEventTitle: interaction.fields.getTextInputValue(EVENT_TEMPLATE_TITLE_INPUT_ID).trim(),
            discordEventDescription: interaction.fields.getTextInputValue(EVENT_TEMPLATE_DESCRIPTION_INPUT_ID).trim(),
        };

        // Evento associato: la select compare solo in modifica
        const [eventValue] = interaction.fields.fields.has(EVENT_TEMPLATE_EVENT_INPUT_ID)
            ? interaction.fields.getStringSelectValues(EVENT_TEMPLATE_EVENT_INPUT_ID)
            : [];
        const notices: string[] = [];
        if (eventValue && Number(eventValue) !== draft.eventId) {
            try {
                const event = await this.eventManager!.getById(Number(eventValue));
                values.eventId = event.id;
                values.eventName = event.name;
            } catch (error) {
                console.error(`[EventTemplateDetailsModalSubmitHandler] Errore durante il caricamento dell'evento ${eventValue}:`, error);
                notices.push('❌ Non è stato possibile cambiare l\'evento associato: potrebbe essere stato cancellato.');
            }
        }

        // Testi ed evento vengono salvati anche se l'immagine non è valida, così non vanno reinseriti
        const image = interaction.fields.getUploadedFiles(EVENT_TEMPLATE_IMAGE_INPUT_ID, false)?.first();
        if (image) {
            const imageError = this.validateImage(image);
            if (imageError) {
                notices.push(this.eventManagementManager!.validationError(EVENT_TEMPLATE_FIELD_LABELS.discordEventImage, imageError));
            } else {
                try {
                    values.discordEventImage = await this.downloadAsDataUri(image);
                } catch (error) {
                    console.error('[EventTemplateDetailsModalSubmitHandler] Errore durante il download dell\'immagine:', error);
                    notices.push('❌ Non è stato possibile leggere l\'immagine caricata, riprova più tardi.');
                }
            }
        }

        const updated = this.eventManagementManager!.updateEventTemplateDraft(interaction.user.id, values) ?? draft;
        const notice = notices.length > 0 ? notices.join('\n') : '✅ Dati dell\'evento Discord salvati.';
        await interaction.editReply(this.eventManagementManager!.buildEventTemplateDraftMessage(updated, notice));
    }

    /** Ritorna il motivo per cui l'immagine non è accettabile, o `null` se è valida. */
    protected validateImage(image: Attachment): string | null {
        const contentType = image.contentType?.split(';')[0].trim();
        if (!contentType || !(EVENT_IMAGE_TYPES as readonly string[]).includes(contentType)) {
            return 'deve essere un file PNG, JPEG, GIF o WEBP';
        }
        if (image.size > EVENT_TEMPLATE_LIMITS.imageBytes) {
            return 'non può superare i 4 MB';
        }
        return null;
    }

    /** Scarica l'allegato e lo codifica come data URI, l'unico formato che sopravvive alla scadenza dell'URL. */
    protected async downloadAsDataUri(image: Attachment): Promise<string> {
        const response = await axios.get<ArrayBuffer>(image.url, { responseType: 'arraybuffer' });
        const contentType = image.contentType!.split(';')[0].trim();
        return `data:${contentType};base64,${Buffer.from(response.data).toString('base64')}`;
    }
}
