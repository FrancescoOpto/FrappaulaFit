import type { FaseLavoro, Riga, SessioneModello, Voce } from '../tipi';

// Programma di lei, scelto dall'utente il 20/12/2026 (docs/PROPOSTA_PROGRAMMA_DONNA.md, in testa):
//   A sala pesi = hip thrust pesante + gambe · B circuito PHA con hip thrust leggero · C sala pesi = stacco da terra + gambe.
// Gli esercizi restano gli stessi in tutte e tre le fasi; cambiano serie, ripetizioni e carichi. Le righe vengono dal libro
// "Glutei", cap. II (pp. 220-226), dove l'esercizio c'è in quella fase; le altre sono nostre, segnate [Ipotesi].
// Gli id delle voci non si riusano: le sedute già iniziate li tengono nel registro (motore/seduta.ts, vociDaRegistro).
// Righe: 6 settimane per fase. "+10/15 % peso" del libro → +10 %; "+15/20 %" → +15 % (valore prudente) [Ipotesi].
// "20/25 RM" → 22 RM; "12/15 RM" → 13 RM; "15/20" → 17 RM.

const sei = (r: Riga): Riga[] => Array.from({ length: 6 }, () => ({ ...r }));
const tutte = <T>(v: T): Record<FaseLavoro, T> => ({ fase1: v, fase2: v, fase3: v });

/** Fondamentale in % del massimale: serie × ripetizioni e percentuale per le 6 settimane. */
const pct = (righe: [number, number, number][]): Riga[] => righe.map(([s, r, p]) => ({ s, r, pct: p }));
/** Esercizio in RM con aumenti cumulativi del libro: [serie, rip, aumento]. */
const rm = (base: number, righe: [number, number, number?][]): Riga[] => righe.map(([s, r, inc]) => ({ s, r, rm: base, inc: inc || undefined }));
/** Serie a cedimento ("max") con il carico da n RM. */
const max = (s: number, n: number): Riga[] => sei({ s, r: n, rm: n, max: true });

/**
 * Gradini di ripetizioni a carico fermo: base, base, +1, +1, +2, poi di nuovo base. Con `ripMax` = base + 2, chi completa
 * la settimana 5 sale di un passo di carico (progressioneDoppia) e riparte dalla base. Chiesto dall'utente il 20/12/2026;
 * lo schema è nostro [Ipotesi]. Nelle fasi corte le righe 1, 3, 5 danno comunque base, +1, +2.
 */
const gradini = (s: number, r: number, base: number): Riga[] => [0, 0, 1, 1, 2, 0].map((x) => ({ s, r: r + x, rm: base }));
/** Come `gradini`, senza tornare alla base: per le voci che non alzano il carico da sole. */
const crescenti = (s: number, r: number, passo: number, base?: number): Riga[] => [0, 0, 1, 1, 2, 2].map((x) => ({ s, r: r + x * passo, rm: base }));

const STACCO: Record<FaseLavoro, Riga[]> = {
  fase1: pct([[3, 5, 0.65], [3, 5, 0.65], [4, 5, 0.65], [4, 5, 0.65], [5, 5, 0.65], [5, 5, 0.65]]),
  fase2: pct([[3, 6, 0.65], [4, 6, 0.65], [4, 5, 0.7], [5, 5, 0.7], [5, 4, 0.75], [6, 4, 0.75]]),
  fase3: pct([[4, 5, 0.75], [4, 5, 0.75], [4, 4, 0.8], [4, 4, 0.8], [4, 3, 0.85], [4, 2, 0.9]]),
};

// Aumenti cumulativi: +10 % → 1,1; +10 % due volte → 1,21 (−1 = 0,21).
const I10 = 0.1;
const I10b = 0.21;
const I15 = 0.15;
const I15b = 0.3225;

/** Parte alta: stessa riga in tutte le settimane e fasi; `rm` = ripetizioni + 2 (2 di riserva). */
function alta(id: string, esercizio: string, s: number, r: number, ripMax: number, recupero: number, superserie?: string): Voce {
  return { id, parte: 'alta', esercizio: tutte(esercizio), righe: tutte(sei({ s, r, rm: r + 2 })), recupero: tutte(recupero), ripMax, superserie };
}

/** Parte alta con le ripetizioni che salgono settimana per settimana. */
const altaGradini = (id: string, esercizio: string, s: number, r: number, recupero: number): Voce => ({ ...alta(id, esercizio, s, r, r + 2, recupero), righe: tutte(gradini(s, r, r + 2)) });

const SEDUTA_A: SessioneModello = {
  giorno: 'A',
  nome: 'Seduta A',
  etichetta: 'Hip thrust e gambe · dorso, tricipiti',
  voci: [
    {
      id: 'A2', parte: 'glutei', esercizio: tutte('hip_thrust'),
      righe: {
        fase1: rm(10, [[3, 8], [3, 8], [4, 8], [4, 8], [5, 8], [5, 8]]),
        fase2: rm(12, [[3, 10], [4, 10], [3, 9, I10], [4, 9, I10], [3, 8, I10b], [4, 8, I10b]]),
        // Fase 3: si parte dal carico della settimana 6 della Fase 2.
        fase3: rm(12, [[3, 10, I10b], [4, 10, I10b], [3, 8, 0.331], [4, 8, 0.331], [3, 6, 0.4641], [4, 6, 0.4641]]),
      },
      recupero: tutte(120),
    },
    {
      id: 'A3', parte: 'glutei', esercizio: tutte('stacco_rumeno'),
      righe: {
        fase1: rm(12, [[3, 10], [3, 10], [3, 11], [3, 11], [4, 10], [4, 10]]), // prima ripetizioni, poi una serie [Ipotesi]
        fase2: rm(14, [[3, 12], [3, 12], [4, 12], [3, 10, I10], [3, 10, I10], [4, 10, I10]]),
        fase3: rm(12, [[3, 10], [3, 10], [3, 9, I10], [3, 9, I10], [3, 8, I10b], [3, 8, I10b]]), // come l'hip thrust, carico che sale [Ipotesi]
      },
      recupero: tutte(90),
    },
    {
      id: 'A9', parte: 'glutei', esercizio: tutte('affondi_dietro'),
      righe: {
        fase1: sei({ s: 3, r: 10, rm: 12 }), // [Ipotesi]
        fase2: rm(12, [[3, 10], [4, 10], [3, 9, I15], [4, 9, I15], [3, 8, I15b], [4, 8, I15b]]),
        fase3: rm(12, [[3, 10], [3, 10], [3, 10], [3, 8, I15], [3, 8, I15], [3, 8, I15]]), // [Ipotesi]
      },
      recupero: tutte(90),
    },
    { id: 'A10', parte: 'glutei', esercizio: tutte('abductor'), righe: tutte(sei({ s: 3, r: 12, rm: 14 })), recupero: tutte(60), ripMax: 15 },
    altaGradini('A5', 'lat_larga', 3, 10, 90),
    alta('A11', 'push_down_corda', 2, 10, 12, 60),
    alta('A8', 'crunch_cavo', 3, 15, 20, 60),
  ],
};

const SEDUTA_B: SessioneModello = {
  giorno: 'B',
  nome: 'Seduta B',
  etichetta: 'Hip thrust leggero · glutei e parte alta',
  voci: [
    // Tutte le stazioni hanno le stesse serie: nel circuito ogni giro è completo. I giri restano 3 in ogni settimana:
    // si progredisce con le ripetizioni, così il circuito non si allunga e non toglie recupero ad A e C [Ipotesi].
    // Lat e spinte hanno lo stesso carico di A e C: qui le ripetizioni restano 10 e il carico sale con quelle sedute.
    // Hip thrust con carico più basso della A: da 15 RM invece che da 10-12 RM [Ipotesi].
    { id: 'B8', parte: 'glutei', esercizio: tutte('hip_thrust'), righe: tutte(crescenti(3, 12, 1, 15)), recupero: tutte(90), leggero: true },
    // RDL con manubri: il bilanciere resta montato per l'hip thrust. Carico leggero, da 15 RM [Ipotesi].
    { id: 'B11', parte: 'glutei', esercizio: tutte('stacco_rumeno_manubri'), righe: tutte(gradini(3, 12, 15)), recupero: tutte(90), ripMax: 14 },
    { id: 'B9', parte: 'glutei', esercizio: tutte('clam_shell'), righe: { fase1: max(3, 22), fase2: max(3, 22), fase3: max(3, 17) }, recupero: tutte(60) },
    alta('B10', 'lat_larga', 3, 10, 12, 90),
    alta('B5', 'spinte_manubri_seduto', 3, 10, 12, 90),
    altaGradini('B6', 'chest_press', 3, 10, 90),
    // Plank in secondi: +5″ ogni due settimane, la Fase 2 riparte da 50″ e la Fase 3 resta a 60″.
    { ...alta('B7', 'plank', 3, 45, 60, 60), righe: { fase1: crescenti(3, 45, 5), fase2: crescenti(3, 50, 5), fase3: sei({ s: 3, r: 60 }) } },
  ],
};

const SEDUTA_C: SessioneModello = {
  giorno: 'C',
  nome: 'Seduta C',
  etichetta: 'Stacco e gambe · spalle, bicipiti',
  voci: [
    { id: 'C10', parte: 'glutei', esercizio: tutte('stacco'), righe: STACCO, recupero: { fase1: 120, fase2: 150, fase3: 180 } },
    {
      id: 'C11', parte: 'glutei', esercizio: tutte('squat_bulgaro'),
      righe: {
        fase1: crescenti(3, 12, 1, 15), // da 15 RM (il libro dice 12/15): c'è margine per salire a 14 ripetizioni
        fase2: rm(14, [[3, 12], [3, 12], [4, 12], [3, 10, I15], [3, 10, I15], [4, 10, I15]]), // [Ipotesi]
        fase3: rm(12, [[3, 10], [4, 10], [3, 8, I15], [4, 8, I15], [3, 6, I15b], [4, 6, I15b]]),
      },
      recupero: { fase1: 90, fase2: 90, fase3: 120 },
    },
    {
      id: 'C2', parte: 'glutei', esercizio: tutte('hip_thrust_banda'),
      righe: {
        fase1: sei({ s: 3, r: 10, rm: 12 }),
        fase2: rm(14, [[3, 12], [3, 12], [4, 12], [3, 10, I15], [3, 10, I15], [4, 10, I15]]),
        fase3: max(3, 15), // il libro ne ha 2; 3 come scelto dall'utente
      },
      recupero: tutte(90),
    },
    { id: 'C12', parte: 'glutei', esercizio: tutte('adductor'), righe: tutte(sei({ s: 3, r: 12, rm: 14 })), recupero: tutte(60), ripMax: 15 },
    altaGradini('C13', 'spinte_manubri_seduto', 3, 10, 90),
    alta('C14', 'curl_manubri', 2, 12, 15, 60),
    alta('C15', 'knee_tuck', 3, 12, 15, 60),
  ],
};

export const SEDUTE: SessioneModello[] = [SEDUTA_A, SEDUTA_B, SEDUTA_C];

/** Settimana fissa, scelta dall'utente il 20/12/2026: A e C in sala pesi, B in circuito PHA. */
export const GIORNO_PHA = 'B';

export function sessione(giorno: 'A' | 'B' | 'C'): SessioneModello {
  return SEDUTE.find((s) => s.giorno === giorno)!;
}

export const NOMI_FASI = { test: 'Test', fase1: 'Fase 1 · volume', fase2: 'Fase 2 · volume e carico', fase3: 'Fase 3 · intensificazione', scarico: 'Scarico' } as const;
export const NOMI_FASI_BREVI = { test: 'Test', fase1: 'Fase 1', fase2: 'Fase 2', fase3: 'Fase 3', scarico: 'Scarico' } as const;

/** Spiegazione della progressione di ogni fase (libro pp. 220–225), mostrata nel Percorso. */
export const SPIEGAZIONE_FASI: Record<FaseLavoro, string> = {
  fase1: 'Accumulo di volume e tecnica: carichi non eccessivi, una serie in più ogni due settimane sui fondamentali. Due ripetizioni di riserva nella prima serie, vicino al cedimento nelle ultime.',
  fase2: 'Ibrida: una settimana si aggiunge una serie, quella dopo sale il carico. Il lavoro sul range ipertrofico continua.',
  fase3: 'Intensificazione: meno volume e carichi sempre più alti sui fondamentali, dal 75 % al 90 % del massimale.',
};
