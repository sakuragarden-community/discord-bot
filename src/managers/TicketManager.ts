import "reflect-metadata";
import { autoInjectable } from "tsyringe";
import { ApiManager, KodamaApiError, PageResponse } from "./ApiManager";

/** Ticket di supporto esposto dalle API. */
export interface Ticket {
    id: number;
    memberDiscordId: string;
    memberUsername: string;
    sectionId: number;
    sectionName: string;
    reason: string;
    /** Modalità dell'ultimo membro dello Staff che ha partecipato, `null` finché nessuno partecipa. Riservata allo Staff. */
    proxy: boolean | null;
    isOpen: boolean;
    /** Thread del membro della community. */
    publicThreadId: string;
    /** Thread dello Staff in modalità proxy. */
    privateThreadId: string | null;
    createdAt: string;
    staff: { discordId: string; username: string }[];
}

/** Payload di apertura di un ticket. */
export interface TicketCreateRequest {
    memberDiscordId: string;
    memberUsername: string;
    sectionId: number;
    reason: string;
    publicThreadId: string;
}

/** Partecipazione di un membro dello Staff. */
export interface TicketJoinRequest {
    discordId: string;
    username: string;
    proxy: boolean;
    /** Obbligatorio in modalità proxy se il ticket non ha ancora un thread dello Staff. */
    privateThreadId?: string | null;
}

/** Filtri e paginazione della lista dei ticket. */
export interface TicketListParams {
    open?: boolean;
    memberDiscordId?: string;
    page?: number;
    size?: number;
    sort?: string;
}

/** Manager delle API REST dei ticket di supporto. */
@autoInjectable()
export class TicketManager {

    protected static readonly BASE_PATH = "/api/v1/tickets";

    public constructor(
        protected apiManager?: ApiManager,
    ) {}

    /** `GET /tickets` — lista paginata, filtrabile per stato e autore. */
    public async list(params: TicketListParams = {}): Promise<PageResponse<Ticket>> {
        return this.apiManager!.request<PageResponse<Ticket>>({
            method: "GET",
            url: TicketManager.BASE_PATH,
            params,
        });
    }

    /** `GET /tickets/{id}` — dettaglio per id. */
    public async getById(id: number): Promise<Ticket> {
        return this.apiManager!.request<Ticket>({
            method: "GET",
            url: `${TicketManager.BASE_PATH}/${id}`,
        });
    }

    /** `GET /tickets/by-thread/{threadId}`, ma ritorna `null` se il thread non appartiene a un ticket. */
    public async findByThreadId(threadId: string): Promise<Ticket | null> {
        try {
            return await this.apiManager!.request<Ticket>({
                method: "GET",
                url: `${TicketManager.BASE_PATH}/by-thread/${encodeURIComponent(threadId)}`,
            });
        } catch (error) {
            if (error instanceof KodamaApiError && error.status === 404) {
                return null;
            }
            throw error;
        }
    }

    /** `POST /tickets` — apertura. */
    public async create(ticket: TicketCreateRequest): Promise<Ticket> {
        return this.apiManager!.request<Ticket>({
            method: "POST",
            url: TicketManager.BASE_PATH,
            data: ticket,
        });
    }

    /** `POST /tickets/{id}/staff` — partecipazione di un membro dello Staff (`409` se il ticket è chiuso). */
    public async join(id: number, request: TicketJoinRequest): Promise<Ticket> {
        return this.apiManager!.request<Ticket>({
            method: "POST",
            url: `${TicketManager.BASE_PATH}/${id}/staff`,
            data: request,
        });
    }

    /** `POST /tickets/{id}/close` — chiusura (`409` se è già chiuso). */
    public async close(id: number): Promise<Ticket> {
        return this.apiManager!.request<Ticket>({
            method: "POST",
            url: `${TicketManager.BASE_PATH}/${id}/close`,
        });
    }

    /** `POST /tickets/{id}/reopen` — riapertura (`409` se è già aperto). */
    public async reopen(id: number): Promise<Ticket> {
        return this.apiManager!.request<Ticket>({
            method: "POST",
            url: `${TicketManager.BASE_PATH}/${id}/reopen`,
        });
    }
}
