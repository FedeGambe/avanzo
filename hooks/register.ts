import type { Register } from 'claude-code'

// Mod di Avanzo: avvia il server locale e gli invia i limiti d'uso (5h e 7g).

let monitorUrl = 'http://127.0.0.1:8766/event'

export const register: Register = (on, options) => {
  if (options.monitor_url) monitorUrl = String(options.monitor_url)

  // Avvio del server: `--detach` lo stacca dalla sessione, resta su anche a sessione chiusa.
  // Se la porta è già occupata il nuovo processo esce da solo, quindi niente controlli.
  on('session.start', ($, e, next) => {
    const argv = ['node', `${$.plugin.root}/dist/cli.js`, 'serve', '--no-browser', '--detach']
    const run = async () => { for await (const _ of $.process.spawn({ argv })) {} }
    run().catch(() => {}) // Node assente: la dashboard non parte, il resto di Claude Code sì
    return next(e)
  })

  // Dopo ogni turno e quando una finestra si sposta di un punto.
  on('session.measure', ($, e, next) => {
    if (e.rateLimits.length) {
      $.http
        .fetch(monitorUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hook_event_name: 'RateLimits', rate_limits: e.rateLimits }),
        })
        .catch(() => {}) // server spento: nessun problema
    }
    return next(e)
  })
}
