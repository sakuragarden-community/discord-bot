import "reflect-metadata"
import { autoInjectable } from "tsyringe";
import { Listener } from '@sapphire/framework';
import {GuildMember} from "discord.js";
import {SettingsManager} from "../../managers/SettingsManager";
import {Member, MemberManager} from "../../managers/MemberManager";
import {MemberMessageManager} from "../../managers/MemberMessageManager";

@autoInjectable()
export class AddListener extends Listener {

    public constructor(
        context: Listener.LoaderContext,
        options: Listener.Options,
        protected settingsManager: SettingsManager,
        protected memberManager: MemberManager,
        protected memberMessageManager: MemberMessageManager,
    ) {
        super(context, {
            ...options,
            event: 'guildMemberAdd'
        });
    }

    public override async run(member: GuildMember) {
        await this.sendWelcomeMessage(member);

        try {
            await this.assignInitRoles(member);
        } catch (error) {
            console.error("Errore durante l'assegnazione dei ruoli iniziali:", error);
        }

        let record: Member | null = null;
        let returning = false;
        try {
            ({ record, returning } = await this.saveMember(member));
        } catch (error) {
            console.error("Errore durante la registrazione del membro sulle API Kodama:", error);
        }

        try {
            await this.notifyStaff(member, record, returning);
        } catch (error) {
            console.error("Errore durante l'invio della notifica di ingresso allo Staff:", error);
        }
    }

    /** Invia il messaggio di benvenuto in privato. */
    protected async sendWelcomeMessage(member: GuildMember) {
        try {
            await this.memberMessageManager.sendWelcomeMessage(member);
        } catch (error) {
            console.error(error);
        }
    }

    /** Assegna i ruoli iniziali configurati in `general/roles/init_ids`. */
    protected async assignInitRoles(member: GuildMember) {
        const roleIds = await this.settingsManager.getInitRoleIds();
        if (roleIds.length === 0) return;
        await member.roles.add(roleIds, "Ruoli iniziali all'ingresso nel server");
    }

    /**
     * Registra il membro sulle API Kodama; se il record esiste già (utente
     * rientrato) lo riattiva aggiornando la data di ingresso.
     */
    protected async saveMember(member: GuildMember): Promise<{ record: Member, returning: boolean }> {
        const joinedAt = (member.joinedAt ?? new Date()).toISOString();
        const existing = await this.memberManager.findByDiscordId(member.id);

        if (existing) {
            const record = await this.memberManager.patch(existing.id, {
                username: member.user.username,
                joinedAt,
                status: "ACTIVE",
            });
            return { record, returning: true };
        }

        const record = await this.memberManager.create({
            discordId: member.id,
            username: member.user.username,
            joinedAt,
            status: "ACTIVE",
        });
        return { record, returning: false };
    }

    /** Notifica allo Staff, nel canale server, l'ingresso del membro. */
    protected async notifyStaff(member: GuildMember, record: Member | null, returning: boolean) {
        const channelId = await this.settingsManager.getNewChannelId();
        if (!channelId) return;
        const channel = await member.guild.channels.fetch(channelId);
        if (!channel || !channel.isTextBased()) return;

        const embed = await this.memberMessageManager.buildJoinNotificationEmbed(member.user, record, returning);
        await channel.send({ embeds: [embed] });
    }

}
