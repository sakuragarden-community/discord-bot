import "reflect-metadata";
import { Command } from '@sapphire/framework';
import {
    ChatInputCommandInteraction,
    InteractionContextType,
    MessageFlags,
    SlashCommandBuilder,
    User,
} from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { MODERATION_NO_PERMISSION_MESSAGE, ModerationManager } from '../../managers/ModerationManager';
import { StrikeManager } from '../../managers/StrikeManager';

/**
 * `/strike show`: report delle infrazioni e dei provvedimenti di un membro.
 * `/strike assign`: messaggio interattivo per registrare un'infrazione, gestito dagli handler `StrikeAssign*`.
 * Riservato ai ruoli di `moderation/permissions/roles_master`.
 */
@autoInjectable()
export class StrikeCommand extends Command {

    public constructor(
        context: Command.LoaderContext,
        options: Command.Options,
        protected moderationManager?: ModerationManager,
        protected strikeManager?: StrikeManager,
    ) {
        super(context, { ...options });
    }

    public override registerApplicationCommands(registry: Command.Registry) {
        registry.registerChatInputCommand(
            new SlashCommandBuilder()
                .setName('strike')
                .setDescription('Strumenti del log di moderazione')
                .setContexts(InteractionContextType.Guild)
                .addSubcommand((subcommand) =>
                    subcommand
                        .setName('show')
                        .setDescription('Mostra le infrazioni e i provvedimenti di un membro')
                        .addUserOption((option) =>
                            option.setName('user').setDescription('Membro di cui vedere il report').setRequired(true),
                        ),
                )
                .addSubcommand((subcommand) =>
                    subcommand
                        .setName('assign')
                        .setDescription('Registra un\'infrazione e le relative penalità')
                        .addUserOption((option) =>
                            option.setName('user').setDescription('Membro che ha commesso l\'infrazione').setRequired(true),
                        ),
                ),
        );
    }

    public override async chatInputRun(interaction: ChatInputCommandInteraction) {
        if (!(await this.moderationManager!.isModerationMaster(interaction))) {
            await interaction.reply({ content: MODERATION_NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        const user = interaction.options.getUser('user', true);
        switch (interaction.options.getSubcommand()) {
            case 'show':
                await this.show(interaction, user);
                return;
            case 'assign':
                await this.assign(interaction, user);
                return;
        }
    }

    /** Report effimero (si può nascondere con "Ignora messaggio"), con i pulsanti per scorrere le infrazioni. */
    protected async show(interaction: ChatInputCommandInteraction, user: User) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        try {
            const filters = { discordId: user.id, username: user.username };
            const [strikes, penalties] = await Promise.all([
                this.strikeManager!.listAll(filters),
                this.strikeManager!.listAllPenalties(filters),
            ]);
            await interaction.editReply(await this.moderationManager!.buildReport(user, strikes, penalties, 0));
        } catch (error) {
            console.error(`[StrikeCommand] Errore durante la lettura del report di ${user.id}:`, error);
            await interaction.editReply('❌ Non è stato possibile caricare il report, riprova più tardi.');
        }
    }

    protected async assign(interaction: ChatInputCommandInteraction, user: User) {
        if (user.bot) {
            await interaction.reply({ content: '❌ Non è possibile assegnare un\'infrazione a un bot.', flags: MessageFlags.Ephemeral });
            return;
        }

        const replaced = this.moderationManager!.getDraft(interaction.user.id) !== null;
        const draft = this.moderationManager!.startDraft(interaction.user.id, user, interaction);
        const notice = replaced ? 'ℹ️ L\'infrazione che stavi compilando in precedenza è stata scartata.' : undefined;

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        await interaction.editReply({ ...this.moderationManager!.buildDraftMessage(draft, notice), allowedMentions: { parse: [] } });
    }
}
