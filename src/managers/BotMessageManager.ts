import "reflect-metadata";
import { container } from '@sapphire/framework';
import { ColorResolvable, Guild, GuildTextBasedChannel, Message } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { SettingsManager } from './SettingsManager';

/**
 * Operazioni comuni sui canali allestiti dal bot (`/setup`, log di moderazione): risoluzione del canale e dei colori
 * dalle configurazioni e pulizia dei messaggi pubblicati in precedenza.
 */
@autoInjectable()
export class BotMessageManager {

    public constructor(
        protected settingsManager?: SettingsManager,
    ) {}

    /** Canale testuale il cui ID è salvato nella configurazione indicata; errore se assente o non testuale. */
    public async fetchTextChannel(guild: Guild, settingPath: string): Promise<GuildTextBasedChannel> {
        const channelId = await this.settingsManager!.getSetting(settingPath);
        if (!channelId) {
            throw new Error(`configurazione '${settingPath}' non definita`);
        }

        const channel = await guild.channels.fetch(channelId);
        if (!channel || !channel.isTextBased()) {
            throw new Error(`canale ${channelId} non trovato o non testuale`);
        }
        return channel;
    }

    /** URL del canale il cui ID è salvato nella configurazione indicata, da usare nei pulsanti link. */
    public async getChannelUrl(guild: Guild, settingPath: string): Promise<string> {
        const channelId = await this.settingsManager!.getSetting(settingPath);
        if (!channelId) {
            throw new Error(`configurazione '${settingPath}' non definita`);
        }
        return `https://discord.com/channels/${guild.id}/${channelId}`;
    }

    /** Elimina tutti i messaggi inviati dal bot nel canale, ritornandone il numero. */
    public async deleteBotMessages(channel: GuildTextBasedChannel): Promise<number> {
        const botId = container.client.user!.id;
        const botMessages: Message[] = [];

        let before: string | undefined;
        while (true) {
            const page = await channel.messages.fetch({ limit: 100, before });
            if (page.size === 0) break;
            botMessages.push(...page.filter((message) => message.author.id === botId).values());
            before = page.lastKey();
        }

        // bulkDelete ignora i messaggi più vecchi di 14 giorni, che vanno eliminati singolarmente
        for (const message of botMessages) {
            await message.delete();
        }

        return botMessages.length;
    }

    /** Risolve il colore dalla configurazione `general/colors/<name>`, `null` se non definito. */
    public async resolveColor(name: string | undefined): Promise<ColorResolvable | null> {
        if (!name) return null;

        const color = await this.settingsManager!.getSetting(`general/colors/${name}`);
        if (!color) {
            console.warn(`[BotMessageManager] Colore 'general/colors/${name}' non definito, embed senza colore.`);
            return null;
        }
        return color as ColorResolvable;
    }
}
