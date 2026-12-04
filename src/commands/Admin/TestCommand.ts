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
import { BoostReminderManager } from '../../managers/BoostReminderManager';

/** Messaggi automatici che si possono provare: vengono inviati in privato a chi esegue il comando. */
const TEST_MESSAGES = {
    boostMessage: 'Promemoria per potenziare il server',
} as const;

type TestMessage = keyof typeof TEST_MESSAGES;

/** Invia in privato all'esecutore un messaggio automatico del bot, per vederne l'aspetto senza attenderne l'invio. */
@autoInjectable()
export class TestCommand extends Command {

    public constructor(
        context: Command.LoaderContext,
        options: Command.Options,
        protected boostReminderManager?: BoostReminderManager,
    ) {
        super(context, { ...options });
    }

    public override registerApplicationCommands(registry: Command.Registry) {
        registry.registerChatInputCommand(
            new SlashCommandBuilder()
                .setName('test')
                .setDescription('Invia in privato un messaggio automatico del bot, per provarlo')
                .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
                .setContexts(InteractionContextType.Guild)
                .addStringOption((option) =>
                    option
                        .setName('message')
                        .setDescription('Messaggio da provare')
                        .setRequired(true)
                        .addChoices(
                            ...Object.entries(TEST_MESSAGES).map(([value, name]) => ({ name, value })),
                        ),
                ),
        );
    }

    public override async chatInputRun(interaction: ChatInputCommandInteraction) {
        if (!interaction.inCachedGuild() || !interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
            await interaction.reply({ content: 'Non hai i permessi per eseguire questo comando.', flags: MessageFlags.Ephemeral });
            return;
        }

        const message = interaction.options.getString('message', true) as TestMessage;

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        try {
            switch (message) {
                case 'boostMessage': {
                    const embed = await this.boostReminderManager!.buildReminderEmbed();
                    await interaction.user.send({ embeds: [embed] });
                    break;
                }
                default:
                    await interaction.editReply(`Messaggio "${message}" non supportato.`);
                    return;
            }
            await interaction.editReply(`✅ Messaggio "${TEST_MESSAGES[message]}" inviato in privato.`);
        } catch (error) {
            if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.CannotSendMessagesToThisUser) {
                await interaction.editReply('❌ Impossibile inviare il messaggio: attiva i messaggi privati dai membri del server.');
                return;
            }
            console.error(`[TestCommand] Errore durante l'invio del messaggio di prova "${message}":`, error);
            await interaction.editReply('❌ Errore durante l\'invio del messaggio, controlla i log.');
        }
    }
}
