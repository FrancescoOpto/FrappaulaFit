import { describe, expect, it, vi } from 'vitest';

// Il salvataggio su IndexedDB non serve qui: si prova solo la logica dello stato.
vi.mock('../store/db', async (orig) => ({ ...(await orig<typeof import('../store/db')>()), salvaChiave: vi.fn(async () => {}), salvaMeta: vi.fn(async () => {}) }));

import { RECUPERI_DEFAULT } from '../data/tabelle';
import { STATO_VUOTO } from '../store/db';
import { cambiaObiettivo, stato } from '../store/stato';
import { testBreve } from './carichiTest';
import { eserciziDaTestare } from './generatore';
import { nuovoBloccoIpertrofia, nuovoBloccoPreservazione, pianoDaObiettivo, rigeneraPiano, testPerCambio } from './moduli';
import { proponiPiano } from './pianificatore';
import { chiaveCarico, modoTest, prescrizione, ripetizioniTest } from './prescrizione';
import type { Blocco, CaricoProfilo, Obiettivo, ObiettivoAttivo, ParametriGeneratore, Profilo } from '../tipi';

// Fine del Dimagrimento (30/11): si sceglie il nuovo obiettivo e il piano usa i carichi che ci sono già; si testano solo
// gli esercizi che non ne hanno. Prima "Avvia il blocco successivo" apriva un blocco di Massa con l'obiettivo vecchio.
const par: ParametriGeneratore = { N: 4, T: 60, priorita: [], esclusi: [], esperienza: 'intermedio', preset: 'uomo_base', bloccoBreve: false };
const imp = { arrotondamento: 0.5 as const, fattore_lavoro: 0.9, recuperi: RECUPERI_DEFAULT, suoni: true, vibrazione: true, notifiche: false, stripping: false };
const profilo: Pick<Profilo, 'sostituzioni' | 'esercizi_personalizzati' | 'impostazioni'> = { sostituzioni: {}, esercizi_personalizzati: [], impostazioni: imp };
const GIORNO = 86_400_000;
const giorniFa = (n: number) => new Date(Date.now() - n * GIORNO).toISOString();
const ob = (tipo: Obiettivo, settimane = 13): ObiettivoAttivo => ({ tipo, dal: giorniFa(0), settimane, mesi: 3, energia: tipo === 'massa' ? 'surplus' : tipo === 'definizione' ? 'deficit' : 'mantenimento', regolare: tipo === 'definizione' ? true : undefined });

/** Dimagrimento finito: test di 13 settimane fa (carichi "vecchi"), ultima seduta `ultima` giorni fa. */
function finito(ultima = 1): { b: Blocco; carichi: Record<string, CaricoProfilo> } {
  const b = nuovoBloccoPreservazione(par, { ...profilo, obiettivoAttivo: ob('definizione') }, 13, true, 1);
  const carichi: Record<string, CaricoProfilo> = {};
  for (const s of b.sedute) {
    s.stato = 'completata';
    s.data = giorniFa(ultima + Math.round(((52 - s.numero) / 52) * 91));
    if (s.fase === 'test') for (const e of s.esercizi) {
      const stima = modoTest(e) === 'stima';
      const t = { esercizio_id: e.esercizio_id, kg: 40, rip: stima ? 5 : ripetizioniTest(e), modo: modoTest(e) };
      b.test[chiaveCarico(e)] = { ...t, rm1: stima ? 90 : undefined };
      carichi[chiaveCarico(e)] = { ...t, chiave: e.rm_test ? chiaveCarico(e) : undefined, massimale: stima ? 90 : undefined, data: giorniFa(ultima + 91), origine: 'test' };
    }
  }
  b.stato = 'completato';
  return { b, carichi };
}
function conTest(b: Blocco): Blocco['test'] {
  const test = { ...b.test };
  for (const s of b.sedute.filter((x) => x.fase === 'test' && x.ciclo === 1)) for (const e of s.esercizi) {
    const stima = modoTest(e) === 'stima';
    test[chiaveCarico(e)] = { esercizio_id: e.esercizio_id, kg: 30, rip: stima ? 5 : ripetizioniTest(e), modo: modoTest(e), rm1: stima ? 80 : undefined };
  }
  return test;
}
/** Esercizi senza kg nel primo blocco di riferimento del piano (fino al test completo successivo). */
function senzaKg(b: Blocco, test: Blocco['test']): string[] {
  const prossimoTest = b.sedute.find((s) => s.ciclo > 1 && s.fase === 'test')?.ciclo ?? Infinity;
  const rif = b.sedute.find((s) => s.fase !== 'test')?.bloccoRif;
  const lavoro = b.sedute.filter((s) => s.fase !== 'test' && s.ciclo < prossimoTest && s.bloccoRif === rif);
  return [...new Set(lavoro.flatMap((s) => s.esercizi.filter((e) => !e.senza_carico && prescrizione(e, s, test, imp).kg === undefined).map(chiaveCarico)))];
}
const profiloPieno = (carichi: Record<string, CaricoProfilo>): Profilo => ({ id: 'p', nome: 'Prova', sesso: 'M', parametri: par, creato: '', obiettivo: 'definizione', obiettivoAttivo: { ...ob('definizione'), kcalTarget: 1900, kgTarget: 5 }, carichi, ...profilo }) as unknown as Profilo;

describe('Piano dal nuovo obiettivo con i carichi del Dimagrimento', () => {
  const { b, carichi } = finito();

  it('i carichi in uso non si ritestano anche se il test è di 13 settimane fa; dopo uno stop lungo vale la regola normale', () => {
    expect(testPerCambio(b, carichi)).toBe('breve');
    const fermo = finito(60);
    expect(testPerCambio(fermo.b, fermo.carichi)).toBe('auto');
    expect(testPerCambio({ ...b, modulo: 'ipertrofia' }, carichi)).toBe('auto');
  });

  for (const tipo of ['massa', 'mantenimento'] as const) for (const settimane of [13, 26, 52]) {
    it(`${tipo}, ${settimane} settimane: test breve dei soli mancanti, poi tutto ha un carico; primo ciclo ponte; durata giusta`, () => {
      const n = pianoDaObiettivo(par, { ...profilo, carichi }, ob(tipo, settimane), 2, true, 'breve');
      const breve = n.sedute.filter((s) => s.testBreve);
      expect(breve.length).toBeGreaterThan(0);
      expect(breve.every((s) => s.ciclo === 1 && s.esercizi.length <= 10)).toBe(true);
      const es = breve.flatMap((s) => s.esercizi);
      expect(es.filter((e) => carichi[chiaveCarico(e)])).toEqual([]);
      expect(es.some((e) => modoTest(e) === 'stima')).toBe(false);
      expect(n.test.squat.rm1).toBe(90);
      expect(senzaKg(n, conTest(n))).toEqual([]);
      expect(n.sedute.find((s) => s.fase !== 'test')!.cicloTipo).toBe('ponte');
      expect(new Set(n.sedute.map((s) => s.ciclo)).size).toBe(settimane);
      expect(n.sedute.map((s) => s.numero)).toEqual(n.sedute.map((_, i) => i + 1));
      expect(new Set(n.sedute.map((s) => s.id)).size).toBe(n.sedute.length);
      expect(n.stato).toBe('test');
      // Cambiare le impostazioni dopo non rimette il test completo né sposta i cicli.
      expect(rigeneraPiano(n, par, { ...profilo, carichi }).sedute).toEqual(n.sedute);
      expect(eserciziDaTestare(n).length).toBeGreaterThan(25);
    });
  }

  it('senza esercizi mancanti non c\'è nessun test e il piano è quello senza test', () => {
    const base = nuovoBloccoIpertrofia(par, profilo, 'massa', true, 1, false, 13);
    const tutti = Object.fromEntries(Object.entries(conTest(base)).map(([k, t]) => [k, { esercizio_id: k, kg: t.kg, rip: t.rip, modo: t.modo, massimale: t.rm1, data: giorniFa(1), origine: 'test' as const }]));
    const n = pianoDaObiettivo(par, { ...profilo, carichi: tutti }, ob('massa'), 2, true, 'breve');
    expect(n.sedute.some((s) => s.fase === 'test')).toBe(false);
    expect(n.sedute.length).toBe(52);
  });

  it('test completo a richiesta, per tutti gli obiettivi', () => {
    for (const tipo of ['massa', 'mantenimento', 'definizione'] as const) {
      const n = pianoDaObiettivo(par, { ...profilo, carichi }, ob(tipo), 2, true, 'completo');
      expect(n.sedute.filter((s) => s.ciclo === 1 && s.fase === 'test' && !s.testBreve).length).toBe(4);
      expect(n.test).toEqual({});
    }
  });

  it('un altro Dimagrimento: nessun test, stessi carichi, 13 cicli', () => {
    const n = pianoDaObiettivo(par, { ...profilo, carichi }, ob('definizione'), 2, true, 'breve');
    expect(n.modulo).toBe('preservazione');
    expect(n.sedute.some((s) => s.fase === 'test')).toBe(false);
    expect(n.sedute.length).toBe(52);
    expect(n.test['leg_curl@14'].kg).toBe(40);
  });

  it('l\'anteprima coincide con il piano creato', () => {
    for (const tipo of ['massa', 'mantenimento', 'definizione'] as const) {
      const n = pianoDaObiettivo(par, { ...profilo, carichi }, ob(tipo), 2, true, 'breve');
      const testBreve = n.sedute.filter((s) => s.testBreve).reduce((a, s) => a + s.esercizi.length, 0);
      const [p] = proponiPiano({ obiettivo: tipo, settimane: 13, N: 4, carichiRecenti: true, testBreve });
      expect(p.tappe?.map((t) => [t.modulo, t.cicli])).toEqual(n.tappe?.map((t) => [t.modulo, t.cicli]));
      if (testBreve) expect(p.perche).toContain(`test breve (${testBreve} esercizi senza carico)`);
    }
  });
});

describe('Sedute del test breve', () => {
  const uno = finito().b.sedute[0];
  const n = (k: number) => testBreve(Array.from({ length: k }, () => uno.esercizi[0]), uno).map((s) => s.esercizi.length);
  it('fino a 10 esercizi una seduta, poi parti uguali', () => {
    expect([n(0), n(1), n(10), n(11), n(20), n(21)]).toEqual([[], [1], [10], [6, 5], [10, 10], [7, 7, 7]]);
  });
});

describe('Dallo stato dell\'app', () => {
  for (const tipo of ['massa', 'mantenimento', 'definizione'] as const) {
    it(`fine Dimagrimento → ${tipo}: obiettivo, energia e piano coerenti; il blocco finito va nello storico intatto`, async () => {
      const { b, carichi } = finito();
      stato.value = { ...STATO_VUOTO, profilo: profiloPieno(carichi), blocco: b, registro: {} };
      await cambiaObiettivo(ob(tipo), 'subito');
      const { blocco, profilo: p, blocchiPassati } = stato.value;
      expect(p!.obiettivoAttivo!.tipo).toBe(tipo);
      expect(p!.obiettivo).toBe(tipo);
      expect(p!.obiettivoAttivo!.energia).toBe(ob(tipo).energia);
      expect(blocco!.modulo).toBe(tipo === 'definizione' ? 'preservazione' : tipo === 'massa' ? 'ipertrofia' : 'mantenimento');
      expect(blocco!.numero).toBe(2);
      expect(blocchiPassati).toEqual([b]);
      expect(p!.carichi).toEqual(carichi);
      const ponte = blocco!.sedute.find((s) => s.fase !== 'test')!.cicloTipo === 'ponte';
      expect(ponte).toBe(tipo !== 'definizione');
    });
  }

  it('chiusura anticipata: le sedute fatte restano nello storico, quelle future no', async () => {
    const { b, carichi } = finito();
    for (const s of b.sedute) if (s.ciclo > 6) { s.stato = 'futura'; s.data = undefined; }
    b.stato = 'in_corso';
    stato.value = { ...STATO_VUOTO, profilo: profiloPieno(carichi), blocco: b, registro: {} };
    await cambiaObiettivo(ob('massa'), 'subito', 'breve');
    expect(stato.value.blocchiPassati[0].sedute.length).toBe(24);
    expect(stato.value.blocchiPassati[0].sedute.every((s) => s.stato === 'completata')).toBe(true);
    expect(stato.value.blocco!.modulo).toBe('ipertrofia');
  });

  it('dalla Massa il cambio di obiettivo resta quello di prima (nessun test breve)', async () => {
    const m = nuovoBloccoIpertrofia(par, profilo, 'massa', true, 1, false, 13);
    const carichi = Object.fromEntries(Object.entries(conTest(m)).slice(0, 10).map(([k, t]) => [k, { esercizio_id: k, kg: t.kg, rip: t.rip, modo: t.modo, massimale: t.rm1, data: giorniFa(1), origine: 'test' as const }]));
    for (const s of m.sedute) s.stato = 'completata';
    stato.value = { ...STATO_VUOTO, profilo: profiloPieno(carichi), blocco: { ...m, stato: 'completato' }, registro: {} };
    await cambiaObiettivo(ob('mantenimento'), 'subito');
    expect(stato.value.blocco!.sedute.some((s) => s.testBreve)).toBe(false);
  });
});
