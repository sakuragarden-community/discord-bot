import "reflect-metadata";
import { container } from '@sapphire/framework';
import {
    ChannelType,
    DiscordAPIError,
    EmbedBuilder,
    Message,
    RESTJSONErrorCodes,
    TextChannel,
    time,
    TimestampStyles,
} from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { SettingsManager } from './SettingsManager';
import { MemberGroupPost, MemberGroupPostManager, MemberGroupPostType } from './MemberGroupPostManager';

/**
 * Prefisso dei custom ID dei pulsanti pubblicati nel canale findGroup (vedi setup/messages.json):
 * è seguito dal valore del motivo in {@link LFG_REASONS}, es. `lfg-modal-button-social`.
 */
export const LFG_MODAL_BUTTON_PREFIX = 'lfg-modal-button-';
/** Prefisso dei custom ID delle modali, seguito dal valore del motivo come per i pulsanti. */
export const LFG_MODAL_PREFIX = 'lfg-modal-';
/** Custom ID del pulsante che modifica il contenuto dell'annuncio attivo dell'utente. */
export const LFG_EDIT_BUTTON_ID = 'lfg-edit-button';
/** Prefisso del custom ID della modale di modifica, seguito dall'ID dell'annuncio sulle API. */
export const LFG_EDIT_MODAL_PREFIX = 'lfg-edit-modal:';
/** Custom ID del pulsante che elimina l'annuncio attivo dell'utente. */
export const LFG_DELETE_BUTTON_ID = 'lfg-delete-button';
export const LFG_GAME_INPUT_ID = 'lfg-game';
export const LFG_DESCRIPTION_INPUT_ID = 'lfg-description';

/** Lunghezza massima della descrizione di un annuncio. */
export const LFG_DESCRIPTION_MAX_LENGTH = 300;

/** Durata massima di un annuncio prima che venga rimosso dalla pulizia periodica. */
export const LFG_MAX_AGE_MS = 6 * 60 * 60 * 1000;

/**
 * Motivo per cui viene creato un annuncio: il valore è quello dei custom ID, la label quella mostrata e il tipo quello
 * salvato sulle API. Il topic è l'ID del ruolo taggato nel messaggio dell'annuncio; per i giocatori si usa il ruolo del
 * gioco scelto.
 */
export const LFG_REASONS = [
    { value: 'social', type: 'SOCIAL', label: 'Social', topic: '1320420728385831002' },
    { value: 'art', type: 'ART', label: 'Arte', topic: '1321813930842001468' },
    { value: 'games', type: 'GAMES', label: 'Giochi', topic: null },
] as const satisfies readonly { value: string; type: MemberGroupPostType; label: string; topic: string | null }[];

/** Motivo per cui ha senso scegliere un gioco. */
export const LFG_GAMES_REASON = 'games';

/**
 * Giochi selezionabili, con l'ID del ruolo da taggare; `none` indica che non è stato scelto alcun gioco ed è
 * preselezionato. Dopo `none` vengono i giochi in evidenza (Minecraft, Overwatch, Yu-Gi-Oh!), poi gli altri in ordine
 * alfabetico e infine le opzioni generiche "Altro".
 */
export const LFG_GAMES = [
    { value: 'none', label: 'Nessun gioco selezionato', role: null },
    { value: 'minecraft', label: 'Minecraft', role: '1307500035625451603' },
    { value: 'overwatch', label: 'Overwatch', role: '1367453856618778655' },
    { value: 'yugioh', label: 'Yu-Gi-Oh!', role: '1542119720680038420' },
    { value: 'destiny-2', label: 'Destiny 2', role: '1554155721338261524' },
    { value: 'ffxiv', label: 'Final Fantasy XIV', role: '1466955077741711519' },
    { value: 'genshin-impact', label: 'Genshin Impact', role: '1427636727429726349' },
    { value: 'lol', label: 'League of Legends', role: '1466955120565686423' },
    { value: 'mtg', label: 'Magic: The Gathering', role: '1427636433346367488' },
    { value: 'party-games', label: 'Party Games', role: '1507355089076224092' },
    { value: 'tft', label: 'Teamfight Tactics', role: '1466955157421162657' },
    { value: 'warframe', label: 'Warframe', role: '1521212208007352340' },
    { value: 'wow', label: 'World of Warcraft', role: '1549026118181593190' },
    { value: 'other-videogames', label: 'Altro (Videogiochi)', role: '1416978499431956581' },
    { value: 'other-card-games', label: 'Altro (Giochi di Carte)', role: '1466947929557176360' },
] as const;

export type LfgReason = typeof LFG_REASONS[number];

/**
 * Gestione degli annunci del canale findGroup. Gli annunci sono registrati sulle API (vedi
 * {@link MemberGroupPostManager}), da cui si ritrovano per autore o per data: il thread dell'annuncio ha lo stesso ID
 * del messaggio da cui nasce, quindi il record basta a ritrovare entrambi su Discord.
 */
@autoInjectable()
export class FindGroupManager {

    public constructor(
        protected settingsManager?: SettingsManager,
        protected memberGroupPostManager?: MemberGroupPostManager,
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

    /** Istante oltre il quale un annuncio pubblicato è scaduto. */
    public expirationOf(post: MemberGroupPost): Date {
        return new Date(Date.parse(post.createdAt) + LFG_MAX_AGE_MS);
    }

    /**
     * Cerca sulle API l'annuncio non ancora scaduto dell'utente. Un annuncio più vecchio di {@link LFG_MAX_AGE_MS} è
     * scaduto anche se la pulizia oraria non l'ha ancora rimosso; un annuncio il cui messaggio è stato eliminato a mano
     * viene rimosso, insieme al suo thread.
     */
    public async findActiveAnnouncement(channel: TextChannel, userId: string): Promise<MemberGroupPost | null> {
        const posts = await this.memberGroupPostManager!.listAll({ memberDiscordId: userId, sort: 'createdAt,desc' });

        for (const post of posts) {
            if (this.expirationOf(post).getTime() <= Date.now()) continue;

            if (await this.fetchAnnouncementMessage(channel, post)) return post;
            await this.deleteAnnouncement(channel, post, 'Messaggio dell\'annuncio cerca gruppo non più presente');
        }
        return null;
    }

    /** Annunci pubblicati prima del cutoff, da rimuovere con la pulizia periodica. */
    public async findExpiredAnnouncements(cutoff: Date): Promise<MemberGroupPost[]> {
        return this.memberGroupPostManager!.listAll({ createdBefore: cutoff.toISOString(), size: 100 });
    }

    /** URL del messaggio dell'annuncio. */
    public announcementUrl(channel: TextChannel, post: MemberGroupPost): string {
        return `https://discord.com/channels/${channel.guildId}/${channel.id}/${post.discordThreadId}`;
    }

    /** Messaggio di errore per chi prova a creare un annuncio avendone già uno attivo. */
    public activeAnnouncementError(channel: TextChannel, post: MemberGroupPost): string {
        return `❌ Hai già un annuncio attivo: ${this.announcementUrl(channel, post)}\n`
            + `Devi attendere che scada prima di poterne creare un altro. Scadrà ${time(this.expirationOf(post), TimestampStyles.RelativeTime)}.`;
    }

    /** Messaggio dell'annuncio, `null` se è stato eliminato. */
    public async fetchAnnouncementMessage(channel: TextChannel, post: MemberGroupPost): Promise<Message | null> {
        try {
            return await channel.messages.fetch(post.discordThreadId);
        } catch (error) {
            if (this.isDiscordError(error, RESTJSONErrorCodes.UnknownMessage)) return null;
            throw error;
        }
    }

    /**
     * Elimina da Discord thread e messaggio dell'annuncio (eliminare il messaggio d'origine non elimina il thread), poi
     * il record sulle API. Thread e messaggio già eliminati a mano vengono ignorati.
     */
    public async deleteAnnouncement(channel: TextChannel, post: MemberGroupPost, reason: string): Promise<void> {
        const thread = await channel.threads.fetch(post.discordThreadId).catch((error) => {
            if (this.isDiscordError(error, RESTJSONErrorCodes.UnknownChannel)) return null;
            throw error;
        });
        await thread?.delete(reason);

        const message = await this.fetchAnnouncementMessage(channel, post);
        await message?.delete();

        await this.memberGroupPostManager!.delete(post.id);
    }

    /**
     * Aggiorna il contenuto dell'annuncio sulle API e nell'embed del messaggio. Ritorna `null`, eliminando il record, se
     * il messaggio non esiste più.
     */
    public async updateAnnouncementContent(channel: TextChannel, post: MemberGroupPost, content: string): Promise<MemberGroupPost | null> {
        const message = await this.fetchAnnouncementMessage(channel, post);
        if (!message) {
            await this.deleteAnnouncement(channel, post, 'Messaggio dell\'annuncio cerca gruppo non più presente');
            return null;
        }

        const updated = await this.memberGroupPostManager!.updateContent(post.id, content);

        const [embed] = message.embeds;
        await message.edit({
            embeds: [(embed ? EmbedBuilder.from(embed) : new EmbedBuilder()).setDescription(updated.content)],
        });
        return updated;
    }

    protected isDiscordError(error: unknown, code: number): boolean {
        return error instanceof DiscordAPIError && error.code === code;
    }
}
