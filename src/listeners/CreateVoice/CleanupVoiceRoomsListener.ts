import "reflect-metadata";
import { Listener } from '@sapphire/framework';
import { ChannelType, Events } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { CreateVoiceManager, VOICE_EMPTY_TIMEOUT_MS } from '../../managers/CreateVoiceManager';
import { MemberVoiceChannelManager } from '../../managers/MemberVoiceChannelManager';
import { SettingsManager } from '../../managers/SettingsManager';

/**
 * All'avvio riallinea le stanze registrate sulle API con Discord: mentre il bot era offline una stanza può essersi
 * svuotata senza essere eliminata, o essere stata eliminata a mano lasciando il record. Una stanza vuota appena creata
 * ha ancora a disposizione il resto dei {@link VOICE_EMPTY_TIMEOUT_MS} per essere usata.
 */
@autoInjectable()
export class CleanupVoiceRoomsListener extends Listener {

    public constructor(
        context: Listener.LoaderContext,
        options: Listener.Options,
        protected createVoiceManager?: CreateVoiceManager,
        protected memberVoiceChannelManager?: MemberVoiceChannelManager,
        protected settingsManager?: SettingsManager,
    ) {
        super(context, {
            ...options,
            event: Events.ClientReady,
            once: true,
        });
    }

    public override async run() {
        try {
            const guild = await this.settingsManager!.getGuild();
            const records = await this.memberVoiceChannelManager!.listAll({ size: 100 });

            for (const record of records) {
                const channel = guild.channels.cache.get(record.discordChannelId);
                if (channel?.type !== ChannelType.GuildVoice) {
                    await this.memberVoiceChannelManager!.delete(record.id);
                } else if (channel.members.size === 0) {
                    const delay = Date.parse(record.createdAt) + VOICE_EMPTY_TIMEOUT_MS - Date.now();
                    setTimeout(() => {
                        this.createVoiceManager!.deleteVoiceRoomIfEmpty(channel).catch((error) =>
                            console.error('[CleanupVoiceRoomsListener] Errore durante l\'eliminazione della stanza vuota:', error),
                        );
                    }, Math.max(delay, 0));
                }
            }
        } catch (error) {
            console.error('[CleanupVoiceRoomsListener] Errore durante il riallineamento delle stanze vocali:', error);
        }
    }
}
