import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { StringSelectMenuInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { AUDIENCE_SELECT_PREFIX, AudienceAction, CreateAudienceManager } from '../../managers/CreateAudienceManager';
import { MemberVoiceChannelAudienceManager } from '../../managers/MemberVoiceChannelAudienceManager';

/** Scelta del pubblico nella risposta di "Modifica/Elimina Pubblico": lo mostra selezionato e attiva la conferma. */
@autoInjectable()
export class AudienceSelectMenuHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected createAudienceManager?: CreateAudienceManager,
        protected memberVoiceChannelAudienceManager?: MemberVoiceChannelAudienceManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.SelectMenu,
        });
    }

    public override parse(interaction: StringSelectMenuInteraction) {
        if (!interaction.isStringSelectMenu() || !interaction.customId.startsWith(AUDIENCE_SELECT_PREFIX)) return this.none();

        const action = interaction.customId.slice(AUDIENCE_SELECT_PREFIX.length);
        return action === 'edit' || action === 'delete' ? this.some<AudienceAction>(action) : this.none();
    }

    public override async run(interaction: StringSelectMenuInteraction, action: AudienceAction) {
        await interaction.deferUpdate();

        try {
            const audiences = await this.memberVoiceChannelAudienceManager!.listByMember(interaction.user.id);
            const selected = audiences.find(({ id }) => String(id) === interaction.values[0]);
            if (!selected) {
                await interaction.editReply({ content: '❌ Il pubblico scelto non esiste più.', components: [] });
                return;
            }

            await interaction.editReply(this.createAudienceManager!.buildManageMessage(action, audiences, selected.id));
        } catch (error) {
            console.error('[AudienceSelectMenuHandler] Errore durante la scelta del pubblico:', error);
            await interaction.editReply({ content: '❌ Non è stato possibile caricare i tuoi pubblici, riprova più tardi.', components: [] });
        }
    }
}
