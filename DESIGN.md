# Design: interfaccia di Avanzo

Come è fatta l'interfaccia della webapp. Nome, logo, colori di marca, voce: `brand/BRAND.md`. Cosa fa il prodotto e per chi: `PRODUCT.md`.

La dashboard è uno strumento scuro e calmo: superfici quasi nere, testo neve, un accento arancio per ciò che è reale o attivo, giallo tenue sulle ore di lavoro (il budget esiste solo lì), colori di stato solo per rispondere a "ci sto dentro?".

## Colori

Valori in testa a `src/style.css`, che fa fede. Scuro di default; "Come il sistema" e "Chiaro" si scelgono in Impostazioni.

| Token | Ruolo | Chiaro | Scuro |
|---|---|---|---|
| `--paper` | sfondo pagina | `#E6E6E8` | `#0F0F10` |
| `--page` | sezioni, header | `#F2F2F3` | `#1A1A1B` |
| `--rule` | bordi, parte vuota di livello e tacche | `#D2D2D5` | `#2F2F31` |
| `--rule-soft` | griglia dei grafici, separatori KPI | `#DCDCDE` | `#343436` |
| `--ink` | testo principale, parte piena del livello | `#121214` | `#F4F4F5` |
| `--ink-2` | testo secondario, etichette, icone | `#5F5F63` | `#A1A1A6` |
| `--pen` | dati reali, link, azioni, voce attiva | `#E8590C` | `#FF6A1F` |
| `--on-pen` | testo su `--pen` | `#FFFFFF` | `#0F0F10` |
| `--pencil` | budget, finestre consigliate, "nessun dato": solo linee, mai testo | `#8A8A93` | `#71717A` |
| `--hl`, `--hl-strong` | ore di lavoro, selezione testo; non portano testo | giallo al 38% e 80% | giallo al 13% e 34% |
| `--cursor` | punto sotto il puntatore nei grafici | `#E6B800` | `#FFDA44` |
| `--ok` | in linea | `#0F7455` | `#3ECF8E` |
| `--warn` | attenzione: al reset tra 100% e 110%, oppure in recupero | `#925B00` | `#E8B93E` |
| `--bad` | sforamento, linea del 100% | `#C2382F` | `#F26D6D` |

- **Accenti dei pannelli** (`--c-*`, solo Analisi): identificano il pannello, mai lo stato.
- **Tipi di token** (`--t-*`): azzurro cache letta, giallo cache scritta, arancio input, rosso-arancio output.
- **Contrasto:** il testo deve rispettare WCAG AA. In scuro è così. In chiaro restano da sistemare `--pen` come testo (2,9–3,2:1), `--on-pen` su `--pen` (3,6:1) e `--bad` su `--paper` (4,3:1): non usarli in nuovi testi piccoli.

## Struttura

- **Header e menu** (generati da `src/shell.js`): header fisso con marchio e nome della pagina a sinistra, filtri a destra (periodo in Dashboard e Analisi; progetto solo in Analisi, filtra lato server). Sotto, menu a pillola centrato: la voce si ribalta al passaggio, quella attiva ha il cursore arancio.
- **Periodo:** tab Oggi, 7/30/90 giorni, Tutto, Personalizzato. Vale per lo storico: settimana e sessione restano in tempo reale.
- **Sezioni:** bordo sottile neutro, angoli 14 px, niente card dentro le card. I KPI sono colonne separate da filetti. Note e consigli: testo con filetto sopra e icona in `--ink-2`, mai su fondo evidenziato.
- **Analisi:** griglia a 3 colonne (2 sotto 1100 px, 1 sotto 700 px); riepilogo e tabelle a tutta larghezza (`.pan.full`), grafico su 2 colonne (`.pan.span2`). Titoli dei pannelli maiuscoli spaziati in `--ink-2`, preceduti da una barretta nel colore d'accento.
- **Classifiche:** barre con gradiente azzurro-giallo-arancio (`--g1..g3`), valore in `--warn` monospace a destra, token in grigio.
- **Controlli segmentati:** contenitore a bordo sottile, voce attiva arancio.
- **Piede:** onda grigia e firma in fondo a ogni pagina.

## Tipografia

- Font di sistema, numeri tabulari ovunque. La gerarchia si fa col peso, non con tante dimensioni: 20 per verdetto e valori KPI, 17 per i titoli, 15 per il testo, 13 per le etichette, 11 per gli assi.
- Baloo 2 700 (`/baloo2.ttf`) solo per nome della pagina nell'header, titoli dei popup e firma nel piede.
- Monospace per i valori nei pannelli di Analisi e per il codice.

## Elementi del marchio

Forme in `src/shell.js` (`SEGNO`), stile in fondo a `src/style.css`; gli stessi come file in `brand/elementi/`. Ognuno ha un compito; solo il piede è decorazione.

- **Livello** (`livello()`): accanto al verdetto di Settimana e Sessione il marchio si svuota con il consumo. Pieno = quanto avanza; lo stato colora solo il cursore. Senza dati è vuoto.
- **Caricamento** (`caricamento()`): le barre del prompt si accendono in sequenza; fermo con `prefers-reduced-motion`.
- **Tacche:** "Usato" è fatto di dieci barrette arrotondate. Stati e titoli dei pannelli usano barrette, non pallini.
- **Grafico vuoto:** marchio in filigrana sopra il messaggio.
- **Icone:** disegnate a mano, tratto 2.2, riprendono corpo a onda, barre e prompt; una per titolo di sezione nella Dashboard e una per voce di menu.

## Stato e verdetti

- **Verdetto prima dei numeri:** in Settimana e Sessione la prima riga risponde a "ci sto dentro?" (20 px, 650, colore di stato), sotto il motivo e l'azione da fare. La barra in alto ripete i due verdetti in breve e la prossima finestra.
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
