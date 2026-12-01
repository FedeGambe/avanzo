# Avanzo

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Sviluppatori che usano Claude Code ogni giorno in orario d'ufficio (lun–ven, due fasce). Tengono la dashboard aperta in una scheda tutto il giorno e la guardano di sfuggita mentre lavorano: deve leggersi in due secondi.

## Product Purpose
Avanzo è un monitor locale dei limiti d'uso di Claude Code (finestra di sessione 5h e limite settimanale). Dice quanto avanza, se il consumo è in linea con il budget sulle ore di lavoro rimaste, quando una finestra finirà a questo ritmo, a che ora conviene aprire la prima sessione (ping) per allineare le finestre da 5h all'orario di lavoro, e quanti token sono stati usati. Successo: non restare mai senza limite durante l'orario di lavoro.

## Positioning
Ragiona sulle ore di lavoro dell'utente, non sul tempo di calendario: budget, ritmo e previsioni contano solo le fasce lavorative configurate.

## Operating Context
- Il mod (hooks/register.ts) invia i limiti al server a ogni turno di Claude Code. Il suo id è `avanzo`; chi aveva installato il vecchio `tempo@tempo` deve disinstallarlo e installare `avanzo@avanzo`.
- Motore TypeScript senza dipendenze (engine/, bundle in dist/cli.js, Node 22.13+), avviato dal mod o con `avanzo serve` e servito in locale su 127.0.0.1:8766; terminale (`avanzo`) ed estensione VS Code sono client sottili dello stesso motore; la Dashboard si aggiorna ogni 60 s.
- Token letti dalle trascrizioni di Claude Code (~/.claude/projects) e archiviati in modo incrementale in data/archivio.db (SQLite): lo storico resta anche quando Claude Code cancella le trascrizioni (cleanupPeriodDays alzato a 3650).
- Pagina Analisi (token, sessioni, tool e attività, ottimizza) sull'archivio, filtrabile per periodo e progetto; i costi sono stime a prezzi API pubblici (tabella LiteLLM scaricata, in cache 24 h in data/prezzi.json, con ripiego incorporato), non fatture.
- Pagina Impostazioni per giorni, fasce orarie, orario minimo del ping e tema.

## Capabilities and Constraints
- App senza dipendenze esterne: HTML, CSS e JS in file statici serviti dal server (src/), niente build, niente CDN; anche il font è locale. Solo brand/genera.py richiede fonttools, e serve solo a rigenerare il kit.
- Interfaccia in italiano.
- Sezioni a pari importanza: settimana e sessione 5h.
- Dati reali solo dall'uso dell'utente; nessun dato inventato.

## Brand Commitments
Marchio in brand/BRAND.md, interfaccia in DESIGN.md. Non deve somigliare al look di Anthropic/Claude (crema + terracotta) né sembrare un loro prodotto.

## Product Principles
1. Leggibile in due secondi: stato prima dei dettagli.
2. Meno numeri a schermo, più gerarchia: ogni numero deve rispondere a una domanda.
3. Il colore segnala lo stato, non decora.
4. Previsioni oneste: dire quando un valore è approssimato.

## Accessibility & Inclusion
Tema chiaro e scuro entrambi curati; obiettivo contrasto WCAG AA (verificato da engine/contrasti.test.ts).
