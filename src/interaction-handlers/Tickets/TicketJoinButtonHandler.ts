import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import {
    TICKET_JOIN_BUTTON_PREFIX,
    TICKET_JOIN_PROXY_BUTTON_PREFIX,
    TicketSupportError,
    TicketSupportManager,
} from '../../managers/TicketSupportManager';

/** Pulsanti "Partecipa al ticket" e "Partecipa in modalità proxy" della notifica nel canale dello Staff. */
@autoInjectable()
export class TicketJoinButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected ticketSupportManager?: TicketSupportManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        const proxy = interaction.customId.startsWith(TICKET_JOIN_PROXY_BUTTON_PREFIX);
        const prefix = proxy ? TICKET_JOIN_PROXY_BUTTON_PREFIX : TICKET_JOIN_BUTTON_PREFIX;
        if (!interaction.customId.startsWith(prefix)) return this.none();

        const ticketId = Number(interaction.customId.slice(prefix.length));
        return Number.isInteger(ticketId) ? this.some({ ticketId, proxy }) : this.none();
    }

    public override async run(interaction: ButtonInteraction, { ticketId, proxy }: { ticketId: number; proxy: boolean }) {
        if (!interaction.inCachedGuild() || !(await this.ticketSupportManager!.canJoinTickets(interaction))) {
            await interaction.reply({ content: '❌ Non hai i permessi necessari per partecipare ai ticket.', flags: MessageFlags.Ephemeral });
            return;
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        try {
            const { thread } = await this.ticketSupportManager!.joinTicket(interaction.member, ticketId, proxy);

            const embed = this.ticketSupportManager!.buildJoinedNotification(interaction.message, interaction.user.id, proxy);
            if (embed) {
                await interaction.message.edit({ embeds: [embed], allowedMentions: { parse: [] } }).catch((error) =>
                    console.error(`[TicketJoinButtonHandler] Errore durante l'aggiornamento della notifica del ticket ${ticketId}:`, error));
            }

            await interaction.editReply(proxy
                ? `✅ Partecipi al ticket #${ticketId} in modalità proxy: scrivi in ${thread}, il bot inoltrerà i messaggi al membro.`
                : `✅ Partecipi al ticket #${ticketId}: ${thread}.`);
        } catch (error) {
            if (error instanceof TicketSupportError) {
                await interaction.editReply(`ℹ️ ${error.message}`);
                return;
            }
            console.error(`[TicketJoinButtonHandler] Errore durante la partecipazione al ticket ${ticketId}:`, error);
            await interaction.editReply('❌ Non è stato possibile partecipare al ticket, riprova più tardi.');
        }
    }
}
