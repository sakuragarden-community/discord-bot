import "reflect-metadata";
import { EmbedBuilder, Guild, MessageCreateOptions } from 'discord.js';
import fs from 'fs';
import path from 'path';
import { autoInjectable } from 'tsyringe';
import { KodamaApiError } from './ApiManager';
import { BotMessageManager } from './BotMessageManager';
import { Rule, RuleSet, RuleSetManager } from './RuleSetManager';

export const RULES_FILE = 'setup/rules.json';
const CONTENT_DIR = 'setup/content';

/** Riferimento di una regola nel JSON: numero dell'articolo e, per un comma, la sua lettera (es. `1`, `1a`). */
const ARTICLE_PATTERN = /^\d{1,3}[a-z]?$/;

const SHORT_CONTENT_MAX_LENGTH = 60;
const EMBED_TITLE_MAX_LENGTH = 256;
const EMBED_DESCRIPTION_MAX_LENGTH = 4096;

/** Regola definita in rules.json. */
interface RulesFileRule {
    /** Articolo (`1`) o articolo seguito dalla lettera del comma (`1a`). */
    article: string;
    /** Percorso del file .md relativo a {@link CONTENT_DIR}. */
    content: string;
    /** Versione breve della regola, al massimo {@link SHORT_CONTENT_MAX_LENGTH} caratteri. */
    short_content: string;
}

/** Set di regole definito in rules.json. */
interface RulesFileSet {
    name: string;
    /** Path della configurazione con l'ID del canale in cui pubblicare il set. */
    channel: string;
    /** Nome del colore degli embed, risolto da `general/colors/<embedColor>`. */
    embedColor?: string;
    rules: RulesFileRule[];
}

type RulesFile = Record<string, RulesFileSet>;

/** Esito del setup di un set di regole. */
export interface RuleSetSetupResult {
    code: string;
    status: 'published' | 'deleted' | 'error';
    rules?: number;
    deleted?: number;
    published?: number;
    error?: string;
}

/**
 * Parser di `setup/rules.json`, dedicato alle regole: per ogni set allinea le regole sulle API (che ne ricavano
 * articoli, commi e relazioni) e poi ripubblica il set nel suo canale, un embed per articolo con i suoi commi.
 */
@autoInjectable()
export class RuleSetupManager {

    public constructor(
        protected ruleSetManager?: RuleSetManager,
        protected botMessageManager?: BotMessageManager,
    ) {}

    /** Identificativi dei set definiti in rules.json, per l'autocompletamento. */
    public getRuleSetCodes(): string[] {
        return Object.keys(this.loadRulesFile());
    }

    /**
     * Allestisce i set di rules.json, o solo quello indicato. Senza un set specifico vengono anche eliminati dalle API i
     * set non più presenti nel file. Ritorna `null` se il set richiesto non esiste.
     */
    public async setupRules(guild: Guild, code: string | null): Promise<RuleSetSetupResult[] | null> {
        const file = this.loadRulesFile();
        const codes = Object.keys(file);

        if (code && !(code in file)) return null;

        const results: RuleSetSetupResult[] = [];
        for (const current of code ? [code] : codes) {
            results.push(await this.setupRuleSet(guild, current, file[current], codes.indexOf(current)));
        }

        if (!code) {
            results.push(...await this.deleteRemovedRuleSets(codes));
        }
        return results;
    }

    /**
     * Sincronizza il set sulle API e solo se la sincronizzazione riesce lo ripubblica su Discord, così server e
     * database restano allineati (es. se le API rifiutano di eliminare una regola citata da un'infrazione).
     */
    protected async setupRuleSet(guild: Guild, code: string, definition: RulesFileSet, position: number): Promise<RuleSetSetupResult> {
        const result: RuleSetSetupResult = { code, status: 'published' };

        try {
            const rules = this.validateRules(definition);
            const ruleSet = await this.ruleSetManager!.sync(code, {
                name: definition.name,
                position,
                rules: rules.map((rule) => ({
                    article: rule.article,
                    content: this.loadContent(rule.content),
                    shortContent: rule.short_content.trim(),
                })),
            });
            result.rules = rules.length;

            const channel = await this.botMessageManager!.fetchTextChannel(guild, definition.channel);
            result.deleted = await this.botMessageManager!.deleteBotMessages(channel);
            result.published = 0;
            for (const message of await this.buildMessages(ruleSet, definition)) {
                await channel.send(message);
                result.published++;
            }
        } catch (error) {
            console.error(`[RuleSetupManager] Errore durante il setup del set di regole "${code}":`, error);
            result.status = 'error';
            result.error = error instanceof KodamaApiError || error instanceof Error ? error.message : String(error);
        }

        return result;
    }

    /** Elimina dalle API i set non più presenti in rules.json (i messaggi nei canali restano a chi li gestisce). */
    protected async deleteRemovedRuleSets(codes: string[]): Promise<RuleSetSetupResult[]> {
        const results: RuleSetSetupResult[] = [];

        for (const ruleSet of await this.ruleSetManager!.listAll()) {
            if (codes.includes(ruleSet.code)) continue;

            try {
                await this.ruleSetManager!.delete(ruleSet.code);
                results.push({ code: ruleSet.code, status: 'deleted' });
            } catch (error) {
                console.error(`[RuleSetupManager] Errore durante l'eliminazione del set di regole "${ruleSet.code}":`, error);
                results.push({ code: ruleSet.code, status: 'error', error: error instanceof Error ? error.message : String(error) });
            }
        }
        return results;
    }

    /** Verifica la struttura del set prima di contattare le API, per errori più chiari. */
    protected validateRules(definition: RulesFileSet): RulesFileRule[] {
        if (!definition.name || !definition.channel || !Array.isArray(definition.rules)) {
            throw new Error('ogni set deve avere "name", "channel" e "rules"');
        }

        for (const rule of definition.rules) {
            if (!ARTICLE_PATTERN.test(rule.article ?? '')) {
                throw new Error(`articolo "${rule.article}" non valido: usa un numero (es. "1") o un numero e una lettera (es. "1a")`);
            }
            if (!rule.content) {
                throw new Error(`l'articolo "${rule.article}" non ha un file di contenuto`);
            }
            const shortContent = rule.short_content?.trim() ?? '';
            if (!shortContent || shortContent.length > SHORT_CONTENT_MAX_LENGTH) {
                throw new Error(`l'articolo "${rule.article}" deve avere uno "short_content" di 1-${SHORT_CONTENT_MAX_LENGTH} caratteri`);
            }
        }
        return definition.rules;
    }

    /**
     * Un embed per articolo, nell'ordine restituito dalle API (per numero). Il titolo è il numero con la prima riga
     * dell'articolo; la descrizione contiene le eventuali righe successive, come introduzione, e i commi in ordine di
     * lettera.
     */
    protected async buildMessages(ruleSet: RuleSet, definition: RulesFileSet): Promise<MessageCreateOptions[]> {
        const color = await this.botMessageManager!.resolveColor(definition.embedColor);

        return ruleSet.rules.map((article) => {
            const [title, ...intro] = article.content.split('\n');
            const description = [
                intro.join('\n').trim(),
                article.children.map((child) => this.formatChild(child)).join('\n'),
            ].filter(Boolean).join('\n\n');

            const fullTitle = `${article.article}. ${title.trim()}`;
            if (fullTitle.length > EMBED_TITLE_MAX_LENGTH) {
                throw new Error(`il titolo dell'articolo ${article.article} supera i ${EMBED_TITLE_MAX_LENGTH} caratteri`);
            }
            if (description.length > EMBED_DESCRIPTION_MAX_LENGTH) {
                throw new Error(`l'articolo ${article.article} con i suoi commi supera i ${EMBED_DESCRIPTION_MAX_LENGTH} caratteri`);
            }

            const embed = new EmbedBuilder().setTitle(fullTitle);
            if (description) embed.setDescription(description);
            if (color) embed.setColor(color);
            return { embeds: [embed] };
        });
    }

    /** Comma preceduto dalla propria lettera, es. `**a.** testo`. */
    protected formatChild(child: Rule): string {
        return `**${child.article}.** ${child.content.trim()}`;
    }

    protected loadRulesFile(): RulesFile {
        return JSON.parse(fs.readFileSync(RULES_FILE, 'utf-8'));
    }

    protected loadContent(file: string): string {
        return fs.readFileSync(path.join(CONTENT_DIR, file), 'utf-8').trim();
    }
}
