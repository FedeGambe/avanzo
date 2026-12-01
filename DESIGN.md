# Design: interfaccia di Avanzo

Come è fatta l'interfaccia della webapp. Nome, logo, colori di marca, voce: `brand/BRAND.md`. Cosa fa il prodotto e per chi: `PRODUCT.md`.

La dashboard è uno strumento scuro e calmo: superfici quasi nere, testo neve, un accento arancio per ciò che è reale o attivo, giallo tenue sulle ore di lavoro (il budget esiste solo lì), colori di stato solo per rispondere a "ci sto dentro?".

## Colori

Valori in testa a `src/style.css`, che fa fede. Scuro di default; "Come il sistema" e "Chiaro" si scelgono in Impostazioni.

| Token | Ruolo | Chiaro | Scuro |
|---|---|---|---|
| `--paper` | sfondo pagina | `#F4F4F5` | `#0F0F10` |
| `--page` | sezioni, header | `#FFFFFF` | `#1A1A1B` |
| `--rule` | bordi, parte vuota di livello e tacche | `#D8D8DC` | `#2F2F31` |
| `--rule-soft` | griglia dei grafici, separatori KPI | `#E8E8EB` | `#343436` |
| `--ink` | testo principale, parte piena del livello | `#121214` | `#F4F4F5` |
| `--ink-2` | testo secondario, etichette, icone | `#5A5A60` | `#A1A1A6` |
| `--pen` | dati reali, azioni, voce attiva: solo forme | `#E8590C` | `#FF6A1F` |
| `--pen-ink` | arancio come testo: link | `#B34100` | `#FF6A1F` |
| `--on-pen` | testo su `--pen` | `#121214` | `#0F0F10` |
| `--pencil` | budget, finestre consigliate, "nessun dato": solo linee, mai testo | `#8A8A93` | `#71717A` |
| `--hl`, `--hl-strong` | ore di lavoro, selezione testo; non portano testo | giallo al 38% e 80% | giallo al 13% e 34% |
| `--cursor` | punto sotto il puntatore nei grafici | `#A87D00` | `#FFDA44` |
| `--ok` | in linea | `#0F7455` | `#3ECF8E` |
| `--warn` | attenzione: al reset tra 100% e 110%, oppure in recupero | `#925B00` | `#E8B93E` |
| `--bad` | sforamento, linea del 100% | `#C2382F` | `#F26D6D` |

- **Accenti dei pannelli** (`--c-*`, solo Analisi): identificano il pannello, mai lo stato.
- **Tipi di token** (`--t-*`): azzurro cache letta, giallo cache scritta, arancio input, rosso-arancio output.
- **Contrasto:** testo 4,5:1 e forme dei dati 3:1 in entrambi i temi. Lo verifica `npm test` (engine/contrasti.test.ts), da rilanciare se cambi un colore.

## Struttura

- **Header unico** (generato da `src/shell.js`, uguale su ogni pagina): marchio, schede delle pagine (Dashboard, Analisi, Impostazioni; la attiva ha una sottolineatura arancio), poi a destra ciò che serve alla pagina: freschezza dei dati in Dashboard; filtro periodo e progetto in Analisi. Il nome della pagina è un `<h1>` solo per lettori di schermo. Nessun menu fluttuante.
- **Dashboard, dall'alto:** striscia di sei widget di stato → Settimana e Sessione 5h (verdetto + grafico) → Quando iniziare → Ritmo di consumo (pannello secondario, più basso e in `--ink-2`). Lo storico per giorno vive in Analisi.
- **Periodo:** tab Oggi, 7/30/90 giorni, Tutto, Personalizzato. Solo Analisi; settimana e sessione sono sempre in tempo reale.
- **Sezioni:** bordo sottile neutro, angoli 14 px, niente card dentro le card. I KPI sono colonne separate da filetti. Note e consigli: testo con filetto sopra e icona in `--ink-2`, mai su fondo evidenziato.
- **Analisi:** schede delle viste sotto l'header (Token, Sessioni, Tool e attività, Ottimizza), griglia a 3 colonne (2 sotto 1100 px, 1 sotto 700 px). Riepilogo a tutta larghezza; "Per giorno" su 2 colonne con a fianco Modello e Progetto impilati; le altre classifiche in una riga che riempie la larghezza (`.rkrow`). "Per giorno" ha quattro modi: Token, Costo, Punti settimanali, Token per punto (gli ultimi due spenti con un progetto selezionato o con meno di 3 giorni di misure).
- **Impostazioni:** colonna di 720 px, righe etichetta | campo, un solo Salva.
- **Piede:** onda grigia bassa e firma in fondo a ogni pagina.

## Controlli: cinque livelli

Ogni livello ha un solo aspetto, così si capisce cosa è cosa senza leggere. Definiti in `src/style.css`.

1. **Azione primaria** `.btn`: arancio pieno, testo `--on-pen`. Una per vista (Salva). Le azioni secondarie sono `.btn.sec`, a contorno (Copia comando).
2. **Pagine** `.tabs`: testo, attiva in `--ink` con sottolineatura arancio.
3. **Filtri globali e scelte** `.seg`: contenitore a bordo sottile, voce attiva su `--rule-soft`. Mai arancio pieno. Vale anche per il tema.
4. **Vista di un pannello** `.vtabs`: testo con sottolineatura (Oggi/Settimana, i quattro modi di Per giorno, le viste di Analisi).
5. **Legenda attivabile** `.lg`: chip a contorno; spenta al 50% e barrata. Le voci non attivabili sono testo semplice.

Il link è `--pen-ink` sottolineato. L'arancio pieno è solo l'azione primaria, il tratto arancio solo i dati reali.

## Widget di stato (Dashboard)

Cinque widget in cima, ognuno risponde a una domanda: **Settimana** e **Sessione 5h** (quanto è usato, a numero e con le dieci tacche), **Ritmo adesso** (punti/h contro budget, freccia di tendenza, sparkline delle ultime 3 ore), **Finisce verso + Prossima mossa** (widget doppio: il primo limite che finisce prima del reset oppure "In linea", sempre con il valore "al reset circa N%"; ping, reset o prossima finestra), **Token oggi** (barre degli ultimi 7 giorni, link ad Analisi).

- I widget sono neutri: niente fondo o bordo colorato. Lo stato (`ok`/`warn`/`bad`) sta solo nelle tacche dell'uso e nei verdetti dei pannelli sotto, con gli stessi modelli (`weekView`, `stateAt` in `src/app.js`): non si contraddicono mai.
- Sotto 1280 px sono 3 per riga, sotto 700 px 2 (il doppio a tutta riga) e senza sparkline.
- Il livello del marchio (34 px) sta nei pannelli Settimana e Sessione, davanti alla prima riga del verdetto, colorato come il titolo (ok/warn/bad), con il cursore in inchiostro; nei widget l'uso lo dicono le tacche.

## Tipografia

- Font di sistema, numeri tabulari ovunque. La gerarchia si fa col peso, non con tante dimensioni: 20 per verdetto e valori KPI, 17 per i titoli, 15 per il testo, 13 per le etichette, 11 per gli assi.
- Baloo 2 700 (`/baloo2.ttf`) solo per nome della pagina nell'header, titoli dei popup e firma nel piede.
- Monospace per i valori nei pannelli di Analisi e per il codice.

## Elementi del marchio

Forme in `src/shell.js` (`SEGNO`), stile in fondo a `src/style.css`; gli stessi come file in `brand/elementi/`. Ognuno ha un compito; solo il piede è decorazione.

- **Livello** (`livello()`): a sinistra del verdetto di Settimana e Sessione 5h il marchio si svuota con il consumo. Pieno = quanto avanza; lo stato colora solo il cursore. Senza dati è vuoto.
- **Caricamento** (`caricamento()`): le barre del prompt si accendono in sequenza; fermo con `prefers-reduced-motion`.
- **Tacche:** "Usato" è fatto di dieci barrette arrotondate. Stati e titoli dei pannelli usano barrette, non pallini.
- **Grafico vuoto:** marchio in filigrana sopra il messaggio.
- **Icone:** disegnate a mano, tratto 2.2, riprendono corpo a onda, barre e prompt; una per titolo di sezione nella Dashboard e una per voce di menu.

## Stato e verdetti

- **Verdetto prima dei numeri:** in Settimana e Sessione la prima riga risponde a "ci sto dentro?" (20 px, 650, colore di stato), sotto il motivo e l'azione da fare. I widget in cima ne sono la sintesi.
- **Un solo modello di stato:** i ritmi della settimana si colorano con dove porterebbero al reset nelle ore di lavoro rimaste: fino a 100% `--ok`, fino a 110% `--warn`, oltre `--bad`. Due ritmi sulla stessa pagina non si contraddicono mai senza spiegarlo.
- **In recupero:** se la media della settimana sfora ma al ritmo di oggi arrivi al reset in linea, il verdetto è `--warn` e dice "In recupero: al ritmo di oggi arrivi al reset con circa l'88%"; la data della media va nella riga sotto. La pagina non rimprovera chi sta già correggendo.
- **Colore di stato** solo su ciò che risponde a "ci sto dentro?". Sopra il budget ma senza sforare è `--warn`.
- **Previsioni oneste:** orari arrotondati ai 5 minuti con "verso", percentuali intere con "circa".
- **Freschezza:** dopo 30 minuti senza dati in orario di lavoro `--warn` ("se usi Claude Code altrove i valori sono indietro"), dopo 2 ore `--bad`.
- **Pochi dati:** sotto i 3 giorni i confronti per giorno sono disattivati (pulsante spento con il motivo) e le stime non vanno in grassetto ("stima su 1 giorno").

## Grafici

- **Adesso** è l'asse della pagina: linea "adesso" nei grafici e nella timeline. "Quando iniziare" mostra prima la prossima cosa da fare con quanto manca: il ping prima della giornata, poi il reset della sessione in corso (le finestre reali contano più del piano), poi la prossima finestra consigliata.
- **Reale:** `--pen` continuo con punti sulle misure, prolungato piatto fino ad adesso (il plugin invia a ogni turno: nessun dato = nessun consumo).
- **Proiezione:** `--pen` a trattini lunghi, sottile, parte da adesso. Il punto "finisce verso" sparisce se la nascondi.
- **Budget:** `--pencil` a puntini radi, etichetta sul lato dove la curva è più lontana.
- **Limite:** linea del 100% `--bad` punteggiata, asse in % fermo al 105%. Il momento in cui il limite finisce è un punto nel colore di stato, con gambo fino in cima ed etichetta in alto.
- **Buchi nei dati** (misure a più di un'ora con il limite salito in mezzo): fascia tratteggiata "nessun dato", la linea reale si interrompe. Mai disegnare un buco come zero.
- **Ore di lavoro:** striscia gialla sull'asse (a tutta altezza sembravano dati); a tutta altezza solo nella timeline.
- **Timeline:** blocchi arrotondati come le barre del marchio; pieni i reali, tratteggiati i consigliati.
- **Unità:** consumo sempre in "punti/h", scritto anche sull'asse; ore scritte "08:00"; nei tooltip le previsioni hanno "circa" e sono intere, i valori misurati possono avere un decimale.

## Accessibilità e testo

- Tutto ciò che ha un tooltip si raggiunge da tastiera e ha un nome (aria-label dal testo del tooltip); nei grafici a linee le frecce ←/→ scorrono i punti, letti in una zona aria-live nascosta. Le zone aria-live si riscrivono solo quando il testo cambia.
- Focus ad anello in `--pen`, selezione testo in giallo, scrollbar con i colori della pagina.
- Italiano: articolo davanti alle percentuali ("il 46%", "l'88%", "l'11%").
