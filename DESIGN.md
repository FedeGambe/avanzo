# Design: agenda settimanale

La dashboard è una pagina d'agenda da ufficio: carta crema, inchiostro verde-nero,
penna verde bosco per ciò che è successo, matita per ciò che è previsto,
evidenziatore giallo sulle ore di lavoro (il budget esiste solo lì), rosso solo quando si sfora.

## Marchio

- **Logo (direzione B):** `src/logo.svg`, quadrato verde bosco con due fasce (mattina gialla, pomeriggio lime)
  e la penna crema sull'ora attuale; uguale nei due temi.
- **Scritta:** `tempo.` minuscola, disegnata a tratti con estremi tondi (nessun font), punto in `--brand`.
- **Solo scritta (direzione A):** `tempo.` con l'evidenziatore giallo sotto "tem", quando non si vuole il marchio.
- **Kit:** tutte le versioni (orizzontale, verticale, monocromo, negativo, favicon, icona app, avatar) in `brand/`,
  generate da `brand/genera.py`; foglio di prova in `brand/index.html`.
- Palette del marchio: giallo `#F6E85A`, lime `#CFE84A`, verde `#6FBF4B`, verde bosco `#2F6B3E`, crema `#FFF7D6`.

## Palette

I cinque colori del marchio più un inchiostro verde-nero e neutri della stessa famiglia.
In chiaro il verde `#6FBF4B` non regge come testo sul crema (2.1:1): "in linea" usa il verde bosco della penna.

| Token | Ruolo | Chiaro | Scuro |
|---|---|---|---|
| `--paper` | sfondo pagina | `#FFF7D6` | `#0F1A13` |
| `--page` | superficie sezioni | `#FFFDF5` | `#16241B` |
| `--rule` | bordi, separatori | `#E6DDB5` | `#2A3B2F` |
| `--rule-soft` | griglia grafici, separatori KPI | `#F1EACB` | `#1F2E24` |
| `--ink` | testo principale | `#1F2B22` | `#FFF7D6` |
| `--ink-2` | testo secondario, etichette | `#55604F` | `#B3BCA8` |
| `--pen` | dati reali, barre, link, azioni | `#2F6B3E` | `#CFE84A` |
| `--on-pen` | testo su `--pen` | `#FFF7D6` | `#0F1A13` |
| `--pencil` | budget, finestre consigliate (solo linee, mai testo) | `#8A8F78` | `#8D9A88` |
| `--hl` | ore di lavoro (evidenziatore) | `#F6E85A` al 50% | `#F6E85A` al 10% |
| `--ok` | in linea | `#2F6B3E` | `#6FBF4B` |
| `--warn` | attenzione (≥80% al reset) | `#B54708` | `#F38744` |
| `--bad` | sforamento, limite 100% | `#C0262D` | `#FF7A85` |
| `--brand` | punto di `tempo.`, mai testo né dati | `#2F6B3E` | `#F6E85A` |

Tutto il testo rispetta WCAG AA su `--page` e `--paper` in entrambi i temi.
L'evidenziatore non porta mai testo.

## Regole

- **Verdetto prima dei numeri:** in Settimana e Sessione la prima riga è la risposta a "ci sto dentro?" (20px, 650, colore di stato), sotto l'azione da fare. L'intestazione ripete i due verdetti e la prossima finestra consigliata.
- **Serie nei grafici:** reale = `--pen` continuo con punti; proiezione = `--pen` tratteggiato al 75%; budget = `--pencil` punteggiato; linea del 100% = `--bad` punteggiata; momento in cui il limite finisce = punto `--bad` con etichetta.
- **Buchi nei dati** (misure a più di un'ora con il limite salito in mezzo): fascia tratteggiata "nessun dato", la linea reale si interrompe. Mai disegnare un buco come zero.
- **Ore di lavoro:** evidenziatore a tutta altezza nei grafici su più giorni; striscia sull'asse in quelli di poche ore, per non coprire i dati.
- **Colore di stato** solo su ciò che risponde alla domanda "ci sto dentro?". `--bad` solo quando il limite finisce prima del reset; sopra il budget ma senza sforare è `--warn`.
- **Previsioni oneste:** orari arrotondati ai 5 minuti con "verso", percentuali intere con "circa".
- **Tipografia:** font di sistema, numeri tabulari ovunque. La gerarchia si fa col peso, non con tante dimensioni: 20 per verdetto e valori KPI, 17 per i titoli, 15 per il testo, 13 per le etichette, 11 per gli assi.
- **Struttura:** una sola sezione per area (angoli 16px), niente card dentro le card; i KPI sono colonne separate da filetti. Note e consigli sono testo con un filetto sopra e l'icona in `--warn`, mai su fondo evidenziato.
- **Icone:** SVG disegnate a mano, tratto 1.8 in `--ink-2`, una per titolo di sezione.
- **Unità:** il consumo è sempre in "punti/h"; ore scritte "08:00" ovunque.
- **Selezione testo** con l'evidenziatore, focus ad anello in `--pen`, scrollbar con i colori della carta. Tutto ciò che ha un tooltip si raggiunge anche da tastiera.
