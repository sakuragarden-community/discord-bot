# Sistema di regole

Il regolamento di Sakura Garden è diviso in **quattro set di regole**, ognuno pubblicato dal bot nel proprio canale. Il canale del regolamento presenta questa divisione e ha un pulsante per ogni set.

| Set | Canale (configurazione) | Si applica a |
| --- | --- | --- |
| 🟥 Regole Fondamentali di Condotta | `moderation/channels/rules_fundamental` | tutta la community |
| 🫂 Regole della Sezione Social | `moderation/channels/rules_social` | chat, chiamate, promozioni, server di gioco |
| 🎨 Regole della Sezione Arte | `moderation/channels/rules_art` | opere, feedback, NSFW, commissioni |
| 🔫 Regole della Sezione Overwatch | `moderation/channels/rules_overwatch` | partite e chiamate di gioco |

## Articoli e commi

Ogni regola è un **articolo** o un **comma**:

- l'**articolo** ha un numero (`1`, `2`, …) ed enuncia il principio, ad esempio *"1. Sakura Garden è una comunità pacifica, che professa libertà e uguaglianza."*;
- il **comma** ha una lettera (`a`, `b`, …), appartiene a un articolo e descrive un comportamento preciso.

Una regola si cita con l'articolo seguito dalla lettera del comma: **1a** è il comma *a* dell'articolo 1. Siccome ogni set ha la propria numerazione, nei log e nelle comunicazioni si indica sempre anche il set, ad esempio *Fondamentali 2c* o *Social 2a*.

Nel canale del set, il bot pubblica **un messaggio per articolo**, con il titolo dell'articolo e, sotto, i commi in ordine alfabetico.

## Come modificare il regolamento

Il regolamento è scritto nel progetto del bot, non su Discord: modificare a mano i messaggi nei canali non serve, perché vengono rigenerati a ogni setup.

1. I set sono definiti in `setup/rules.json`:

   ```json
   {
     "fundamental": {
       "name": "Regole Fondamentali di Condotta",
       "channel": "moderation/channels/rules_fundamental",
       "embedColor": "error",
       "rules": [
         {
           "article": "1",
           "content": "rules/fundamental/1.md",
           "short_content": "Comunità pacifica, libera e inclusiva"
         },
         {
           "article": "1a",
           "content": "rules/fundamental/1a.md",
           "short_content": "Vietati odio, discriminazioni ed estremismi"
         }
       ]
     }
   }
   ```

   - la chiave (`fundamental`) è il **codice** del set e non va cambiata;
   - `channel` è la configurazione con l'ID del canale;
   - `embedColor` è il colore dei messaggi (`general/colors/<nome>`);
   - `article` è `1` per un articolo, `1a` per un comma; un comma richiede che il suo articolo esista;
   - `short_content` è la **versione breve** della regola, al massimo 60 caratteri: è obbligatoria ed è il testo che compare, ad esempio, nell'elenco delle regole infrante di `/strike assign`.

2. Il testo di ogni regola è in un file Markdown in `setup/content/`, ad esempio `setup/content/rules/fundamental/1a.md`. Per un articolo, **la prima riga è il titolo**; le righe successive, se presenti, sono un'introduzione mostrata sopra i commi.

3. Su Discord, un amministratore esegue `/setup entity:rules`, oppure `/setup entity:rules subcategory:<codice>` per un solo set.

Il setup prima aggiorna il database, poi cancella i messaggi del bot nel canale e ripubblica il set. Il riepilogo indica per ogni set quante regole sono state sincronizzate e quanti messaggi sono stati pubblicati.

## Cosa succede alle infrazioni già registrate

Le infrazioni del [log di moderazione](https://outline.sakuragarden.it/doc/log-di-moderazione-95oQYgaOMv) sono collegate alle regole infrante. Per questo:

- **modificare il testo** di una regola è sempre possibile: le infrazioni mostreranno il nuovo testo;
- **eliminare** (o rinumerare) una regola citata da un'infrazione **non è permesso**. Il setup di quel set fallisce con un errore che elenca le regole coinvolte e il canale resta com'è.

Se una regola citata va davvero rinumerata o tolta, contatta chi gestisce il bot: le infrazioni che la citano vanno prima ricollegate.

> Un set rimosso da `rules.json` viene eliminato dal database al successivo `/setup entity:rules` completo, sempre che nessuna infrazione citi le sue regole. I messaggi nel suo canale non vengono toccati.
