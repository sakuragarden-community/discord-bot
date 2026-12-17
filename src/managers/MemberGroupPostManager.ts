import "reflect-metadata";
import { autoInjectable } from "tsyringe";
import { ApiManager, KodamaApiError, PageResponse } from "./ApiManager";

/** Tipo di annuncio del cerca gruppo. */
export type MemberGroupPostType = "SOCIAL" | "ART" | "GAMES";

/** Annuncio del cerca gruppo esposto dalle API. */
export interface MemberGroupPost {
    id: number;
    memberDiscordId: string;
    memberUsername: string;
    type: MemberGroupPostType;
    /** Valore del gioco scelto, presente solo negli annunci `GAMES`. */
    game: string | null;
    content: string;
    /** Thread dell'annuncio: ha lo stesso ID del messaggio da cui nasce. */
    discordThreadId: string;
    createdAt: string;
}

/** Payload di registrazione di un annuncio già pubblicato. */
export interface MemberGroupPostCreateRequest {
    memberDiscordId: string;
    memberUsername: string;
    type: MemberGroupPostType;
    game?: string | null;
    content: string;
    discordThreadId: string;
}

/** Filtri e paginazione della lista degli annunci. */
export interface MemberGroupPostListParams {
    memberDiscordId?: string;
    /** Istante ISO-8601: solo gli annunci pubblicati prima (esclusivo). */
    createdBefore?: string;
    page?: number;
    size?: number;
    sort?: string;
}

/** Manager delle API REST degli annunci del cerca gruppo. */
@autoInjectable()
export class MemberGroupPostManager {

    protected static readonly BASE_PATH = "/api/v1/member-group-posts";

    public constructor(
        protected apiManager?: ApiManager,
    ) {}

    /** `GET /member-group-posts` — lista paginata, filtrabile per autore e data di pubblicazione. */
    public async list(params: MemberGroupPostListParams = {}): Promise<PageResponse<MemberGroupPost>> {
        return this.apiManager!.request<PageResponse<MemberGroupPost>>({
            method: "GET",
            url: MemberGroupPostManager.BASE_PATH,
            params,
        });
    }

    /** Tutte le pagine di {@link list}. */
    public async listAll(params: Omit<MemberGroupPostListParams, "page"> = {}): Promise<MemberGroupPost[]> {
        return this.apiManager!.fetchAllPages((page) => this.list({ ...params, page }));
    }

    /** `GET /member-group-posts/{id}`, ma ritorna `null` se l'annuncio non esiste. */
    public async findById(id: number): Promise<MemberGroupPost | null> {
        return this.nullIfNotFound(this.apiManager!.request<MemberGroupPost>({
            method: "GET",
            url: `${MemberGroupPostManager.BASE_PATH}/${id}`,
        }));
    }

    /** `GET /member-group-posts/by-thread/{threadId}`, ma ritorna `null` se il thread non è di un annuncio. */
    public async findByThreadId(threadId: string): Promise<MemberGroupPost | null> {
        return this.nullIfNotFound(this.apiManager!.request<MemberGroupPost>({
            method: "GET",
            url: `${MemberGroupPostManager.BASE_PATH}/by-thread/${encodeURIComponent(threadId)}`,
        }));
    }

    /** `POST /member-group-posts` — registrazione. */
    public async create(post: MemberGroupPostCreateRequest): Promise<MemberGroupPost> {
        return this.apiManager!.request<MemberGroupPost>({
            method: "POST",
            url: MemberGroupPostManager.BASE_PATH,
            data: post,
        });
    }

    /** `PUT /member-group-posts/{id}` — modifica del contenuto, l'unico campo modificabile. */
    public async updateContent(id: number, content: string): Promise<MemberGroupPost> {
        return this.apiManager!.request<MemberGroupPost>({
            method: "PUT",
            url: `${MemberGroupPostManager.BASE_PATH}/${id}`,
            data: { content },
        });
    }

    /** `DELETE /member-group-posts/{id}`; un annuncio già eliminato viene ignorato. */
    public async delete(id: number): Promise<void> {
        await this.nullIfNotFound(this.apiManager!.request<void>({
            method: "DELETE",
            url: `${MemberGroupPostManager.BASE_PATH}/${id}`,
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
