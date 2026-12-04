import "reflect-metadata";
import { Listener } from '@sapphire/framework';
import { Events } from 'discord.js';
import cron from 'node-cron';
import { autoInjectable } from 'tsyringe';
import { BOOST_REMINDER_HOUR, BoostReminderManager } from '../../managers/BoostReminderManager';
import { EVENTS_TIME_ZONE } from '../../managers/EventScheduleManager';

/** Ogni giorno alle 12:00 ora italiana: il promemoria parte solo nei giorni previsti (vedi {@link BoostReminderManager}). */
const REMINDER_CRON = `0 ${BOOST_REMINDER_HOUR} * * *`;

/**
 * Ogni 6 giorni alle 12:00 pubblica nel canale principale il promemoria che invita a potenziare il server.
 * Se il bot non è attivo in quel momento, il promemoria del giorno non viene recuperato.
 */
@autoInjectable()
export class BoostReminderListener extends Listener {

    public constructor(
        context: Listener.LoaderContext,
        options: Listener.Options,
        protected boostReminderManager?: BoostReminderManager,
    ) {
        super(context, {
            ...options,
            event: Events.ClientReady,
            once: true,
        });
    }

    public override run() {
        cron.schedule(REMINDER_CRON, async () => {
            try {
                if (!this.boostReminderManager!.isReminderDay(new Date())) return;
                await this.boostReminderManager!.sendReminder();
            } catch (error) {
                console.error('[BoostReminderListener] Errore durante la pubblicazione del promemoria:', error);
            }
        }, { name: 'boost-reminder', timezone: EVENTS_TIME_ZONE, noOverlap: true });
    }
}
