import "reflect-metadata";
import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChatInputCommandInteraction,
    EmbedBuilder,
    Guild,
    Interaction,
    InteractionEditReplyOptions,
    LabelBuilder,
    Message,
    ModalBuilder,
    StringSelectMenuBuilder,
    TextInputBuilder,
    TextInputStyle,
    time,
    TimestampStyles,
    User,
    userMention,
} from 'discord.js';
import { singleton } from 'tsyringe';
import { BotMessageManager } from './BotMessageManager';
import { Rule, RuleSet } from './RuleSetManager';
import { SettingsManager } from './SettingsManager';
import { Penalty, PenaltyType, RecordedMessage, Strike, StrikeManager, StrikeRequest, StrikeSeverity } from './StrikeManager';

/** Pulsanti del messaggio interattivo di `/strike assign`. */
export const STRIKE_ASSIGN_REASON_BUTTON_ID = 'strike-assign-reason';
export const STRIKE_ASSIGN_RULES_BUTTON_ID = 'strike-assign-rules';
export const STRIKE_ASSIGN_RECORD_BUTTON_ID = 'strike-assign-record';
export const STRIKE_ASSIGN_PENALTIES_BUTTON_ID = 'strike-assign-penalties';
export const STRIKE_ASSIGN_SUBMIT_BUTTON_ID = 'strike-assign-submit';
export const STRIKE_ASSIGN_CANCEL_BUTTON_ID = 'strike-assign-cancel';

/** Modali di `/strike assign` e relativi campi. */
export const STRIKE_REASON_MODAL_ID = 'strike-assign-reason-modal';
export const STRIKE_REASON_INPUT_ID = 'strike-reason';
export const STRIKE_SEVERITY_INPUT_ID = 'strike-severity';
export const STRIKE_RULES_MODAL_ID = 'strike-assign-rules-modal';
/** Prefisso delle select delle regole: una (o più, oltre le 25 opzioni) per ogni set. */
export const STRIKE_RULES_INPUT_PREFIX = 'strike-rules-';
export const STRIKE_PENALTIES_MODAL_ID = 'strike-assign-penalties-modal';
export const STRIKE_PENALTIES_INPUT_ID = 'strike-penalties';

/** Pulsanti di navigazione del report di `/strike show`: `strike-show:<discordId>:<pagina>`. */
export const STRIKE_SHOW_BUTTON_PREFIX = 'strike-show:';

/** Nome del comando del menu "App" sui messaggi (max 32 caratteri, limite di Discord). */
export const RECORD_MESSAGE_COMMAND_NAME = 'Registra messaggio moderazione';

export const MODERATION_NO_PERMISSION_MESSAGE = '❌ Non hai i permessi necessari per usare gli strumenti di moderazione.';

export const STRIKE_DRAFT_EXPIRED_MESSAGE =
    '❌ I dati inseriti non sono più disponibili (sono passati più di 30 minuti dall\'ultima modifica o il bot è stato '
    + 'riavviato). Ricomincia con `/strike assign`.';

/** Inattività dopo cui una bozza di infrazione viene scartata: il tempo riparte a ogni modifica. */
export const STRIKE_DRAFT_TTL_MS = 30 * 60 * 1000;

/** Limiti di Discord usati nella costruzione di embed, select e modali. */
const LIMITS = {
    embedTitle: 256,
    embedDescription: 4096,
    embedField: 1024,
    message: 2000,
    selectOptions: 25,
    selectLabel: 100,
    modalLabel: 45,
    modalSelects: 5,
    reason: 4000,
} as const;

/** Infrazioni mostrate in ogni pagina del report, oltre all'embed di riepilogo. */
const REPORT_PAGE_SIZE = 4;

export const SEVERITY_LABELS: Record<StrikeSeverity, string> = {
    MINOR: '🟡 Lieve',
    MODERATE: '🟠 Media',
    SEVERE: '🔴 Grave',
};

/** Colore dell'embed per gravità, risolto da `general/colors/<nome>`. */
const SEVERITY_COLORS: Record<StrikeSeverity, string> = {
    MINOR: 'alert',
    MODERATE: 'primary',
    SEVERE: 'error',
};

const PENALTY_LABELS: Record<PenaltyType, string> = {
    WARNING: '💬 Richiamo privato',
    DELETE_MESSAGES: '🧹 Messaggi cancellati',
    TIMEOUT: '⏳ Timeout',
    KICK: '👢 Kick',
    BAN: '🔨 Ban',
};

/** Provvedimenti selezionabili da `/strike assign`. */
export const PENALTY_OPTIONS: { value: string; label: string; emoji: string; penalty: StrikeRequest['penalties'][number] }[] = [
    { value: 'warning', label: 'Richiamo privato', emoji: '💬', penalty: { type: 'WARNING' } },
    { value: 'delete-messages', label: 'Cancella i messaggi', emoji: '🧹', penalty: { type: 'DELETE_MESSAGES' } },
    { value: 'timeout-1d', label: 'Timeout di 1 giorno', emoji: '⏳', penalty: { type: 'TIMEOUT', durationDays: 1 } },
    { value: 'timeout-7d', label: 'Timeout di 1 settimana', emoji: '⌛', penalty: { type: 'TIMEOUT', durationDays: 7 } },
    { value: 'kick', label: 'Kick', emoji: '👢', penalty: { type: 'KICK' } },
    { value: 'ban', label: 'Ban', emoji: '🔨', penalty: { type: 'BAN' } },
];

/**
 * Bozza di un'infrazione in compilazione con `/strike assign`: i dati si riempiono con i pulsanti del messaggio
 * interattivo e sono mandati alle API solo all'invio.
 */
export interface StrikeAssignDraft {
    memberId: string;
    memberUsername: string;
    reason?: string;
    severity?: StrikeSeverity;
    ruleIds: number[];
    /** Riferimenti leggibili delle regole scelte (es. `1a`), per il riepilogo. */
    ruleLabels: string[];
    /** Valori di {@link PENALTY_OPTIONS} scelti. */
    penalties: string[];
    /** `true` mentre il comando "Registra messaggio moderazione" aggiunge messaggi alla bozza. */
    recording: boolean;
    messages: RecordedMessage[];
    /** Interazione del comando: permette di aggiornare il riepilogo quando si registra un messaggio dal menu "App". */
    interaction?: ChatInputCommandInteraction;
}

/**
 * Supporto agli strumenti di moderazione: permessi, bozze di `/strike assign`, modali e messaggi del log e dei report.
 * È un singleton perché conserva in memoria le bozze fra un'interazione e l'altra.
 */
@singleton()
export class ModerationManager {

    protected readonly drafts = new Map<string, { draft: StrikeAssignDraft; timeout: NodeJS.Timeout }>();

    /** Etichette delle regole viste nell'ultima modale "Regole infrante", per id. */
    protected readonly ruleLabels = new Map<number, string>();

    // Le dipendenze sono @autoInjectable: istanziate con `new`, risolvono da sole le proprie
    protected readonly settingsManager = new SettingsManager();
    protected readonly botMessageManager = new BotMessageManager();
    protected readonly strikeManager = new StrikeManager();

    /** Solo chi ha uno dei ruoli di `moderation/permissions/roles_master` può usare gli strumenti di moderazione. */
    public async isModerationMaster(interaction: Interaction): Promise<boolean> {
        if (!interaction.inCachedGuild()) return false;

        const roleIds = await this.settingsManager.getModerationMasterRoleIds();
        return interaction.member.roles.cache.some((role) => roleIds.includes(role.id));
    }

    // ── Bozze di /strike assign ────────────────────────────────────────────────────────────────────────────────────

    /** Avvia una nuova bozza per il membro indicato, scartando l'eventuale bozza precedente dello stesso Staff. */
    public startDraft(staffId: string, target: User, interaction: ChatInputCommandInteraction): StrikeAssignDraft {
        const draft: StrikeAssignDraft = {
            memberId: target.id,
            memberUsername: target.username,
            ruleIds: [],
            ruleLabels: [],
            penalties: [],
            recording: false,
            messages: [],
            interaction,
        };
        this.saveDraft(staffId, draft);
        return draft;
    }

    public getDraft(staffId: string): StrikeAssignDraft | null {
        return this.drafts.get(staffId)?.draft ?? null;
    }

    /** Unisce i valori alla bozza e fa ripartire la scadenza; ritorna la bozza aggiornata, o `null` se è scaduta. */
    public updateDraft(staffId: string, values: Partial<StrikeAssignDraft>): StrikeAssignDraft | null {
        const draft = this.getDraft(staffId);
        if (!draft) return null;

        const updated = { ...draft, ...values };
        this.saveDraft(staffId, updated);
        return updated;
    }

    public deleteDraft(staffId: string): void {
        const entry = this.drafts.get(staffId);
        if (!entry) return;

        clearTimeout(entry.timeout);
        this.drafts.delete(staffId);
    }

    protected saveDraft(staffId: string, draft: StrikeAssignDraft): void {
        const entry = this.drafts.get(staffId);
        if (entry) clearTimeout(entry.timeout);

        const timeout = setTimeout(() => this.drafts.delete(staffId), STRIKE_DRAFT_TTL_MS);
        this.drafts.set(staffId, { draft, timeout });
    }

    /** Converte un messaggio Discord nel formato salvato nel campo `messages` dell'infrazione. */
    public toRecordedMessage(message: Message): RecordedMessage {
        return {
            id: message.id,
            channelId: message.channelId,
            url: message.url,
            authorId: message.author.id,
            authorUsername: message.author.username,
            content: message.content,
            createdAt: message.createdAt.toISOString(),
            attachments: [...message.attachments.values()].map((attachment) => attachment.url),
        };
    }

    /** Campi obbligatori ancora mancanti nella bozza, come etichette da mostrare allo Staff. */
    public getMissingFields(draft: StrikeAssignDraft): string[] {
        const missing: string[] = [];
        if (!draft.reason) missing.push('Motivazione');
        if (!draft.severity) missing.push('Gravità');
        if (draft.penalties.length === 0) missing.push('Penalità');
        if (draft.penalties.includes('delete-messages') && draft.messages.length === 0) {
            missing.push('Messaggi registrati (richiesti da "Cancella i messaggi")');
        }
        return missing;
    }

    /** Payload per le API a partire dalla bozza completa. */
    public toStrikeRequest(draft: StrikeAssignDraft, staff: User): StrikeRequest {
        return {
            memberDiscordId: draft.memberId,
            memberUsername: draft.memberUsername,
            staffDiscordId: staff.id,
            staffUsername: staff.username,
            reason: draft.reason!,
            severity: draft.severity!,
            messages: draft.messages.length > 0 ? JSON.stringify(draft.messages) : null,
            ruleIds: draft.ruleIds,
            penalties: PENALTY_OPTIONS
                .filter((option) => draft.penalties.includes(option.value))
                .map((option) => option.penalty),
        };
    }

    /**
     * Messaggio interattivo di `/strike assign`: riepilogo della bozza e pulsanti. `notice` è l'esito dell'ultima
     * operazione; con `loading` l'invio è in corso e i pulsanti sono disattivati.
     */
    public buildDraftMessage(
        draft: StrikeAssignDraft,
        notice?: string,
        { loading = false }: { loading?: boolean } = {},
    ): InteractionEditReplyOptions {
        const status = (done: boolean) => done ? '✅' : '⬜';
        const reason = draft.reason ? ` — _${this.truncate(this.singleLine(draft.reason), 80)}_` : '';
        const severity = draft.severity ? ` (${SEVERITY_LABELS[draft.severity]})` : '';
        const rules = draft.ruleLabels.length > 0 ? `: ${draft.ruleLabels.join(', ')}` : ' (facoltative)';
        const penalties = PENALTY_OPTIONS.filter((option) => draft.penalties.includes(option.value)).map((option) => option.label);
        const recording = draft.recording ? '🔴 **registrazione attiva**' : 'registrazione non attiva';

        const lines = [
            ...(notice ? [notice, ''] : []),
            `⚖️ Nuova infrazione per **${draft.memberUsername}** (${userMention(draft.memberId)})`,
            `${status(Boolean(draft.reason && draft.severity))} Motivazione e gravità${severity}${reason}`,
            `${status(draft.ruleIds.length > 0)} Regole infrante${rules}`,
            `${status(draft.messages.length > 0)} Messaggi registrati: ${draft.messages.length} — ${recording}`,
            `${status(penalties.length > 0)} Penalità${penalties.length > 0 ? `: ${penalties.join(', ')}` : ''}`,
            '',
            loading
                ? '⏳ **Invio in corso…** Salvataggio dell\'infrazione e pubblicazione nel log, attendi qualche secondo.'
                : draft.recording
                    ? `Per registrare un messaggio: tasto destro sul messaggio → **App** → **${RECORD_MESSAGE_COMMAND_NAME}**. `
                    + 'I dati restano disponibili per 30 minuti dall\'ultima modifica.'
                    : 'Compila i dati con i pulsanti, poi premi **Invia**. I dati restano disponibili per 30 minuti dall\'ultima modifica.',
        ];

        const buttons = [
            new ButtonBuilder().setCustomId(STRIKE_ASSIGN_REASON_BUTTON_ID).setStyle(ButtonStyle.Primary).setLabel('Motivazione').setEmoji('📝'),
            new ButtonBuilder().setCustomId(STRIKE_ASSIGN_RULES_BUTTON_ID).setStyle(ButtonStyle.Primary).setLabel('Regole infrante').setEmoji('📜'),
            new ButtonBuilder()
                .setCustomId(STRIKE_ASSIGN_RECORD_BUTTON_ID)
                .setStyle(draft.recording ? ButtonStyle.Danger : ButtonStyle.Secondary)
                .setLabel(draft.recording ? 'Interrompi registrazione' : 'Registra messaggi')
                .setEmoji(draft.recording ? '⏹️' : '🔴'),
            new ButtonBuilder().setCustomId(STRIKE_ASSIGN_PENALTIES_BUTTON_ID).setStyle(ButtonStyle.Primary).setLabel('Penalità').setEmoji('🔨'),
        ];
        const actions = [
            new ButtonBuilder()
                .setCustomId(STRIKE_ASSIGN_SUBMIT_BUTTON_ID)
                .setStyle(ButtonStyle.Success)
                .setLabel(loading ? 'Invio…' : 'Invia')
                .setEmoji(loading ? '⏳' : '📨'),
            new ButtonBuilder().setCustomId(STRIKE_ASSIGN_CANCEL_BUTTON_ID).setStyle(ButtonStyle.Secondary).setLabel('Annulla').setEmoji('✖️'),
        ];

        return {
            content: this.truncate(lines.join('\n'), LIMITS.message),
            components: [
                new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.map((button) => button.setDisabled(loading))),
                new ActionRowBuilder<ButtonBuilder>().addComponents(actions.map((button) => button.setDisabled(loading))),
            ],
        };
    }

    /** Aggiorna il messaggio interattivo del comando, se il token dell'interazione è ancora valido (15 minuti). */
    public async refreshDraftMessage(draft: StrikeAssignDraft, notice?: string): Promise<void> {
        if (!draft.interaction) return;

        try {
            await draft.interaction.editReply(this.buildDraftMessage(draft, notice));
        } catch (error) {
            console.warn('[ModerationManager] Impossibile aggiornare il messaggio di /strike assign:', error);
        }
    }

    // ── Modali ─────────────────────────────────────────────────────────────────────────────────────────────────────

    /** Modale "Motivazione": testo libero e gravità, precompilati con i valori della bozza. */
    public buildReasonModal(draft: StrikeAssignDraft): ModalBuilder {
        const reason = new TextInputBuilder()
            .setCustomId(STRIKE_REASON_INPUT_ID)
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setMaxLength(LIMITS.reason)
            .setPlaceholder('Descrivi cosa è successo, in modo chiaro e oggettivo.');
        if (draft.reason) reason.setValue(draft.reason);

        const severity = new StringSelectMenuBuilder()
            .setCustomId(STRIKE_SEVERITY_INPUT_ID)
            .setRequired(true)
            .addOptions((Object.keys(SEVERITY_LABELS) as StrikeSeverity[]).map((value) => ({
                value,
                label: SEVERITY_LABELS[value],
                default: value === draft.severity,
            })));

        return new ModalBuilder()
            .setCustomId(STRIKE_REASON_MODAL_ID)
            .setTitle(this.truncate(`Infrazione di ${draft.memberUsername}`, LIMITS.modalLabel))
            .addLabelComponents(
                new LabelBuilder().setLabel('Motivazione dell\'infrazione').setTextInputComponent(reason),
                new LabelBuilder().setLabel('Gravità').setStringSelectMenuComponent(severity),
            );
    }

    /**
     * Modale "Regole infrante": una select a scelta multipla per ogni set, con i commi (o l'articolo, se non ha commi)
     * nell'ordine del regolamento. Un set con più di 25 voci occupa più select. `null` se le select necessarie superano
     * il limite di Discord di 5 per modale.
     */
    public buildRulesModal(ruleSets: RuleSet[], draft: StrikeAssignDraft): ModalBuilder | null {
        const labels: LabelBuilder[] = [];

        for (const ruleSet of ruleSets) {
            const leaves = ruleSet.rules.flatMap((article) => article.children.length > 0 ? article.children : [article]);
            if (leaves.length === 0) continue;

            const chunks = Math.ceil(leaves.length / LIMITS.selectOptions);
            for (let chunk = 0; chunk < chunks; chunk++) {
                const options = leaves.slice(chunk * LIMITS.selectOptions, (chunk + 1) * LIMITS.selectOptions);
                options.forEach((rule) => this.ruleLabels.set(rule.id, `${ruleSet.name} ${rule.reference}`));

                const select = new StringSelectMenuBuilder()
                    .setCustomId(`${STRIKE_RULES_INPUT_PREFIX}${ruleSet.code}-${chunk}`)
                    .setRequired(false)
                    .setMinValues(0)
                    .setMaxValues(options.length)
                    .addOptions(options.map((rule) => ({
                        value: String(rule.id),
                        label: this.truncate(`${rule.reference}. ${this.ruleTitle(rule)}`, LIMITS.selectLabel),
                        default: draft.ruleIds.includes(rule.id),
                    })));

                const suffix = chunks > 1 ? ` (${chunk + 1}/${chunks})` : '';
                labels.push(new LabelBuilder()
                    .setLabel(this.truncate(`${ruleSet.name}${suffix}`, LIMITS.modalLabel))
                    .setStringSelectMenuComponent(select));
            }
        }

        if (labels.length === 0 || labels.length > LIMITS.modalSelects) return null;

        return new ModalBuilder()
            .setCustomId(STRIKE_RULES_MODAL_ID)
            .setTitle('Regole infrante')
            .addLabelComponents(...labels);
    }

    /** Riferimento leggibile di una regola scelta nella modale (es. `Regole Fondamentali 1a`), o `#id` se non è più noto. */
    public getRuleLabel(ruleId: number): string {
        return this.ruleLabels.get(ruleId) ?? `#${ruleId}`;
    }

    /** Modale "Penalità": scelta multipla fra i provvedimenti di {@link PENALTY_OPTIONS}. */
    public buildPenaltiesModal(draft: StrikeAssignDraft): ModalBuilder {
        const select = new StringSelectMenuBuilder()
            .setCustomId(STRIKE_PENALTIES_INPUT_ID)
            .setRequired(true)
            .setMinValues(1)
            .setMaxValues(PENALTY_OPTIONS.length)
            .addOptions(PENALTY_OPTIONS.map(({ value, label, emoji }) => ({
                value,
                label,
                emoji,
                default: draft.penalties.includes(value),
            })));

        return new ModalBuilder()
            .setCustomId(STRIKE_PENALTIES_MODAL_ID)
            .setTitle('Penalità')
            .addLabelComponents(new LabelBuilder()
                .setLabel('Provvedimenti applicati')
                .setDescription('Il bot registra i provvedimenti: vanno applicati a parte su Discord.')
                .setStringSelectMenuComponent(select));
    }

    // ── Log di moderazione ─────────────────────────────────────────────────────────────────────────────────────────

    /** Pubblica l'infrazione nel canale del log di moderazione, ritornando il messaggio. */
    public async publishStrike(guild: Guild, strike: Strike): Promise<Message> {
        const channel = await this.botMessageManager.fetchTextChannel(guild, 'moderation/channels/log');
        return channel.send({ embeds: [await this.buildStrikeEmbed(strike)], allowedMentions: { parse: [] } });
    }

    /** Svuota il canale del log dai messaggi del bot e ripubblica tutte le infrazioni in ordine cronologico. */
    public async republishLog(guild: Guild): Promise<{ deleted: number; published: number; total: number }> {
        const channel = await this.botMessageManager.fetchTextChannel(guild, 'moderation/channels/log');
        const strikes = await this.strikeManager.listAll({ sort: 'committedAt,asc' });

        const deleted = await this.botMessageManager.deleteBotMessages(channel);
        let published = 0;
        for (const strike of strikes) {
            await channel.send({ embeds: [await this.buildStrikeEmbed(strike)], allowedMentions: { parse: [] } });
            published++;
        }
        return { deleted, published, total: strikes.length };
    }

    /**
     * Embed di un'infrazione con tutte le informazioni: membro, data, Staff, gravità, motivazione, regole infrante,
     * provvedimenti e messaggi registrati. Con `compact` (report di `/strike show`) i testi lunghi sono accorciati.
     */
    public async buildStrikeEmbed(strike: Strike, { compact = false }: { compact?: boolean } = {}): Promise<EmbedBuilder> {
        const fieldLimit = compact ? 300 : 900;
        const embed = new EmbedBuilder()
            .setTitle(this.truncate(`⚖️ Infrazione #${strike.id} · ${strike.memberUsername}`, LIMITS.embedTitle))
            .setDescription(this.truncate(strike.reason, compact ? 500 : 3000))
            .addFields(
                { name: '👤 Membro', value: this.formatUser(strike.memberDiscordId, strike.memberUsername), inline: true },
                { name: '📅 Data', value: time(new Date(strike.committedAt), TimestampStyles.LongDate), inline: true },
                { name: '🛡️ Segnalata da', value: this.formatUser(strike.staffDiscordId, strike.staffUsername), inline: true },
                { name: '⚠️ Gravità', value: SEVERITY_LABELS[strike.severity], inline: true },
                { name: '🔨 Provvedimenti', value: this.formatPenalties(strike.penalties), inline: true },
                { name: '📜 Regole infrante', value: this.truncate(this.formatRules(strike), fieldLimit) },
            )
            .setFooter({ text: `ID infrazione: ${strike.id}` });

        const messages = this.parseMessages(strike.messages);
        if (messages.length > 0) {
            embed.addFields({ name: `💬 Messaggi registrati (${messages.length})`, value: this.formatMessages(messages, fieldLimit) });
        }

        const color = await this.botMessageManager.resolveColor(SEVERITY_COLORS[strike.severity]);
        if (color) embed.setColor(color);

        return embed;
    }

    // ── Report di /strike show ─────────────────────────────────────────────────────────────────────────────────────

    /**
     * Pagina del report di un membro: un embed di riepilogo (infrazioni per gravità e provvedimenti per tipo) seguito
     * dalle infrazioni della pagina, dalla più recente, e dai pulsanti di navigazione.
     */
    public async buildReport(user: User, strikes: Strike[], penalties: Penalty[], page: number): Promise<InteractionEditReplyOptions> {
        const sorted = [...strikes].sort((a, b) => b.committedAt.localeCompare(a.committedAt) || b.id - a.id);
        const pages = Math.max(1, Math.ceil(sorted.length / REPORT_PAGE_SIZE));
        const current = Math.min(Math.max(page, 0), pages - 1);

        const count = <T extends string>(values: T[], value: T) => values.filter((item) => item === value).length;
        const severities = sorted.map((strike) => strike.severity);
        const penaltyTypes = penalties.map((penalty) => penalty.type);

        const summary = new EmbedBuilder()
            .setTitle(this.truncate(`📋 Report di moderazione · ${user.username}`, LIMITS.embedTitle))
            .setThumbnail(user.displayAvatarURL())
            .setDescription(sorted.length === 0
                ? `✅ ${userMention(user.id)} non ha infrazioni registrate.`
                : `${userMention(user.id)} ha **${sorted.length}** ${sorted.length === 1 ? 'infrazione registrata' : 'infrazioni registrate'}.`)
            .addFields(
                {
                    name: 'Infrazioni per gravità',
                    value: (Object.keys(SEVERITY_LABELS) as StrikeSeverity[])
                        .map((severity) => `${SEVERITY_LABELS[severity]}: **${count(severities, severity)}**`)
                        .join('\n'),
                    inline: true,
                },
                {
                    name: 'Provvedimenti',
                    value: (Object.keys(PENALTY_LABELS) as PenaltyType[])
                        .map((type) => `${PENALTY_LABELS[type]}: **${count(penaltyTypes, type)}**`)
                        .join('\n'),
                    inline: true,
                },
            );

        const color = await this.botMessageManager.resolveColor('primary');
        if (color) summary.setColor(color);

        const embeds = [summary];
        for (const strike of sorted.slice(current * REPORT_PAGE_SIZE, (current + 1) * REPORT_PAGE_SIZE)) {
            embeds.push(await this.buildStrikeEmbed(strike, { compact: true }));
        }

        const components = pages > 1
            ? [new ActionRowBuilder<ButtonBuilder>().addComponents(
                new ButtonBuilder()
                    .setCustomId(`${STRIKE_SHOW_BUTTON_PREFIX}${user.id}:${current - 1}`)
                    .setStyle(ButtonStyle.Secondary)
                    .setEmoji('◀️')
                    .setDisabled(current === 0),
                new ButtonBuilder()
                    .setCustomId(`${STRIKE_SHOW_BUTTON_PREFIX}${user.id}:page`)
                    .setStyle(ButtonStyle.Secondary)
                    .setLabel(`Pagina ${current + 1} di ${pages}`)
                    .setDisabled(true),
                new ButtonBuilder()
                    .setCustomId(`${STRIKE_SHOW_BUTTON_PREFIX}${user.id}:${current + 1}`)
                    .setStyle(ButtonStyle.Secondary)
                    .setEmoji('▶️')
                    .setDisabled(current >= pages - 1),
            )]
            : [];

        return { content: '', embeds, components, allowedMentions: { parse: [] } };
    }

    // ── Formattazione ──────────────────────────────────────────────────────────────────────────────────────────────

    public truncate(text: string, maxLength: number): string {
        return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
    }

    /** Etichetta breve di una regola: la versione breve o, se assente, la prima riga del testo (per un articolo, il titolo). */
    public ruleTitle(rule: Pick<Rule, 'content' | 'shortContent'>): string {
        return rule.shortContent?.trim() || rule.content.split('\n')[0].trim();
    }

    protected singleLine(text: string): string {
        return text.replace(/\s+/g, ' ').trim();
    }

    protected formatUser(discordId: string | null, username: string | null): string {
        if (discordId) return `${userMention(discordId)}\n\`${username ?? discordId}\``;
        return username ? `\`${username}\`` : '—';
    }

    protected formatPenalties(penalties: Penalty[]): string {
        if (penalties.length === 0) return 'Nessuno registrato';

        return penalties.map(({ type, durationDays }) => {
            if (!durationDays) return PENALTY_LABELS[type];
            const duration = durationDays === 7 ? '1 settimana' : durationDays === 1 ? '1 giorno' : `${durationDays} giorni`;
            return `${PENALTY_LABELS[type]} (${duration})`;
        }).join('\n');
    }

    /** Regole infrante raggruppate per set, es. `**Regole Fondamentali** — 1a, 2c`. */
    protected formatRules(strike: Strike): string {
        if (strike.rules.length === 0) return 'Nessuna indicata';

        const bySet = new Map<string, string[]>();
        for (const rule of strike.rules) {
            const references = bySet.get(rule.ruleSetName) ?? [];
            references.push(`\`${rule.reference}\``);
            bySet.set(rule.ruleSetName, references);
        }
        return [...bySet.entries()].map(([name, references]) => `**${name}** — ${references.join(', ')}`).join('\n');
    }

    protected formatMessages(messages: RecordedMessage[], maxLength: number): string {
        const lines: string[] = [];
        let length = 0;
        for (const [index, message] of messages.entries()) {
            const excerpt = this.truncate(this.singleLine(message.content) || '_(solo allegati)_', 80);
            const line = `[#${index + 1}](${message.url}) **${message.authorUsername}**: ${excerpt}`;
            if (length + line.length + 1 > maxLength - 20) {
                lines.push(`…e altri ${messages.length - index}`);
                break;
            }
            lines.push(line);
            length += line.length + 1;
        }
        return lines.join('\n');
    }

    protected parseMessages(messages: string | null): RecordedMessage[] {
        if (!messages) return [];
        try {
            const parsed = JSON.parse(messages);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
}
