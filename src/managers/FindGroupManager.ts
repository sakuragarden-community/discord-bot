import "reflect-metadata";
import { container } from '@sapphire/framework';
import { ChannelType, Message, TextChannel, time, TimestampStyles } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { SettingsManager } from './SettingsManager';

/**
 * Prefisso dei custom ID dei pulsanti pubblicati nel canale findGroup (vedi setup/messages.json):
 * è seguito dal valore del motivo in {@link LFG_REASONS}, es. `lfg-modal-button-voice`.
 */
export const LFG_MODAL_BUTTON_PREFIX = 'lfg-modal-button-';
/** Prefisso dei custom ID delle modali, seguito dal valore del motivo come per i pulsanti. */
export const LFG_MODAL_PREFIX = 'lfg-modal-';
/** Custom ID del pulsante che elimina l'annuncio attivo dell'utente. */
export const LFG_DELETE_BUTTON_ID = 'lfg-delete-button';
export const LFG_GAME_INPUT_ID = 'lfg-game';
export const LFG_DESCRIPTION_INPUT_ID = 'lfg-description';

/** Durata massima di un annuncio prima che venga rimosso dalla pulizia periodica. */
export const LFG_MAX_AGE_MS = 6 * 60 * 60 * 1000;

/**
 * Motivo per cui viene creato un annuncio: il valore è quello inviato dalla select, la label quella mostrata.
 * Il topic è l'ID del ruolo taggato nel messaggio dell'annuncio; per i giocatori si usa il ruolo del gioco scelto.
 */
export const LFG_REASONS = [
    { value: 'voice', label: 'Fare quattro chiacchiere in chiamata vocale', topic: '1320420728385831002' },
    { value: 'art', label: 'Disegnare o fare arte in compagnia', topic: '1321813930842001468' },
    { value: 'games', label: 'Trovare giocatori per una partita insieme', topic: null },
] as const;

/** Motivo per cui ha senso scegliere un gioco. */
export const LFG_GAMES_REASON = 'games';

/**
 * Giochi selezionabili, con l'ID del ruolo da taggare; `none` indica che non è stato scelto alcun gioco.
 * Dopo `none` vengono le opzioni generiche "Altro", poi i giochi in ordine alfabetico.
 */
export const LFG_GAMES = [
    { value: 'none', label: 'Nessun gioco selezionato', role: null },
    { value: 'other-videogames', label: 'Altro (Videogiochi)', role: '1416978499431956581' },
    { value: 'other-card-games', label: 'Altro (Giochi di Carte)', role: '1466947929557176360' },
    { value: 'destiny-2', label: 'Destiny 2', role: '1554155721338261524' },
    { value: 'ffxiv', label: 'Final Fantasy XIV', role: '1466955077741711519' },
    { value: 'genshin-impact', label: 'Genshin Impact', role: '1427636727429726349' },
    { value: 'lol', label: 'League of Legends', role: '1466955120565686423' },
    { value: 'mtg', label: 'Magic: The Gathering', role: '1427636433346367488' },
    { value: 'minecraft', label: 'Minecraft', role: '1307500035625451603' },
    { value: 'overwatch', label: 'Overwatch', role: '1367453856618778655' },
    { value: 'party-games', label: 'Party Games', role: '1507355089076224092' },
    { value: 'tft', label: 'Teamfight Tactics', role: '1466955157421162657' },
    { value: 'warframe', label: 'Warframe', role: '1521212208007352340' },
    { value: 'wow', label: 'World of Warcraft', role: '1549026118181593190' },
    { value: 'yugioh', label: 'Yu-Gi-Oh!', role: '1542119720680038420' },
] as const;

export type LfgReason = typeof LFG_REASONS[number];

/** Gestione degli annunci del canale findGroup. */
@autoInjectable()
export class FindGroupManager {

    public constructor(
        protected settingsManager?: SettingsManager,
    ) {}

    /** Risolve il motivo a partire dal custom ID di un pulsante o di una modale; `null` se non corrisponde. */
    public parseLfgReason(customId: string, prefix: string): LfgReason | null {
        if (!customId.startsWith(prefix)) return null;
        const value = customId.slice(prefix.length);
        return LFG_REASONS.find((reason) => reason.value === value) ?? null;
    }

    /** Recupera il canale find_group dalla configurazione `find_group/channels/main`. */
    public async fetchFindGroupChannel(): Promise<TextChannel> {
        const channelId = await this.settingsManager!.getFindGroupChannelId();
        if (!channelId) {
            throw new Error("configurazione 'find_group/channels/main' non definita");
        }

        const channel = await container.client.channels.fetch(channelId);
        if (channel?.type !== ChannelType.GuildText) {
            throw new Error(`canale ${channelId} non trovato o non testuale`);
        }
        return channel;
    }

    /**
     * Cerca l'annuncio non ancora scaduto dell'utente: gli annunci sono i messaggi del bot che menzionano l'autore.
     * Un annuncio più vecchio di {@link LFG_MAX_AGE_MS} è scaduto anche se la pulizia oraria non l'ha ancora rimosso.
     */
    public async findActiveAnnouncement(channel: TextChannel, userId: string): Promise<Message | null> {
        const botId = container.client.user!.id;
        const cutoff = Date.now() - LFG_MAX_AGE_MS;

        // I messaggi arrivano dal più recente: ci si ferma al primo più vecchio del cutoff
        let before: string | undefined;
        while (true) {
            const page = await channel.messages.fetch({ limit: 100, before });
            if (page.size === 0) return null;

            const announcement = page.find((message) =>
                message.author.id === botId
                && message.mentions.users.has(userId)
                && message.createdTimestamp >= cutoff,
            );
            if (announcement) return announcement;

            if (page.last()!.createdTimestamp < cutoff) return null;
            before = page.lastKey();
        }
    }

    /** Messaggio di errore per chi prova a creare un annuncio avendone già uno attivo. */
    public activeAnnouncementError(announcement: Message): string {
        const expiresAt = new Date(announcement.createdTimestamp + LFG_MAX_AGE_MS);
        return `❌ Hai già un annuncio attivo: ${announcement.url}\n`
            + `Devi attendere che scada prima di poterne creare un altro. Scadrà ${time(expiresAt, TimestampStyles.RelativeTime)}.`;
    }

    /** Elimina l'annuncio insieme al suo thread: eliminare il messaggio d'origine non elimina il thread. */
    public async deleteAnnouncement(announcement: Message): Promise<void> {
        // Il thread nato da un messaggio ne condivide l'ID, quindi è recuperabile anche se non è in cache
        const thread = announcement.thread
            ?? await (announcement.channel as TextChannel).threads.fetch(announcement.id).catch(() => null);
        await thread?.delete('Annuncio cerca gruppo eliminato dall\'autore');
        await announcement.delete();
    }
}
