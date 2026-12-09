# Gestire eventi e template

Questo documento descrive i pulsanti del canale *gestione-eventi* che servono a preparare ciò che poi verrà pianificato. **I pulsanti sono riservati a chi ha i permessi di amministrazione**: per gli altri il bot risponde con un messaggio di errore.

## I concetti

| Concetto | Cos'è | Esempio |
|---|---|---|
| **Evento** | Il *tipo* di serata: sezione e ruolo di interesse. | "Arte libera" |
| **Template** | Il "modello" di un evento: titolo, descrizione e immagine dell'evento Discord, numero di partecipanti e modalità di accesso, più il testo della notizia. Un evento può avere più template. | "Arte libera – tema autunno" |
| **Edizione** | Una singola data in cui un template viene pianificato. Si crea con **📅 Pianifica Evento**. | "Arte libera – tema autunno, 21/11 alle 21:15" |

L'ordine per partire da zero è quindi: **Crea Evento** → **Crea Template Evento** → **Pianifica Evento**.

---

## 🎉 Crea Evento

Registra un nuovo tipo di evento.

1. Premi il pulsante: il bot risponde con un messaggio con due pulsanti, **Dati evento** e **Salva**.
2. Premi **Dati evento** e compila il modulo. Puoi riaprirlo per correggerlo: i campi restano compilati. Il messaggio mostra ✅ quando i dati sono completi.
3. Premi **Salva**. Durante il salvataggio i pulsanti si disattivano; se manca qualche dato obbligatorio, il bot elenca i campi mancanti e ripropone i pulsanti.

Il ruolo di interesse viene verificato appena invii il modulo: se non è valido, il messaggio riporta l'errore e gli altri campi restano salvati. I dati inseriti restano in memoria per **15 minuti dall'ultima modifica**.

Campi del modulo:

| Campo | Descrizione |
|---|---|
| **Nome** | Nome dell'evento, max 100 caratteri. |
| **Sezione** | Sezione della community a cui appartiene l'evento. |
| **Interesse** | ID del ruolo Discord di riferimento (es. `1321813930842001468`). Il ruolo viene taggato nella notizia e mostrato nell'evento Discord. Per copiarlo: *Impostazioni server > Ruoli*, tasto destro sul ruolo > *Copia ID ruolo* (serve la Modalità sviluppatore attiva). |

## 📝 Crea Template Evento

1. Premi il pulsante e scegli dalla lista l'**evento** a cui appartiene il template.
2. Il bot risponde con un messaggio con cinque pulsanti:
   - **1. Evento Discord**: apre il modulo con nome, titolo e descrizione;
   - **2. Immagine**: apre il modulo per caricare l'immagine;
   - **3. Partecipazione**: apre il modulo con numero di partecipanti e modalità di accesso;
   - **4. Notizia e thread**: apre il modulo con canale, notizia e messaggio del thread;
   - **Salva**: crea il template.
3. Compila le parti nell'ordine che preferisci; puoi riaprirle per correggerle, i campi restano compilati. Il messaggio mostra con ✅ le parti complete.
4. Premi **Salva**. Se manca qualche dato obbligatorio, il bot elenca i campi mancanti e ripropone i pulsanti.

I dati inseriti restano in memoria per **15 minuti dall'ultima modifica**: trascorso questo tempo (o se il bot viene riavviato) vanno reinseriti da capo.

### 1. Evento Discord

| Campo | Descrizione | Limite |
|---|---|---|
| **Nome Template** | Il nome con cui il template compare nella lista di **Pianifica Evento**. | 100 caratteri |
| **Titolo dell'Evento Discord** | Titolo dell'evento programmato su Discord e del thread dei commenti. | 100 caratteri |
| **Descrizione dell'Evento Discord** | Markdown. La riga di riepilogo (ruolo, partecipanti, accesso) viene aggiunta in automatico in cima. | 800 caratteri |

### 2. Immagine

| Campo | Descrizione | Limite |
|---|---|---|
| **Immagine dell'Evento Discord** | Copertina dell'evento. PNG, JPEG, GIF o WEBP. | 4 MB |

L'immagine non può essere precompilata: riaprendo il modulo, il file caricato sostituisce quello precedente.

### 3. Partecipazione

| Campo | Descrizione |
|---|---|
| **Numero di partecipanti** | Numero massimo di persone; `0` per nessun limite. Viene verificato appena invii il modulo. |
| **Evento aperto** | **Sì** = partecipazione libera; **No** = serve l'iscrizione (vedi la sezione "Eventi chiusi" in [Pianificare un evento: notizie e promemoria](#)). |

Due template dello stesso evento possono avere limiti e modalità di accesso diversi.

### 4. Notizia e thread

| Campo | Descrizione | Limite |
|---|---|---|
| **Canale Notizie Discord** | ID del canale in cui pubblicare la notizia (es. `1547270860338106460`). | — |
| **Messaggio per Canale Notizie Discord** | Markdown. È la notizia pubblicata una settimana prima dell'evento. | 1800 caratteri |
| **Messaggio per Thread nel Canale Notizie** | Facoltativo. Primo messaggio del thread dei commenti; se vuoto, il bot scrive un invito generico a commentare. | 2000 caratteri |

### Variabili

Nei due messaggi della parte **Notizia e thread** puoi usare queste variabili, sostituite al momento della pubblicazione:

| Variabile | Valore | Esempio |
|---|---|---|
| `{{data}}` | Giorno dell'evento | *sabato 21 novembre* |
| `{{ora}}` | Ora italiana dell'evento | *21:15* |
| `{{partecipanti}}` | Numero massimo di partecipanti (`0` se non c'è limite) | *12* |

Non serve aggiungere a mano il tag del ruolo né il link all'evento: il bot li mette in coda alla notizia.

---

## ✏️ Modifica Evento / Modifica Template Evento

1. Premi il pulsante e scegli l'evento o il template dalla lista.
2. **Evento**: il bot risponde con gli stessi due pulsanti della creazione (**Dati evento** e **Salva**), con i campi già compilati con i valori attuali. Cambia solo ciò che ti serve e premi **Salva**.
3. **Template**: il bot risponde con gli stessi pulsanti della creazione, con i campi già compilati con i valori attuali. Nella parte **1. Evento Discord** puoi cambiare anche l'evento associato. Modifica le parti che ti servono e premi **Salva**.

Nel template l'**immagine attuale viene conservata**: usa **2. Cambia immagine** solo se vuoi sostituirla. Per eventi e template vale lo stesso limite di 15 minuti dall'ultima modifica.

> Le modifiche valgono per le pubblicazioni future: notizie ed eventi Discord già pubblicati non vengono aggiornati.

## 🗑️ Cancella Evento / Cancella Template Evento

Scegli dalla lista l'evento o il template da cancellare. Ci sono due vincoli:

- **Un evento con dei template non può essere cancellato**: cancella prima i suoi template.
- **Un template già pianificato almeno una volta non può essere cancellato**, finché esistono le sue edizioni.

---

## Limiti noti

- Le liste di scelta mostrano **al massimo 25 elementi** (limite di Discord).
- Ruolo di interesse e canale notizie si inseriscono come **ID numerico**: in futuro diventeranno menu a tendina.

## Messaggi di errore frequenti

| Messaggio | Cosa fare |
|---|---|
| *Non hai i permessi necessari* | Servono i permessi di amministrazione. |
| *nessun ruolo trovato con ID …* | Controlla l'ID del ruolo di interesse. |
| *deve essere un numero intero maggiore o uguale a 0* | Il numero di partecipanti deve essere un numero, `0` per nessun limite. |
| *L'immagine … deve essere un file PNG, JPEG, GIF o WEBP* / *non può superare i 4 MB* | Cambia o comprimi l'immagine. |
| *I dati inseriti non sono più disponibili* | Sono passati più di 15 minuti dall'ultima modifica: ricomincia premendo di nuovo il pulsante di creazione o modifica. |
| *Mancano dei dati obbligatori* | Apri la parte indicata, compila i campi elencati e premi di nuovo **Salva**. |
| *… ha ancora dei template* | Cancella prima i template dell'evento. |
| *… è già stato pianificato almeno una volta* | Il template non può essere cancellato. |
