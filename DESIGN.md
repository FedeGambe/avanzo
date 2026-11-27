# Design: agenda settimanale

La dashboard è una pagina d'agenda da ufficio: carta chiara appena gialla, inchiostro verde-nero,
penna color inchiostro petrolio per ciò che è successo, matita per ciò che è previsto,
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
In chiaro il verde `#6FBF4B` non regge come testo sulla carta (2.1:1): "in linea" usa il verde bosco.
La penna dei dati non è mai il colore di stato: in chiaro è un inchiostro petrolio, così barre e linee non sembrano "in linea".
La carta non è crema (PRODUCT.md: niente look crema + terracotta): bianco appena giallo, il giallo vive nell'evidenziatore.

| Token | Ruolo | Chiaro | Scuro |
|---|---|---|---|
| `--paper` | sfondo pagina | `#F6F6EC` | `#0F1A13` |
| `--page` | superficie sezioni | `#FDFDF8` | `#16241B` |
| `--rule` | bordi, separatori | `#DCDCC8` | `#2A3B2F` |
| `--rule-soft` | griglia grafici, separatori KPI | `#EBEBDC` | `#1F2E24` |
| `--ink` | testo principale | `#1F2B22` | `#FFF7D6` |
| `--ink-2` | testo secondario, etichette | `#55604F` | `#B3BCA8` |
| `--pen` | dati reali, barre, link, azioni, segmento attivo | `#1F4A5A` | `#CFE84A` |
| `--on-pen` | testo su `--pen` | `#FDFDF8` | `#0F1A13` |
| `--pencil` | budget, finestre consigliate, tratteggio "nessun dato" (solo linee, mai testo) | `#7F846C` | `#8D9A88` |
| `--hl` | ore di lavoro (evidenziatore) | `#F6E85A` al 38% | `#F6E85A` all'8% |
| `--ok` | in linea | `#2F6B3E` | `#5FD0A0` |
| `--warn` | attenzione: al reset tra 100% e 110% | `#B54708` | `#F38744` |
| `--bad` | sforamento oltre il 110%, linea del 100% | `#C0262D` | `#FF7A85` |
| `--brand` | punto di `tempo.`, mai testo né dati | `#2F6B3E` | `#F6E85A` |

Tutto il testo rispetta WCAG AA su `--page` e `--paper` in entrambi i temi.
L'evidenziatore non porta mai testo.

## Regole

- **Verdetto prima dei numeri:** in Settimana e Sessione la prima riga è la risposta a "ci sto dentro?" (20px, 650, colore di stato), sotto il motivo e l'azione da fare. L'intestazione ripete i due verdetti in breve e la prossima finestra.
- **Un solo modello di stato:** ogni ritmo (media della settimana, media di oggi, ultima ora) si colora con dove porterebbe al reset nelle ore di lavoro rimaste: fino a 100% `--ok`, fino a 110% `--warn`, oltre `--bad`. Due ritmi sulla stessa pagina non si contraddicono mai senza spiegarlo.
- **Adesso:** è l'asse della pagina, come la penna sull'ora attuale nel logo. Linea "adesso" in ogni grafico e nella timeline; "Quando iniziare" mostra prima la prossima cosa da fare (ping o prossima finestra, con quanto manca), poi la storia del giorno.
- **Serie nei grafici:** reale = `--pen` continuo con punti sulle misure, prolungato piatto fino ad adesso (il plugin invia a ogni turno: nessun dato = nessun consumo); proiezione = `--pen` tratteggiato al 75%, parte da adesso; budget = `--pencil` punteggiato sottile; linea del 100% = `--bad` punteggiata; asse in % fermo al 105%; momento in cui il limite finisce = punto nel colore di stato con gambo fino in cima ed etichetta in alto.
- **Buchi nei dati** (misure a più di un'ora con il limite salito in mezzo): fascia tratteggiata "nessun dato", la linea reale si interrompe. Mai disegnare un buco come zero.
- **Ore di lavoro:** evidenziatore a tutta altezza nei grafici su più giorni; striscia sull'asse in quelli di poche ore, per non coprire i dati.
- **Colore di stato** solo su ciò che risponde alla domanda "ci sto dentro?". `--bad` solo quando il limite finisce prima del reset; sopra il budget ma senza sforare è `--warn`.
- **Previsioni oneste:** orari arrotondati ai 5 minuti con "verso", percentuali intere con "circa".
- **Tipografia:** font di sistema, numeri tabulari ovunque. La gerarchia si fa col peso, non con tante dimensioni: 20 per verdetto e valori KPI, 17 per i titoli, 15 per il testo, 13 per le etichette, 11 per gli assi.
- **Struttura:** una sola sezione per area (angoli 16px), niente card dentro le card; i KPI sono colonne separate da filetti. Note e consigli sono testo con un filetto sopra e l'icona in `--ink-2`, mai su fondo evidenziato. Sotto i 3 giorni di dati, i confronti per giorno mostrano una frase invece delle barre.
- **Icone:** SVG disegnate a mano, tratto 1.8 in `--ink-2`, una per titolo di sezione.
- **Unità:** il consumo è sempre in "punti/h", scritto anche sull'asse; ore scritte "08:00" ovunque; nei tooltip le previsioni hanno "circa" e sono intere, i valori misurati possono avere un decimale.
- **Selezione testo** con l'evidenziatore, focus ad anello in `--pen`, scrollbar con i colori della carta. Tutto ciò che ha un tooltip si raggiunge anche da tastiera; nei grafici a linee le frecce ←/→ scorrono i punti. Le zone aria-live si riscrivono solo quando il testo cambia.
