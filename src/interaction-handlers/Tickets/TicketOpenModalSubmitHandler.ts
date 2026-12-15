import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { channelMention, MessageFlags, ModalSubmitInteraction } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { SectionManager } from '../../managers/SectionManager';
import {
    TICKET_OPEN_MODAL_ID,
    TICKET_REASON_INPUT_ID,
    TICKET_SECTION_INPUT_ID,
    TicketSupportManager,
} from '../../managers/TicketSupportManager';

/** Invio della modale di apertura: crea il ticket, con il thread privato del membro, e notifica lo Staff. */
@autoInjectable()
export class TicketOpenModalSubmitHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected sectionManager?: SectionManager,
        protected ticketSupportManager?: TicketSupportManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.ModalSubmit,
        });
    }

    public override parse(interaction: ModalSubmitInteraction) {
        return interaction.customId === TICKET_OPEN_MODAL_ID ? this.some() : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction) {
        if (!interaction.inCachedGuild()) return;

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        try {
            // Verifica ripetuta all'invio: la modale potrebbe essere stata aperta più volte prima di confermare
            const open = await this.ticketSupportManager!.findOpenTicket(interaction.user.id);
            if (open) {
                await interaction.editReply(`ℹ️ Hai già un ticket aperto: ${channelMention(open.publicThreadId)}.`);
                return;
            }

            const reason = interaction.fields.getTextInputValue(TICKET_REASON_INPUT_ID).trim();
            const [sectionId] = interaction.fields.getStringSelectValues(TICKET_SECTION_INPUT_ID);
            const section = await this.sectionManager!.getById(Number(sectionId));

            const { thread } = await this.ticketSupportManager!.openTicket(interaction.member, section, reason);
            await interaction.editReply(`✅ Il tuo ticket è stato aperto: ${thread}. Lo Staff ti risponderà lì il prima possibile.`);
        } catch (error) {
            console.error('[TicketOpenModalSubmitHandler] Errore durante l\'apertura del ticket:', error);
            await interaction.editReply('❌ Non è stato possibile aprire il ticket, riprova più tardi.');
        }
    }
}
