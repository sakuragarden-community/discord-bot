import "reflect-metadata";
import {
    ActionRowBuilder,
    AnyThreadChannel,
    ButtonBuilder,
    ButtonStyle,
    channelMention,
    ChannelType,
    EmbedBuilder,
    Guild,
    GuildMember,
    Interaction,
    LabelBuilder,
    Message,
    MessageCreateOptions,
    ModalBuilder,
    roleMention,
    StringSelectMenuBuilder,
    TextChannel,
    TextInputBuilder,
    TextInputStyle,
    ThreadAutoArchiveDuration,
    time,
    TimestampStyles,
    userMention,
} from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { BotMessageManager } from './BotMessageManager';
import { Section } from './SectionManager';
import { SettingsManager } from './SettingsManager';
import { Ticket, TicketManager } from './TicketManager';

/** Pulsante pubblicato nel canale `moderation/channels/tickets_members` (vedi setup/messages.json). */
export const TICKET_OPEN_BUTTON_ID = 'ticket-open-button';
export const TICKET_OPEN_MODAL_ID = 'ticket-open-modal';
export const TICKET_REASON_INPUT_ID = 'ticket-reason';
export const TICKET_SECTION_INPUT_ID = 'ticket-section';

/** Pulsanti della notifica nel canale dello Staff: `ticket-join:<id>` e `ticket-join-proxy:<id>`. */
export const TICKET_JOIN_BUTTON_PREFIX = 'ticket-join:';
export const TICKET_JOIN_PROXY_BUTTON_PREFIX = 'ticket-join-proxy:';

/** Nel thread dello Staff, i messaggi che iniziano così sono note interne e non vengono inoltrati al membro. */
export const TICKET_INTERNAL_NOTE_PREFIX = '//';

export const TICKET_REASON_MAX_LENGTH = 1500;

/** Messaggio mostrato al membro quando lo Staff partecipa: identico nelle due modalità, per non rivelare il proxy. */
const STAFF_JOINED_MESSAGE =
    '👋 **Un membro dello Staff sta partecipando alla discussione.** Ti risponderà qui il prima possibile.';

/** Nome del campo della notifica con lo Staff che partecipa. */
const STAFF_FIELD_NAME = '👥 Staff';

const MESSAGE_MAX_LENGTH = 2000;

/**
 * Supporto ai ticket lato Discord: modale di apertura, thread del membro e dello Staff, notifiche, inoltro dei
 * messaggi in modalità proxy, chiusura e riapertura.
 */
@autoInjectable()
export class TicketSupportManager {

    public constructor(
        protected settingsManager?: SettingsManager,
        protected ticketManager?: TicketManager,
        protected botMessageManager?: BotMessageManager,
    ) {}

    /** Può partecipare ai ticket chi ha un ruolo notificato all'apertura o un ruolo di moderazione. */
    public async canJoinTickets(interaction: Interaction): Promise<boolean> {
        if (!interaction.inCachedGuild()) return false;

        const roleIds = [
            ...await this.settingsManager!.getTicketPingRoleIds(),
            ...await this.settingsManager!.getModerationMasterRoleIds(),
        ];
        return interaction.member.roles.cache.some((role) => roleIds.includes(role.id));
    }

    /** Modale di apertura del ticket: motivo della richiesta e sezione di riferimento. */
    public buildOpenModal(sections: Section[]): ModalBuilder {
        const reason = new TextInputBuilder()
            .setCustomId(TICKET_REASON_INPUT_ID)
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setMinLength(10)
            .setMaxLength(TICKET_REASON_MAX_LENGTH)
            .setPlaceholder('Spiega in poche righe di cosa hai bisogno.');

        const section = new StringSelectMenuBuilder()
            .setCustomId(TICKET_SECTION_INPUT_ID)
            .setRequired(true)
            .addOptions(sections.slice(0, 25).map(({ id, name }) => ({ value: String(id), label: name })));

        return new ModalBuilder()
            .setCustomId(TICKET_OPEN_MODAL_ID)
            .setTitle('Apri un ticket di supporto')
            .addLabelComponents(
                new LabelBuilder().setLabel('Motivo della richiesta').setTextInputComponent(reason),
                new LabelBuilder().setLabel('Sezione di riferimento').setStringSelectMenuComponent(section),
            );
    }

    /** Ticket aperto del membro, se esiste: un membro può avere un solo ticket aperto alla volta. */
    public async findOpenTicket(memberId: string): Promise<Ticket | null> {
        const page = await this.ticketManager!.list({ open: true, memberDiscordId: memberId, size: 1 });
        return page.content[0] ?? null;
    }

    /**
     * Apre il ticket: crea il thread privato del membro nel canale dei ticket, registra il ticket sulle API, accoglie il
     * membro nel thread e notifica lo Staff. Se la registrazione fallisce il thread viene eliminato.
     */
    public async openTicket(member: GuildMember, section: Section, reason: string): Promise<{ ticket: Ticket; thread: AnyThreadChannel }> {
        const channel = await this.fetchTextChannel(member.guild, 'moderation/channels/tickets_members');

        const thread = await channel.threads.create({
            name: `🎫 Richiesta Ticket - ${member.user.username}`,
            type: ChannelType.PrivateThread,
            invitable: false,
            autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
            reason: `Ticket di supporto aperto da ${member.user.username}`,
        });

        let ticket: Ticket;
        try {
            await thread.members.add(member.id);
            ticket = await this.ticketManager!.create({
                memberDiscordId: member.id,
                memberUsername: member.user.username,
                sectionId: section.id,
                reason,
                publicThreadId: thread.id,
            });
        } catch (error) {
            await thread.delete('Registrazione del ticket non riuscita').catch((deleteError) =>
                console.error('[TicketSupportManager] Errore durante l\'eliminazione del thread del ticket:', deleteError));
            throw error;
        }

        // L'id del ticket esiste solo dopo la registrazione, che a sua volta richiede l'id del thread
        await thread.setName(`🎫 Ticket #${ticket.id} - ${member.user.username}`).catch((error) =>
            console.error(`[TicketSupportManager] Errore durante la rinomina del thread del ticket ${ticket.id}:`, error));

        await thread.send({
            content: userMention(member.id),
            embeds: [await this.buildTicketEmbed(ticket, {
                title: `🎫 Ticket #${ticket.id}`,
                footer: 'A breve un membro dello Staff verrà assegnato alla tua richiesta e ti risponderà qui. '
                    + 'Puoi già aggiungere dettagli o allegati utili.',
            })],
        });

        try {
            await this.notifyStaff(member.guild, ticket);
        } catch (error) {
            // Il ticket esiste comunque: lo Staff può recuperarlo dal canale dei ticket
            console.error(`[TicketSupportManager] Errore durante la notifica del ticket ${ticket.id} allo Staff:`, error);
        }

        return { ticket, thread };
    }

    /**
     * Notifica nel canale `moderation/channels/tickets_mods_notify`: ping dei ruoli fuori dall'embed e pulsanti per
     * partecipare. I thread della modalità proxy restano invece in `moderation/channels/tickets_mods`.
     */
    protected async notifyStaff(guild: Guild, ticket: Ticket): Promise<Message> {
        const channel = await this.botMessageManager!.fetchTextChannel(guild, 'moderation/channels/tickets_mods_notify');
        const roleIds = await this.settingsManager!.getTicketPingRoleIds();

        const embed = await this.buildTicketEmbed(ticket, { title: `🎫 Nuovo ticket #${ticket.id}`, staff: true });
        embed.addFields({ name: STAFF_FIELD_NAME, value: '⏳ In attesa di un membro dello Staff' });

        const payload: MessageCreateOptions = {
            content: roleIds.length > 0 ? roleIds.map((id) => roleMention(id)).join(' ') : undefined,
            embeds: [embed],
            components: [new ActionRowBuilder<ButtonBuilder>().addComponents(
                new ButtonBuilder()
                    .setCustomId(`${TICKET_JOIN_BUTTON_PREFIX}${ticket.id}`)
                    .setStyle(ButtonStyle.Success)
                    .setLabel('Partecipa al ticket')
                    .setEmoji('🙋'),
                new ButtonBuilder()
                    .setCustomId(`${TICKET_JOIN_PROXY_BUTTON_PREFIX}${ticket.id}`)
                    .setStyle(ButtonStyle.Secondary)
                    .setLabel('Partecipa in modalità proxy')
                    .setEmoji('🕵️'),
            )],
            allowedMentions: { roles: roleIds },
        };
        return channel.send(payload);
    }

    /**
     * Partecipazione di un membro dello Staff. In modalità diretta entra nel thread del membro; in modalità proxy entra
     * nel thread dello Staff (creato al primo ingresso in proxy), da cui il bot inoltra i messaggi senza rivelarne
     * l'identità. In entrambi i casi il membro riceve lo stesso avviso.
     */
    public async joinTicket(staff: GuildMember, ticketId: number, proxy: boolean): Promise<{ ticket: Ticket; thread: AnyThreadChannel }> {
        const current = await this.ticketManager!.getById(ticketId);
        if (!current.isOpen) {
            throw new TicketSupportError('Il ticket è chiuso.');
        }

        const publicThread = await this.fetchThread(staff.guild, current.publicThreadId);

        if (!proxy) {
            if (await this.isThreadMember(publicThread, staff.id)) {
                throw new TicketSupportError('Partecipi già al ticket.');
            }
            await publicThread.members.add(staff.id);
            const ticket = await this.ticketManager!.join(ticketId, { discordId: staff.id, username: staff.user.username, proxy: false });
            await publicThread.send(STAFF_JOINED_MESSAGE);
            return { ticket, thread: publicThread };
        }

        let privateThread: AnyThreadChannel;
        let created = false;
        if (current.privateThreadId) {
            privateThread = await this.fetchThread(staff.guild, current.privateThreadId);
            if (await this.isThreadMember(privateThread, staff.id)) {
                throw new TicketSupportError('Partecipi già al ticket in modalità proxy.');
            }
        } else {
            const channel = await this.fetchTextChannel(staff.guild, 'moderation/channels/tickets_mods');
            privateThread = await channel.threads.create({
                name: `🕵️ Proxy · ticket #${current.id} · ${current.memberUsername}`,
                type: ChannelType.PrivateThread,
                invitable: false,
                autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
                reason: `Modalità proxy per il ticket ${current.id}`,
            });
            created = true;
        }

        let ticket: Ticket;
        try {
            await privateThread.members.add(staff.id);
            ticket = await this.ticketManager!.join(ticketId, {
                discordId: staff.id,
                username: staff.user.username,
                proxy: true,
                privateThreadId: privateThread.id,
            });
        } catch (error) {
            if (created) {
                await privateThread.delete('Partecipazione in proxy non riuscita').catch(() => undefined);
            }
            throw error;
        }

        if (created) {
            await privateThread.send({
                embeds: [await this.buildTicketEmbed(ticket, {
                    title: `🕵️ Ticket #${ticket.id} in modalità proxy`,
                    staff: true,
                    footer: 'I messaggi scritti qui vengono inoltrati al membro a nome dello Staff, e viceversa. '
                        + `Inizia un messaggio con "${TICKET_INTERNAL_NOTE_PREFIX}" per una nota interna, che non viene inoltrata.`,
                })],
            });
        }
        await publicThread.send(STAFF_JOINED_MESSAGE);

        return { ticket, thread: privateThread };
    }

    /** Aggiunge alla notifica del ticket chi partecipa e in quale modalità (visibile solo allo Staff). */
    public buildJoinedNotification(message: Message, staffId: string, proxy: boolean): EmbedBuilder | null {
        const [original] = message.embeds;
        if (!original) return null;

        const embed = EmbedBuilder.from(original);
        const line = `${userMention(staffId)} · ${proxy ? '🕵️ proxy' : '🙋 diretta'}`;
        const fields = original.fields.filter((field) => field.name !== STAFF_FIELD_NAME);
        const previous = original.fields.find((field) => field.name === STAFF_FIELD_NAME)?.value ?? '';
        const lines = previous.startsWith('⏳') ? [] : previous.split('\n').filter(Boolean);

        embed.setFields(...fields, { name: STAFF_FIELD_NAME, value: [...lines, line].join('\n').slice(0, 1024) });
        return embed;
    }

    /**
     * Inoltra un messaggio fra il thread del membro e quello dello Staff di un ticket in modalità proxy. Ignora i bot,
     * i messaggi di sistema, le note interne dello Staff e i thread che non appartengono a un ticket aperto con proxy.
     */
    public async relayMessage(message: Message): Promise<void> {
        if (message.author.bot || message.system || !message.inGuild() || !message.channel.isThread()) return;

        const parentId = message.channel.parentId;
        const parents = [
            await this.settingsManager!.getTicketsMembersChannelId(),
            await this.settingsManager!.getTicketsModsChannelId(),
        ];
        if (!parentId || !parents.includes(parentId)) return;

        const ticket = await this.ticketManager!.findByThreadId(message.channelId);
        if (!ticket?.isOpen || !ticket.privateThreadId) return;

        const fromMember = message.channelId === ticket.publicThreadId;
        if (!fromMember && message.content.trimStart().startsWith(TICKET_INTERNAL_NOTE_PREFIX)) return;

        const target = await this.fetchThread(message.guild, fromMember ? ticket.privateThreadId : ticket.publicThreadId);
        const author = fromMember
            ? `💬 **${message.member?.displayName ?? message.author.username}**`
            : '🛡️ **Staff**';

        await this.sendRelayed(target, author, message);
    }

    /** Invia il testo (spezzato se supera i 2000 caratteri) e gli allegati, senza menzionare nessuno. */
    protected async sendRelayed(target: AnyThreadChannel, author: string, message: Message): Promise<void> {
        const text = message.content ? `${author}\n${message.content}` : author;
        const chunks: string[] = [];
        for (let i = 0; i < text.length; i += MESSAGE_MAX_LENGTH) {
            chunks.push(text.slice(i, i + MESSAGE_MAX_LENGTH));
        }

        const files = [...message.attachments.values()].map((attachment) => attachment.url);
        for (const [index, chunk] of chunks.entries()) {
            const last = index === chunks.length - 1;
            try {
                await target.send({ content: chunk, files: last ? files : [], allowedMentions: { parse: [] } });
            } catch (error) {
                if (!last || files.length === 0) throw error;
                // Allegati troppo grandi da reinviare: si inoltrano i link
                await target.send({ content: [chunk, ...files].join('\n').slice(0, MESSAGE_MAX_LENGTH), allowedMentions: { parse: [] } });
            }
        }
    }

    /**
     * Chiude il ticket: lo registra sulle API, avvisa nei thread e li blocca e archivia, così non è più possibile
     * scrivervi.
     */
    public async closeTicket(guild: Guild, ticket: Ticket, staffId: string): Promise<Ticket> {
        const closed = await this.ticketManager!.close(ticket.id);
        const membersChannelId = await this.settingsManager!.getTicketsMembersChannelId();

        await this.forEachThread(guild, ticket, async (thread, isPublic) => {
            await thread.send(isPublic
                ? `🔒 **Il ticket è stato chiuso dallo Staff.** Se hai bisogno di altro, apri un nuovo ticket in ${membersChannelId ? channelMention(membersChannelId) : 'nel canale dei ticket'}.`
                : `🔒 Ticket chiuso da ${userMention(staffId)}.`);
            await thread.setLocked(true, 'Ticket chiuso');
            await thread.setArchived(true, 'Ticket chiuso');
        });
        return closed;
    }

    /** Riapre il ticket: lo registra sulle API, sblocca i thread e avvisa che si può di nuovo scrivere. */
    public async reopenTicket(guild: Guild, ticket: Ticket, staffId: string): Promise<Ticket> {
        const reopened = await this.ticketManager!.reopen(ticket.id);

        await this.forEachThread(guild, ticket, async (thread, isPublic) => {
            await thread.setArchived(false, 'Ticket riaperto');
            await thread.setLocked(false, 'Ticket riaperto');
            await thread.send(isPublic
                ? '🔓 **Il ticket è stato riaperto dallo Staff:** puoi di nuovo scrivere qui.'
                : `🔓 Ticket riaperto da ${userMention(staffId)}.`);
        });
        return reopened;
    }

    /** Esegue l'operazione sul thread del membro e, se esiste, su quello dello Staff; un thread eliminato viene saltato. */
    protected async forEachThread(
        guild: Guild,
        ticket: Ticket,
        action: (thread: AnyThreadChannel, isPublic: boolean) => Promise<void>,
    ): Promise<void> {
        const threads: [string | null, boolean][] = [[ticket.publicThreadId, true], [ticket.privateThreadId, false]];
        for (const [threadId, isPublic] of threads) {
            if (!threadId) continue;

            let thread: AnyThreadChannel;
            try {
                thread = await this.fetchThread(guild, threadId);
            } catch (error) {
                console.warn(`[TicketSupportManager] Thread ${threadId} del ticket ${ticket.id} non trovato:`, error);
                continue;
            }
            await action(thread, isPublic);
        }
    }

    /** Embed con i dati del ticket; con `staff` mostra anche l'autore e il link al thread del membro. */
    protected async buildTicketEmbed(
        ticket: Ticket,
        { title, footer, staff = false }: { title: string; footer?: string; staff?: boolean },
    ): Promise<EmbedBuilder> {
        const embed = new EmbedBuilder()
            .setTitle(title)
            .setDescription(ticket.reason.slice(0, 4000))
            .addFields(
                { name: '🧭 Sezione', value: ticket.sectionName, inline: true },
                { name: '📅 Aperto il', value: time(new Date(ticket.createdAt), TimestampStyles.LongDateShortTime), inline: true },
            );

        if (staff) {
            embed.addFields(
                { name: '👤 Membro', value: `${userMention(ticket.memberDiscordId)} (\`${ticket.memberUsername}\`)`, inline: true },
                { name: '🧵 Thread del membro', value: channelMention(ticket.publicThreadId), inline: true },
            );
        }
        if (footer) embed.setFooter({ text: footer });

        const color = await this.botMessageManager!.resolveColor('blue');
        if (color) embed.setColor(color);
        return embed;
    }

    protected async fetchTextChannel(guild: Guild, settingPath: string): Promise<TextChannel> {
        const channel = await this.botMessageManager!.fetchTextChannel(guild, settingPath);
        if (channel.type !== ChannelType.GuildText) {
            throw new Error(`il canale di '${settingPath}' deve essere un canale testuale, per poter ospitare thread privati`);
        }
        return channel;
    }

    protected async fetchThread(guild: Guild, threadId: string): Promise<AnyThreadChannel> {
        const channel = await guild.channels.fetch(threadId);
        if (!channel?.isThread()) {
            throw new Error(`thread ${threadId} non trovato`);
        }
        return channel;
    }

    protected async isThreadMember(thread: AnyThreadChannel, userId: string): Promise<boolean> {
        try {
            await thread.members.fetch({ member: userId });
            return true;
        } catch {
            return false;
        }
    }
}

/** Operazione sul ticket non ammessa, con un messaggio da mostrare così com'è allo Staff. */
export class TicketSupportError extends Error {

    public constructor(message: string) {
        super(message);
        this.name = 'TicketSupportError';
    }
}
