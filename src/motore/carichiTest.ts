import type { Blocco, EsercizioSeduta, Seduta } from '../tipi';
import { chiaveCarico, modoTest, ripetizioniTest } from './prescrizione';

// Test del Dimagrimento (SPEC_PIANIFICATORE §4.3, 30/11): un carico per ogni RM dello stesso esercizio, solo gli
// esercizi usati dal piano, test breve dei soli esercizi senza carico. Funzioni pure, test in carichiTest.test.ts.

/** Posizione di un esercizio: giorno, slot e id (per riconoscerlo in tutte le sedute dello stesso giorno). */
const posizione = (giorno: number, e: Pick<EsercizioSeduta, 'slot' | 'esercizio_id'>) => `${giorno}|${e.slot}|${e.esercizio_id}`;

/**
 * Esercizi testati più volte con RM diversi (es. leg curl 12RM nel Test 2 e 14RM nel Test 4): il primo tiene la chiave
 * semplice, gli altri ricevono il loro RM. Ritorna posizione → RM.
 */
export function doppiRM(sedute: Seduta[]): Map<string, number> {
  const primi = new Map<string, number>();
  const doppi = new Map<string, number>();
  for (const s of sedute) {
    if (s.fase !== 'test' || s.testBreve) continue;
    for (const e of s.esercizi) {
      if (modoTest(e) === 'stima') continue;
      const n = ripetizioniTest(e);
      const primo = primi.get(e.esercizio_id);
      if (primo === undefined) primi.set(e.esercizio_id, n);
      else if (primo !== n) doppi.set(posizione(s.giorno, e), n);
    }
  }
  return doppi;
}

/** Segna `rm_test` sugli esercizi doppi in tutte le sedute. */
export function segnaDoppiRM(sedute: Seduta[], doppi: Map<string, number>): Seduta[] {
  if (!doppi.size) return sedute;
  return sedute.map((s) => ({ ...s, esercizi: s.esercizi.map((e) => (doppi.has(posizione(s.giorno, e)) ? { ...e, rm_test: doppi.get(posizione(s.giorno, e)) } : e)) }));
}

/**
 * Sedute di test ridotte agli esercizi che le sedute di lavoro usano davvero. Una variante (`eredita_da`) che ha già
 * un test suo non richiede quello dell'esercizio da cui eredita. Un esercizio usato e non previsto nel test
 * (es. gli affondi, solo nello scarico) si aggiunge al test del suo giorno.
 */
export function testDegliUsati(test: Seduta[], lavoro: Seduta[]): Seduta[] {
  const usati = lavoro.flatMap((s) => s.esercizi.filter((e) => !e.senza_carico).map((e) => ({ e, giorno: s.giorno })));
  const diretti = new Set(usati.filter(({ e }) => !e.eredita_da).map(({ e }) => chiaveCarico(e)));
  const inTest = new Set(test.flatMap((s) => s.esercizi.map(chiaveCarico)));
  const servono = new Set(diretti);
  for (const { e } of usati) {
    if (!e.eredita_da || diretti.has(e.esercizio_id)) continue;
    servono.add(inTest.has(chiaveCarico(e)) || !inTest.has(e.eredita_da) ? chiaveCarico(e) : e.eredita_da);
  }
  const out = test.map((s) => ({ ...s, esercizi: s.esercizi.filter((e) => servono.has(chiaveCarico(e))) }));
  const coperti = new Set(out.flatMap((s) => s.esercizi.map(chiaveCarico)));
  for (const { e, giorno } of usati) {
    const chiave = chiaveCarico(e);
    if (coperti.has(chiave) || !servono.has(chiave)) continue;
    const s = out.find((x) => x.giorno === giorno);
    if (!s) continue;
    coperti.add(chiave);
    const dopo = s.esercizi.map((x) => x.gruppo).lastIndexOf(e.gruppo);
    const { percentuale: _p, eredita_da: _e, ...base } = e;
    s.esercizi.splice(dopo < 0 ? s.esercizi.length : dopo + 1, 0, base);
  }
  return out;
}

export const MAX_TEST_BREVE = 10;

/** Sedute del test breve: i soli esercizi senza carico, al massimo 10 per seduta, divisi in parti uguali. */
export function testBreve(mancanti: EsercizioSeduta[], modello: Seduta): Seduta[] {
  const out: Seduta[] = [];
  const perSeduta = Math.ceil(mancanti.length / Math.max(1, Math.ceil(mancanti.length / MAX_TEST_BREVE)));
  for (let i = 0; i < mancanti.length; i += perSeduta) {
    const esercizi = mancanti.slice(i, i + perSeduta).map((e, k) => ({ ...e, slot: k }));
    out.push({ ...modello, giorno: out.length + 1, nome: mancanti.length > MAX_TEST_BREVE ? `Test breve ${out.length + 1}` : 'Test breve', etichetta: 'Solo gli esercizi senza carico', esercizi, testBreve: true });
  }
  return out;
}

/**
 * Blocchi di Dimagrimento già salvati prima del 30/11: si separano i carichi degli esercizi doppi senza cambiare nessun
 * kg. Idempotente. Il secondo RM parte dal test e dal carico scelto che c'erano già, poi vive per conto suo.
 */
export function separaDoppiSalvati(b: Blocco): Blocco {
  if (b.modulo !== 'preservazione') return b;
  const doppi = doppiRM(b.sedute);
  const nuovi = [...doppi].filter(([pos]) => b.sedute.some((s) => s.esercizi.some((e) => !e.rm_test && posizione(s.giorno, e) === pos)));
  if (!nuovi.length) return b;
  const test = { ...b.test };
  const carichiCorrenti = { ...(b.carichiCorrenti ?? {}) };
  for (const [pos, rm_test] of nuovi) {
    const id = pos.split('|')[2];
    const chiave = chiaveCarico({ esercizio_id: id, rm_test });
    if (test[id]?.rip === rm_test && !test[chiave]) test[chiave] = { ...test[id] };
    if (carichiCorrenti[id] && !carichiCorrenti[chiave]) carichiCorrenti[chiave] = { ...carichiCorrenti[id] };
  }
  return { ...b, sedute: segnaDoppiRM(b.sedute, doppi), test, carichiCorrenti };
}
