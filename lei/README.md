# Frappaula Fit · Lei

App separata, solo per lei, pubblicata su https://francescoopto.github.io/FrappaulaFit/lei/ (l'app di Francesco resta su https://francescoopto.github.io/FrappaulaFit/, invariata).

## Programma
- Fonte: libro "Glutei", cap. II, **programmazione per intermedi** (18 settimane: volume → ibrida volume/carico → intensificazione), note in `docs/note_elaborate/GLUTEI_cap2_programmazione.md`.
- **Sedute scelte dall'utente il 20/12/2026** (sostituiscono la proposta del 16/11, `docs/PROPOSTA_PROGRAMMA_DONNA.md`), stessi esercizi in tutte le fasi:
  - A sala pesi: hip thrust 3×8, stacchi rumeni 3×10, affondi dietro 3×10, abductor 3×12, lat 3×10, push down 2×10, crunch al cavo 3×15.
  - B PHA: hip thrust leggero 3×12 (da 15 RM [Ipotesi]), lat machine 3×10, RDL con manubri 3×12 (da 15 RM [Ipotesi]), spinte manubri 3×10, clam shell 3×max, chest press 3×10, plank 3×45″: 3 serie per ogni stazione, così ogni giro è completo.
  - C sala pesi: stacco da terra 3×5, squat bulgaro 3×12, hip thrust con banda 3×10, adductor 3×12, spinte manubri spalle 3×10, curl 2×12, knee tuck 3×12.
  - Niente back squat, niente pressa. In sala pesi i primi 4 esercizi sono di gambe. Righe di Fase 2 e 3 non presenti nel libro: [Ipotesi], segnate nei dati.
- Dati in `src/data/programma.ts` (righe del libro settimana per settimana), esercizi in `src/data/esercizi.ts`.
- Calendario (`src/motore/calendario.ts`): giro completo = Fase 1 × 6, scarico, Fase 2 × 6, scarico, Fase 3 × 6, con il test davanti; poi scarico, nuovo test e si riparte. 3 mesi → 4 + 3 + 3 settimane (si arriva comunque all'intensificazione); 6 mesi → il programma intero.
- Carichi (`src/motore/prescrizione.ts`): stacco in % del massimale (senza fattore 0,9); gli altri in "n RM" dal test (Brzycki fino a 14 ripetizioni, oltre la Tab. 2.23 del libro); "+10/15 %" del libro → +10 % (+15/20 % → +15 %) con tetto a una ripetizione di riserva [Ipotesi]; il carico scritto da lei sostituisce il piano e ne segue gli aumenti.
- Scarico [Ipotesi]: prima settimana della fase finita con metà delle serie (minimo 2).
- Dimagrimento: una serie in meno su parte alta e glutei complementari (mai sui pesanti), circuito con recuperi più brevi; i carichi non cambiano.
- Modalità **classica** o **circuito PHA**, scelta prima di ogni seduta (`src/motore/seduta.ts`): in PHA stacco, hip thrust della A e gli esercizi con recupero ≥ 2′ restano a serie normali, il resto in circuito alternando glutei e parte alta (transizioni 30″ / fine giro 2′30″; in Dimagrimento 20″ / 2′). In classica, oltre il tetto di tempo, la parte alta perde serie (mai sotto 2).
- Sedute già iniziate o completate: il piano si legge dal registro (`vociDaRegistro`), quindi restano con gli esercizi di allora; gli id delle voci non si riusano. Le etichette salvate si aggiornano all'avvio (`conEtichetteAttuali`).
- **Settimana** (`impostazioni.giornoPha`): di default A e C in sala pesi, B in PHA; si può scegliere il giorno PHA, "3 sala pesi" o "3 PHA" (`phaDefault`). Prima di ogni seduta il modo si può cambiare. Le voci `leggero` stanno nel circuito e non hanno un test proprio.
- **Test**: ogni esercizio da testare ha "Cambia esercizio" (stesso movimento, poi gli altri dello stesso gruppo); il cambio è una sostituzione permanente del profilo e vale per test e sedute.
- **Seduta in corso**: "Esercizio prima" (nel circuito "Stazione prima", che riapre l'ultima serie fatta) e "Tutta la seduta" (vista d'insieme, tocca un esercizio per aprirlo), anche in alto a destra.
- Progressione doppia sulla parte alta: tutte le serie in cima al range → +1 passo di carico la volta dopo.

## Tecnica
- Stesso stack dell'app di Francesco (Vite + Preact + signals, PWA), grafica uguale con accento rosa, tema scuro o chiaro.
- Indipendente: IndexedDB `frappaula-lei`, chiavi di sincronizzazione `lei:*` sulla stessa tabella Supabase, service worker e cache propri, localStorage `frappaula-lei-*`.
- Comandi: `npm run dev:lei` (porta 5174), test in `src/motore/lei.test.ts` (girano con `npm test`), la build normale (`npm run build`) costruisce entrambe le app.

## Figure degli esercizi

`lei/public/figure/<id>-1.webp` (partenza) e `-2.webp` (arrivo) sono disegnate da noi in 3D con `lei/strumenti/figure` (Python, numpy e Pillow). Per un esercizio nuovo: aggiungere la posa in `pose.py`, provare con `python genera.py --prova foglio.png <id>`, poi `python genera.py <id>`.
