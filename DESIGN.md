# Design: agenda settimanale

La dashboard è una pagina d'agenda da ufficio: carta grigio-azzurra, inchiostro,
penna blu per ciò che è successo, matita per ciò che è previsto, evidenziatore
sulle ore di lavoro (il budget esiste solo lì), rosso solo quando si sfora.

## Palette

| Token | Ruolo | Chiaro | Scuro |
|---|---|---|---|
| `--paper` | sfondo pagina | `#F4F6F9` | `#0F1620` (copertina blu notte) |
| `--page` | superficie sezioni | `#FFFFFF` | `#172130` |
| `--rule` | bordi, separatori | `#D5DCE4` | `#2A3747` |
| `--rule-soft` | griglia grafici, separatori KPI | `#E7ECF1` | `#212D3C` |
| `--ink` | testo principale | `#16202B` | `#E6ECF3` |
| `--ink-2` | testo secondario, etichette | `#4F5D6B` | `#9AA8B8` |
| `--pen` | dati reali, barre, link, azioni | `#1F4FB8` | `#8AA8FF` |
| `--on-pen` | testo su `--pen` | `#FFFFFF` | `#0F1620` |
| `--pencil` | budget, finestre consigliate | `#7A8694` | `#8A97A8` |
| `--hl` | ore di lavoro (evidenziatore) | `#F3D34A` al 35% | `#FFDE5A` all'8% |
| `--ok` | in linea | `#23784A` | `#5CC28A` |
| `--warn` | attenzione (≥80% al reset) | `#A86200` | `#E0A03A` |
| `--bad` | sforamento, limite 100% | `#C0262D` | `#FF7A7F` |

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
