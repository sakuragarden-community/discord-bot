# Ticket di supporto

I ticket sono il **canale ufficiale fra i membri e lo Staff**: segnalazioni, dubbi sulle regole, contestazioni, collaborazioni. Ogni ticket è una conversazione privata fra il membro e lo Staff.

## Come un membro apre un ticket

1. Nel canale dei ticket (`moderation/channels/tickets_members`) preme **🎫 Apri un ticket**.
2. Scrive il **motivo** e sceglie la **sezione** di riferimento (Social, Arte, Overwatch, …).
3. Il bot crea un **thread privato** nel canale dei ticket, visibile solo al membro e allo Staff e intitolato `🎫 Ticket #<numero> - <nome utente>`, e gli scrive che a breve un membro dello Staff verrà assegnato.

Un membro può avere **un solo ticket aperto** alla volta: se ne ha già uno, il pulsante gli rimanda il link.

## La notifica allo Staff

Nel canale delle notifiche dei ticket (`moderation/channels/tickets_mods_notify`) il bot pubblica una notifica con:

- il ping dei ruoli di `moderation/tickets/roles_ping`;
- il motivo, la sezione, il membro e il link al suo thread;
- l'elenco dello Staff che partecipa e in quale modalità;
- due pulsanti: **🙋 Partecipa al ticket** e **🕵️ Partecipa in modalità proxy**.

Possono partecipare i ruoli notificati e quelli di moderazione.

## Partecipare al ticket

**🙋 Partecipa al ticket**: il bot ti aggiunge al thread del membro e scrivi direttamente lì, con il tuo account.

**🕵️ Partecipa in modalità proxy**: non entri nel thread del membro. Il bot crea un **thread privato dello Staff** nel canale dei ticket dello Staff (`moderation/channels/tickets_mods`) e ti ci aggiunge.

- i messaggi del membro vengono copiati nel thread dello Staff;
- i tuoi messaggi vengono copiati nel thread del membro a nome di **🛡️ Staff**, senza il tuo nome;
- gli allegati vengono inoltrati;
- un messaggio che inizia con `//` è una **nota interna**: resta nel thread dello Staff e non arriva al membro.

Altri membri dello Staff possono unirsi allo stesso thread proxy, oppure partecipare in modo diretto.

> Il membro riceve **lo stesso avviso** in entrambi i casi: *"Un membro dello Staff sta partecipando alla discussione"*. Non può sapere se il ticket è in modalità proxy, né chi c'è dietro. Non rivelarlo tu.

## Chiudere e riaprire: `/ticket close` e `/ticket open`

Riservati ai ruoli di moderazione. Si eseguono **dentro il thread del ticket**, del membro o dello Staff indifferentemente.

- `/ticket close`: il bot avvisa il membro della chiusura, poi blocca e archivia i thread. Nessuno può più scriverci.
- `/ticket open`: il bot sblocca i thread e avvisa che si può di nuovo scrivere.

Chiudi il ticket quando la richiesta è risolta: dopo la chiusura il membro può aprirne uno nuovo.

## Buone pratiche

- Rispondi presto, anche solo per dire che hai preso in carico il ticket.
- L'**anonimato** di chi segnala è garantito: non citare il suo nome con il membro segnalato.
- Se il ticket porta a un provvedimento, registralo con `/strike assign` (vedi [Log di moderazione](https://outline.sakuragarden.it/doc/log-di-moderazione-95oQYgaOMv)).
