<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/logo/completo/avanzo-completo-su-scuro.svg">
    <img alt="Avanzo" src="brand/logo/completo/avanzo-completo-su-chiaro.svg" width="320">
  </picture>
</p>

<p align="center"><b>How much is left?</b> A local dashboard for your Claude Code limits.</p>

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-E8743B">
  <img alt="Python 3.10+" src="https://img.shields.io/badge/python-3.10%2B-3b82f6">
  <img alt="Local only" src="https://img.shields.io/badge/data-100%25%20local-2f9e6b">
</p>

Avanzo shows:

- **What is left** of the 5-hour session window and the weekly limit.
- **Your pace** against the budget, measured over your **working hours**, not calendar time.
- **When each window runs out**, and when to open the first session so the 5h windows line up with your day.
- **Token usage** per day, project, model and tool.

Everything stays on your machine: a small Python server on `127.0.0.1:8766`, no accounts, no cloud. The only network call is the public LiteLLM price table (cached 24 h) used for cost estimates.

## Install

Requires Claude Code and Python 3.10+ (standard library only).

```
/plugin marketplace add FedeGambe/tempo-claude-usage-monitor
/plugin install avanzo@avanzo
```

Restart Claude Code. The mod starts the server on session start and sends it your limits after every turn. Open <http://127.0.0.1:8766>. Set your working days and hours in **Settings**.

## Data and options

- Data lives in `~/.avanzo` (override with the `AVANZO_DATA` environment variable). Token history is read from `~/.claude/projects`; raise `cleanupPeriodDays` in your Claude Code settings to keep transcripts longer. The archive keeps what it already read.
- Port: `python src/server.py --port N` (and set the plugin's `monitor_url` option to match).
- Manual start without the plugin's autostart: `python src/server.py`, or `avvia.bat` on Windows.
- Limits only exist on subscription plans; with an API key the token pages work and the limit gauges stay empty.
- The server accepts only requests addressed to localhost, so other websites in your browser cannot read it.

The interface is in English or Italian: it follows your browser language, and you can switch it in Settings.

## Italiano

Monitor locale dei limiti d'uso di Claude Code (sessione 5h e settimana), calcolati sulle tue ore di lavoro. Installazione come sopra; gli orari si impostano in Impostazioni.

## License

MIT
