import type { Register } from 'claude-code'

// Mod di Avanzo: invia i limiti d'uso (5h e 7g) al server locale.
// Stessa sorgente di led-monitor (session.measure), porta diversa.

let monitorUrl = 'http://127.0.0.1:8766/event'

export const register: Register = (on, options) => {
  if (options.monitor_url) monitorUrl = String(options.monitor_url)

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
