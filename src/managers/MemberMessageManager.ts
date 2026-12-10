import "reflect-metadata";
import { APIEmbedField, ColorResolvable, EmbedBuilder, escapeMarkdown, GuildMember, hyperlink, PartialGuildMember, User } from "discord.js";
import * as fs from "fs";
import { autoInjectable } from "tsyringe";
import { Member } from "./MemberManager";
import { SettingsManager } from "./SettingsManager";

const WELCOME_TEMPLATE = "messages/welcome_private.md";

/** Dati per costruire la notifica allo Staff su ingresso/uscita di un membro. */
export interface MemberNotificationOptions {
    /** Utente Discord ricevuto dall'evento (usato solo per menzione e avatar). */
    user: User;
    /** Record del membro sulle API Kodama, `null` se non disponibile. */
    member: Member | null;
    title: string;
    description: string;
    color: ColorResolvable;
    /** Nomi dei ruoli posseduti dal membro, riportati in un campo dedicato se presenti. */
    roles?: string[];
}

/** Messaggi legati ai membri: benvenuto in privato e notifiche di ingresso/uscita per lo Staff. */
@autoInjectable()
export class MemberMessageManager {

    public constructor(
        protected settingsManager?: SettingsManager,
    ) {}

    /** Costruisce l'embed del messaggio di benvenuto inviato in privato ai nuovi membri. */
    public async buildWelcomeEmbed(member: GuildMember): Promise<EmbedBuilder> {
        const [menuChannelId, presentationsChannelId, supportChannelId, primaryColor] = await Promise.all([
            this.settingsManager!.getMenuChannelId(),
            this.settingsManager!.getPresentationsChannelId(),
            this.settingsManager!.getSupportChannelId(),
            this.settingsManager!.getPrimaryColor(),
        ]);

        const welcomeMessage = fs.readFileSync(WELCOME_TEMPLATE, "utf-8")
            .replace('{{new_member}}', member.toString())
            .replace('{{menu}}', `<#${menuChannelId}>`)
            .replace('{{presentations}}', `<#${presentationsChannelId}>`)
            .replace('{{support}}', `<#${supportChannelId}>`);

        return new EmbedBuilder()
            .setTitle('Grazie per essere entrato in Sakura Garden!')
            .setColor(primaryColor)
            .setDescription(welcomeMessage)
            .setImage('https://sakuragarden.it/images/wprivato.png');
    }

    /** Invia in privato al membro il messaggio di benvenuto. */
    public async sendWelcomeMessage(member: GuildMember): Promise<void> {
        const embed = await this.buildWelcomeEmbed(member);
        await member.send({ embeds: [embed] });
    }

    /** Costruisce l'embed di notifica per lo Staff, con lo stesso stile per ingressi e uscite. */
    public buildNotificationEmbed(options: MemberNotificationOptions): EmbedBuilder {
        const { user, member, title, description, color, roles } = options;

        const fields: APIEmbedField[] = [
            { name: '👤 Utente', value: escapeMarkdown(member?.username ?? user.username), inline: true },
            { name: '📥 Ingresso', value: this.formatDate(member?.joinedAt), inline: true },
        ];
        // Senza una data di uscita il membro è al primo ingresso: la voce sarebbe sempre vuota
        if (member?.leftAt) {
            fields.push({ name: '📤 Uscita', value: this.formatDate(member.leftAt), inline: true });
        }
        if (roles?.length) {
            fields.push({ name: '🎭 Ruoli', value: this.formatRoles(roles) });
        }
        // Il footer non supporta i link: l'ID, cliccabile verso il profilo, sta in un campo dedicato
        fields.push({ name: '🆔 Discord ID', value: hyperlink(user.id, `https://discord.com/users/${user.id}`) });
        // La presentazione (URL del topic nel forum) viene riportata solo se il membro l'ha scritta
        const presentation = member?.presentation?.trim();
        if (presentation) {
            fields.push({ name: '🔗 Link utili', value: hyperlink('Presentazione', presentation) });
        }

        return new EmbedBuilder()
            .setTitle(title)
            .setColor(color)
            .setDescription(description)
            .setThumbnail(user.displayAvatarURL({ size: 512 }))
            .addFields(fields)
            .setTimestamp();
    }

    /** Notifica di ingresso: nuovo arrivo o, se `returning`, rientro di un ex membro. */
    public async buildJoinNotificationEmbed(user: User, member: Member | null, returning: boolean): Promise<EmbedBuilder> {
        const username = member?.username ?? user.username;
        return this.buildNotificationEmbed({
            user,
            member,
            title: returning ? '🌸 Bentornato in giardino!' : '🌱 Nuovo arrivo in giardino!',
            description: returning
                ? `**${username}** è tornato nel server! Diamogli di nuovo il benvenuto 👋`
                : `**${username}** è appena entrato nel server! Diamogli un caloroso benvenuto 👋`,
            color: await this.settingsManager!.getPrimaryColor(),
        });
    }

    /** Notifica di uscita: abbandono volontario o, se `banned`, ban dal server. */
    public async buildExitNotificationEmbed(user: User, member: Member | null, banned: boolean, roles: string[]): Promise<EmbedBuilder> {
        const username = member?.username ?? user.username;
        return this.buildNotificationEmbed({
            user,
            member,
            title: banned ? '🔨 Un fiore è stato estirpato' : '🍂 Un fiore ha lasciato il giardino',
            description: banned
                ? `**${username}** è stato bannato dal server.`
                : `**${username}** è appena uscito dal server. Alla prossima! 👋`,
            color: banned
                ? await this.settingsManager!.getErrorColor()
                : await this.settingsManager!.getAlertColor(),
            roles,
        });
    }

    /** Nomi dei ruoli del membro, dal più alto al più basso, escluso @everyone. */
    public getRoleNames(member: GuildMember | PartialGuildMember): string[] {
        return member.roles.cache
            .filter(role => role.id !== member.guild.id)
            .sort((a, b) => b.position - a.position)
            .map(role => role.name);
    }

    /** Unisce i nomi dei ruoli con ` | `, troncando entro il limite di 1024 caratteri di un campo embed. */
    protected formatRoles(roles: string[]): string {
        const value = roles.map(role => escapeMarkdown(role)).join(' | ');
        return value.length > 1024 ? `${value.slice(0, 1021)}...` : value;
    }

    /** Formatta una data ISO come timestamp Discord, o `N/D` se assente. */
    protected formatDate(value: string | null | undefined): string {
        if (!value) return 'N/D';
        return `<t:${Math.floor(new Date(value).getTime() / 1000)}:f>`;
    }
}
