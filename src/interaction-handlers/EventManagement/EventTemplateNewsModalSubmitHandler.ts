import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ChannelType, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import {
    EVENT_TEMPLATE_DRAFT_EXPIRED_MESSAGE,
    EVENT_TEMPLATE_FIELD_LABELS,
    EVENT_TEMPLATE_NEWS_CHANNEL_INPUT_ID,
    EVENT_TEMPLATE_NEWS_CONTENT_INPUT_ID,
    EVENT_TEMPLATE_NEWS_MODAL_ID,
    EVENT_TEMPLATE_THREAD_POST_INPUT_ID,
    EventManagementManager,
    EventTemplateDraft,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';

/**
 * Seconda parte del template (notizia e thread): salva i valori nella bozza e aggiorna il messaggio con i pulsanti.
 * Il canale viene verificato subito, perché deve poter ospitare la notizia e il relativo thread.
 */
@autoInjectable()
export class EventTemplateNewsModalSubmitHandler extends InteractionHandler {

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
        return interaction.customId === EVENT_TEMPLATE_NEWS_MODAL_ID ? this.some() : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction) || !interaction.inCachedGuild() || !interaction.isFromMessage()) {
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

        const newsChannelId = interaction.fields.getTextInputValue(EVENT_TEMPLATE_NEWS_CHANNEL_INPUT_ID).trim();
        const values: Partial<EventTemplateDraft> = {
            discordNewsContent: interaction.fields.getTextInputValue(EVENT_TEMPLATE_NEWS_CONTENT_INPUT_ID).trim(),
            discordThreadPost: interaction.fields.getTextInputValue(EVENT_TEMPLATE_THREAD_POST_INPUT_ID).trim() || null,
        };

        // I messaggi vengono salvati anche se il canale non è valido, così non vanno reinseriti
        const channel = /^\d+$/.test(newsChannelId)
            ? await interaction.guild.channels.fetch(newsChannelId).catch(() => null)
            : null;
        let notice = '✅ Notizia e thread salvati.';
        if (channel?.type === ChannelType.GuildText || channel?.type === ChannelType.GuildAnnouncement) {
            values.discordNewsChannel = newsChannelId;
        } else {
            notice = this.eventManagementManager!.validationError(
                EVENT_TEMPLATE_FIELD_LABELS.discordNewsChannel,
                `nessun canale testuale o di annunci trovato con ID "${newsChannelId}".`,
            );
        }

        const updated = this.eventManagementManager!.updateEventTemplateDraft(interaction.user.id, values) ?? draft;
        await interaction.editReply(this.eventManagementManager!.buildEventTemplateDraftMessage(updated, notice));
    }
}
