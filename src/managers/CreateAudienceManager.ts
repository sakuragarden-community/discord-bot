import "reflect-metadata";
import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    Guild,
    GuildMember,
    InteractionUpdateOptions,
    LabelBuilder,
    ModalBuilder,
    ModalSubmitInteraction,
    StringSelectMenuBuilder,
    TextDisplayBuilder,
    TextInputBuilder,
    TextInputStyle,
    UserSelectMenuBuilder,
} from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { MemberVoiceChannelAudience } from './MemberVoiceChannelAudienceManager';

/** Custom ID dei pulsanti pubblicati nel canale createVoice (vedi setup/messages.json). */
export const AUDIENCE_CREATE_BUTTON_ID = 'audience-create-button';
export const AUDIENCE_EDIT_BUTTON_ID = 'audience-edit-button';
export const AUDIENCE_DELETE_BUTTON_ID = 'audience-delete-button';

export const AUDIENCE_CREATE_MODAL_ID = 'audience-create-modal';
/** Prefisso del custom ID della modale di modifica, seguito dall'ID del pubblico sulle API. */
export const AUDIENCE_EDIT_MODAL_PREFIX = 'audience-edit-modal:';
export const AUDIENCE_LABEL_INPUT_ID = 'audience-label';
export const AUDIENCE_USERS_INPUT_ID = 'audience-users';

/** Prefisso della select dei pubblici nella risposta di "Modifica/Elimina Pubblico", seguito dall'azione. */
export const AUDIENCE_SELECT_PREFIX = 'audience-select:';
/** Prefisso del pulsante di conferma, seguito da azione e ID del pubblico: `audience-confirm:<azione>:<id>`. */
export const AUDIENCE_CONFIRM_PREFIX = 'audience-confirm:';
export const AUDIENCE_CANCEL_BUTTON_ID = 'audience-cancel';

/** Massimo di membri di un pubblico, pari alle scelte di una select Discord. */
export const AUDIENCE_MAX_MEMBERS = 25;
/** Massimo di opzioni di una select Discord. */
export const SELECT_MAX_OPTIONS = 25;
/** Lunghezza massima della label e della descrizione di un'opzione di una select Discord. */
const SELECT_LABEL_MAX_LENGTH = 100;
/** Lunghezza massima del nome di un pubblico, pari alla label di un'opzione Discord. */
export const AUDIENCE_LABEL_MAX_LENGTH = SELECT_LABEL_MAX_LENGTH;

/** Operazione su un pubblico esistente, scelta dal pulsante premuto. */
export type AudienceAction = 'edit' | 'delete';

/** Testi della risposta di "Modifica Pubblico" e "Elimina Pubblico". */
const ACTION_TEXTS: Record<AudienceAction, { prompt: string; confirm: string; style: ButtonStyle }> = {
    edit: {
        prompt: '✏️ Seleziona il pubblico da modificare, poi premi **Conferma** per scegliere i membri.',
        confirm: '✏️ Conferma',
        style: ButtonStyle.Primary,
    },
    delete: {
        prompt: '🗑️ Seleziona il pubblico da eliminare, poi premi **Conferma**.',
        confirm: '🗑️ Conferma',
        style: ButtonStyle.Danger,
    },
};

/** Valori inseriti nella modale di creazione o modifica di un pubblico. */
export interface AudienceModalValues {
    label: string;
    usernames: string[];
}

/** Membri del server risolti dagli username di un pubblico. */
export interface ResolvedAudience {
    members: GuildMember[];
    /** Username che non corrispondono a nessun membro del server, es. chi è uscito o ha cambiato username. */
    missing: string[];
}

/**
 * Esperienza utente di "Crea Pubblico": modali e risposte con cui i membri gestiscono i propri pubblici, e risoluzione
 * degli username salvati sulle API nei membri del server.
 */
@autoInjectable()
export class CreateAudienceManager {

    /** Opzioni della select: il nome del pubblico, con i suoi membri come descrizione. */

    public audienceOptions(audiences: MemberVoiceChannelAudience[], selectedId: number | null = null, limit = SELECT_MAX_OPTIONS) {
        return audiences.slice(0, limit).map((audience) => ({
            value: String(audience.id),
            label: this.truncate(audience.label, SELECT_LABEL_MAX_LENGTH),
            description: this.truncate(`👥 ${audience.usernames.join(', ')}`, SELECT_LABEL_MAX_LENGTH),
            default: audience.id === selectedId,
        }));
    }

    /**
     * Risposta di "Modifica/Elimina Pubblico": select dei pubblici del membro e pulsanti Conferma e Annulla. Conferma è
     * disattivato finché non si sceglie un pubblico, e porta nel custom ID quello scelto.
     */
    public buildManageMessage(action: AudienceAction, audiences: MemberVoiceChannelAudience[], selectedId: number | null = null): InteractionUpdateOptions & { content: string } {
        const texts = ACTION_TEXTS[action];

        const select = new StringSelectMenuBuilder()
            .setCustomId(`${AUDIENCE_SELECT_PREFIX}${action}`)
            .setPlaceholder('Seleziona un pubblico')
            .addOptions(this.audienceOptions(audiences, selectedId));

        const confirm = new ButtonBuilder()
            .setStyle(texts.style)
            .setLabel(texts.confirm)
            .setCustomId(`${AUDIENCE_CONFIRM_PREFIX}${action}:${selectedId ?? 0}`)
            .setDisabled(selectedId === null);

        const cancel = new ButtonBuilder()
            .setStyle(ButtonStyle.Secondary)
            .setLabel('Annulla')
            .setCustomId(AUDIENCE_CANCEL_BUTTON_ID);

        return {
            content: texts.prompt,
            components: [
                new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select),
                new ActionRowBuilder<ButtonBuilder>().addComponents(confirm, cancel),
            ],
        };
    }

    /** Risolve il custom ID del pulsante di conferma; `null` se non corrisponde. */
    public parseConfirm(customId: string): { action: AudienceAction; audienceId: number } | null {
        if (!customId.startsWith(AUDIENCE_CONFIRM_PREFIX)) return null;

        const [action, id] = customId.slice(AUDIENCE_CONFIRM_PREFIX.length).split(':');
        const audienceId = Number(id);
        if ((action !== 'edit' && action !== 'delete') || !Number.isInteger(audienceId) || audienceId <= 0) return null;

        return { action, audienceId };
    }

    /**
     * Modale con il nome del pubblico e la select dei suoi membri. In modifica nome e membri attuali sono preimpostati;
     * i membri non più presenti nel server sono elencati a parte, perché la select non può mostrarli e salvando
     * verranno rimossi.
     */
    public buildAudienceModal(customId: string, title: string, current?: { audience: MemberVoiceChannelAudience; resolved: ResolvedAudience }): ModalBuilder {
        const resolved = current?.resolved;

        const label = new TextInputBuilder()
            .setCustomId(AUDIENCE_LABEL_INPUT_ID)
            .setStyle(TextInputStyle.Short)
            .setMaxLength(AUDIENCE_LABEL_MAX_LENGTH)
            .setPlaceholder('Es. Amici del giovedì')
            .setRequired(true);
        if (current) {
            label.setValue(current.audience.label.slice(0, AUDIENCE_LABEL_MAX_LENGTH));
        }

        const users = new UserSelectMenuBuilder()
            .setCustomId(AUDIENCE_USERS_INPUT_ID)
            .setMinValues(1)
            .setMaxValues(AUDIENCE_MAX_MEMBERS)
            .setRequired(true);
        if (resolved && resolved.members.length > 0) {
            users.setDefaultUsers(resolved.members.slice(0, AUDIENCE_MAX_MEMBERS).map((member) => member.id));
        }

        const modal = new ModalBuilder()
            .setCustomId(customId)
            .setTitle(title)
            .addLabelComponents(
                new LabelBuilder()
                    .setLabel('Nome del pubblico')
                    .setDescription('Il nome con cui sceglierai il pubblico quando crei o modifichi la tua vocale')
                    .setTextInputComponent(label),
                new LabelBuilder()
                    .setLabel('Membri del pubblico')
                    .setDescription(`Scegli fino a ${AUDIENCE_MAX_MEMBERS} membri che potranno entrare nelle tue vocali`)
                    .setUserSelectMenuComponent(users),
            );

        if (resolved && resolved.missing.length > 0) {
            modal.addTextDisplayComponents(new TextDisplayBuilder().setContent(
                `⚠️ Non più presenti nel server, verranno rimossi: ${resolved.missing.map((username) => `\`${username}\``).join(', ')}`,
            ));
        }
        return modal;
    }

    /**
     * Nome e username dei membri scelti nella modale, esclusi i bot e chi crea il pubblico, che può comunque sempre
     * entrare nelle proprie vocali.
     */
    public readAudienceModal(interaction: ModalSubmitInteraction): AudienceModalValues {
        const users = interaction.fields.getSelectedUsers(AUDIENCE_USERS_INPUT_ID, true);
        return {
            label: interaction.fields.getTextInputValue(AUDIENCE_LABEL_INPUT_ID).trim(),
            usernames: [...users.values()]
                .filter((user) => !user.bot && user.id !== interaction.user.id)
                .map((user) => user.username),
        };
    }

    /** Pubblico da mostrare nei messaggi: nome in grassetto e username dei membri. */
    public formatAudience(audience: MemberVoiceChannelAudience): string {
        return `**${audience.label}** (${this.formatUsernames(audience.usernames)})`;
    }

    /** Elenco degli username da mostrare nei messaggi. */
    public formatUsernames(usernames: string[]): string {
        return usernames.map((username) => `\`${username}\``).join(', ');
    }

    /**
     * Risolve gli username del pubblico nei membri del server: prima dalla cache, poi cercando in parallelo quelli
     * mancanti, così da restare nei tempi di risposta di un'interazione. Gli username Discord sono univoci, quindi conta
     * solo la corrispondenza esatta.
     */
    public async resolveMembers(guild: Guild, usernames: string[]): Promise<ResolvedAudience> {
        const matcher = (username: string) => (member: GuildMember) =>
            member.user.username.toLowerCase() === username.toLowerCase();

        const found = await Promise.all(usernames.map(async (username) => {
            const cached = guild.members.cache.find(matcher(username));
            if (cached) return cached;

            const results = await guild.members.fetch({ query: username, limit: 10 }).catch(() => null);
            return results?.find(matcher(username)) ?? null;
        }));

        return {
            members: found.filter((member): member is GuildMember => member !== null),
            missing: usernames.filter((_, index) => found[index] === null),
        };
    }

    protected truncate(text: string, maxLength: number): string {
        return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
    }
}
