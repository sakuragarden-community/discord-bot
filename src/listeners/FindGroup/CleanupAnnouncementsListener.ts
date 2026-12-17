import "reflect-metadata";
import { Cron } from '@sapphire/cron';
import { Listener } from '@sapphire/framework';
import { Events } from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { FindGroupManager, LFG_MAX_AGE_MS } from '../../managers/FindGroupManager';

/** Allo scoccare di ogni ora. */
const CLEANUP_CRON = new Cron('0 * * * *');

/**
 * Avvia la pulizia oraria degli annunci del canale find_group più vecchi di {@link LFG_MAX_AGE_MS}: gli annunci scaduti
 * si ritrovano sulle API e vengono eliminati da Discord (thread e messaggio) e dalle API.
 */
@autoInjectable()
export class CleanupAnnouncementsListener extends Listener {

    public constructor(
        context: Listener.LoaderContext,
        options: Listener.Options,
        protected findGroupManager?: FindGroupManager,
    ) {
        super(context, {
            ...options,
            event: Events.ClientReady,
            once: true,
        });
    }

    public override run() {
        this.scheduleNext();
    }

    protected scheduleNext() {
        const delay = CLEANUP_CRON.next().getTime() - Date.now();
        setTimeout(async () => {
            try {
                await this.cleanup();
            } catch (error) {
                console.error('[CleanupAnnouncementsListener] Errore durante la pulizia degli annunci:', error);
            }
            this.scheduleNext();
        }, delay);
    }

    protected async cleanup() {
        const channel = await this.findGroupManager!.fetchFindGroupChannel();
        const expired = await this.findGroupManager!.findExpiredAnnouncements(new Date(Date.now() - LFG_MAX_AGE_MS));

        // Un annuncio che non si riesce a eliminare non blocca gli altri: ci si riprova all'ora successiva
        for (const post of expired) {
            try {
                await this.findGroupManager!.deleteAnnouncement(channel, post, 'Annuncio cerca gruppo scaduto');
            } catch (error) {
                console.error(`[CleanupAnnouncementsListener] Errore durante l'eliminazione dell'annuncio ${post.id}:`, error);
            }
        }
    }
}
