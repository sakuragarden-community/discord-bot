import "reflect-metadata";
import { autoInjectable } from "tsyringe";
import { ApiManager, KodamaApiError, PageResponse } from "./ApiManager";

/** Pubblico personale di un membro, esposto dalle API. */
export interface MemberVoiceChannelAudience {
    id: number;
    /** Chi ha creato il pubblico: l'unico che può modificarlo o eliminarlo. */
    memberDiscordId: string;
    memberUsername: string;
    /** Nome del pubblico, mostrato nelle select del bot. */
    label: string;
    /** Username Discord (non i soprannomi) dei membri del pubblico. */
    usernames: string[];
    createdAt: string;
}

/** Payload di creazione e modifica di un pubblico. */
export interface MemberVoiceChannelAudienceRequest {
    memberDiscordId: string;
    memberUsername: string;
    label: string;
    usernames: string[];
}

/** Filtri e paginazione della lista dei pubblici. */
export interface MemberVoiceChannelAudienceListParams {
    memberDiscordId?: string;
    page?: number;
    size?: number;
    sort?: string;
}

/**
 * Manager delle API REST dei pubblici delle stanze vocali. Le operazioni di
 * modifica ed eliminazione passano sempre il membro che le richiede: le API
 * rispondono `404` se il pubblico non è suo.
 */
@autoInjectable()
export class MemberVoiceChannelAudienceManager {

    protected static readonly BASE_PATH = "/api/v1/member-voice-channel-audiences";

    public constructor(
        protected apiManager?: ApiManager,
    ) {}

    /** `GET /member-voice-channel-audiences` — lista paginata, filtrabile per autore. */
    public async list(params: MemberVoiceChannelAudienceListParams = {}): Promise<PageResponse<MemberVoiceChannelAudience>> {
        return this.apiManager!.request<PageResponse<MemberVoiceChannelAudience>>({
            method: "GET",
            url: MemberVoiceChannelAudienceManager.BASE_PATH,
            params,
        });
    }

    /** Tutti i pubblici creati dal membro, dal meno recente. */
    public async listByMember(memberDiscordId: string): Promise<MemberVoiceChannelAudience[]> {
        return this.apiManager!.fetchAllPages((page) => this.list({ memberDiscordId, page, size: 100 }));
    }

    /** `GET /member-voice-channel-audiences/{id}`, ma ritorna `null` se il pubblico non esiste. */
    public async findById(id: number): Promise<MemberVoiceChannelAudience | null> {
        try {
            return await this.apiManager!.request<MemberVoiceChannelAudience>({
                method: "GET",
                url: `${MemberVoiceChannelAudienceManager.BASE_PATH}/${id}`,
            });
        } catch (error) {
            if (error instanceof KodamaApiError && error.status === 404) {
                return null;
            }
            throw error;
        }
    }

    /** `POST /member-voice-channel-audiences` — creazione. */
    public async create(audience: MemberVoiceChannelAudienceRequest): Promise<MemberVoiceChannelAudience> {
        return this.apiManager!.request<MemberVoiceChannelAudience>({
            method: "POST",
            url: MemberVoiceChannelAudienceManager.BASE_PATH,
            data: audience,
        });
    }

    /** `PUT /member-voice-channel-audiences/{id}` — modifica (`404` se il pubblico non è del membro). */
    public async update(id: number, audience: MemberVoiceChannelAudienceRequest): Promise<MemberVoiceChannelAudience> {
        return this.apiManager!.request<MemberVoiceChannelAudience>({
            method: "PUT",
            url: `${MemberVoiceChannelAudienceManager.BASE_PATH}/${id}`,
            data: audience,
        });
    }

    /**
     * `DELETE /member-voice-channel-audiences/{id}?memberDiscordId=` — eliminazione (`404` se il pubblico non è
     * del membro, `409` se una stanza vocale lo usa).
     */
    public async delete(id: number, memberDiscordId: string): Promise<void> {
        await this.apiManager!.request<void>({
            method: "DELETE",
            url: `${MemberVoiceChannelAudienceManager.BASE_PATH}/${id}`,
            params: { memberDiscordId },
        });
    }
}
