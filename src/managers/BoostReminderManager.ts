import "reflect-metadata";
import { container } from '@sapphire/framework';
import { ChannelType, EmbedBuilder, roleMention } from 'discord.js';
import * as fs from 'fs';
import { autoInjectable } from 'tsyringe';
import { EventScheduleManager } from './EventScheduleManager';
import { SettingsManager } from './SettingsManager';

const REMINDER_TEMPLATE = 'setup/content/donate/reminder.md';

/** Ora (nel fuso orario italiano) in cui viene pubblicato il promemoria. */
export const BOOST_REMINDER_HOUR = 12;

/** Ogni quanti giorni viene pubblicato il promemoria. */
export const BOOST_REMINDER_INTERVAL_DAYS = 6;

/**
 * Primo giorno di pubblicazione, da cui si contano gli intervalli: un cron non sa ripetersi ogni N giorni a cavallo
 * dei mesi, quindi gira ogni giorno e pubblica solo nei giorni multipli dell'intervallo a partire da questa data.
 */
export const BOOST_REMINDER_START = new Date('2026-12-05T12:00:00+01:00');

const DAY_MS = 24 * 60 * 60 * 1000;

/** Promemoria periodico nel canale principale che invita la community a potenziare il server. */
@autoInjectable()
export class BoostReminderManager {

    public constructor(
        protected settingsManager?: SettingsManager,
        protected eventScheduleManager?: EventScheduleManager,
    ) {}

    /** Indica se nel giorno di `date` (ora italiana) va pubblicato il promemoria. */
    public isReminderDay(date: Date): boolean {
        const today = this.eventScheduleManager!.startOfZonedDay(date).getTime();
        const start = this.eventScheduleManager!.startOfZonedDay(BOOST_REMINDER_START).getTime();
        // Arrotondato: con il cambio dell'ora legale un giorno dura 23 o 25 ore
        const days = Math.round((today - start) / DAY_MS);
        return days >= 0 && days % BOOST_REMINDER_INTERVAL_DAYS === 0;
    }

    /** Costruisce l'embed del promemoria, con il ruolo "Sostenitore" menzionato se configurato. */
    public async buildReminderEmbed(): Promise<EmbedBuilder> {
        const [supporterRoleId, color] = await Promise.all([
            this.settingsManager!.getSupporterRoleId(),
            this.settingsManager!.getVioletColor(),
        ]);

        const supporter = supporterRoleId ? roleMention(supporterRoleId) : '***"Sostenitore"***';
        const description = fs.readFileSync(REMINDER_TEMPLATE, 'utf-8').replace('{{supporter}}', supporter);

        return new EmbedBuilder()
            .setTitle(':gem: Supporta Sakura Garden con un potenziamento!')
            .setColor(color)
            .setDescription(description);
    }

    /** Pubblica il promemoria nel canale principale, configurato in `general/channels/main`. */
    public async sendReminder(): Promise<void> {
        const channelId = await this.settingsManager!.getMainChannelId();
        if (!channelId) {
            throw new Error("configurazione 'general/channels/main' non definita");
        }

        const channel = await container.client.channels.fetch(channelId);
        if (channel?.type !== ChannelType.GuildText) {
            throw new Error(`canale ${channelId} non trovato o non testuale`);
        }

        // La menzione del ruolo nell'embed non notifica nessuno: si disattivano comunque i ping per sicurezza
        await channel.send({ embeds: [await this.buildReminderEmbed()], allowedMentions: { parse: [] } });
    }
}
