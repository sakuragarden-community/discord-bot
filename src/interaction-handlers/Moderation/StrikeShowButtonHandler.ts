import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { MODERATION_NO_PERMISSION_MESSAGE, ModerationManager, STRIKE_SHOW_BUTTON_PREFIX } from '../../managers/ModerationManager';
import { StrikeManager } from '../../managers/StrikeManager';

/** Pulsanti di navigazione del report di `/strike show` (`strike-show:<discordId>:<pagina>`): ricaricano la pagina. */
@autoInjectable()
export class StrikeShowButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected moderationManager?: ModerationManager,
        protected strikeManager?: StrikeManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        if (!interaction.customId.startsWith(STRIKE_SHOW_BUTTON_PREFIX)) return this.none();

        const [discordId, page] = interaction.customId.slice(STRIKE_SHOW_BUTTON_PREFIX.length).split(':');
        return /^\d+$/.test(discordId) && /^\d+$/.test(page)
            ? this.some({ discordId, page: Number(page) })
            : this.none();
    }

    public override async run(interaction: ButtonInteraction, { discordId, page }: { discordId: string; page: number }) {
        if (!(await this.moderationManager!.isModerationMaster(interaction))) {
            await interaction.reply({ content: MODERATION_NO_PERMISSION_MESSAGE, flags: MessageFlags.Ephemeral });
            return;
        }

        await interaction.deferUpdate();

        try {
            const user = await this.container.client.users.fetch(discordId);
            const filters = { discordId: user.id, username: user.username };
            const [strikes, penalties] = await Promise.all([
                this.strikeManager!.listAll(filters),
                this.strikeManager!.listAllPenalties(filters),
            ]);
            await interaction.editReply(await this.moderationManager!.buildReport(user, strikes, penalties, page));
        } catch (error) {
            console.error(`[StrikeShowButtonHandler] Errore durante la lettura del report di ${discordId}:`, error);
            await interaction.followUp({ content: '❌ Non è stato possibile caricare il report, riprova più tardi.', flags: MessageFlags.Ephemeral });
        }
    }
}
