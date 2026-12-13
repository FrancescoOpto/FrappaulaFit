import type { CaricoCorrente, EsercizioSeduta, Fase, Impostazioni, RestPause, RisultatoTest, Ruolo, Seduta, TabellaProg, TestMode } from '../tipi';
import { CARICO_PER_TABELLA, CIRCUITO, ESECUZIONE_SERIE_S, FATTORE_LAVORO_DEFAULT, RISCALDAMENTO_S, SCALE_RM, TABELLE, type SerieRip, type TempiCircuito } from '../data/tabelle';
import { ESERCIZI_PER_ID } from '../data/esercizi';
import { arrotonda, caricoRM, rm1DaTest } from './carichi';
import { applicaCorrente } from './correnti';

export interface Prescrizione {
  serie: number;
  rip: number;
  /** Carico previsto; undefined se manca il test o se siamo nella fase di test. */
  kg?: number;
  /** n della scala RM (solo R1/L). */
  scalaRM?: number;
  /** Testo da mostrare nella fase di test. */
  testo?: string;
  /** Solo fase di test: tipo di test dell'esercizio. */
  modoTest?: TestMode;
  /** Carico del piano (test + scala RM), senza il carico corrente scelto dall'utente (SPEC §9.2b). */
  kgPiano?: number;
  /** Carico corrente applicato, se presente. */
  corrente?: CaricoCorrente;
  /** Variante senza test: id dell'esercizio da cui eredita il carico. */
  ereditatoDa?: string;
  /** Fondamentali a percentuale diretta (Blocco 3): quota del massimale. */
  percentuale?: number;
  rest_pause?: RestPause;
}

/** Tipo di test (TEST_INIZIO_BLOCCO §2): stima per i fondamentali permanenti e per i promossi, serie unica per gli altri. */
export function modoTest(es: Pick<EsercizioSeduta, 'esercizio_id' | 'ruolo'>, promossi: string[] = []): TestMode {
  const def = ESERCIZI_PER_ID[es.esercizio_id];
  if (def?.fondamentale || promossi.includes(es.esercizio_id) || es.ruolo === 'R1' || es.ruolo === 'L') return 'stima';
  return 'serie_unica';
}

/** Chiave di test e carichi: l'id dell'esercizio, oppure "id@RM" per il secondo test dello stesso esercizio. */
export function chiaveCarico(e: Pick<EsercizioSeduta, 'esercizio_id' | 'rm_test'>): string {
  return e.rm_test ? `${e.esercizio_id}@${e.rm_test}` : e.esercizio_id;
}

/** Test dell'esercizio; il secondo RM dello stesso esercizio, finché non è testato, usa il carico del primo. */
export function testDi(e: Pick<EsercizioSeduta, 'esercizio_id' | 'rm_test'>, test: Record<string, RisultatoTest>): RisultatoTest | undefined {
  return test[chiaveCarico(e)] ?? test[e.esercizio_id];
}

/** N della serie unica di test = ripetizioni di lavoro della Fase 1 + 2, limitato a 10–14 (TEST_INIZIO_BLOCCO §2.2). */
export function ripetizioniTest(es: EsercizioSeduta): 10 | 12 | 14 {
  if (es.ruolo === 'R1' || es.ruolo === 'L') return 10;
  // Righe rest-pause (Blocco 3): 1×40 testato a 14RM, "10 + 3 volte max" a 12RM (BLOCCO3 §B1).
  if (es.rest_pause === 'totale') return 14;
  if (es.rest_pause === '10_piu_3') return 12;
  const rip = serieRip(es.ruolo, 'fase1', 1, es)[1] + 2;
  const n = Math.min(14, Math.max(10, rip));
  return (n % 2 === 1 ? n + 1 : n) as 10 | 12 | 14;
}

/**
 * Serie × rip per fase e ciclo (SPEC §7, BLOCCO2 §A2). La tabella viene dallo slot (`tabella`), altrimenti dal ruolo.
 * Per C usa i valori dello slot con le regole di fase.
 */
export function serieRip(ruolo: Ruolo, fase: Exclude<Fase, 'test'>, cicloFase: number, slot?: { serie?: number; rip?: number; tabella?: TabellaProg; serie_fisse?: boolean; serie_extra?: number }): SerieRip {
  const extra = slot?.serie_extra ?? 0;
  if (slot?.serie_fisse && slot.serie !== undefined && slot.rip !== undefined) return [slot.serie + extra, slot.rip];
  if (ruolo === 'C') {
    // Serie in meno (extra < 0, parte classica in Dimagrimento §12b): mai sotto 2.
    const serie = extra < 0 ? Math.max(2, (slot?.serie ?? 3) + extra) : (slot?.serie ?? 3) + extra;
    const rip = slot?.rip ?? 10;
    switch (fase) {
      // Complementari: serie×rip dello slot, invariati in Fase 1–3 (Blocco 2 giorno A: nessun +1 in Fase 2);
      // in scarico una serie in meno (min 2), ripetizioni invariate.
      case 'fase1':
      case 'fase2':
      case 'fase3':
        return [serie, rip];
      case 'scarico':
        return [Math.max(2, serie - 1), rip];
    }
  }
  const tab = TABELLE[slot?.tabella ?? ruolo][fase];
  if (!tab.length) return [0, 0];
  const idx = Math.min(Math.max(cicloFase, 1), tab.length) - 1;
  // Priorità muscolari (SPEC_PIANIFICATORE §6c punto 4): +1 serie anche ai Target, non nello scarico.
  // Serie in meno (Dimagrimento ibrido §12b): mai sotto 2.
  if (extra < 0) return [Math.max(2, tab[idx][0] + extra), tab[idx][1]];
  return extra && fase !== 'scarico' ? [tab[idx][0] + extra, tab[idx][1]] : tab[idx];
}

/** Riga della tabella da usare per una seduta: nei piani composti (§6b) è `rigaTabella`, altrimenti il ciclo nella fase. */
export function rigaDi(s: Pick<Seduta, 'cicloFase' | 'rigaTabella'>): number {
  return s.rigaTabella ?? s.cicloFase;
}

/** n della scala RM per R1/L (SPEC §6.3). */
export function scalaRM(ruolo: 'R1' | 'L', fase: Exclude<Fase, 'test'>, cicloFase: number): number {
  const sc = SCALE_RM[ruolo][fase];
  return sc[Math.min(Math.max(cicloFase, 1), sc.length) - 1];
}

/** 1RM di un risultato di test di un fondamentale (usa rm1 salvato o lo stima). */
export function rm1DiTest(t: RisultatoTest | undefined): number | undefined {
  if (!t) return undefined;
  if (t.rm1) return t.rm1;
  if (t.kg > 0 && t.rip > 0) return rm1DaTest(t.kg, t.rip);
  return undefined;
}

/**
 * Prescrizione di un esercizio in una seduta: serie, rip e carico (SPEC §6–§7).
 * `correzione` è la frazione di autocorrezione sul carico dell'esercizio (es. −0,025).
 */
export function prescrizione(
  es: EsercizioSeduta,
  seduta: Pick<Seduta, 'fase' | 'cicloFase' | 'rigaTabella'>,
  test: Record<string, RisultatoTest>,
  impostazioni: Pick<Impostazioni, 'arrotondamento' | 'fattore_lavoro'>,
  correzione = 0,
  promossi: string[] = [],
  corrente?: CaricoCorrente,
): Prescrizione {
  // Variante di fase senza test: eredita il carico dall'esercizio di Fase 1 dello stesso slot (BLOCCO2 §A3).
  const proprio = testDi(es, test);
  const ereditatoDa = !proprio && es.eredita_da && test[es.eredita_da] ? es.eredita_da : undefined;
  const t = proprio ?? (ereditatoDa ? test[ereditatoDa] : undefined);

  if (seduta.fase === 'test') {
    const modo = modoTest(es, promossi);
    if (modo === 'stima') {
      return { serie: 1, rip: 1, kg: t?.rm1, modoTest: 'stima', testo: 'Stima del massimale: inserisci ripetizioni e carico di una prova (consigliate 3–5 ripetizioni)' };
    }
    const rip = ripetizioniTest(es);
    return { serie: 1, rip, kg: t?.kg, modoTest: 'serie_unica', testo: `Serie unica a ${rip}RM: il peso più alto con cui riesci a fare ${rip} ripetizioni` };
  }

  const riga = rigaDi(seduta);
  const [serie, rip] = serieRip(es.ruolo, seduta.fase, riga, es);
  const passo = impostazioni.arrotondamento;

  // Seconda riga ×12 e righe senza carico: kg a scelta dell'utente (più leggero del Target).
  if (es.senza_carico) return { serie, rip, kg: applicaCorrente(es.ruolo, undefined, corrente, passo), rest_pause: es.rest_pause };

  // Riga "resistenza" (SPEC_PIANIFICATORE §4.5): carico_test × (37 − 15) / (37 − RM_test), stesso modello del test.
  if (es.resistenza) {
    const kgPiano = t && t.kg > 0 && t.rip > 0 ? arrotonda((t.kg * (37 - 15)) / (37 - t.rip), passo) : undefined;
    return { serie, rip, kg: kgPiano, kgPiano, ereditatoDa };
  }

  if (es.ruolo === 'R1' || es.ruolo === 'L') {
    const rm1 = rm1DiTest(t);
    const pct = es.percentuale ?? (es.tabella ? CARICO_PER_TABELLA[es.tabella]?.[seduta.fase] : undefined);
    if (pct !== undefined) {
      // Blocco 3: percentuale diretta del massimale, senza fattore di lavoro (BLOCCO3 §A2).
      const kgPiano = rm1 ? arrotonda(rm1 * pct * (1 + correzione), passo) : undefined;
      return { serie, rip, kg: applicaCorrente(es.ruolo, kgPiano, corrente, passo), kgPiano, percentuale: pct, corrente, ereditatoDa };
    }
    const n = scalaRM(es.ruolo, seduta.fase, riga);
    // Carico RM = fattore di lavoro × massimale stimato × (37−n)/36 (blocco2_giorno_B.md §3).
    // Un contenitore può fissare un fattore proprio; i Blocchi 1 e 2 usano quello delle impostazioni (0,9, SPEC §6.2).
    const fattore = es.fattore_lavoro ?? impostazioni.fattore_lavoro ?? FATTORE_LAVORO_DEFAULT;
    const kgPiano = rm1 ? caricoRM(rm1 * fattore * (1 + correzione), n, passo) : undefined;
    return { serie, rip, kg: applicaCorrente(es.ruolo, kgPiano, corrente, passo), kgPiano, scalaRM: n, corrente, ereditatoDa };
  }

  // R2, R3, C, AB: carico fisso del test per tutto il blocco (SPEC §6.3), salvo carico corrente scelto dall'utente (§9.2b).
  const kgPiano = t && t.kg > 0 ? arrotonda(t.kg * (1 + correzione), passo) : undefined;
  return { serie, rip, kg: applicaCorrente(es.ruolo, kgPiano, corrente, passo), kgPiano, corrente, ereditatoDa, rest_pause: es.rest_pause };
}

/**
 * Durata stimata in secondi (SPEC §9.5): riscaldamento + Σ serie × (45 s + recupero); superserie condividono il recupero.
 * Circuito (§12b): giri × (stazioni × 45 s + transizioni tra le stazioni + recupero di fine giro); giri = serie delle stazioni.
 */
export function durataStimata(
  esercizi: { ruolo: Ruolo; serie: number; superserie?: string; circuito?: string }[],
  recuperi: Record<Ruolo, number>,
  tempiCircuito: TempiCircuito = CIRCUITO.mantenimento,
): number {
  let tot = RISCALDAMENTO_S;
  const superserieViste = new Map<string, number>();
  const circuiti = new Map<string, { stazioni: number; giri: number }>();
  for (const e of esercizi) {
    if (e.circuito) {
      const c = circuiti.get(e.circuito) ?? { stazioni: 0, giri: 0 };
      c.stazioni++;
      c.giri = Math.max(c.giri, e.serie);
      circuiti.set(e.circuito, c);
    } else if (e.superserie) {
      // Ogni giro di superserie: esecuzioni di tutti gli esercizi + un recupero. Si conta al primo esercizio del gruppo.
      const giri = superserieViste.get(e.superserie);
      if (giri === undefined) {
        superserieViste.set(e.superserie, e.serie);
        tot += e.serie * (ESECUZIONE_SERIE_S + recuperi[e.ruolo]);
      } else {
        tot += e.serie * ESECUZIONE_SERIE_S;
      }
    } else {
      tot += e.serie * (ESECUZIONE_SERIE_S + recuperi[e.ruolo]);
    }
  }
  for (const c of circuiti.values()) tot += c.giri * (c.stazioni * ESECUZIONE_SERIE_S + (c.stazioni - 1) * tempiCircuito.transizione + tempiCircuito.recuperoGiro);
  return tot;
}

/**
 * Tempo che manca per finire una seduta (13/12): le stesse regole di `durataStimata` applicate alle sole serie da fare
 * (`serie` = serie rimaste; per le stazioni del circuito, giri rimasti). Il riscaldamento conta solo se non è ancora
 * stata fatta nessuna serie; si aggiunge il recupero in corso.
 */
export function tempoRimanente(
  esercizi: { ruolo: Ruolo; serie: number; superserie?: string; circuito?: string }[],
  recuperi: Record<Ruolo, number>,
  tempiCircuito: TempiCircuito = CIRCUITO.mantenimento,
  cominciata = false,
  recuperoInCorso = 0,
): number {
  const resto = esercizi.filter((e) => e.serie > 0);
  if (!resto.length) return 0;
  return durataStimata(resto, recuperi, tempiCircuito) - (cominciata ? RISCALDAMENTO_S : 0) + Math.max(0, recuperoInCorso);
}

export function minuti(secondi: number): number {
  return Math.round(secondi / 60);
}
