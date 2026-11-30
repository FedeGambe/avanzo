# Design: agenda settimanale

La dashboard è una pagina d'agenda da ufficio: carta quasi bianca con un filo di verde, inchiostro verde-nero,
penna color inchiostro petrolio per ciò che è successo, matita per ciò che è previsto,
evidenziatore giallo sulle ore di lavoro (il budget esiste solo lì), rosso solo quando si sfora.

## Marchio: Avanzo, Claude usage monitor

Un terminale che si consuma. Linee guida complete in `brand/index.html`, generate con il kit da `brand/genera.py`.

- **Marchio:** corpo con bordo a onda che cala; cinque barre bucate disegnano `>`, la sesta, arancio, è il cursore `_`. Sotto 32 px si usa `avanzo-marchio-piccolo` (prompt pieno). Niente fiamma.
- **Scritta:** "Avanzo" in Title case, Baloo 2 700 in tracciati, punto arancio finale (solo nel logo, mai nei testi). Descrittore "Claude usage monitor" solo nel logo completo.
- **Colori:** notte `#0F0F10`, superficie `#1A1A1B`, neve `#F4F4F5`, inchiostro `#121214`, arancio `#FF6A1F` su scuro e `#E8590C` su chiaro. Un solo accento.
- **Font:** Baloo 2 700 per il nome della pagina nell'header e i titoli di brand (servito da `/baloo2.ttf`); tutto il resto di sistema, numeri tabulari o monospace.
- **Id tecnico:** il plugin resta `tempo`, per non rompere l'installazione esistente.

> La sezione "Palette" qui sotto descrive la vecchia versione verde ed è superata: vale `src/style.css`.

## Palette

I cinque colori del marchio più un inchiostro verde-nero e neutri della stessa famiglia.
In chiaro il verde `#6FBF4B` non regge come testo sulla carta (2.1:1): "in linea" usa il verde bosco.
La penna dei dati non è mai il colore di stato: in chiaro è un inchiostro petrolio, così barre e linee non sembrano "in linea".
La carta non è crema (PRODUCT.md: niente look crema + terracotta): bianco con un filo di verde, il giallo vive solo nell'evidenziatore.

| Token | Ruolo | Chiaro | Scuro |
|---|---|---|---|
| `--paper` | sfondo pagina | `#F4F6F1` | `#0F1A13` |
| `--page` | superficie sezioni | `#FCFDFB` | `#16241B` |
| `--rule` | bordi, separatori | `#D6DBD0` | `#2A3B2F` |
| `--rule-soft` | griglia grafici, separatori KPI | `#E7EBE3` | `#1F2E24` |
| `--ink` | testo principale | `#1F2B22` | `#FFF7D6` |
| `--ink-2` | testo secondario, etichette | `#55604F` | `#B3BCA8` |
| `--pen` | dati reali, barre, link, azioni, segmento attivo | `#1F4A5A` | `#CFE84A` |
| `--on-pen` | testo su `--pen` | `#FCFDFB` | `#0F1A13` |
| `--pencil` | budget, finestre consigliate, tratteggio "nessun dato" (solo linee, mai testo) | `#7F846C` | `#8D9A88` |
| `--hl` | ore di lavoro (evidenziatore) | `#F6E85A` al 38% | `#F6E85A` al 13% |
| `--ok` | in linea | `#2F6B3E` | `#4FC8D0` (acqua, lontano dal lime della penna) |
| `--warn` | attenzione: al reset tra 100% e 110%, oppure "in recupero" | `#B54708` | `#F38744` |
| `--bad` | sforamento oltre il 110%, linea del 100% | `#C0262D` | `#FF7A85` |
| `--brand` | punto di `Avanzo.`, mai testo né dati | `#2F6B3E` | `#F6E85A` |

Tutto il testo rispetta WCAG AA su `--page` e `--paper` in entrambi i temi.
L'evidenziatore non porta mai testo.

## Regole

- **Verdetto prima dei numeri:** in Settimana e Sessione la prima riga è la risposta a "ci sto dentro?" (20px, 650, colore di stato), sotto il motivo e l'azione da fare. L'intestazione ripete i due verdetti in breve e la prossima finestra.
- **Un solo modello di stato:** ogni ritmo (media della settimana, media di oggi, ultima ora) si colora con dove porterebbe al reset nelle ore di lavoro rimaste: fino a 100% `--ok`, fino a 110% `--warn`, oltre `--bad`. Due ritmi sulla stessa pagina non si contraddicono mai senza spiegarlo.
- **In recupero:** se la media della settimana sfora ma al ritmo di oggi arrivi al reset in linea, il verdetto è `--warn` e dice "In recupero: al ritmo di oggi arrivi al reset con circa l'88%"; la data della media va nella riga sotto. La pagina non rimprovera chi sta già correggendo.
- **Adesso:** è l'asse della pagina, come la penna sull'ora attuale nel logo. Linea "adesso" in ogni grafico e nella timeline; "Quando iniziare" mostra prima la prossima cosa da fare con quanto manca: il ping prima della giornata, poi il reset della sessione in corso (le finestre reali contano più del piano), poi la prossima finestra consigliata.
- **Serie nei grafici:** reale = `--pen` continuo con punti sulle misure, prolungato piatto fino ad adesso (il plugin invia a ogni turno: nessun dato = nessun consumo); proiezione = `--pen` a trattini lunghi, sottile e pieno, parte da adesso; budget = `--pencil` a puntini radi; il punto "finisce verso" sparisce se nascondi la proiezione; l'etichetta del budget va sul lato dove la curva è più lontana; linea del 100% = `--bad` punteggiata; asse in % fermo al 105%; momento in cui il limite finisce = punto nel colore di stato con gambo fino in cima ed etichetta in alto.
- **Buchi nei dati** (misure a più di un'ora con il limite salito in mezzo): fascia tratteggiata "nessun dato", la linea reale si interrompe. Mai disegnare un buco come zero.
- **Ore di lavoro:** striscia di evidenziatore sull'asse in tutti i grafici (a tutta altezza sembravano dati); a tutta altezza solo nella timeline.
- **Colore di stato** solo su ciò che risponde alla domanda "ci sto dentro?". `--bad` solo quando il limite finisce prima del reset; sopra il budget ma senza sforare è `--warn`.
- **Previsioni oneste:** orari arrotondati ai 5 minuti con "verso", percentuali intere con "circa".
- **Tipografia:** font di sistema, numeri tabulari ovunque. La gerarchia si fa col peso, non con tante dimensioni: 20 per verdetto e valori KPI, 17 per i titoli, 15 per il testo, 13 per le etichette, 11 per gli assi.
- **Struttura:** una sola sezione per area (angoli 16px), niente card dentro le card; i KPI sono colonne separate da filetti. Note e consigli sono testo con un filetto sopra e l'icona in `--ink-2`, mai su fondo evidenziato. Sotto i 3 giorni di dati, i confronti per giorno sono disattivati (pulsante spento con il motivo) e le stime non vanno in grassetto ("stima su 1 giorno").
- **Icone:** SVG disegnate a mano, tratto 1.8 in `--ink-2`, una per titolo di sezione.
- **Unità:** il consumo è sempre in "punti/h", scritto anche sull'asse; ore scritte "08:00" ovunque; nei tooltip le previsioni hanno "circa" e sono intere, i valori misurati possono avere un decimale.
- **Selezione testo** con l'evidenziatore, focus ad anello in `--pen`, scrollbar con i colori della carta. Tutto ciò che ha un tooltip si raggiunge anche da tastiera; nei grafici a linee le frecce ←/→ scorrono i punti. Le zone aria-live si riscrivono solo quando il testo cambia. Ogni elemento raggiungibile col Tab ha un nome (aria-label dal testo del tooltip); i valori letti con le frecce vanno in una zona aria-live nascosta.
- **Freschezza:** dopo 30 minuti senza dati in orario di lavoro diventa `--warn` ("se usi Claude Code altrove i valori sono indietro"), dopo 2 ore `--bad`.
- **Italiano:** articolo davanti alle percentuali ("il 46%", "l'88%", "l'11%").

## Aggiornamento: direzione "codeburn" (2026-11-30)

Sostituisce dove in conflitto le regole sopra su palette, sezioni e colore.
- **Tema:** scuro di default, palette dell'estensione VS Code di codeburn (`plain.css`): sfondo `#0f0f10`, pannelli e intestazione `#1a1a1b`, bordi `#2f2f31`, accento arancio `#ff6a1f` (chiaro: `#e6e6e8`, `#f2f2f3`, `#e8590c`); "Come il sistema" e "Chiaro" restano scelte esplicite in Impostazioni.
- **Pannelli:** sezioni a bordo sottile neutro, angoli 14px; in Analisi ogni pannello ha un accento (`--c-blu/verde/arancio/magenta/ciano/viola`) solo come pallino davanti al titolo, titoli maiuscoli spaziati in `--ink-2` (come le etichette del sito codeburn.app). L'accento identifica il pannello, non lo stato: stato = `--ok/--warn/--bad`.
- **Classifiche:** barre con gradiente azzurro-giallo-arancio (`--g1..g3`), valore in `--warn` monospace a destra, token in grigio.
- **Layout Analisi:** griglia a 3 colonne (2 su <1100px, 1 su <700px); riepilogo e tabelle a tutta larghezza (`.pan.full`), grafico su 2 colonne (`.pan.span2`).
- **Periodo:** barra a tab sempre in testa (Oggi, 7/30/90 giorni, Tutto, Personalizzato).
- **Struttura pagina:** header fisso con marchio e nome della pagina a sinistra, filtri a destra (periodo ovunque; progetto solo in Analisi, filtra tutte le viste lato server). Sotto, menu a pillola centrato (da glow-menu): la voce si ribalta al passaggio e mostra il retro con un alone nel colore della pagina (Dashboard `--c-blu`, Analisi `--c-arancio`, Impostazioni `--c-verde`); header e menu sono generati da `src/shell.js`. Pulsanti segmentati: contenitore a bordo sottile, voce attiva arancio con ombra leggera.

## Elementi del marchio nell'app (2026-11-30)

Forme in `src/shell.js` (`SEGNO`), stile in fondo a `src/style.css`; le stesse come file in `brand/` (`genera.py`). Ogni elemento ha un compito, nessuno è solo decorazione tranne il piede.

- **Livello** (`livello()`): il marchio si svuota con il consumo, accanto al verdetto di Settimana e Sessione. Pieno = quanto avanza; lo stato colora solo il cursore. Senza dati è vuoto.
- **Caricamento** (`caricamento()`): le barre del prompt si accendono in sequenza; fermo con `prefers-reduced-motion`.
- **Tacche:** l'indicatore "Usato" è fatto di dieci barre arrotondate. Pallini di stato e dei pannelli diventano barrette.
- **Grafico vuoto:** marchio in filigrana sopra il messaggio.
- **Cursore:** segna la voce attiva del menu. **Piede:** onda e firma in fondo a ogni pagina.
- **Icone:** corpo a onda, barre e prompt del marchio, tratto 2.2.
