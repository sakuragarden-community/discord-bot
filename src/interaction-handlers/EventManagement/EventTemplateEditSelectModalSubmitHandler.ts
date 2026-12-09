import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { EventTemplate, EventTemplateManager } from '../../managers/EventTemplateManager';
import {
    EVENT_TEMPLATE_EDIT_SELECT_MODAL_ID,
    EVENT_TEMPLATE_SELECT_INPUT_ID,
    EventManagementManager,
    EventTemplateDraft,
    NO_PERMISSION_MESSAGE,
} from '../../managers/EventManagementManager';

/**
 * Template scelto in "Modifica Template Evento": apre una bozza con i valori attuali del template e risponde con i
 * pulsanti per modificarlo e salvarlo.
 */
@autoInjectable()
export class EventTemplateEditSelectModalSubmitHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected eventTemplateManager?: EventTemplateManager,
        protected eventManagementManager?: EventManagementManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.ModalSubmit,
        });
    }

    public override parse(interaction: ModalSubmitInteraction) {
        return interaction.customId === EVENT_TEMPLATE_EDIT_SELECT_MODAL_ID ? this.some() : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction) {
        if (!this.eventManagementManager!.isAdministrator(interaction)) {
            await interaction.reply({ content: NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const [templateValue] = interaction.fields.getStringSelectValues(EVENT_TEMPLATE_SELECT_INPUT_ID);

        let template: EventTemplate;
        try {
            template = await this.eventTemplateManager!.getById(Number(templateValue));
        } catch (error) {
            console.error(`[EventTemplateEditSelectModalSubmitHandler] Errore durante il caricamento del template ${templateValue}:`, error);
            await interaction.editReply('❌ Non è stato possibile caricare il template: potrebbe essere stato cancellato.');
            return;
        }

        // L'immagine non viene scaricata: senza una nuova, al salvataggio si conserva quella attuale
        const draft: EventTemplateDraft = {
            existing: template,
            eventId: template.eventId,
            eventName: template.eventName,
            name: template.name,
            discordEventTitle: template.discordEventTitle,
            discordEventDescription: template.discordEventDescription,
            discordNewsChannel: template.discordNewsChannel,
            discordNewsContent: template.discordNewsContent,
            discordThreadPost: template.discordThreadPost,
            maxParticipants: template.maxParticipants,
            isOpen: template.isOpen,
        };
        this.eventManagementManager!.saveEventTemplateDraft(interaction.user.id, draft);

        await interaction.editReply(this.eventManagementManager!.buildEventTemplateDraftMessage(draft));
    }
}
