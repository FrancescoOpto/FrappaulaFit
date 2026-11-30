import { describe, expect, it } from 'vitest';
import { RECUPERI_DEFAULT } from '../data/tabelle';
import { separaDoppiSalvati } from './carichiTest';
import { eserciziDaTestare } from './generatore';
import { avvioDimagrimento, nuovoBloccoPreservazione } from './moduli';
import { proponiPiano } from './pianificatore';
import { percentualeLeggera } from './preservazione';
import { chiaveCarico, modoTest, prescrizione, ripetizioniTest } from './prescrizione';
import type { Blocco, CaricoProfilo, EsercizioSeduta, ParametriGeneratore, Profilo, RisultatoTest } from '../tipi';

// Correzioni del 30/11 al test del Dimagrimento (SPEC_PIANIFICATORE §4.3).
const par: ParametriGeneratore = { N: 4, T: 60, priorita: [], esclusi: [], esperienza: 'intermedio', preset: 'uomo_base', bloccoBreve: false };
const imp = { arrotondamento: 0.5 as const, fattore_lavoro: 0.9, recuperi: RECUPERI_DEFAULT, suoni: true, vibrazione: true, notifiche: false, stripping: false };
const profilo: Pick<Profilo, 'sostituzioni' | 'esercizi_personalizzati' | 'impostazioni'> = { sostituzioni: {}, esercizi_personalizzati: [], impostazioni: imp };
const ob = (regolare: boolean) => ({ tipo: 'definizione' as const, dal: '2026-11-30', settimane: 13, energia: 'deficit' as const, regolare });
const inTest = (b: Blocco) => b.sedute.filter((s) => s.fase === 'test').flatMap((s) => s.esercizi);

/** Un test fittizio per ogni esercizio delle sedute di test. */
function testa(b: Blocco): Record<string, RisultatoTest> {
  const out: Record<string, RisultatoTest> = {};
  for (const e of inTest(b)) {
    const stima = modoTest(e) === 'stima';
    out[chiaveCarico(e)] = { esercizio_id: e.esercizio_id, kg: 50, rip: stima ? 5 : ripetizioniTest(e), modo: modoTest(e), rm1: stima ? 100 : undefined };
  }
  return out;
}
const senzaKg = (b: Blocco, test: Record<string, RisultatoTest>) =>
  [...new Set(b.sedute.filter((s) => s.fase !== 'test').flatMap((s) => s.esercizi.filter((e) => !e.senza_carico && prescrizione(e, s, test, imp).kg === undefined).map(chiaveCarico)))];
/** Profilo carichi come dopo un blocco di Massa: tutti gli esercizi testati nel blocco dato. */
function carichiDa(b: Blocco): Record<string, CaricoProfilo> {
  return Object.fromEntries(Object.entries(testa(b)).map(([k, t]) => [k, { esercizio_id: t.esercizio_id, chiave: k !== t.esercizio_id ? k : undefined, kg: t.kg, rip: t.rip, modo: t.modo, massimale: t.rm1, data: '2026-11-01', origine: 'test' as const }]));
}

describe('Leg curl: un carico per ogni RM', () => {
  const b = nuovoBloccoPreservazione(par, profilo, 13, true, 1);
  const di = (giorno: number, ciclo: number): EsercizioSeduta => b.sedute.find((s) => s.giorno === giorno && s.ciclo === ciclo)!.esercizi.find((e) => e.esercizio_id === 'leg_curl')!;

  it('il secondo leg curl (Test 4, 14RM) ha la sua chiave in test e in tutte le sedute, scarico compreso', () => {
    expect([ripetizioniTest(di(2, 1)), chiaveCarico(di(2, 1))]).toEqual([12, 'leg_curl']);
    expect([ripetizioniTest(di(4, 1)), chiaveCarico(di(4, 1))]).toEqual([14, 'leg_curl@14']);
    for (const s of b.sedute) for (const e of s.esercizi.filter((x) => x.esercizio_id === 'leg_curl')) expect(chiaveCarico(e)).toBe(s.giorno === 4 ? 'leg_curl@14' : 'leg_curl');
  });

  it('ogni seduta usa il suo carico; finché il 14RM manca vale quello del 12RM', () => {
    const s4 = b.sedute.find((s) => s.giorno === 4 && s.ciclo === 2)!;
    const s2 = b.sedute.find((s) => s.giorno === 2 && s.ciclo === 2)!;
    const t12: RisultatoTest = { esercizio_id: 'leg_curl', kg: 50, rip: 12, modo: 'serie_unica' };
    const t14: RisultatoTest = { esercizio_id: 'leg_curl', kg: 45, rip: 14, modo: 'serie_unica' };
    expect(prescrizione(di(4, 2), s4, { leg_curl: t12 }, imp).kg).toBe(50);
    expect(prescrizione(di(4, 2), s4, { leg_curl: t12, 'leg_curl@14': t14 }, imp).kg).toBe(45);
    expect(prescrizione(di(2, 2), s2, { leg_curl: t12, 'leg_curl@14': t14 }, imp).kg).toBe(50);
  });

  it('l\'elenco dei test in Impostazioni mostra i due leg curl separati', () => {
    expect(eserciziDaTestare(b).filter((e) => e.esercizio_id === 'leg_curl').map(chiaveCarico)).toEqual(['leg_curl', 'leg_curl@14']);
  });
});

describe('Test completo: solo gli esercizi usati, nessuno senza carico', () => {
  for (const T of [45, 60, 90]) for (const rientro of [false, true]) {
    it(`T=${T}, ${rientro ? 'con' : 'senza'} rientro`, () => {
      const b = nuovoBloccoPreservazione({ ...par, T }, profilo, 13, true, 1, false, rientro);
      expect(senzaKg(b, testa(b))).toEqual([]);
      const usati = new Set(b.sedute.filter((s) => s.fase !== 'test').flatMap((s) => s.esercizi.flatMap((e) => [chiaveCarico(e), e.eredita_da ?? ''])));
      expect(inTest(b).map(chiaveCarico).filter((k) => !usati.has(k))).toEqual([]);
      for (const s of b.sedute) expect(new Set(s.esercizi.map((e) => e.slot)).size).toBe(s.esercizi.length);
    });
  }

  it('Blocco 3: via push down barra e panca 30°, dentro gli affondi a 10RM', () => {
    const t = inTest(nuovoBloccoPreservazione(par, profilo, 13, true, 1));
    expect(t.some((e) => e.esercizio_id === 'push_down_barra' || e.esercizio_id === 'panca_30_multipower')).toBe(false);
    expect(t.filter((e) => e.esercizio_id === 'affondi_multipower').map(ripetizioniTest)).toEqual([10]);
  });

  it('anche con "preferisci le macchine" e la resistenza nessun esercizio resta senza carico', () => {
    const b = nuovoBloccoPreservazione(par, { ...profilo, obiettivoAttivo: { ...ob(true), preferisciMacchine: true, resistenza: true } }, 13, true, 1);
    expect(senzaKg(b, testa(b))).toEqual([]);
  });
});

describe('Cambio obiettivo: test breve dei soli esercizi senza carico', () => {
  const carichi = carichiDa(nuovoBloccoPreservazione(par, profilo, 13, true, 1, false, true)); // esercizi del Blocco 1
  const b = avvioDimagrimento(par, { ...profilo, carichi }, ob(true), 2, true);
  const breve = b.sedute.filter((s) => s.testBreve);

  it('dal Blocco 1: testa solo i mancanti (mai i fondamentali), poi tutto ha un carico; primo ciclo ponte; 13 cicli', () => {
    expect(breve.length).toBeGreaterThan(0);
    expect(breve.every((s) => s.esercizi.length <= 10)).toBe(true);
    expect(inTest(b).filter((e) => carichi[chiaveCarico(e)])).toEqual([]);
    expect(inTest(b).some((e) => modoTest(e) === 'stima')).toBe(false);
    expect(senzaKg(b, { ...b.test, ...testa(b) })).toEqual([]);
    expect(b.stato).toBe('test');
    expect(b.test.panca_piana.rm1).toBe(100);
    expect(b.sedute.find((s) => s.fase !== 'test')!.cicloTipo).toBe('ponte');
    expect(new Set(b.sedute.map((s) => s.ciclo)).size).toBe(13);
    expect(b.sedute.map((s) => s.numero)).toEqual(b.sedute.map((_, i) => i + 1));
    // In Impostazioni si vedono tutti i carichi, non solo quelli del test breve.
    expect(eserciziDaTestare(b).length).toBeGreaterThan(30);
  });

  it('con tutti i carichi: nessun test e 13 cicli di lavoro; senza nessun carico: test completo', () => {
    const tutti = carichiDa(nuovoBloccoPreservazione(par, profilo, 13, true, 1));
    const pieno = avvioDimagrimento(par, { ...profilo, carichi: tutti }, ob(true), 2, true);
    expect(pieno.sedute.some((s) => s.fase === 'test')).toBe(false);
    expect(pieno.sedute.length).toBe(52);
    expect(senzaKg(pieno, pieno.test)).toEqual([]);
    const vuoto = avvioDimagrimento(par, { ...profilo, carichi: {} }, ob(true), 2, true);
    expect(vuoto.sedute.filter((s) => s.fase === 'test').length).toBe(4);
    expect(vuoto.sedute.some((s) => s.testBreve)).toBe(false);
  });

  it('un fondamentale con un carico ma senza massimale si ritesta', () => {
    const senza = { ...carichi, squat: { ...carichi.squat, massimale: undefined } };
    const x = avvioDimagrimento(par, { ...profilo, carichi: senza }, ob(false), 2, true);
    expect(inTest(x).map((e) => e.esercizio_id)).toEqual(['squat']);
    expect(x.test.squat).toBeUndefined();
  });

  it('anteprima: annuncia il test breve e resta a 13 settimane', () => {
    const [p] = proponiPiano({ obiettivo: 'definizione', settimane: 13, N: 4, carichiRecenti: true, testBreve: 14 });
    expect(p.perche).toContain('test breve (14 esercizi senza carico)');
    expect(p.tappe?.map((t) => [t.modulo, t.cicli])).toEqual([['test', 1], ['preservazione', 12]]);
  });
});

describe('Rientro: la seduta leggera resta leggera', () => {
  it('panca e squat pesanti una volta a settimana; la seconda è 3×8 al 65 %', () => {
    expect(percentualeLeggera(0.9)).toBe(0.65);
    const b = nuovoBloccoPreservazione(par, profilo, 13, true, 1, false, true);
    const lavoro = b.sedute.filter((s) => s.modulo === 'preservazione');
    for (const ciclo of new Set(lavoro.map((s) => s.ciclo))) {
      const es = lavoro.filter((s) => s.ciclo === ciclo).flatMap((s) => s.esercizi);
      for (const id of ['panca_piana', 'squat']) {
        const f = es.filter((e) => e.esercizio_id === id);
        expect(f.filter((e) => (e.percentuale ?? 0) >= 0.77).length).toBe(1);
        expect(f.filter((e) => e.ruolo === 'L').map((e) => [e.serie, e.rip, e.percentuale])).toEqual([[3, 8, 0.65]]);
      }
    }
  });
});

describe('Blocchi di Dimagrimento già salvati', () => {
  const nuovo = nuovoBloccoPreservazione(par, profilo, 13, true, 1);
  // Com'erano prima del 30/11: nessun rm_test.
  const vecchio: Blocco = { ...nuovo, sedute: nuovo.sedute.map((s) => ({ ...s, esercizi: s.esercizi.map(({ rm_test: _r, ...e }) => e) })) };
  const kg = (x: Blocco) => x.sedute.filter((s) => s.fase !== 'test').flatMap((s) => s.esercizi.map((e) => prescrizione(e, s, x.test, imp, 0, [], x.carichiCorrenti?.[chiaveCarico(e)]).kg));

  it('il leg curl si separa senza cambiare nessun kg, qualunque test ci fosse; ripeterlo non cambia niente', () => {
    for (const rip of [12, 14]) for (const cc of [undefined, { leg_curl: { kg: 42, aggiornato: '' } }]) {
      const b: Blocco = { ...vecchio, test: { ...testa(vecchio), leg_curl: { esercizio_id: 'leg_curl', kg: 50, rip, modo: 'serie_unica' } }, carichiCorrenti: cc };
      const m = separaDoppiSalvati(b);
      expect(m.sedute.flatMap((s) => s.esercizi).some((e) => e.rm_test === 14)).toBe(true);
      expect(kg(m)).toEqual(kg(b));
      expect(separaDoppiSalvati(m)).toBe(m);
    }
  });

  it('i blocchi di Massa e Mantenimento non si toccano', () => {
    const massa: Blocco = { ...vecchio, modulo: 'ipertrofia' };
    expect(separaDoppiSalvati(massa)).toBe(massa);
  });
});
