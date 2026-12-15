# Log di moderazione

Il log di moderazione raccoglie le **infrazioni** (*strike*) dei membri. Il bot le pubblica nel canale del log (`moderation/channels/log`), una per messaggio. I comandi sono **riservati ai ruoli di moderazione** (`moderation/permissions/roles_master`).

Ogni infrazione registra:

- **membro** e **data**;
- **membro dello Staff** che l'ha registrata;
- **motivazione**;
- **gravità**: 🟡 lieve, 🟠 media, 🔴 grave;
- **regole infrante**, dal [sistema di regole](https://outline.sakuragarden.it/doc/sistema-di-regole-xuetvKGJnp/);
- **messaggi incriminati**, se registrati;
- una o più **penalità**: richiamo privato, cancellazione dei messaggi, timeout (con la durata), kick, ban.

> Le penalità vengono **applicate automaticamente** dal bot appena invii l'infrazione: non serve darle a mano da Discord (vedi *Cosa fa il bot all'invio*).

## Registrare un'infrazione: `/strike assign`

Esegui `/strike assign user:<membro>`. Il bot risponde con un messaggio visibile solo a te: è la **bozza** dell'infrazione, con un riepilogo e questi pulsanti.

| Pulsante | Cosa fa |
| --- | --- |
| 📝 **Motivazione** | modulo con la motivazione e la gravità |
| 📜 **Regole infrante** | modulo con un elenco a scelta multipla per ogni set di regole |
| 🔴 **Registra messaggi** | avvia (o interrompe) la registrazione dei messaggi |
| 🔨 **Penalità** | scelta multipla fra *Richiamo privato*, *Cancella i messaggi*, *Timeout di 1 giorno*, *Timeout di 1 settimana*, *Kick*, *Ban* |
| 📨 **Invia** | registra l'infrazione e la pubblica nel log |
| ✖️ **Annulla** | scarta la bozza |

Motivazione, gravità e almeno una penalità sono obbligatorie; regole e messaggi no, salvo che tu scelga *Cancella i messaggi*, che richiede almeno un messaggio registrato. Puoi riaprire ogni modulo quante volte vuoi: i valori già scelti restano selezionati.

### Cosa fa il bot all'invio

Il bot registra l'infrazione, la pubblica nel log e applica le penalità su Discord, in questo ordine:

| Penalità | Cosa succede |
| --- | --- |
| 💬 **Richiamo privato** | il membro riceve un messaggio privato con la motivazione, le regole infrante, il testo dei messaggi incriminati e il link per aprire un ticket. Il messaggio **non dice** chi dello Staff ha registrato l'infrazione. |
| 🧹 **Cancella i messaggi** | tutti i messaggi registrati vengono cancellati da Discord, anche quelli di altri autori se li hai registrati. Il loro testo resta nel log. |
| ⏳ **Timeout di 1 giorno / 1 settimana** | il membro va in timeout per la durata scelta. Se ne scegli due, vale il più lungo. |
| 👢 **Kick** | il membro viene espulso dal server. Se scegli anche il ban, il kick viene saltato. |
| 🔨 **Ban** | il membro viene bannato, anche se ha già lasciato il server. |

Il richiamo parte per primo, così arriva prima di un eventuale kick o ban. Nell'audit log di Discord timeout, kick e ban riportano il numero e la motivazione dell'infrazione.

Al termine il bot ti mostra l'esito di ogni penalità: ✅ applicata, ➖ saltata, ❌ non riuscita con il motivo. Le cause più comuni sono:

- il membro ha i messaggi privati chiusi;
- il membro ha già lasciato il server (per timeout e kick);
- il membro ha un ruolo pari o superiore a quello del bot.

Una penalità non riuscita è comunque registrata nel log: applicala a mano da Discord.

### Registrare i messaggi

1. Premi **Registra messaggi**: il pulsante diventa *Interrompi registrazione*.
2. Su ogni messaggio da allegare: **tasto destro (o pressione prolungata) → App → Registra messaggio moderazione**.
3. La bozza si aggiorna con il numero dei messaggi registrati.

Il bot salva il testo, l'autore, la data, il link e gli allegati di ogni messaggio, quindi resta tutto leggibile nel log anche se il messaggio viene eliminato. Se il messaggio non è del membro dell'infrazione il bot lo registra comunque, ma te lo segnala. Fuori dalla registrazione il comando non ha effetto.

> La bozza scade dopo **30 minuti** di inattività o con un riavvio del bot. Non lasciarla aperta: compila e invia.

## Consultare le infrazioni: `/strike show`

`/strike show user:<membro>` mostra, solo a te, il **report del membro**:

- un riepilogo con il numero di infrazioni per gravità e le penalità ricevute;
- l'elenco delle infrazioni, dalla più vecchia, a pagine di 4, con i pulsanti ◀️ ▶️.

Il messaggio si chiude con *Ignora messaggio* di Discord.

## Ripubblicare il log: `/setup entity:strikes`

Se il canale del log va ricostruito (messaggi eliminati per errore, cambio di canale, migrazione), un amministratore esegue `/setup entity:strikes`. Il bot cancella i propri messaggi nel canale e ripubblica tutte le infrazioni in ordine di data.

## Le infrazioni del vecchio log

Le infrazioni scritte a mano nel vecchio thread del log sono state importate:

- le **note** sono diventate infrazioni lievi con un richiamo privato;
- le **regole infrante** sono state collegate alla nuova numerazione;
- le date mancanti o approssimative sono stimate, e lo dice la motivazione;
- non hanno i **messaggi** né il **Discord ID** del membro: `/strike show` le trova tramite lo username che il membro aveva allora. Se il membro ha cambiato username non compaiono: chiedi a chi gestisce il bot di collegarle al suo account.
