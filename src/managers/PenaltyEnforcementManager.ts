import "reflect-metadata";
import {
    DiscordAPIError,
    EmbedBuilder,
    Guild,
    GuildMember,
    RESTJSONErrorCodes,
    time,
    TimestampStyles,
} from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { BotMessageManager } from './BotMessageManager';
import { Penalty, PenaltyType, RecordedMessage, Strike } from './StrikeManager';

/** Ordine di applicazione: il richiamo parte prima che il membro lasci il server, poi le misure via via più gravi. */
const APPLICATION_ORDER: PenaltyType[] = ['WARNING', 'DELETE_MESSAGES', 'TIMEOUT', 'KICK', 'BAN'];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Motivo registrato nell'audit log di Discord (max 512 caratteri). */
const AUDIT_REASON_MAX_LENGTH = 512;

const EMBED_FIELD_MAX_LENGTH = 1024;

/** Esito dell'applicazione di un provvedimento, da mostrare allo Staff. */
export interface PenaltyOutcome {
    label: string;
    status: 'applied' | 'failed' | 'skipped';
    detail?: string;
}

/**
 * Applica su Discord i provvedimenti di un'infrazione registrata: richiamo in privato, cancellazione dei messaggi
 * registrati, timeout, kick e ban. Ogni provvedimento è applicato in modo indipendente: un errore non blocca i
 * successivi e viene riportato nell'esito.
 */
@autoInjectable()
export class PenaltyEnforcementManager {

    public constructor(
        protected botMessageManager?: BotMessageManager,
    ) {}

    public async applyPenalties(guild: Guild, strike: Strike, messages: RecordedMessage[]): Promise<PenaltyOutcome[]> {
        const memberId = strike.memberDiscordId;
        if (!memberId) {
            return [{ label: 'Provvedimenti', status: 'failed', detail: 'l\'infrazione non ha il Discord ID del membro' }];
        }

        const penalties = [...strike.penalties].sort((a, b) => APPLICATION_ORDER.indexOf(a.type) - APPLICATION_ORDER.indexOf(b.type));
        const hasBan = penalties.some((penalty) => penalty.type === 'BAN');
        // Con più timeout si applica solo il più lungo: un nuovo timeout sostituisce il precedente
        const longestTimeout = penalties
            .filter((penalty) => penalty.type === 'TIMEOUT')
            .reduce<Penalty | null>((longest, penalty) => (penalty.durationDays ?? 0) > (longest?.durationDays ?? 0) ? penalty : longest, null);

        const reason = this.auditReason(strike);
        const outcomes: PenaltyOutcome[] = [];

        for (const penalty of penalties) {
            const label = this.label(penalty);

            if (penalty.type === 'TIMEOUT' && penalty !== longestTimeout) {
                outcomes.push({ label, status: 'skipped', detail: 'sostituito dal timeout più lungo' });
                continue;
            }
            if (penalty.type === 'KICK' && hasBan) {
                outcomes.push({ label, status: 'skipped', detail: 'assorbito dal ban' });
                continue;
            }

            try {
                const detail = await this.apply(guild, strike, memberId, penalty, messages, reason);
                outcomes.push({ label, status: 'applied', detail });
            } catch (error) {
                console.error(`[PenaltyEnforcementManager] Errore durante "${label}" per l'infrazione ${strike.id}:`, error);
                outcomes.push({ label, status: 'failed', detail: this.describeError(error) });
            }
        }

        return outcomes;
    }

    /** Riepilogo degli esiti per lo Staff, una riga per provvedimento. */
    public formatOutcomes(outcomes: PenaltyOutcome[]): string {
        const icons = { applied: '✅', failed: '❌', skipped: '➖' } as const;
        return outcomes
            .map(({ label, status, detail }) => `${icons[status]} ${label}${detail ? ` — ${detail}` : ''}`)
            .join('\n');
    }

    protected async apply(
        guild: Guild,
        strike: Strike,
        memberId: string,
        penalty: Penalty,
        messages: RecordedMessage[],
        reason: string,
    ): Promise<string | undefined> {
        switch (penalty.type) {
            case 'WARNING': {
                const user = await guild.client.users.fetch(memberId);
                await user.send({ embeds: [await this.buildWarningEmbed(guild, strike, messages)] });
                return undefined;
            }
            case 'DELETE_MESSAGES':
                return this.deleteMessages(guild, messages);
            case 'TIMEOUT': {
                const member = await this.fetchMember(guild, memberId);
                if (!member.moderatable) throw new EnforcementError('il bot non ha i permessi per metterlo in timeout');
                await member.timeout((penalty.durationDays ?? 1) * DAY_MS, reason);
                return undefined;
            }
            case 'KICK': {
                const member = await this.fetchMember(guild, memberId);
                if (!member.kickable) throw new EnforcementError('il bot non ha i permessi per espellerlo');
                await member.kick(reason);
                return undefined;
            }
            case 'BAN': {
                // Il ban funziona anche se il membro ha già lasciato il server
                const member = await guild.members.fetch({ user: memberId }).catch(() => null);
                if (member && !member.bannable) throw new EnforcementError('il bot non ha i permessi per bannarlo');
                await guild.bans.create(memberId, { reason });
                return undefined;
            }
        }
    }

    /** Cancella i messaggi registrati; quelli già eliminati contano come cancellati. */
    protected async deleteMessages(guild: Guild, messages: RecordedMessage[]): Promise<string> {
        if (messages.length === 0) throw new EnforcementError('nessun messaggio registrato');

        let deleted = 0;
        const failures: string[] = [];
        for (const message of messages) {
            try {
                const channel = await guild.channels.fetch(message.channelId);
                if (!channel?.isTextBased()) throw new EnforcementError('canale non trovato');
                await channel.messages.delete(message.id);
                deleted++;
            } catch (error) {
                if (this.hasCode(error, RESTJSONErrorCodes.UnknownMessage)) {
                    deleted++;
                    continue;
                }
                console.error(`[PenaltyEnforcementManager] Errore durante la cancellazione del messaggio ${message.id}:`, error);
                failures.push(message.url);
            }
        }

        if (failures.length > 0) {
            throw new EnforcementError(`cancellati ${deleted} messaggi su ${messages.length}; da cancellare a mano: ${failures.join(' ')}`);
        }
        return `${deleted} messaggi`;
    }

    /**
     * Messaggio privato del richiamo: motivazione, regole infrante e messaggi incriminati, con il testo dei messaggi
     * (che potrebbero essere cancellati subito dopo). Non riporta chi dello Staff ha registrato l'infrazione.
     */
    protected async buildWarningEmbed(guild: Guild, strike: Strike, messages: RecordedMessage[]): Promise<EmbedBuilder> {
        const embed = new EmbedBuilder()
            .setTitle(this.truncate(`⚠️ Hai infranto il regolamento di ${guild.name}`, 256))
            .setDescription(this.truncate(
                `Lo Staff ha registrato un'infrazione a tuo nome.\n\n**Motivazione**\n${strike.reason}`,
                4096,
            ))
            .addFields({ name: '📜 Regole infrante', value: this.formatRules(strike) });

        if (messages.length > 0) {
            embed.addFields({ name: `💬 Messaggi incriminati (${messages.length})`, value: this.formatMessages(messages) });
        }

        let footer = 'Per chiarimenti o per contestare il provvedimento, apri un ticket di supporto nel server.';
        try {
            const url = await this.botMessageManager!.getChannelUrl(guild, 'moderation/channels/tickets_members');
            embed.addFields({ name: '🎫 Hai domande?', value: `Apri un ticket di supporto: ${url}` });
            footer = 'Rispondi solo tramite ticket: lo Staff non risponde ai messaggi privati.';
        } catch {
            // Senza il canale dei ticket configurato resta il suggerimento generico
        }
        embed.setFooter({ text: footer });

        const color = await this.botMessageManager!.resolveColor('error');
        if (color) embed.setColor(color);
        return embed;
    }

    protected formatRules(strike: Strike): string {
        if (strike.rules.length === 0) return 'Nessuna indicata';

        const lines = strike.rules.map((rule) => {
            const title = rule.shortContent?.trim() || rule.content.split('\n')[0].trim();
            return `**${rule.ruleSetName} ${rule.reference}** — ${title}`;
        });
        return this.joinWithin(lines, EMBED_FIELD_MAX_LENGTH);
    }

    protected formatMessages(messages: RecordedMessage[]): string {
        const lines = messages.map((message) => {
            const text = message.content.replace(/\s+/g, ' ').trim();
            const excerpt = text ? `"${this.truncate(text, 150)}"` : '_(solo allegati)_';
            return `• ${time(new Date(message.createdAt), TimestampStyles.ShortDateTime)} ${excerpt}`;
        });
        return this.joinWithin(lines, EMBED_FIELD_MAX_LENGTH);
    }

    /** Unisce le righe senza superare il limite, indicando quante ne restano fuori. */
    protected joinWithin(lines: string[], maxLength: number): string {
        const kept: string[] = [];
        let length = 0;
        for (const [index, line] of lines.entries()) {
            if (length + line.length + 1 > maxLength - 20) {
                kept.push(`…e altri ${lines.length - index}`);
                break;
            }
            kept.push(line);
            length += line.length + 1;
        }
        return kept.join('\n');
    }

    protected async fetchMember(guild: Guild, memberId: string): Promise<GuildMember> {
        try {
            return await guild.members.fetch({ user: memberId, force: true });
        } catch (error) {
            if (this.hasCode(error, RESTJSONErrorCodes.UnknownMember)) {
                throw new EnforcementError('il membro non è più nel server');
            }
            throw error;
        }
    }

    protected label(penalty: Penalty): string {
        switch (penalty.type) {
            case 'WARNING': return 'Richiamo privato';
            case 'DELETE_MESSAGES': return 'Cancella i messaggi';
            case 'TIMEOUT': return penalty.durationDays === 7 ? 'Timeout di 1 settimana'
                : penalty.durationDays === 1 ? 'Timeout di 1 giorno' : `Timeout di ${penalty.durationDays} giorni`;
            case 'KICK': return 'Kick';
            case 'BAN': return 'Ban';
        }
    }

    protected auditReason(strike: Strike): string {
        return this.truncate(`Infrazione #${strike.id}: ${strike.reason.replace(/\s+/g, ' ')}`, AUDIT_REASON_MAX_LENGTH);
    }

    protected describeError(error: unknown): string {
        if (error instanceof EnforcementError) return error.message;
        if (this.hasCode(error, RESTJSONErrorCodes.CannotSendMessagesToThisUser)) return 'il membro non accetta messaggi privati';
        if (this.hasCode(error, RESTJSONErrorCodes.MissingPermissions)) return 'permessi del bot insufficienti';
        if (this.hasCode(error, RESTJSONErrorCodes.UnknownUser)) return 'utente non trovato';
        return 'errore imprevisto, applicalo a mano';
    }

    protected hasCode(error: unknown, code: number): boolean {
        return error instanceof DiscordAPIError && error.code === code;
    }

    protected truncate(text: string, maxLength: number): string {
        return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
    }
}

/** Provvedimento non applicabile, con un motivo da mostrare così com'è allo Staff. */
class EnforcementError extends Error {}
