import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { Attachment, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import axios from 'axios';
import { autoInjectable } from 'tsyringe';
import { EVENT_TEMPLATE_LIMITS } from '../../managers/EventTemplateManager';
import {
    EVENT_IMAGE_TYPES,
    EVENT_TEMPLATE_DRAFT_EXPIRED_MESSAGE,
    EVENT_TEMPLATE_FIELD_LABELS,
    EVENT_TEMPLATE_IMAGE_INPUT_ID,
    EVENT_TEMPLATE_IMAGE_MODAL_ID,
    EventManagementManager,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';

/**
 * Immagine dell'evento Discord della bozza di un template: viene verificata e scaricata subito, perché l'URL
 * dell'allegato scade, poi il messaggio con i pulsanti viene aggiornato. Se non è valida resta quella precedente.
 */
@autoInjectable()
export class EventTemplateImageModalSubmitHandler extends InteractionHandler {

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
        return interaction.customId === EVENT_TEMPLATE_IMAGE_MODAL_ID ? this.some() : this.none();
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

        const image = interaction.fields.getUploadedFiles(EVENT_TEMPLATE_IMAGE_INPUT_ID, true).first();
        let notice: string;
        let updated = draft;

        const imageError = image ? this.validateImage(image) : 'nessun file caricato';
        if (imageError) {
            notice = this.eventManagementManager!.validationError(EVENT_TEMPLATE_FIELD_LABELS.discordEventImage, imageError);
        } else {
            try {
                const discordEventImage = await this.downloadAsDataUri(image!);
                updated = this.eventManagementManager!.updateEventTemplateDraft(interaction.user.id, { discordEventImage }) ?? draft;
                notice = '✅ Immagine dell\'evento Discord salvata.';
            } catch (error) {
                console.error('[EventTemplateImageModalSubmitHandler] Errore durante il download dell\'immagine:', error);
                notice = '❌ Non è stato possibile leggere l\'immagine caricata, riprova più tardi.';
            }
        }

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
