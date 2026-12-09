import "reflect-metadata";
import { APIEmbedField, ColorResolvable, EmbedBuilder, escapeMarkdown, GuildMember, hyperlink, User } from "discord.js";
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
        // La presentazione viene riportata solo se il membro l'ha scritta
        if (member?.presentation?.trim()) {
            fields.push({ name: '🗣 Presentazione', value: member.presentation });
        }
        if (roles?.length) {
            fields.push({ name: '🎭 Ruoli', value: this.formatRoles(roles) });
        }
        fields.push(
            // Il footer non supporta i link: ID e collegamento al profilo stanno in un campo dedicato
            { name: '🆔 Discord ID', value: `${user.id} • ${hyperlink('Link', `https://discord.com/users/${user.id}`)}` },
        );

        return new EmbedBuilder()
            .setTitle(title)
            .setColor(color)
            .setDescription(description)
            .setThumbnail(user.displayAvatarURL({ size: 512 }))
            .addFields(fields)
            .setTimestamp();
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
