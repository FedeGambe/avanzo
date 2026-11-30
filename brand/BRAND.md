# Avanzo: guida del marchio

Documento autosufficiente: si può incollare in un prompt senza altri file. Quando crei qualcosa per Avanzo (pagine, grafiche, testi), segui queste regole; se una richiesta le contraddice, segnalalo prima di procedere.

## In breve

- **Nome:** Avanzo. **Descrittore:** Claude usage monitor.
- **Cos'è:** monitor locale dei limiti d'uso di Claude Code (sessione di 5 ore e settimana). Risponde a una domanda: quanto mi avanza?
- **Idea:** un terminale che si consuma. Il bordo superiore è un'onda che cala, il prompt `>` è un grafico a barre, il cursore `_` è la barra accesa.
- **Carattere:** tecnico ma morbido, diretto, scuro, con un solo accento arancio.
- **Non è un prodotto Anthropic:** non deve somigliare al look di Claude (crema e terracotta) né usarne loghi.

## Nome

- Nei testi si scrive **Avanzo**, iniziale maiuscola, senza punto. Mai AVANZO, mai avanzo.
- Il punto arancio dopo il nome esiste solo nel logo e nella firma in fondo alle pagine.
- Il descrittore resta in inglese e va solo dove Avanzo si presenta: logo completo, copertina, titolo della Dashboard, piede.

## Marchio

Griglia 64 × 64. Corpo 60 × 50 con onda in alto (cresta a sinistra, dosso più basso a destra); cinque barre 14 × 4,8 bucate formano `>`; la sesta, 18 × 4,8, è il cursore arancio. Versione su fondo scuro:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <mask id="m"><rect width="64" height="64" fill="#fff"/><g fill="#000">
    <rect x="13" y="22.6" width="14" height="4.8" rx="2.4"/><rect x="20" y="28.7" width="14" height="4.8" rx="2.4"/>
    <rect x="27" y="34.8" width="14" height="4.8" rx="2.4"/><rect x="20" y="40.9" width="14" height="4.8" rx="2.4"/>
    <rect x="13" y="47" width="14" height="4.8" rx="2.4"/><rect x="33" y="47" width="18" height="4.8" rx="2.4"/></g></mask>
  <path mask="url(#m)" fill="#F4F4F5" d="M2 21C2 12.500 7 8 14.500 8C22.500 8 25.500 17 34.500 17C41.500 17 43.500 12.500 50 12.500C57 12.500 62 17 62 24V45A13 13 0 0 1 49 58H15A13 13 0 0 1 2 45Z"/>
  <rect x="33" y="47" width="18" height="4.8" rx="2.4" fill="#FF6A1F"/>
</svg>
```

Su fondo chiaro: corpo `#121214`, cursore `#E8590C`.

| Versione | Quando | File (da `brand/`) |
|---|---|---|
| Orizzontale | Prima scelta, da 45 px di altezza | `logo/orizzontale/avanzo-orizzontale-su-{chiaro,scuro}.svg` |
| Orizzontale piccolo | Header, da 24 a 45 px di altezza | `logo/orizzontale/avanzo-orizzontale-piccolo-su-{chiaro,scuro}.svg` |
| Completo | Presentazione, da 240 px di larghezza | `logo/completo/avanzo-completo-su-{chiaro,scuro}.svg` |
| Verticale | Spazi quadrati o stretti | `logo/verticale/avanzo-verticale-su-{chiaro,scuro}.svg` |
| Marchio | Da solo, da 32 px | `logo/marchio/avanzo-marchio-su-{chiaro,scuro}.svg` |
| Marchio piccolo | Da 16 a 32 px, prompt a tratto pieno | `logo/marchio/avanzo-marchio-piccolo-su-{chiaro,scuro}.svg` |
| Scritta | Se il marchio è già lì vicino | `logo/scritta/avanzo-scritta-su-{chiaro,scuro}.svg` |
| Monocromo | Stampa, timbri; inchiostro su arancio | `logo/mono/avanzo-{marchio,orizzontale}-mono-{inchiostro,neve}.svg` |
| Icone | Favicon, icona app, avatar | `icone/avanzo-{favicon,icona-app,avatar}.svg` |

"su-chiaro" e "su-scuro" indicano il fondo su cui va messo il file. Margine libero: metà dell'altezza del marchio.

## Colori

| Nome | Valore | Uso |
|---|---|---|
| Notte | `#0F0F10` | Fondo scuro, casa del marchio |
| Superficie | `#1A1A1B` | Pannelli su scuro |
| Bordo | `#2F2F31` | Filetti su scuro |
| Grafite | `#5A5A60` | Testo secondario su chiaro |
| Zinco | `#A1A1A6` | Testo secondario su scuro |
| Neve | `#F4F4F5` | Fondo chiaro, testo su scuro |
| Inchiostro | `#121214` | Testo su chiaro, testo su arancio |
| Arancio | `#FF6A1F` | Unico accento, su scuro |
| Arancio fondo | `#E8590C` | Unico accento, su chiaro: solo forme e testi grandi |
| Arancio testo | `#B34100` | Link e testi piccoli arancio su chiaro |

- Scuro è il tema principale; il chiaro va curato allo stesso modo. Contrasto del testo almeno WCAG AA (4,5:1).
- L'arancio segna la cosa accesa: cursore, voce attiva, azione principale, dato reale. Mai grandi campiture nell'app; nelle copertine va bene l'onda.
- Colori di stato, solo per rispondere a "ci sto dentro?" (scuro / chiaro): in linea `#3ECF8E` / `#0F7455`, attenzione `#E8B93E` / `#925B00`, sforamento `#F26D6D` / `#C2382F`.

## Tipografia

- **Titoli di marca:** Baloo 2, 700 (`font/Baloo2-Bold.ttf`, licenza OFL). Title o frase normale, mai tutto maiuscolo.
- **Testi e interfaccia:** `system-ui, "Segoe UI", sans-serif`.
- **Numeri e codice:** cifre tabulari nei testi; `ui-monospace, "Cascadia Mono", Consolas, monospace` nei valori d'analisi e nel codice.
- Il logo non si ricompone con il font: si usano gli SVG.

## Elementi grafici

- **Forme:** barre arrotondate (raggio = metà altezza), onda che cala, angoli 14 px nei pannelli. Piatto: niente sfumature né ombre sul marchio.
- **Livello:** il marchio si svuota con il consumo. La parte piena è quanto **avanza**, non quanto è usato; lo stato colora solo il cursore. File: `elementi/avanzo-livello-{80,45,10}.svg`.
- **Caricamento:** le barre del prompt si accendono in sequenza, fermo con `prefers-reduced-motion`. File: `elementi/avanzo-caricamento.svg`.
- **Tacche:** indicatori fatti di dieci barrette arrotondate.
- **Cursore:** barretta arancio sotto la voce attiva.
- **Onda, motivo, copertina:** `elementi/avanzo-{onda,motivo,copertina}.svg`. Nell'app l'onda è grigia, nelle copertine arancio.
- **Icone:** tratto tondo 2,2 su griglia 24, un solo colore, riprendono corpo a onda, barre e prompt.

## Voce

Italiano, diretta, senza rimproveri. Prima la risposta, poi i numeri. Le previsioni dicono che lo sono ("circa", "verso").

- Sì: "Ti avanza il 46% fino a giovedì." / "In recupero: al ritmo di oggi ci stai."
- No: "Attenzione! Stai consumando troppo!" / "Utilizzo risorse: 54,00%" / "Ops, qualcosa è andato storto"
- Articolo davanti alle percentuali: "il 46%", "l'88%". Niente emoji.

## Da non fare

- Deformare, ruotare, ombreggiare il logo o cambiarne i colori.
- Aggiungere la fiamma o altri simboli al marchio.
- Usare un secondo colore d'accento per la marca.
- Mettere il logo a colori su fondo arancio: lì solo monocromo inchiostro.
- Inventare dati nelle schermate presentate come reali.
