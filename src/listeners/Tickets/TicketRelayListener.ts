import "reflect-metadata";
import { Listener } from '@sapphire/framework';
import { Message } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { TicketSupportManager } from '../../managers/TicketSupportManager';

/** Modalità proxy dei ticket: inoltra i messaggi fra il thread del membro e quello dello Staff. */
@autoInjectable()
export class TicketRelayListener extends Listener {

    public constructor(
        context: Listener.LoaderContext,
        options: Listener.Options,
        protected ticketSupportManager?: TicketSupportManager,
    ) {
        super(context, {
            ...options,
            event: 'messageCreate',
        });
    }

    public override async run(message: Message) {
        try {
            await this.ticketSupportManager!.relayMessage(message);
        } catch (error) {
            console.error(`[TicketRelayListener] Errore durante l'inoltro del messaggio ${message.id}:`, error);
        }
    }
}
