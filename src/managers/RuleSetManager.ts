import "reflect-metadata";
import { autoInjectable } from "tsyringe";
import { ApiManager, KodamaApiError, PageResponse } from "./ApiManager";
import { ListParams } from "./SectionManager";

/** Regola esposta dalle API: un articolo con i propri commi annidati, o un comma (senza figli). */
export interface Rule {
    id: number;
    /** Numero dell'articolo o lettera del comma, come salvato in database. */
    article: string;
    /** Riferimento completo, es. `1` o `1a`. */
    reference: string;
    content: string;
    /** Versione breve (max 60 caratteri); `null` se il set non è stato ancora risincronizzato. */
    shortContent: string | null;
    children: Rule[];
}

/** Set di regole esposto dalle API, con gli articoli ordinati per numero. */
export interface RuleSet {
    id: number;
    code: string;
    name: string;
    position: number;
    rules: Rule[];
}

/** Riferimento compatto a una regola, con il set di appartenenza (es. nelle infrazioni). */
export interface RuleSummary {
    id: number;
    ruleSetCode: string;
    ruleSetName: string;
    reference: string;
    content: string;
    /** Versione breve (max 60 caratteri); `null` se il set non è stato ancora risincronizzato. */
    shortContent: string | null;
}

/** Contenuto completo di un set da sincronizzare: per i commi `article` riporta anche l'articolo (es. `1a`). */
export interface RuleSetSyncRequest {
    name: string;
    position: number;
    rules: { article: string; content: string; shortContent: string }[];
}

/** Manager delle API REST dei set di regole (`RuleSet`). */
@autoInjectable()
export class RuleSetManager {

    protected static readonly BASE_PATH = "/api/v1/rule-sets";

    public constructor(
        protected apiManager?: ApiManager,
    ) {}

    /** `GET /rule-sets` — lista paginata, ordinata per posizione. */
    public async list(params: ListParams = {}): Promise<PageResponse<RuleSet>> {
        return this.apiManager!.request<PageResponse<RuleSet>>({
            method: "GET",
            url: RuleSetManager.BASE_PATH,
            params,
        });
    }

    /** Scorre tutte le pagine e ritorna l'elenco completo dei set. */
    public async listAll(params: Omit<ListParams, "page"> = {}): Promise<RuleSet[]> {
        return this.apiManager!.fetchAllPages((page) => this.list({ ...params, page }));
    }

    /** `PUT /rule-sets/by-code/{code}` — crea il set o lo allinea al contenuto inviato. */
    public async sync(code: string, request: RuleSetSyncRequest): Promise<RuleSet> {
        return this.apiManager!.request<RuleSet>({
            method: "PUT",
            url: `${RuleSetManager.BASE_PATH}/by-code/${encodeURIComponent(code)}`,
            data: request,
        });
    }

    /** `DELETE /rule-sets/by-code/{code}` — `409` se una delle regole è citata da un'infrazione. */
    public async delete(code: string): Promise<void> {
        await this.apiManager!.request<void>({
            method: "DELETE",
            url: `${RuleSetManager.BASE_PATH}/by-code/${encodeURIComponent(code)}`,
        });
    }

    /** Come `GET /rule-sets/by-code/{code}`, ma ritorna `null` se il set non esiste. */
    public async findByCode(code: string): Promise<RuleSet | null> {
        try {
            return await this.apiManager!.request<RuleSet>({
                method: "GET",
                url: `${RuleSetManager.BASE_PATH}/by-code/${encodeURIComponent(code)}`,
            });
        } catch (error) {
            if (error instanceof KodamaApiError && error.status === 404) {
                return null;
            }
            throw error;
        }
    }
}
