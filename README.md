<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/logo/completo/avanzo-completo-su-scuro.svg">
    <img alt="Avanzo" src="brand/logo/completo/avanzo-completo-su-chiaro.svg" width="320">
  </picture>
</p>

<p align="center"><b>How much is left?</b> A local dashboard for your Claude Code limits.</p>

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-E8743B">
  <img alt="Node 22.13+" src="https://img.shields.io/badge/node-22.13%2B-3b82f6">
  <img alt="Local only" src="https://img.shields.io/badge/data-100%25%20local-2f9e6b">
</p>

Avanzo shows:

- **What is left** of the 5-hour session window and the weekly limit.
- **Your pace** against the budget, measured over your **working hours**, not calendar time.
- **When each window runs out**, and when to open the first session so the 5h windows line up with your day.
- **Token usage** per day, project, model and tool.

Everything stays on your machine: a small Node server on `127.0.0.1:8766`, no accounts, no cloud. The only network call is the public LiteLLM price table (cached 24 h) used for cost estimates.

## Install

Requires Node 22.13+ (no other dependencies, no Python). Three ways in, all driven by the same engine:

**Terminal**

```
npx avanzo            # limits, pace, tokens (1 limits · 2 costs · r refresh · q quit)
npx avanzo --once     # print once and exit (scripts, status lines)
npx avanzo --costs    # estimated cost, last 30 days
npx avanzo serve      # local dashboard in the browser
```

**Claude Code plugin** (sends your limits to Avanzo after every turn and starts the server):

```
/plugin marketplace add FedeGambe/avanzo
/plugin install avanzo@avanzo
```

Restart Claude Code, then open <http://127.0.0.1:8766>. Set your working days and hours in **Settings**.

**VS Code extension** (`vscode/`): status bar with `5h · 7g` percentages, tooltip with the forecast, one click opens the dashboard in a panel. It carries the engine inside, and uses the editor's own Node when it is 22.13+ (else `node` from PATH, or the `avanzo.nodePath` setting). Build it with `npm run build && cd vscode && npm i && npm run package`, then install the `.vsix`. Works in VS Code 1.82+ and forks (Cursor, Windsurf, VSCodium).

## Data and options

- Data lives in `~/.avanzo` (override with the `AVANZO_DATA` environment variable). Token history is read from `~/.claude/projects`; raise `cleanupPeriodDays` in your Claude Code settings to keep transcripts longer. The archive keeps what it already read.
- Port: `avanzo serve --port N` (and set the plugin's `monitor_url` option to match; the extension has `avanzo.port`).
- Manual start without the plugin's autostart: `avanzo serve`, or `avvia.bat` on Windows. `--detach` keeps it running in the background.
- Limits only exist on subscription plans; with an API key the token pages work and the limit gauges stay empty.
- The server accepts only requests addressed to localhost, so other websites in your browser cannot read it.

The interface is in English or Italian: it follows your browser language, and you can switch it in Settings.

## Italiano

Monitor locale dei limiti d'uso di Claude Code (sessione 5h e settimana), calcolati sulle tue ore di lavoro. Installazione come sopra (serve solo Node 22.13+); gli orari si impostano in Impostazioni.

## License

MIT

## Development

```
npm test          # (Node 24+, runs the .ts directly) engine tests (plan, archive, tokens, analysis, terminal, contrast)
npm run typecheck
npm run build     # dist/cli.js, committed because the plugin installs from git
```
