import "reflect-metadata";
import { autoInjectable } from "tsyringe";
import { ApiManager, KodamaApiError, PageResponse } from "./ApiManager";

/** Tipo di stanza vocale. */
export type MemberVoiceChannelType = "CHILL" | "NSFW" | "FOCUS";

/** Stanza vocale creata da un membro, esposta dalle API. */
export interface MemberVoiceChannel {
    id: number;
    memberDiscordId: string;
    memberUsername: string;
    type: MemberVoiceChannelType;
    /** Numero massimo di partecipanti, `0` per nessun limite. */
    maxParticipants: number;
    /** Pubblico che può entrare nella stanza, `null` per tutta la community. */
    audienceId: number | null;
    discordChannelId: string;
    createdAt: string;
}

/** Payload di registrazione di una stanza già creata su Discord. */
export interface MemberVoiceChannelCreateRequest {
    memberDiscordId: string;
    memberUsername: string;
    type: MemberVoiceChannelType;
    maxParticipants: number;
    audienceId: number | null;
    discordChannelId: string;
}

/** Payload di modifica di una stanza: autore e canale non cambiano. */
export interface MemberVoiceChannelUpdateRequest {
    type: MemberVoiceChannelType;
    maxParticipants: number;
    audienceId: number | null;
}

/** Filtri e paginazione della lista delle stanze. */
export interface MemberVoiceChannelListParams {
    memberDiscordId?: string;
    page?: number;
    size?: number;
    sort?: string;
}

/** Manager delle API REST delle stanze vocali create dai membri. */
@autoInjectable()
export class MemberVoiceChannelManager {

    protected static readonly BASE_PATH = "/api/v1/member-voice-channels";

    public constructor(
        protected apiManager?: ApiManager,
    ) {}

    /** `GET /member-voice-channels` — lista paginata, filtrabile per autore. */
    public async list(params: MemberVoiceChannelListParams = {}): Promise<PageResponse<MemberVoiceChannel>> {
        return this.apiManager!.request<PageResponse<MemberVoiceChannel>>({
            method: "GET",
            url: MemberVoiceChannelManager.BASE_PATH,
            params,
        });
    }

    /** Tutte le pagine di {@link list}. */
    public async listAll(params: Omit<MemberVoiceChannelListParams, "page"> = {}): Promise<MemberVoiceChannel[]> {
        return this.apiManager!.fetchAllPages((page) => this.list({ ...params, page }));
    }

    /** `GET /member-voice-channels/{id}`, ma ritorna `null` se la stanza non esiste. */
    public async findById(id: number): Promise<MemberVoiceChannel | null> {
        return this.nullIfNotFound(this.apiManager!.request<MemberVoiceChannel>({
            method: "GET",
            url: `${MemberVoiceChannelManager.BASE_PATH}/${id}`,
        }));
    }

    /** `GET /member-voice-channels/by-channel/{channelId}`, ma ritorna `null` se il canale non è una stanza. */
    public async findByChannelId(channelId: string): Promise<MemberVoiceChannel | null> {
        return this.nullIfNotFound(this.apiManager!.request<MemberVoiceChannel>({
            method: "GET",
            url: `${MemberVoiceChannelManager.BASE_PATH}/by-channel/${encodeURIComponent(channelId)}`,
        }));
    }

    /** `POST /member-voice-channels` — registrazione. */
    public async create(channel: MemberVoiceChannelCreateRequest): Promise<MemberVoiceChannel> {
        return this.apiManager!.request<MemberVoiceChannel>({
            method: "POST",
            url: MemberVoiceChannelManager.BASE_PATH,
            data: channel,
        });
    }

    /** `PUT /member-voice-channels/{id}` — modifica di tipo, limite e pubblico. */
    public async update(id: number, channel: MemberVoiceChannelUpdateRequest): Promise<MemberVoiceChannel> {
        return this.apiManager!.request<MemberVoiceChannel>({
            method: "PUT",
            url: `${MemberVoiceChannelManager.BASE_PATH}/${id}`,
            data: channel,
        });
    }

    /** `DELETE /member-voice-channels/{id}`; una stanza già eliminata viene ignorata. */
    public async delete(id: number): Promise<void> {
        await this.nullIfNotFound(this.apiManager!.request<void>({
            method: "DELETE",
            url: `${MemberVoiceChannelManager.BASE_PATH}/${id}`,
        }));
    }

    protected async nullIfNotFound<T>(request: Promise<T>): Promise<T | null> {
        try {
            return await request;
        } catch (error) {
            if (error instanceof KodamaApiError && error.status === 404) {
                return null;
            }
            throw error;
        }
    }
}
