import "reflect-metadata";
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import {
    EmbedBuilder,
    MessageFlags,
    ModalSubmitInteraction,
    roleMention,
    ThreadAutoArchiveDuration,
    User,
} from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { SettingsManager } from '../../managers/SettingsManager';
import { MemberGroupPostManager } from '../../managers/MemberGroupPostManager';
import {
    FindGroupManager,
    LFG_DESCRIPTION_INPUT_ID,
    LFG_GAME_INPUT_ID,
    LFG_GAMES,
    LFG_GAMES_REASON,
    LFG_MODAL_PREFIX,
    LfgReason,
} from '../../managers/FindGroupManager';

/** Lunghezza massima del nome di un thread consentita da Discord. */
const THREAD_NAME_MAX_LENGTH = 100;

/** Dati inseriti nella modale, già risolti nelle label da mostrare. */
interface LfgAnnouncement {
    reason: LfgReason;
    /** Gioco scelto, `null` se il motivo non è la ricerca di giocatori. */
    game: typeof LFG_GAMES[number] | null;
    /** ID del ruolo da taggare nel messaggio: quello del gioco, o quello associato al motivo. */
    roleId: string;
    description: string;
}

/**
 * Pubblica l'annuncio di ricerca gruppo nel canale find_group, con il relativo thread di discussione, e lo registra
 * sulle API. Se la registrazione fallisce, messaggio e thread vengono rimossi: un annuncio senza record non verrebbe
 * mai ritrovato né ripulito.
 */
@autoInjectable()
export class LfgModalSubmitHandler extends InteractionHandler {

    public constructor(
        context: InteractionHandler.LoaderContext,
        options: InteractionHandler.Options,
        protected settingsManager?: SettingsManager,
        protected findGroupManager?: FindGroupManager,
        protected memberGroupPostManager?: MemberGroupPostManager,
    ) {
        super(context, {
            ...options,
            interactionHandlerType: InteractionHandlerTypes.ModalSubmit,
        });
    }

    public override parse(interaction: ModalSubmitInteraction) {
        const reason = this.findGroupManager!.parseLfgReason(interaction.customId, LFG_MODAL_PREFIX);
        return reason ? this.some(reason) : this.none();
    }

    public override async run(interaction: ModalSubmitInteraction, reason: LfgReason) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        try {
            const announcement = this.readAnnouncement(interaction, reason);
            if (!announcement) {
                await interaction.editReply(
                    '❌ L\'annuncio non è stato creato perché non hai selezionato nessun titolo di gioco. '
                    + 'Riprova scegliendo il gioco per cui cerchi persone.',
                );
                return;
            }

            const channel = await this.findGroupManager!.fetchFindGroupChannel();
            const author = interaction.user;
            // Nome mostrato nel server (soprannome, altrimenti nome visualizzato o username)
            const authorName = interaction.inCachedGuild() ? interaction.member.displayName : author.displayName;

            // Verifica ripetuta all'invio: la modale potrebbe essere stata aperta più volte prima di pubblicare
            const activePost = await this.findGroupManager!.findActiveAnnouncement(channel, author.id);
            if (activePost) {
                await interaction.editReply(this.findGroupManager!.activeAnnouncementError(channel, activePost));
                return;
            }

            const message = await channel.send({
                content: `${author} ha creato un nuovo annuncio per ${roleMention(announcement.roleId)}!`,
                embeds: [await this.buildEmbed(author, authorName, announcement)],
                allowedMentions: { users: [author.id], roles: [announcement.roleId] },
            });

            // Il thread nasce dal messaggio dell'annuncio e ne condivide l'ID: dal record si ritrovano entrambi
            const thread = await message.startThread({
                name: this.buildThreadName(authorName, announcement),
                autoArchiveDuration: ThreadAutoArchiveDuration.OneDay,
            });

            try {
                await this.memberGroupPostManager!.create({
                    memberDiscordId: author.id,
                    memberUsername: author.username,
                    type: announcement.reason.type,
                    game: announcement.game?.value ?? null,
                    content: announcement.description,
                    discordThreadId: thread.id,
                });
            } catch (error) {
                await thread.delete('Registrazione dell\'annuncio cerca gruppo non riuscita').catch(() => undefined);
                await message.delete().catch(() => undefined);
                throw error;
            }

            await interaction.editReply(`✅ Annuncio pubblicato! Puoi seguire la discussione qui: ${thread}`);
        } catch (error) {
            console.error('[LfgModalSubmitHandler] Errore durante la pubblicazione dell\'annuncio:', error);
            await interaction.editReply('❌ Non è stato possibile pubblicare l\'annuncio, riprova più tardi.');
        }
    }

    /** Legge i dati della modale; ritorna `null` se si cercano giocatori senza aver scelto un gioco. */
    protected readAnnouncement(interaction: ModalSubmitInteraction, reason: LfgReason): LfgAnnouncement | null {
        const description = interaction.fields.getTextInputValue(LFG_DESCRIPTION_INPUT_ID).trim();

        // Il gioco è presente solo nella modale di chi cerca giocatori, e in quel caso è obbligatorio
        if (reason.value !== LFG_GAMES_REASON) {
            return { reason, game: null, roleId: reason.topic!, description };
        }

        const [gameValue] = interaction.fields.getStringSelectValues(LFG_GAME_INPUT_ID);
        const game = LFG_GAMES.find(({ value }) => value === gameValue && value !== 'none');
        if (!game) return null;

        return { reason, game, roleId: game.role!, description };
    }

    /** L'embed riporta solo autore e descrizione: ruolo e thread sono già nel messaggio. */
    protected async buildEmbed(author: User, authorName: string, announcement: LfgAnnouncement): Promise<EmbedBuilder> {
        return new EmbedBuilder()
            .setColor(await this.settingsManager!.getPrimaryColor())
            .setTitle(`Annuncio di ${authorName}`)
            .setThumbnail(author.displayAvatarURL({ size: 256 }))
            .setDescription(announcement.description);
    }

    protected buildThreadName(authorName: string, announcement: LfgAnnouncement): string {
        const parts = [`Annuncio di ${authorName}`, announcement.reason.label];
        if (announcement.game) parts.push(announcement.game.label);

        const name = parts.join(' - ');
        return name.length > THREAD_NAME_MAX_LENGTH ? `${name.slice(0, THREAD_NAME_MAX_LENGTH - 1)}…` : name;
    }
}
