# Cerca Gruppo, Crea Vocale e Crea Pubblico

Tre funzioni della community con cui i membri si organizzano da soli. Annunci, stanze vocali e pubblici sono registrati sulle API: il bot li ritrova da lì, non cercandoli fra i messaggi o i canali di Discord.

## Cerca Gruppo

Nel canale del cerca gruppo (`find_group/channels/main`) i membri pubblicano un annuncio con uno dei pulsanti:

- **🎙️ Crea Annuncio Social**, **🎨 Crea Annuncio Arte**: tagga il ruolo della sezione;
- **🎮 Crea Annuncio Giochi**: chiede anche il gioco, e tagga il ruolo del gioco.

Il bot pubblica il messaggio con l'embed dell'annuncio e apre un thread per organizzarsi.

- **✏️ Modifica Annuncio**: modifica solo il testo dell'annuncio, che viene aggiornato nell'embed.
- **❌ Elimina Annuncio**: elimina messaggio e thread.

Un membro può avere **un solo annuncio attivo** alla volta. Ogni ora il bot elimina gli annunci più vecchi di **6 ore**, con il loro thread.

## Crea Vocale

Nel canale del crea vocale (`create_voice/channels/trigger`):

- **➕ Crea Vocale**: crea una stanza nella categoria delle vocali (`create_voice/channels/category`), scegliendo tipo (☕ Chill, 🔞 18+, ⚡ Focus), numero massimo di persone (da 2 a 12, preselezionato 6) e pubblico. Chi è già in vocale viene spostato nella stanza.
- **✏️ Modifica Vocale**: cambia tipo, numero massimo di persone e pubblico della propria stanza; se se ne hanno più d'una, quella in cui ci si trova, altrimenti la più recente.

La stanza viene eliminata **quando si svuota**, o dopo 5 minuti se nessuno ci entra. Non si può crearne un'altra finché se ne ha una ancora vuota.

## Crea Pubblico

Un **pubblico** è un gruppo di membri scelto da chi lo crea. Scegliendolo nella modale della vocale, **solo quei membri** (oltre a chi ha creato la stanza) possono entrarci; con **Tutti** la stanza è aperta a tutta la community.

- **👥 Crea Pubblico**: si dà un **nome** al pubblico, con cui lo si sceglierà nella modale della vocale, e si scelgono fino a 25 membri.
- **✏️ Modifica Pubblico**: si sceglie il pubblico, si conferma e si cambiano nome e membri. Le stanze che lo usano vengono aggiornate subito.
- **🗑️ Elimina Pubblico**: si sceglie il pubblico e si conferma. Non si può eliminare un pubblico usato da una stanza attiva.

I pubblici sono **personali**: ognuno vede, usa, modifica ed elimina solo i propri.

> I membri sono salvati per **username** Discord, non per soprannome. Se un membro cambia username o lascia il server, non viene più riconosciuto: il bot lo segnala quando si crea o si modifica la vocale.
