import "reflect-metadata";
import {
    FileUploadBuilder,
    LabelBuilder,
    ModalBuilder,
    StringSelectMenuBuilder,
    TextInputBuilder,
    TextInputStyle,
} from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { Event } from './EventManager';
import { EVENT_TEMPLATE_LIMITS } from './EventTemplateManager';
import { Section } from './SectionManager';
import {
    DISCORD_LIMITS,
    EVENT_DETAILS_MODAL_ID,
    EVENT_INTEREST_INPUT_ID,
    EVENT_NAME_INPUT_ID,
    EVENT_SECTION_INPUT_ID,
    EVENT_TEMPLATE_DESCRIPTION_INPUT_ID,
    EVENT_TEMPLATE_EVENT_INPUT_ID,
    EVENT_TEMPLATE_IMAGE_INPUT_ID,
    EVENT_TEMPLATE_IMAGE_MODAL_ID,
    EVENT_TEMPLATE_IS_OPEN_INPUT_ID,
    EVENT_TEMPLATE_MAX_PARTICIPANTS_INPUT_ID,
    EVENT_TEMPLATE_DETAILS_MODAL_ID,
    EVENT_TEMPLATE_NAME_INPUT_ID,
    EVENT_TEMPLATE_NEWS_CHANNEL_INPUT_ID,
    EVENT_TEMPLATE_NEWS_CONTENT_INPUT_ID,
    EVENT_TEMPLATE_NEWS_MODAL_ID,
    EVENT_TEMPLATE_PARTICIPATION_MODAL_ID,
    EVENT_TEMPLATE_THREAD_POST_INPUT_ID,
    EVENT_TEMPLATE_TITLE_INPUT_ID,
    EventDraft,
    EventManagementManager,
    EventTemplateDraft,
    SELECT_MAX_OPTIONS,
} from './EventManagementManager';

/** Opzioni passate a {@link buildSelectionModal}. */
export interface SelectionModalOptions {
    customId: string;
    title: string;
    selectId: string;
    label: string;
    description?: string;
    options: { value: string; label: string; description?: string }[];
}

/** Modali del pannello di gestione degli eventi. */
@autoInjectable()
export class EventModalManager {

    public constructor(
        protected eventManagementManager?: EventManagementManager,
    ) {}

    /** Modale con un'unica select, usata per scegliere l'evento o il template da modificare o cancellare. */
    public buildSelectionModal({ customId, title, selectId, label, description, options }: SelectionModalOptions): ModalBuilder {
        const select = new StringSelectMenuBuilder()
            .setCustomId(selectId)
            .setRequired(true)
            .addOptions(options);

        const labelBuilder = new LabelBuilder().setLabel(label).setStringSelectMenuComponent(select);
        if (description) labelBuilder.setDescription(description);

        return new ModalBuilder()
            .setCustomId(customId)
            .setTitle(title)
            .addLabelComponents(labelBuilder);
    }

    /**
     * Modale dei dati dell'evento, precompilata con i valori della bozza (in modifica, inizialmente quelli attuali
     * dell'evento).
     */
    public buildEventModal(sections: Section[], draft: EventDraft): ModalBuilder {
        const name = new TextInputBuilder()
            .setCustomId(EVENT_NAME_INPUT_ID)
            .setStyle(TextInputStyle.Short)
            .setMaxLength(100)
            .setRequired(true);
        if (draft.name) name.setValue(draft.name);

        const section = new StringSelectMenuBuilder()
            .setCustomId(EVENT_SECTION_INPUT_ID)
            .setRequired(true)
            .addOptions(sections.slice(0, SELECT_MAX_OPTIONS).map(({ id, name }) => ({
                value: String(id),
                label: this.eventManagementManager!.truncate(name, DISCORD_LIMITS.selectLabel),
                default: id === draft.sectionId,
            })));

        // In futuro diventerà una select dei ruoli
        const interest = new TextInputBuilder()
            .setCustomId(EVENT_INTEREST_INPUT_ID)
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('Es. 1321813930842001468')
            .setMaxLength(32)
            .setRequired(true);
        if (draft.interest) interest.setValue(draft.interest);

        return new ModalBuilder()
            .setCustomId(EVENT_DETAILS_MODAL_ID)
            .setTitle(draft.existing ? 'Modifica Evento' : 'Crea Evento')
            .addLabelComponents(
                new LabelBuilder().setLabel('Nome').setTextInputComponent(name),
                new LabelBuilder().setLabel('Sezione').setStringSelectMenuComponent(section),
                new LabelBuilder()
                    .setLabel('Interesse')
                    .setDescription('ID del ruolo Discord di riferimento')
                    .setTextInputComponent(interest),
            );
    }

    /**
     * Prima parte del template: nome, titolo e descrizione dell'evento Discord, precompilati con i valori della bozza.
     * In modifica si può cambiare anche l'evento associato, scegliendolo fra `events`. L'immagine ha una modale a sé,
     * vedi {@link buildEventTemplateImageModal}.
     */
    public buildEventTemplateModal(draft: EventTemplateDraft, events: Event[] = []): ModalBuilder {
        const name = new TextInputBuilder()
            .setCustomId(EVENT_TEMPLATE_NAME_INPUT_ID)
            .setStyle(TextInputStyle.Short)
            .setMaxLength(EVENT_TEMPLATE_LIMITS.name)
            .setRequired(true);
        if (draft.name) name.setValue(draft.name);

        const title = new TextInputBuilder()
            .setCustomId(EVENT_TEMPLATE_TITLE_INPUT_ID)
            .setStyle(TextInputStyle.Short)
            .setMaxLength(EVENT_TEMPLATE_LIMITS.title)
            .setRequired(true);
        if (draft.discordEventTitle) title.setValue(draft.discordEventTitle);

        const description = new TextInputBuilder()
            .setCustomId(EVENT_TEMPLATE_DESCRIPTION_INPUT_ID)
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(EVENT_TEMPLATE_LIMITS.description)
            .setRequired(true);
        if (draft.discordEventDescription) description.setValue(draft.discordEventDescription);

        const labels: LabelBuilder[] = [];
        if (draft.existing && events.length > 0) {
            const event = new StringSelectMenuBuilder()
                .setCustomId(EVENT_TEMPLATE_EVENT_INPUT_ID)
                .setRequired(true)
                .addOptions(this.eventManagementManager!.eventOptions(events, draft.eventId));
            labels.push(new LabelBuilder().setLabel('Evento').setStringSelectMenuComponent(event));
        }
        labels.push(
            new LabelBuilder()
                .setLabel('Nome Template')
                .setDescription('Con questo nome il template compare nella lista di "Pianifica Evento"')
                .setTextInputComponent(name),
            new LabelBuilder()
                .setLabel('Titolo dell\'Evento Discord')
                .setTextInputComponent(title),
            new LabelBuilder()
                .setLabel('Descrizione dell\'Evento Discord')
                .setDescription('Markdown; la riga di riepilogo (interesse, partecipanti, accesso) viene aggiunta in automatico')
                .setTextInputComponent(description),
        );

        return new ModalBuilder()
            .setCustomId(EVENT_TEMPLATE_DETAILS_MODAL_ID)
            .setTitle(draft.existing ? 'Modifica Template – Evento Discord' : 'Crea Template – Evento Discord')
            .addLabelComponents(...labels);
    }

    /**
     * Immagine dell'evento Discord. Un file caricato non può essere precompilato: la modale serve solo a caricarne uno
     * nuovo, che sostituisce quello della bozza (o, in modifica, quello attuale del template).
     */
    public buildEventTemplateImageModal(draft: EventTemplateDraft): ModalBuilder {
        const image = new FileUploadBuilder()
            .setCustomId(EVENT_TEMPLATE_IMAGE_INPUT_ID)
            .setMinValues(1)
            .setMaxValues(1)
            .setRequired(true);

        const replacing = Boolean(draft.discordEventImage || draft.existing);
        const action = draft.existing ? 'Modifica Template' : 'Crea Template';

        return new ModalBuilder()
            .setCustomId(EVENT_TEMPLATE_IMAGE_MODAL_ID)
            .setTitle(`${action} – Immagine`)
            .addLabelComponents(
                new LabelBuilder()
                    .setLabel('Immagine dell\'Evento Discord')
                    .setDescription(replacing
                        ? 'Sostituisce quella attuale. PNG, JPEG, GIF o WEBP, max 4 MB'
                        : 'PNG, JPEG, GIF o WEBP, max 4 MB')
                    .setFileUploadComponent(image),
            );
    }

    /** Partecipazione alle edizioni del template: numero massimo di persone e modalità di accesso. */
    public buildEventTemplateParticipationModal(draft: EventTemplateDraft): ModalBuilder {
        const maxParticipants = new TextInputBuilder()
            .setCustomId(EVENT_TEMPLATE_MAX_PARTICIPANTS_INPUT_ID)
            .setStyle(TextInputStyle.Short)
            .setValue(String(draft.maxParticipants ?? 0))
            .setMaxLength(4)
            .setRequired(true);

        const isOpenValue = draft.isOpen ?? true;
        const isOpen = new StringSelectMenuBuilder()
            .setCustomId(EVENT_TEMPLATE_IS_OPEN_INPUT_ID)
            .setRequired(true)
            .addOptions(
                { value: 'yes', label: 'Sì', description: 'Partecipazione libera', emoji: '✅', default: isOpenValue },
                { value: 'no', label: 'No', description: 'Iscrizione richiesta', emoji: '🔒', default: !isOpenValue },
            );

        return new ModalBuilder()
            .setCustomId(EVENT_TEMPLATE_PARTICIPATION_MODAL_ID)
            .setTitle(draft.existing ? 'Modifica Template – Partecipazione' : 'Crea Template – Partecipazione')
            .addLabelComponents(
                new LabelBuilder()
                    .setLabel('Numero di partecipanti')
                    .setDescription('Numero massimo di persone, 0 per nessun limite')
                    .setTextInputComponent(maxParticipants),
                new LabelBuilder()
                    .setLabel('Evento aperto')
                    .setDescription('"No" se l\'evento richiede delle iscrizioni')
                    .setStringSelectMenuComponent(isOpen),
            );
    }

    /** Seconda parte del template: canale, notizia e thread, precompilati con i valori della bozza. */
    public buildEventTemplateNewsModal(draft: EventTemplateDraft): ModalBuilder {
        // In futuro diventerà una select dei canali
        const channel = new TextInputBuilder()
            .setCustomId(EVENT_TEMPLATE_NEWS_CHANNEL_INPUT_ID)
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('Es. 1547270860338106460')
            .setMaxLength(32)
            .setRequired(true);
        if (draft.discordNewsChannel) channel.setValue(draft.discordNewsChannel);

        const content = new TextInputBuilder()
            .setCustomId(EVENT_TEMPLATE_NEWS_CONTENT_INPUT_ID)
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(EVENT_TEMPLATE_LIMITS.newsContent)
            .setRequired(true);
        if (draft.discordNewsContent) content.setValue(draft.discordNewsContent);

        const threadPost = new TextInputBuilder()
            .setCustomId(EVENT_TEMPLATE_THREAD_POST_INPUT_ID)
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(EVENT_TEMPLATE_LIMITS.threadPost)
            .setRequired(false);
        if (draft.discordThreadPost) threadPost.setValue(draft.discordThreadPost);

        return new ModalBuilder()
            .setCustomId(EVENT_TEMPLATE_NEWS_MODAL_ID)
            .setTitle(draft.existing ? 'Modifica Template – Notizia e thread' : 'Crea Template – Notizia e thread')
            .addLabelComponents(
                new LabelBuilder()
                    .setLabel('Canale Notizie Discord')
                    .setDescription('ID del canale in cui pubblicare la notizia')
                    .setTextInputComponent(channel),
                new LabelBuilder()
                    .setLabel('Messaggio per Canale Notizie Discord')
                    .setDescription('Markdown, esce una settimana prima. Variabili: {{data}}, {{ora}}, {{partecipanti}}')
                    .setTextInputComponent(content),
                new LabelBuilder()
                    .setLabel('Messaggio per Thread nel Canale Notizie')
                    .setDescription('Opzionale, se vuoto invita a commentare. Variabili: {{data}}, {{ora}}, {{partecipanti}}')
                    .setTextInputComponent(threadPost),
            );
    }
}
