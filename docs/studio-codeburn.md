# Studio repo CodeBurn (getagentseal/codeburn)

Data: 2026-11-30. Obiettivo: capire come hanno fatto app terminale ed estensione VS Code, da riusare in claude-usage-monitor.
Repo: https://github.com/getagentseal/codeburn

## Stato dello studio

Letti: README root, `vscode/README.md`, `vscode/package.json`, `vscode/src/{extension,runtime,host,webviewHtml}.ts`, `vscode/scripts/stage-cli.mjs`, `vscode/esbuild.mjs`.
**Non letti ancora**: `src/parser.ts`, `src/providers/*.ts` (es. `claude.ts`, `types.ts`), `src/serve.ts` (protocollo stdio), `src/dashboard.tsx` (TUI Ink), `app/electron/cli.ts`, `app/electron/bridge-handlers.ts`, `app/renderer/vscode/*`.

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
