# Studio repo CodeBurn (getagentseal/codeburn)

Data: 2026-11-30. Obiettivo: capire come hanno fatto app terminale ed estensione VS Code, da riusare in claude-usage-monitor.
Repo: https://github.com/getagentseal/codeburn

## Stato dello studio

Letti: README root, `vscode/README.md`, `vscode/package.json`, `vscode/src/{extension,runtime,host,webviewHtml}.ts`, `vscode/scripts/stage-cli.mjs`, `vscode/esbuild.mjs`.
Letti parzialmente (primi ~9KB): `src/serve.ts`, `src/dashboard.tsx`, `src/providers/types.ts`, `src/providers/claude.ts`.
**Non letti ancora**: `src/parser.ts`, `app/electron/cli.ts`, `app/electron/bridge-handlers.ts`, `app/renderer/vscode/*`, resto di `serve.ts` (dispatch richieste) e `claude.ts` (parser JSONL).

## Dettagli letti da codice

**`serve.ts` (server residente stdio)**
- Una richiesta JSON per riga `{id, args}`, risposta `{id, ok, output}` = stdout del comando. Motivo: ogni spawn del CLI paga secondi parsando una cache sessioni da 100MB+; residente, la memoria resta calda (una `stat()` rivalida la cache).
- Allowlist **solo lettura**: comandi fuori lista rifiutati, il client ripiega su spawn normale.
- Nuovo programma `commander` per ogni richiesta (le opzioni sono sticky tra parse).
- Richieste **serializzate** (parsing non concorrente-safe).
- Gestione memoria: se heap > 70% del limite V8 o RSS > 6GB (`CODEBURN_SERVE_MAX_RSS_MB`), svuota le memo e ri-parsa alla richiesta dopo. Fa gc forzato con trucco `--expose-gc` a runtime. Motivo: V8 aborta il processo sul heap pieno prima che l'RSS scatti.

**`dashboard.tsx` (TUI)**
- Ink + React hooks (`useState`, `useInput`, `useWindowSize`), schermo alternato (`alternateScreen: true`).
- Resize con **debounce 150ms** via Proxy sullo stdout, per evitare sfarfallio. Fix specifici per Windows (`ink-win.js`).
- Tre viste: `dashboard`, `optimize`, `compare`.

**`providers/types.ts` (contratto adapter)**
- `Provider`: `discoverSessions()` trova le sorgenti, `createSessionParser(source)` ritorna un generator async di `ParsedProviderCall`.
- Ogni chiamata ha: token (input/output/cache creation/cache read/reasoning), `costUSD`, `tools`, `bashCommands`, `timestamp`, `deduplicationKey`, `sessionId`, `project`.
- Costo ricalcolato dai token ad ogni lettura (così un aggiornamento prezzi arriva anche ai dati vecchi), salvo costo preso dalla fatturazione del provider.

**`providers/claude.ts` (adapter Claude)**
- Cartelle config, in ordine: `CLAUDE_CONFIG_DIRS` → `CLAUDE_CONFIG_DIR` → `claudeConfigDirs` in `~/.config/codeburn/config.json` → `~/.claude`.
- Supporta anche Claude Desktop (`local-agent-mode-sessions`, path diverso per mac/win/linux, incluso pacchetto MSIX su Windows) e home WSL (`\\wsl$\...`).
- Stesso progetto in più cartelle = aggregato in un solo riepilogo.

## Architettura: un motore, tante superfici

Monorepo. Il CLI TypeScript (`src/`) è l'unico motore. Ogni interfaccia è client del CLI.

| Cartella | Cosa è |
|---|---|
| `src/` | CLI, parser, pricing |
| `src/dashboard.tsx` | TUI terminale con **Ink** (React per terminale). Frecce = periodo, `p` = provider |
| `app/` | Desktop Electron (`electron/` main, `renderer/` UI React) |
| `vscode/` | Estensione VS Code |
| `mac/` | Menubar Swift, parla col CLI |
| `gnome/` | Estensione GNOME, parla col CLI |
| `dash/` | Dashboard web (`codeburn web`) |

## Terminale

- Ink disegna la TUI con componenti React (`dashboard.tsx`, `sessions-tui.tsx`, `compare.tsx`).
- Legge i file di sessione che ogni tool scrive su disco. Un adapter per tool in `src/providers/*.ts` (~40), interfaccia comune in `types.ts`.
- Parsing pesante in worker (`parse-worker.ts`) + cache su disco (`session-cache.ts`, `daily-cache.ts`).
- Prezzi da LiteLLM, snapshot locale in `src/data/` come fallback, refresh max 1 volta al giorno.
- Quote piani: API di ogni provider con il login già presente sulla macchina (`src/quota/*.ts`).

## Estensione VS Code

Quasi nessuna logica propria: riusa UI e handler dell'app Electron.

1. **CLI incluso nel pacchetto.** `stage-cli.mjs` copia in `vscode/cli/` bundle CLI, parse worker, dipendenze di produzione e un `launch.js` (corregge argv di Commander sotto Electron-as-Node). Fa smoke test dei due percorsi di avvio con home vuota.
2. **CLI come processo figlio residente.** `startServe` lancia `launch.js serve --stdio`, risposte JSON a righe, primo frame `{ready:true}`. Un file pid per extension host (`serve-<pid>.pid`) per eliminare figli orfani di finestre in crash. Idle timeout 5 min (`CODEBURN_SERVE_IDLE_MS`).
3. **`runtime.ts` sceglie il Node.** Ordine: Node configurato (`codeburn.nodePath`) → Node dell'editor se ≥22.15 e con `node:sqlite` → Node di sistema (PATH + cartelle version manager) → modalità degradata (Cursor/OpenCode/Copilot illeggibili, avviso all'utente).
4. **Dashboard = Webview** con la stessa UI React del desktop (`app/renderer/vscode/`). `webviewHtml.ts`: CSP stretta (`default-src 'none'`, script solo da file dell'estensione), dati di boot in `<script type="application/json">` non eseguibile, `<` escapato.
5. **`host.ts` = router con whitelist.** Webview trattata come input non fidato: canale fuori da `FORWARDED_METHODS` rifiutato. `openExternal` solo http/https. Azioni solo-editor (scegli cartella, apri settings, scope workspace) gestite localmente, il resto inoltrato agli handler condivisi (`createBridgeHandlers`).
6. **Status bar + sidebar + scope.** Status bar con costo di oggi e tooltip markdown. Sidebar = `WebviewView`. `workspace.ts` filtra per cartelle del workspace (git worktree conta nel repo principale). Refresh solo se finestra a fuoco o sidebar visibile. Summary cachato in `globalState`.
7. **Build:** esbuild, un bundle CJS (`dist/extension.js`), `vscode` external, target node18. Compatibile VS Code ≥1.82 e fork (Cursor, Windsurf, VSCodium), nessuna API proposed.

## Cosa riusare in claude-usage-monitor

- Un solo motore (`src/server.py`) con API JSON; ogni superficie è client sottile.
- Webview con CSP stretta + router a whitelist (pezzo più riusabile per un'estensione).
- Processo residente via stdio per evitare di rifare il parsing a ogni richiesta, con pid file per orfani.
- Logica di scelta del runtime: per noi è Python, decidere se includerlo nel pacchetto o cercarlo nel sistema.
- Cache su disco per sessioni/giorni, prezzi con snapshot locale di fallback.

## Prossimi passi possibili

- Leggere `src/serve.ts` (protocollo `serve --stdio`).
- Leggere un adapter provider (`src/providers/claude.ts` + `types.ts`) e confrontarlo con `src/app.js`/`server.py` nostri.
- Leggere `src/dashboard.tsx` per la TUI Ink.
- Mappare tutto sul nostro `src/server.py` e decidere se fare estensione VS Code (webview + spawn server Python).

## Stato migrazione a TypeScript (avanzo 0.3.0)

Scelta: opzione A (motore Node/TypeScript, senza Python). **Completata.**

- **Motore** `engine/`: port 1:1 della versione Python (`plan`, `prezzi`, `archivio` su `node:sqlite`, `tokens`, `analisi`, `server`). Stesso `~/.avanzo`, stessa API, stessa web UI. Confronto live Python/TS: 0 differenze su `/api` e `/api/analisi`.
- **Un comando, tre superfici:** `avanzo` (terminale ANSI, `tui.ts`), `avanzo serve` (dashboard web, `--detach` per il background), estensione VS Code (`vscode/`, status bar + Webview con CSP stretta, motore incluso nel `.vsix`).
- **Build:** esbuild -> `dist/cli.js` (committato: il plugin si installa da git). Richiede Node >= 22.13, zero dipendenze a runtime.
- **Plugin Claude Code:** `hooks/register.ts` lancia `node dist/cli.js serve --detach`.
- **Verifica:** `npm test` (16 test, incl. contrasti WCAG), `npm run typecheck`.
- **Scelte semplificate (ponytail):** TUI con ANSI puro invece di Ink; il server non è un processo stdio come in CodeBurn (c'è già l'HTTP locale); l'estensione non ha sidebar né router di messaggi (nessun messaggio dalla webview).
- **Non fatto:** pubblicazione su npm e sul Marketplace (richiede account e decisione tua); prova dell'estensione dentro un VS Code reale (ho verificato typecheck, build, pacchetto e motore incluso, non l'interfaccia grafica).
