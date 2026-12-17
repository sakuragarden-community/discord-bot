import "reflect-metadata";
import { Listener } from '@sapphire/framework';
import { ChannelType, DMChannel, Events, NonThreadGuildBasedChannel } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { CreateVoiceManager } from '../../managers/CreateVoiceManager';

/**
 * Elimina dalle API il record di una stanza vocale eliminata a mano su Discord, così che non risulti più fra le stanze
 * del membro e non blocchi l'eliminazione del suo pubblico.
 */
@autoInjectable()
export class DeleteVoiceRoomRecordListener extends Listener {

    public constructor(
        context: Listener.LoaderContext,
        options: Listener.Options,
        protected createVoiceManager?: CreateVoiceManager,
    ) {
        super(context, {
            ...options,
            event: Events.ChannelDelete,
        });
    }

    public override async run(channel: DMChannel | NonThreadGuildBasedChannel) {
        if (channel.type !== ChannelType.GuildVoice) return;

        try {
            const categoryId = await this.createVoiceManager!.fetchVoicesCategoryId();
            if (channel.parentId !== categoryId) return;

            await this.createVoiceManager!.deleteVoiceRoomRecord(channel.id);
        } catch (error) {
            console.error('[DeleteVoiceRoomRecordListener] Errore durante l\'eliminazione del record della stanza:', error);
        }
    }
}
