import "reflect-metadata";
import { Command } from '@sapphire/framework';
import {
    ChatInputCommandInteraction,
    DiscordAPIError,
    InteractionContextType,
    MessageFlags,
    PermissionFlagsBits,
    RESTJSONErrorCodes,
    SlashCommandBuilder,
} from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { MemberMessageManager } from '../../managers/MemberMessageManager';

/** Invia in privato il messaggio di benvenuto previsto per i nuovi membri. */
@autoInjectable()
export class WelcomeCommand extends Command {

    public constructor(
        context: Command.LoaderContext,
        options: Command.Options,
        protected memberMessageManager?: MemberMessageManager,
    ) {
        super(context, { ...options });
    }

    public override registerApplicationCommands(registry: Command.Registry) {
        registry.registerChatInputCommand(
            new SlashCommandBuilder()
                .setName('welcome')
                .setDescription('Invia in privato il messaggio di benvenuto dei nuovi membri')
                .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
                .setContexts(InteractionContextType.Guild)
                .addUserOption((option) =>
                    option
                        .setName('user')
                        .setDescription('Destinatario del messaggio (default: te stesso)')
                        .setRequired(false),
                ),
            { idHints: ['1578440495846260767'] },
        );
    }

    public override async chatInputRun(interaction: ChatInputCommandInteraction) {
        if (!interaction.inCachedGuild() || !interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
            await interaction.reply({ content: 'Non hai i permessi per eseguire questo comando.', flags: MessageFlags.Ephemeral });
            return;
        }

        // Se l'utente indicato non è nel server, getMember ritorna null: non si ripiega sull'esecutore
        const member = interaction.options.getUser('user')
            ? interaction.options.getMember('user')
            : interaction.member;
        if (!member) {
            await interaction.reply({ content: 'L\'utente indicato non è un membro del server.', flags: MessageFlags.Ephemeral });
            return;
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        try {
            await this.memberMessageManager!.sendWelcomeMessage(member);
            await interaction.editReply(`✅ Messaggio di benvenuto inviato a ${member}.`);
        } catch (error) {
            if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.CannotSendMessagesToThisUser) {
                await interaction.editReply(`❌ Impossibile inviare il messaggio: ${member} non accetta messaggi privati.`);
                return;
            }
            console.error('[WelcomeCommand] Errore durante l\'invio del messaggio di benvenuto:', error);
            await interaction.editReply('❌ Errore durante l\'invio del messaggio, controlla i log.');
        }
    }
}
