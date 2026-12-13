// Sequenza dei bip di fine recupero, calcolata a parte per poterla testare.
// I tempi sono in secondi a partire da "adesso": i bip vanno programmati sull'orologio audio
// all'avvio del recupero, così suonano anche se il telefono rallenta o sospende il JavaScript
// della pagina (app in secondo piano, schermo spento).

export interface Bip {
  /** Secondi da adesso. */
  t: number;
  freq: number;
  durata: number;
  /** Volume 0–1 prima del volume generale. */
  vol: number;
}

/** Conto alla rovescia: un bip corto a −3, −2, −1 secondi. */
const CONTO: Omit<Bip, 't'> & { prima: number[] } = { prima: [3, 2, 1], freq: 1320, durata: 0.1, vol: 0.55 };

/** Fine: tre coppie di bip acuti in circa 1,5 secondi. */
const FINE: Array<Omit<Bip, 'freq' | 'vol'>> = [0, 0.18, 0.6, 0.78, 1.2, 1.38].map((t) => ({ t, durata: 0.14 }));
const FREQ_FINE = 1760;

/** Secondi dopo la fine in cui l'ultima nota è finita (serve per chiudere il segnale di mantenimento). */
export const CODA_S = 2;

/**
 * Bip da programmare quando mancano `mancano` secondi alla fine del recupero.
 * I bip del conto alla rovescia già passati non si suonano; se il recupero è già finito non suona niente.
 */
export function sequenzaBip(mancano: number): Bip[] {
  if (!(mancano > 0)) return [];
  const out: Bip[] = [];
  for (const p of CONTO.prima) {
    const t = mancano - p;
    if (t >= 0) out.push({ t, freq: CONTO.freq, durata: CONTO.durata, vol: CONTO.vol });
  }
  for (const f of FINE) out.push({ t: mancano + f.t, freq: FREQ_FINE, durata: f.durata, vol: 1 });
  return out;
}

/** Solo la parte finale (per suonarla subito quando l'orologio audio non era disponibile). */
export function bipFinaliSubito(): Bip[] {
  return FINE.map((f) => ({ t: f.t, freq: FREQ_FINE, durata: f.durata, vol: 1 }));
}
