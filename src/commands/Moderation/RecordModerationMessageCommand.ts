import "reflect-metadata";
import { Command } from '@sapphire/framework';
import {
    ApplicationCommandType,
    ContextMenuCommandBuilder,
    InteractionContextType,
    MessageFlags,
} from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { ModerationManager, RECORD_MESSAGE_COMMAND_NAME } from '../../managers/ModerationManager';

/**
 * Voce del menu "App" sui messaggi: aggiunge il messaggio all'infrazione in compilazione con `/strike assign`, solo
 * se lo Staff ha avviato la registrazione con "Registra messaggi". Altrimenti non ha effetto.
 */
@autoInjectable()
export class RecordModerationMessageCommand extends Command {

    public constructor(
        context: Command.LoaderContext,
        options: Command.Options,
        protected moderationManager?: ModerationManager,
    ) {
        super(context, { ...options });
    }

    public override registerApplicationCommands(registry: Command.Registry) {
        registry.registerContextMenuCommand(
            new ContextMenuCommandBuilder()
                .setName(RECORD_MESSAGE_COMMAND_NAME)
                .setType(ApplicationCommandType.Message)
                .setContexts(InteractionContextType.Guild),
        );
    }

    public override async contextMenuRun(interaction: Command.ContextMenuCommandInteraction) {
        if (!interaction.isMessageContextMenuCommand()) return;

        // Senza permessi o senza una registrazione attiva il comando non ha effetto: si risponde solo per non
        // lasciare l'interazione in errore
        const draft = await this.moderationManager!.isModerationMaster(interaction)
            ? this.moderationManager!.getDraft(interaction.user.id)
            : null;
        if (!draft?.recording) {
            await interaction.reply({
                content: 'ℹ️ Nessuna registrazione attiva: avviala con **Registra messaggi** da `/strike assign`.',
                flags: MessageFlags.Ephemeral,
            });
            return;
        }

        const message = interaction.targetMessage;
        if (draft.messages.some((recorded) => recorded.id === message.id)) {
            await interaction.reply({ content: 'ℹ️ Questo messaggio è già stato registrato.', flags: MessageFlags.Ephemeral });
            return;
        }

        const updated = this.moderationManager!.updateDraft(interaction.user.id, {
            messages: [...draft.messages, this.moderationManager!.toRecordedMessage(message)],
        })!;

        const notice = message.author.id === updated.memberId
            ? undefined
            : `⚠️ Il messaggio registrato è di **${message.author.username}**, non di **${updated.memberUsername}**.`;
        await this.moderationManager!.refreshDraftMessage(updated, notice);

        await interaction.reply({
            content: [
                `✅ Messaggio di **${message.author.username}** registrato (${updated.messages.length} in totale).`,
                ...(notice ? [notice] : []),
            ].join('\n'),
            flags: MessageFlags.Ephemeral,
        });
    }
}
