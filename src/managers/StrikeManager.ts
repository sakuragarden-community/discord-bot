import "reflect-metadata";
import { autoInjectable } from "tsyringe";
import { ApiManager, PageResponse } from "./ApiManager";
import { RuleSummary } from "./RuleSetManager";

/** Gravità di un'infrazione: lieve, media, grave. */
export type StrikeSeverity = "MINOR" | "MODERATE" | "SEVERE";

/** Tipo di provvedimento: richiamo in privato, timeout, kick, ban. */
export type PenaltyType = "WARNING" | "DELETE_MESSAGES" | "TIMEOUT" | "KICK" | "BAN";

/** Provvedimento esposto dalle API. */
export interface Penalty {
    id: number;
    strikeId: number;
    /** Momento dell'infrazione per cui è stato applicato. */
    committedAt: string;
    type: PenaltyType;
    /** Durata in giorni, `null` se il provvedimento non ne ha una. */
    durationDays: number | null;
}

/** Infrazione esposta dalle API. */
export interface Strike {
    id: number;
    /** `null` solo per le infrazioni migrate dal vecchio log scritto a mano. */
    memberDiscordId: string | null;
    memberUsername: string;
    committedAt: string;
    staffDiscordId: string | null;
    staffUsername: string | null;
    reason: string;
    severity: StrikeSeverity;
    /** Array JSON stringato di {@link RecordedMessage}. */
    messages: string | null;
    rules: RuleSummary[];
    penalties: Penalty[];
}

/** Messaggio registrato durante l'assegnazione di un'infrazione, salvato nel campo `messages`. */
export interface RecordedMessage {
    id: string;
    channelId: string;
    url: string;
    authorId: string;
    authorUsername: string;
    content: string;
    createdAt: string;
    attachments: string[];
}

/** Payload di creazione e aggiornamento (semantica `PUT`). */
export interface StrikeRequest {
    memberDiscordId: string;
    memberUsername: string;
    committedAt?: string;
    staffDiscordId: string;
    staffUsername: string;
    reason: string;
    severity: StrikeSeverity;
    messages?: string | null;
    ruleIds?: number[];
    penalties: { type: PenaltyType; durationDays?: number | null }[];
}

/** Filtri e paginazione delle liste di infrazioni e provvedimenti. */
export interface StrikeListParams {
    /** Membro per Discord ID. */
    discordId?: string;
    /** Membro per username: riconosce le infrazioni migrate senza Discord ID. */
    username?: string;
    page?: number;
    size?: number;
    sort?: string;
}

/** Manager delle API REST di infrazioni (`Strike`) e provvedimenti (`Penalty`). */
@autoInjectable()
export class StrikeManager {

    protected static readonly BASE_PATH = "/api/v1/strikes";
    protected static readonly PENALTIES_PATH = "/api/v1/penalties";

    public constructor(
        protected apiManager?: ApiManager,
    ) {}

    /** `GET /strikes` — lista paginata in ordine cronologico, filtrabile per membro. */
    public async list(params: StrikeListParams = {}): Promise<PageResponse<Strike>> {
        return this.apiManager!.request<PageResponse<Strike>>({
            method: "GET",
            url: StrikeManager.BASE_PATH,
            params,
        });
    }

    /** Scorre tutte le pagine e ritorna l'elenco completo delle infrazioni. */
    public async listAll(params: Omit<StrikeListParams, "page"> = {}): Promise<Strike[]> {
        return this.apiManager!.fetchAllPages((page) => this.list({ size: 100, ...params, page }));
    }

    /** `GET /penalties` — provvedimenti di un membro, senza le infrazioni. */
    public async listPenalties(params: StrikeListParams = {}): Promise<PageResponse<Penalty>> {
        return this.apiManager!.request<PageResponse<Penalty>>({
            method: "GET",
            url: StrikeManager.PENALTIES_PATH,
            params,
        });
    }

    /** Scorre tutte le pagine e ritorna l'elenco completo dei provvedimenti. */
    public async listAllPenalties(params: Omit<StrikeListParams, "page"> = {}): Promise<Penalty[]> {
        return this.apiManager!.fetchAllPages((page) => this.listPenalties({ size: 100, ...params, page }));
    }

    /** `POST /strikes` — creazione, con i provvedimenti. */
    public async create(strike: StrikeRequest): Promise<Strike> {
        return this.apiManager!.request<Strike>({
            method: "POST",
            url: StrikeManager.BASE_PATH,
            data: strike,
        });
    }
}
