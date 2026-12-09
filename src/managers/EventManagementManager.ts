import "reflect-metadata";
import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    Interaction,
    InteractionEditReplyOptions,
    PermissionFlagsBits,
    Role,
} from 'discord.js';
import { singleton } from 'tsyringe';
import { KodamaApiError } from './ApiManager';
import { Event } from './EventManager';
import { EventTemplate } from './EventTemplateManager';

/** Custom ID dei pulsanti pubblicati nel canale eventsManagement (vedi setup/messages.json). */
export const EVENT_PLAN_BUTTON_ID = 'event-plan-button';
export const EVENT_PLAN_DELETE_BUTTON_ID = 'event-plan-delete-button';
export const EVENT_CREATE_BUTTON_ID = 'event-create-button';
export const EVENT_TEMPLATE_CREATE_BUTTON_ID = 'event-template-create-button';
export const EVENT_EDIT_BUTTON_ID = 'event-edit-button';
export const EVENT_DELETE_BUTTON_ID = 'event-delete-button';
export const EVENT_TEMPLATE_EDIT_BUTTON_ID = 'event-template-edit-button';
export const EVENT_TEMPLATE_DELETE_BUTTON_ID = 'event-template-delete-button';

/**
 * Modali di selezione dell'evento o del template da modificare o cancellare. Una modale non può aprirne un'altra:
 * dopo la selezione della modifica il bot risponde con un pulsante "continua", che apre la modale precompilata.
 */
export const EVENT_EDIT_SELECT_MODAL_ID = 'event-edit-select-modal';
export const EVENT_DELETE_SELECT_MODAL_ID = 'event-delete-select-modal';
export const EVENT_SELECT_INPUT_ID = 'event-select';
export const EVENT_TEMPLATE_EDIT_SELECT_MODAL_ID = 'event-template-edit-select-modal';
export const EVENT_TEMPLATE_DELETE_SELECT_MODAL_ID = 'event-template-delete-select-modal';
export const EVENT_TEMPLATE_SELECT_INPUT_ID = 'event-template-select';
export const EVENT_PLAN_DELETE_SELECT_MODAL_ID = 'event-plan-delete-select-modal';
export const EVENT_EDITION_SELECT_INPUT_ID = 'event-edition-select';

/**
 * "Crea Evento" e "Modifica Evento" (dopo la scelta dell'evento): il bot risponde con due pulsanti, uno che apre la
 * modale dei dati e uno che salva. I valori inseriti restano in una bozza in memoria fino al salvataggio.
 */
export const EVENT_DETAILS_BUTTON_ID = 'event-details-button';
export const EVENT_DETAILS_MODAL_ID = 'event-details-modal';
export const EVENT_SAVE_BUTTON_ID = 'event-save-button';
export const EVENT_NAME_INPUT_ID = 'event-name';
export const EVENT_SECTION_INPUT_ID = 'event-section';
export const EVENT_INTEREST_INPUT_ID = 'event-interest';

/**
 * "Crea Template Evento" e "Modifica Template Evento": una prima modale sceglie l'evento (o il template da modificare),
 * poi il bot risponde con i pulsanti delle varie parti — dati dell'evento Discord, immagine, partecipazione, notizia e
 * thread — e quello di salvataggio, da usare in qualsiasi ordine. I valori inseriti restano in una bozza in memoria
 * fino al salvataggio.
 */
export const EVENT_TEMPLATE_CREATE_SELECT_MODAL_ID = 'event-template-create-select-modal';
export const EVENT_TEMPLATE_DETAILS_BUTTON_ID = 'event-template-details-button';
export const EVENT_TEMPLATE_DETAILS_MODAL_ID = 'event-template-details-modal';
export const EVENT_TEMPLATE_IMAGE_BUTTON_ID = 'event-template-image-button';
export const EVENT_TEMPLATE_IMAGE_MODAL_ID = 'event-template-image-modal';
export const EVENT_TEMPLATE_PARTICIPATION_BUTTON_ID = 'event-template-participation-button';
export const EVENT_TEMPLATE_PARTICIPATION_MODAL_ID = 'event-template-participation-modal';
export const EVENT_TEMPLATE_NEWS_BUTTON_ID = 'event-template-news-button';
export const EVENT_TEMPLATE_NEWS_MODAL_ID = 'event-template-news-modal';
export const EVENT_TEMPLATE_SAVE_BUTTON_ID = 'event-template-save-button';
export const EVENT_TEMPLATE_EVENT_INPUT_ID = 'event-template-event';
export const EVENT_TEMPLATE_NAME_INPUT_ID = 'event-template-name';
export const EVENT_TEMPLATE_TITLE_INPUT_ID = 'event-template-title';
export const EVENT_TEMPLATE_DESCRIPTION_INPUT_ID = 'event-template-description';
export const EVENT_TEMPLATE_IMAGE_INPUT_ID = 'event-template-image';
export const EVENT_TEMPLATE_MAX_PARTICIPANTS_INPUT_ID = 'event-template-max-participants';
export const EVENT_TEMPLATE_IS_OPEN_INPUT_ID = 'event-template-is-open';
export const EVENT_TEMPLATE_NEWS_CHANNEL_INPUT_ID = 'event-template-news-channel';
export const EVENT_TEMPLATE_NEWS_CONTENT_INPUT_ID = 'event-template-news-content';
export const EVENT_TEMPLATE_THREAD_POST_INPUT_ID = 'event-template-thread-post';

/** Modale "Pianifica Evento". */
export const EVENT_PLAN_MODAL_ID = 'event-plan-modal';
export const EVENT_PLAN_TEMPLATE_INPUT_ID = 'event-plan-template';
export const EVENT_PLAN_DATE_INPUT_ID = 'event-plan-date';

/** Numero massimo di opzioni di una select di Discord. */
export const SELECT_MAX_OPTIONS = 25;

/** Lunghezze massime imposte da Discord. */
export const DISCORD_LIMITS = {
    eventDescription: 1000,
    message: 2000,
    threadName: 100,
    selectLabel: 100,
} as const;

/** Testo del link al thread delle iscrizioni, per gli eventi chiusi (notizia ed evento Discord). */
export const EVENT_SIGNUP_LINK_LABEL = 'VUOI ISCRIVERTI ALL\'EVENTO? CLICCA QUI!';

/** Formati di immagine accettati da Discord come copertina di un evento. */
export const EVENT_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;

export const NO_PERMISSION_MESSAGE = '❌ Non hai i permessi necessari per eseguire questa operazione.';

/**
 * Bozza di un template in creazione o modifica: i campi si riempiono man mano che vengono inviate le modali e sono
 * mandati alle API solo al salvataggio. In modifica parte dai valori attuali del template.
 */
export interface EventTemplateDraft {
    /** Template in modifica; assente in creazione. */
    existing?: EventTemplate;
    eventId: number;
    eventName: string;
    name?: string;
    discordEventTitle?: string;
    discordEventDescription?: string;
    /**
     * Immagine già scaricata, come data URI: l'URL dell'allegato Discord scade. In modifica è assente finché
     * l'immagine attuale non viene sostituita.
     */
    discordEventImage?: string;
    discordNewsChannel?: string;
    discordNewsContent?: string;
    discordThreadPost?: string | null;
    maxParticipants?: number;
    isOpen?: boolean;
}

/**
 * Bozza di un evento in creazione o modifica: i campi si riempiono con la modale dei dati e sono mandati alle API solo
 * al salvataggio. In modifica parte dai valori attuali dell'evento.
 */
export interface EventDraft {
    /** Evento in modifica; assente in creazione. */
    existing?: Event;
    name?: string;
    sectionId?: number;
    /** ID del ruolo Discord di interesse, già verificato. */
    interest?: string;
}

/** Inattività dopo cui una bozza (evento o template) viene scartata: il tempo riparte a ogni modale inviata. */
export const DRAFT_TTL_MS = 15 * 60 * 1000;

export const EVENT_DRAFT_EXPIRED_MESSAGE =
    '❌ I dati inseriti non sono più disponibili (sono passati più di 15 minuti dall\'ultima modifica o il bot è stato '
    + 'riavviato). Ricomincia premendo di nuovo "Crea Evento" o "Modifica Evento".';

/** Etichette dei campi dell'evento, usate nei messaggi di validazione e nell'elenco dei campi mancanti. */
export const EVENT_FIELD_LABELS: Record<string, string> = {
    name: 'Nome',
    sectionId: 'Sezione',
    interest: 'Interesse',
};

export const EVENT_TEMPLATE_DRAFT_EXPIRED_MESSAGE =
    '❌ I dati inseriti non sono più disponibili (sono passati più di 15 minuti dall\'ultima modifica o il bot è stato '
    + 'riavviato). Ricomincia premendo di nuovo "Crea Template Evento" o "Modifica Template Evento".';

/** Etichette dei campi del template, usate nei messaggi di validazione e nell'elenco dei campi mancanti. */
export const EVENT_TEMPLATE_FIELD_LABELS: Record<string, string> = {
    eventId: 'Evento',
    name: 'Nome Template',
    discordEventTitle: 'Titolo dell\'Evento Discord',
    discordEventDescription: 'Descrizione dell\'Evento Discord',
    discordEventImage: 'Immagine dell\'Evento Discord',
    discordNewsChannel: 'Canale Notizie Discord',
    discordNewsContent: 'Messaggio per Canale Notizie Discord',
    discordThreadPost: 'Messaggio per Thread nel Canale Notizie',
    maxParticipants: 'Numero di partecipanti',
    isOpen: 'Evento aperto',
};

/** Tipo di bozza: ogni utente può averne al massimo una per tipo. */
type DraftKind = 'event' | 'template';

/**
 * Supporto al pannello di gestione degli eventi: custom ID, permessi, messaggi d'errore e bozze di eventi e template.
 * È un singleton perché conserva in memoria le bozze fra una modale e l'altra.
 */
@singleton()
export class EventManagementManager {

    protected readonly drafts = new Map<string, { draft: object; timeout: NodeJS.Timeout }>();

    /** Opzioni di una select di eventi: nome dell'evento, con la sezione come descrizione. */
    public eventOptions(events: Event[], selectedId?: number) {
        return events.slice(0, SELECT_MAX_OPTIONS).map(({ id, name, sectionName }) => ({
            value: String(id),
            label: this.truncate(name, DISCORD_LIMITS.selectLabel),
            description: this.truncate(sectionName, DISCORD_LIMITS.selectLabel),
            default: id === selectedId,
        }));
    }

    /** Opzioni di una select di template: nome del template, con il nome dell'evento come descrizione. */
    public eventTemplateOptions(templates: EventTemplate[]) {
        return templates.slice(0, SELECT_MAX_OPTIONS).map(({ id, name, eventName }) => ({
            value: String(id),
            label: this.truncate(name, DISCORD_LIMITS.selectLabel),
            description: this.truncate(eventName, DISCORD_LIMITS.selectLabel),
        }));
    }

    /** Solo chi ha i permessi di amministrazione può gestire gli eventi. */
    public isAdministrator(interaction: Interaction): boolean {
        return interaction.inCachedGuild() && interaction.memberPermissions.has(PermissionFlagsBits.Administrator);
    }

    /** Tronca il testo alla lunghezza indicata, chiudendolo con un'ellissi. */
    public truncate(text: string, maxLength: number): string {
        return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
    }

    /**
     * Messaggio per l'utente a partire da un errore delle API: le violazioni di validazione sono elencate per campo,
     * usando le etichette del form al posto dei nomi tecnici.
     */
    public formatApiError(error: unknown, labels: Record<string, string>, fallback: string): string {
        if (!(error instanceof KodamaApiError) || error.status === undefined || error.status >= 500) {
            return fallback;
        }

        if (error.violations.length > 0) {
            const lines = error.violations.map(({ field, message }) => `- **${labels[field] ?? field}**: ${message}`);
            return this.truncate(['❌ I dati inseriti non sono validi:', ...lines].join('\n'), DISCORD_LIMITS.message);
        }

        return this.truncate(`❌ ${error.message}`, DISCORD_LIMITS.message);
    }

    /** Messaggio di errore per una validazione eseguita direttamente dal bot. */
    public validationError(label: string, message: string): string {
        return `❌ I dati inseriti non sono validi:\n- **${label}**: ${message}`;
    }

    /**
     * Sostituisce nel testo le variabili `{{nome}}` con i valori indicati; gli spazi dentro le graffe sono ignorati e
     * le variabili sconosciute restano come sono.
     */
    public replaceTemplateVariables(text: string, values: Record<string, string>): string {
        return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) => values[name] ?? match);
    }

    /**
     * Descrizione dell'evento Discord: una riga di riepilogo, seguita dalla descrizione del template, es.
     * `**🎨 Arte | 👥 Max 12 persone | ✅ Partecipazione libera**`.
     */
    public buildDiscordEventDescription(template: EventTemplate, role: Role): string {
        const roleLabel = [role.unicodeEmoji, role.name].filter(Boolean).join(' ');
        const participants = template.maxParticipants === 0 ? 'Nessun limite' : `Max ${template.maxParticipants} persone`;
        const access = template.isOpen ? '✅ Partecipazione libera' : '🔒 Iscrizione richiesta';

        return this.truncate(`**${roleLabel} | 👥 ${participants} | ${access}**\n${template.discordEventDescription}`, DISCORD_LIMITS.eventDescription);
    }

    public saveEventDraft(userId: string, draft: EventDraft): void {
        this.saveDraft('event', userId, draft);
    }

    public getEventDraft(userId: string): EventDraft | null {
        return this.getDraft<EventDraft>('event', userId);
    }

    public deleteEventDraft(userId: string): void {
        this.deleteDraft('event', userId);
    }

    /** Unisce i valori alla bozza dell'evento; ritorna la bozza aggiornata, o `null` se è scaduta. */
    public updateEventDraft(userId: string, values: Partial<EventDraft>): EventDraft | null {
        return this.updateDraft('event', userId, values);
    }

    public saveEventTemplateDraft(userId: string, draft: EventTemplateDraft): void {
        this.saveDraft('template', userId, draft);
    }

    public getEventTemplateDraft(userId: string): EventTemplateDraft | null {
        return this.getDraft<EventTemplateDraft>('template', userId);
    }

    public deleteEventTemplateDraft(userId: string): void {
        this.deleteDraft('template', userId);
    }

    /** Unisce i valori alla bozza del template; ritorna la bozza aggiornata, o `null` se è scaduta. */
    public updateEventTemplateDraft(userId: string, values: Partial<EventTemplateDraft>): EventTemplateDraft | null {
        return this.updateDraft('template', userId, values);
    }

    /** Campi obbligatori ancora vuoti nella bozza dell'evento, come etichette da mostrare all'utente. */
    public getMissingEventFields(draft: EventDraft): string[] {
        const required: (keyof EventDraft)[] = ['name', 'sectionId', 'interest'];
        return required
            .filter((field) => draft[field] === undefined || draft[field] === '')
            .map((field) => EVENT_FIELD_LABELS[field]);
    }

    /**
     * Messaggio di riepilogo della bozza dell'evento, con i pulsanti per compilare i dati e salvare. `notice` è l'esito
     * dell'ultima operazione; con `loading` il salvataggio è in corso e i pulsanti sono disattivati.
     */
    public buildEventDraftMessage(
        draft: EventDraft,
        notice?: string,
        { loading = false }: { loading?: boolean } = {},
    ): InteractionEditReplyOptions {
        const action = draft.existing ? `Modifica dell'evento **${draft.existing.name}**` : 'Nuovo evento';
        const complete = this.getMissingEventFields(draft).length === 0;

        return this.buildDraftMessage({
            notice,
            loading,
            lines: [
                `📝 ${action}`,
                `${complete ? '✅' : '⬜'} Dati dell'evento: nome, sezione e interesse`,
            ],
            help: 'Compila i dati con il pulsante, poi premi **Salva**.',
            buttons: [
                new ButtonBuilder()
                    .setCustomId(EVENT_DETAILS_BUTTON_ID)
                    .setStyle(ButtonStyle.Primary)
                    .setLabel('Dati evento'),
            ],
            saveButtonId: EVENT_SAVE_BUTTON_ID,
        });
    }

    /** Campi obbligatori ancora vuoti nella bozza, come etichette da mostrare all'utente. */
    public getMissingEventTemplateFields(draft: EventTemplateDraft): string[] {
        const required: (keyof EventTemplateDraft)[] = [
            'name',
            'discordEventTitle',
            'discordEventDescription',
            'discordEventImage',
            'discordNewsChannel',
            'discordNewsContent',
            'maxParticipants',
            'isOpen',
        ];
        return required
            // `0` e `false` sono valori validi: manca solo ciò che non è mai stato compilato
            .filter((field) => draft[field] === undefined || draft[field] === null || draft[field] === '')
            // In modifica, senza una nuova immagine resta quella attuale
            .filter((field) => !(field === 'discordEventImage' && draft.existing))
            .map((field) => EVENT_TEMPLATE_FIELD_LABELS[field]);
    }

    /**
     * Messaggio di riepilogo della bozza, con i pulsanti per compilare le varie parti e salvare. `notice` è l'esito
     * dell'ultima operazione (conferma o errore), mostrato in cima.
     *
     * Con `loading` il messaggio indica che il salvataggio è in corso e i pulsanti sono disattivati, così non si
     * possono inviare altri dati né premere di nuovo "Salva" in attesa della risposta delle API.
     */
    public buildEventTemplateDraftMessage(
        draft: EventTemplateDraft,
        notice?: string,
        { loading = false }: { loading?: boolean } = {},
    ): InteractionEditReplyOptions {
        const details = Boolean(draft.name && draft.discordEventTitle && draft.discordEventDescription);
        const image = Boolean(draft.discordEventImage || draft.existing);
        const participation = draft.maxParticipants !== undefined && draft.isOpen !== undefined;
        const news = Boolean(draft.discordNewsChannel && draft.discordNewsContent);
        const status = (done: boolean) => done ? '✅' : '⬜';
        const action = draft.existing ? `Modifica del template **${draft.existing.name}**` : 'Nuovo template';

        return this.buildDraftMessage({
            notice,
            loading,
            lines: [
                `📝 ${action} per l'evento **${draft.eventName}**`,
                `${status(details)} Evento Discord: nome, titolo e descrizione`,
                `${status(image)} Immagine dell'evento Discord${draft.existing && !draft.discordEventImage ? ' (attuale)' : ''}`,
                `${status(participation)} Partecipazione: numero di partecipanti e accesso`,
                `${status(news)} Notizia e thread`,
            ],
            help: 'Compila le varie parti con i pulsanti, poi premi **Salva**.',
            buttons: [
                new ButtonBuilder()
                    .setCustomId(EVENT_TEMPLATE_DETAILS_BUTTON_ID)
                    .setStyle(ButtonStyle.Primary)
                    .setLabel('1. Evento Discord'),
                new ButtonBuilder()
                    .setCustomId(EVENT_TEMPLATE_IMAGE_BUTTON_ID)
                    .setStyle(ButtonStyle.Primary)
                    .setLabel(draft.existing ? '2. Cambia immagine' : '2. Immagine'),
                new ButtonBuilder()
                    .setCustomId(EVENT_TEMPLATE_PARTICIPATION_BUTTON_ID)
                    .setStyle(ButtonStyle.Primary)
                    .setLabel('3. Partecipazione'),
                new ButtonBuilder()
                    .setCustomId(EVENT_TEMPLATE_NEWS_BUTTON_ID)
                    .setStyle(ButtonStyle.Primary)
                    .setLabel('4. Notizia e thread'),
            ],
            saveButtonId: EVENT_TEMPLATE_SAVE_BUTTON_ID,
        });
    }

    /**
     * Messaggio comune alle bozze: esito dell'ultima operazione, righe di stato, istruzioni (o stato di caricamento) e
     * i pulsanti delle modali seguiti da "Salva". Durante il caricamento tutti i pulsanti sono disattivati, così non si
     * possono inviare altri dati né premere di nuovo "Salva" in attesa della risposta delle API.
     */
    protected buildDraftMessage(options: {
        notice?: string;
        loading: boolean;
        lines: string[];
        help: string;
        buttons: ButtonBuilder[];
        saveButtonId: string;
    }): InteractionEditReplyOptions {
        const { notice, loading, lines, help, buttons, saveButtonId } = options;

        const content = [
            ...(notice ? [notice, ''] : []),
            ...lines,
            '',
            loading
                ? '⏳ **Salvataggio in corso…** Verifica dei dati e invio alle API, attendi qualche secondo.'
                : `${help} I dati restano disponibili per 15 minuti dall'ultima modifica.`,
        ].join('\n');

        const save = new ButtonBuilder()
            .setCustomId(saveButtonId)
            .setStyle(ButtonStyle.Success)
            .setLabel(loading ? 'Salvataggio…' : 'Salva')
            .setEmoji(loading ? '⏳' : '💾');

        const row = new ActionRowBuilder<ButtonBuilder>()
            .addComponents([...buttons, save].map((button) => button.setDisabled(loading)));

        return { content: this.truncate(content, DISCORD_LIMITS.message), components: [row] };
    }

    /** Salva la bozza, sostituendo un'eventuale bozza precedente dello stesso tipo e facendo ripartire la scadenza. */
    protected saveDraft(kind: DraftKind, userId: string, draft: object): void {
        this.deleteDraft(kind, userId);
        const key = `${kind}:${userId}`;
        const timeout = setTimeout(() => this.drafts.delete(key), DRAFT_TTL_MS);
        this.drafts.set(key, { draft, timeout });
    }

    protected getDraft<T extends object>(kind: DraftKind, userId: string): T | null {
        return (this.drafts.get(`${kind}:${userId}`)?.draft as T | undefined) ?? null;
    }

    protected deleteDraft(kind: DraftKind, userId: string): void {
        const key = `${kind}:${userId}`;
        const entry = this.drafts.get(key);
        if (!entry) return;

        clearTimeout(entry.timeout);
        this.drafts.delete(key);
    }

    protected updateDraft<T extends object>(kind: DraftKind, userId: string, values: Partial<T>): T | null {
        const draft = this.getDraft<T>(kind, userId);
        if (!draft) return null;

        const updated = { ...draft, ...values };
        this.saveDraft(kind, userId, updated);
        return updated;
    }
}
