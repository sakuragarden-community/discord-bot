import "reflect-metadata";
import { autoInjectable } from 'tsyringe';

/** Fuso orario in cui lo Staff inserisce le date e in cui gira il cron delle notizie. */
export const EVENTS_TIME_ZONE = 'Europe/Rome';

/** Parti di data e ora di un istante, lette nel fuso orario indicato. */
interface ZonedParts {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
}

/** Ora (nel fuso orario degli eventi) in cui il cron giornaliero pubblica le notizie. */
export const EVENT_NEWS_HOUR = 12;

/** Giorni di anticipo con cui viene pubblicata la notizia della settimana prima. */
export const EVENT_NEWS_WEEK_BEFORE_DAYS = 7;

/** Date e orari degli eventi, interpretati e formattati nel fuso orario {@link EVENTS_TIME_ZONE}. */
@autoInjectable()
export class EventScheduleManager {

    protected getZonedParts(date: Date, timeZone: string): ZonedParts {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone,
            hourCycle: 'h23',
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: 'numeric',
            minute: 'numeric',
            second: 'numeric',
        }).formatToParts(date);

        const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)!.value);
        return {
            year: get('year'),
            month: get('month'),
            day: get('day'),
            hour: get('hour'),
            minute: get('minute'),
            second: get('second'),
        };
    }

    /** Scarto in millisecondi fra l'ora locale del fuso e UTC nell'istante indicato (es. +1h per Roma in inverno). */
    protected getTimeZoneOffset(date: Date, timeZone: string): number {
        const { year, month, day, hour, minute, second } = this.getZonedParts(date, timeZone);
        const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
        return asUtc - (date.getTime() - date.getMilliseconds());
    }

    /**
     * Istante corrispondente a data e ora locali del fuso indicato. Gli overflow vengono normalizzati come in
     * `Date.UTC` (es. il giorno 32 diventa il primo del mese successivo).
     */
    public zonedTimeToUtc(year: number, month: number, day: number, hour: number, minute: number,
                                   timeZone: string = EVENTS_TIME_ZONE): Date {
        const wallClock = Date.UTC(year, month - 1, day, hour, minute);
        // Lo scarto va ricalcolato sull'istante ottenuto: a cavallo del cambio d'ora quello iniziale è sbagliato
        const firstGuess = wallClock - this.getTimeZoneOffset(new Date(wallClock), timeZone);
        return new Date(wallClock - this.getTimeZoneOffset(new Date(firstGuess), timeZone));
    }

    /** Mezzanotte del giorno di `date` più `offsetDays`, nel fuso orario degli eventi. */
    public startOfZonedDay(date: Date, offsetDays = 0): Date {
        const { year, month, day } = this.getZonedParts(date, EVENTS_TIME_ZONE);
        return this.zonedTimeToUtc(year, month, day + offsetDays, 0, 0);
    }

    /** Istante in cui il cron pubblica la notizia della settimana prima: alle 12:00 di 7 giorni prima dell'evento. */
    public getWeekBeforeNewsTime(plannedAt: Date): Date {
        const { year, month, day } = this.getZonedParts(plannedAt, EVENTS_TIME_ZONE);
        return this.zonedTimeToUtc(year, month, day - EVENT_NEWS_WEEK_BEFORE_DAYS, EVENT_NEWS_HOUR, 0);
    }

    /** Istante in cui il cron pubblica il promemoria del giorno stesso: alle 12:00 del giorno dell'evento. */
    public getSameDayNewsTime(plannedAt: Date): Date {
        const { year, month, day } = this.getZonedParts(plannedAt, EVENTS_TIME_ZONE);
        return this.zonedTimeToUtc(year, month, day, EVENT_NEWS_HOUR, 0);
    }

    /**
     * Interpreta una data nel formato `GG/MM/AAAA HH:MM`, nel fuso orario degli eventi.
     * Ritorna `null` se il formato non è rispettato o la data non esiste (es. 31/02).
     */
    public parsePlannedAt(input: string): Date | null {
        const match = input.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2})[:.](\d{2})$/);
        if (!match) return null;

        const [day, month, year, hour, minute] = match.slice(1).map(Number);
        if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;

        const date = this.zonedTimeToUtc(year, month, day, hour, minute);
        const parts = this.getZonedParts(date, EVENTS_TIME_ZONE);
        // Una data inesistente viene normalizzata in un'altra: il confronto la scarta
        if (parts.day !== day || parts.month !== month || parts.year !== year) return null;

        return date;
    }

    /** Ora nel formato `HH:MM`, nel fuso orario degli eventi. */
    public formatZonedTime(date: Date): string {
        return new Intl.DateTimeFormat('it-IT', {
            timeZone: EVENTS_TIME_ZONE,
            hour: '2-digit',
            minute: '2-digit',
        }).format(date);
    }

    /** Data estesa senza anno, es. `sabato 21 novembre`, nel fuso orario degli eventi. */
    public formatZonedLongDate(date: Date): string {
        return new Intl.DateTimeFormat('it-IT', {
            timeZone: EVENTS_TIME_ZONE,
            weekday: 'long',
            day: 'numeric',
            month: 'long',
        }).format(date);
    }

    /** Data e ora nel formato `GG/MM/AAAA HH:MM`, nel fuso orario degli eventi. */
    public formatZonedDateTime(date: Date): string {
        const { year, month, day } = this.getZonedParts(date, EVENTS_TIME_ZONE);
        const pad = (value: number) => String(value).padStart(2, '0');
        return `${pad(day)}/${pad(month)}/${year} ${this.formatZonedTime(date)}`;
    }
}
