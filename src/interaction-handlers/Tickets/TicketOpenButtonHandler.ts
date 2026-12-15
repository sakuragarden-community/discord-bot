import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { ButtonInteraction, channelMention, MessageFlags } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { Section, SectionManager } from '../../managers/SectionManager';
import { TICKET_OPEN_BUTTON_ID, TicketSupportManager } from '../../managers/TicketSupportManager';

/**
 * Pulsante "Apri un ticket" del canale `moderation/channels/tickets_members`: apre la modale di apertura, a meno che
 * il membro non abbia già un ticket aperto.
 */
@autoInjectable()
export class TicketOpenButtonHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected sectionManager?: SectionManager,
        protected ticketSupportManager?: TicketSupportManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.Button,
        });
    }

    public override parse(interaction: ButtonInteraction) {
        return interaction.customId === TICKET_OPEN_BUTTON_ID ? this.some() : this.none();
    }

    public override async run(interaction: ButtonInteraction) {
        if (!interaction.inCachedGuild()) return;

        // La modale va mostrata entro 3 secondi, senza poter rimandare la risposta
        let sections: Section[];
        try {
            const [open, all] = await Promise.all([
                this.ticketSupportManager!.findOpenTicket(interaction.user.id),
                this.sectionManager!.listAll({ sort: 'id,asc' }),
            ]);
            if (open) {
                await interaction.reply({
                    content: `ℹ️ Hai già un ticket aperto: ${channelMention(open.publicThreadId)}. Scrivi lì per aggiungere altri dettagli.`,
                    flags: MessageFlags.Ephemeral,
                });
                return;
            }
            sections = all;
        } catch (error) {
            console.error('[TicketOpenButtonHandler] Errore durante la preparazione della modale:', error);
            await interaction.reply({ content: '❌ Non è stato possibile aprire il modulo, riprova più tardi.', flags: MessageFlags.Ephemeral });
            return;
        }

        if (sections.length === 0) {
            await interaction.reply({ content: '❌ Non è stato possibile aprire il modulo, riprova più tardi.', flags: MessageFlags.Ephemeral });
            return;
        }
        await interaction.showModal(this.ticketSupportManager!.buildOpenModal(sections));
    }
}
