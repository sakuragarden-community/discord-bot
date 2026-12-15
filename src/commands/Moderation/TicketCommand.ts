import "reflect-metadata";
import { Command } from '@sapphire/framework';
import { ChatInputCommandInteraction, InteractionContextType, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { KodamaApiError } from '../../managers/ApiManager';
import { MODERATION_NO_PERMISSION_MESSAGE, ModerationManager } from '../../managers/ModerationManager';
import { TicketManager } from '../../managers/TicketManager';
import { TicketSupportManager } from '../../managers/TicketSupportManager';

/**
 * `/ticket close` e `/ticket open`: chiudono o riaprono il ticket del thread in cui vengono eseguiti, sia quello del
 * membro sia quello dello Staff. Riservati ai ruoli di `moderation/permissions/roles_master`.
 */
@autoInjectable()
export class TicketCommand extends Command {

    public constructor(
        context: Command.LoaderContext,
        options: Command.Options,
        protected moderationManager?: ModerationManager,
        protected ticketManager?: TicketManager,
        protected ticketSupportManager?: TicketSupportManager,
    ) {
        super(context, { ...options });
    }

    public override registerApplicationCommands(registry: Command.Registry) {
        registry.registerChatInputCommand(
            new SlashCommandBuilder()
                .setName('ticket')
                .setDescription('Gestione dei ticket di supporto')
                .setContexts(InteractionContextType.Guild)
                .addSubcommand((subcommand) =>
                    subcommand.setName('close').setDescription('Chiude il ticket di questo thread'),
                )
                .addSubcommand((subcommand) =>
                    subcommand.setName('open').setDescription('Riapre il ticket di questo thread'),
                ),
        );
    }

    public override async chatInputRun(interaction: ChatInputCommandInteraction) {
        if (!interaction.inCachedGuild() || !(await this.moderationManager!.isModerationMaster(interaction))) {
            await interaction.reply({ content: MODERATION_NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        const close = interaction.options.getSubcommand() === 'close';
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        try {
            const ticket = interaction.channel?.isThread()
                ? await this.ticketManager!.findByThreadId(interaction.channelId)
                : null;
            if (!ticket) {
                await interaction.editReply('❌ Questo comando va eseguito nel thread di un ticket.');
                return;
            }
            if (ticket.isOpen !== close) {
                await interaction.editReply(`ℹ️ Il ticket #${ticket.id} è già ${close ? 'chiuso' : 'aperto'}.`);
                return;
            }

            if (close) {
                await this.ticketSupportManager!.closeTicket(interaction.guild, ticket, interaction.user.id);
            } else {
                await this.ticketSupportManager!.reopenTicket(interaction.guild, ticket, interaction.user.id);
            }
            await interaction.editReply(`✅ Ticket #${ticket.id} ${close ? 'chiuso' : 'riaperto'}.`);
        } catch (error) {
            if (error instanceof KodamaApiError && error.status === 409) {
                await interaction.editReply(`ℹ️ ${error.message}`);
                return;
            }
            console.error(`[TicketCommand] Errore durante ${close ? 'la chiusura' : 'la riapertura'} del ticket:`, error);
            await interaction.editReply(`❌ Non è stato possibile ${close ? 'chiudere' : 'riaprire'} il ticket, riprova più tardi.`);
        }
    }
}
