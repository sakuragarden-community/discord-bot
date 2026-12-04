import "reflect-metadata";
import { Listener } from '@sapphire/framework';
import { VoiceState } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { CreateVoiceManager } from '../../managers/CreateVoiceManager';

/** Elimina le stanze vocali create dal pulsante del canale createVoice quando si svuotano. */
@autoInjectable()
export class DeleteEmptyVoiceListener extends Listener {

    public constructor(
        context: Listener.LoaderContext,
        options: Listener.Options,
        protected createVoiceManager?: CreateVoiceManager,
    ) {
        super(context, {
            ...options,
            event: 'voiceStateUpdate',
        });
    }

    public override async run(oldState: VoiceState, newState: VoiceState) {
        try {
            const leftChannel = oldState.channel;
            if (!leftChannel || oldState.channelId === newState.channelId) return;

            const categoryId = await this.createVoiceManager!.fetchVoicesCategoryId();
            if (!this.createVoiceManager!.isVoiceRoom(leftChannel, categoryId)) return;

            await this.createVoiceManager!.deleteVoiceRoomIfEmpty(leftChannel);
        } catch (error) {
            console.error('[DeleteEmptyVoiceListener] Errore durante l\'eliminazione della stanza vuota:', error);
        }
    }
}
