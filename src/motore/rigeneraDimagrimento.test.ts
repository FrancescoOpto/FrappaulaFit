import { describe, expect, it, vi } from 'vitest';

// Il salvataggio su IndexedDB non serve qui: si prova solo la logica dello stato.
vi.mock('../store/db', async (orig) => ({ ...(await orig<typeof import('../store/db')>()), salvaChiave: vi.fn(async () => {}), salvaMeta: vi.fn(async () => {}) }));

import { RECUPERI_DEFAULT } from '../data/tabelle';
import { STATO_VUOTO } from '../store/db';
import { cambiaParametri, promuoviFondamentale, stato } from '../store/stato';
import { nuovoBlocco } from './generatore';
import { avvioDimagrimento, nuovoBloccoPreservazione, pianoRovinato, rigeneraPiano, rigeneraPreservazione } from './moduli';
import { chiaveCarico, modoTest, prescrizione, ripetizioniTest } from './prescrizione';
import type { Blocco, CaricoProfilo, ParametriGeneratore, Profilo } from '../tipi';

// Cambio di tempo, priorità, esclusioni, sedute o esercizio guida durante il Dimagrimento (30/11): il piano resta un
// piano di Dimagrimento, con la stessa sequenza di cicli. Prima diventava un blocco di Massa di 68 sedute.
const par: ParametriGeneratore = { N: 4, T: 60, priorita: [], esclusi: [], esperienza: 'intermedio', preset: 'uomo_base', bloccoBreve: false };
const imp = { arrotondamento: 0.5 as const, fattore_lavoro: 0.9, recuperi: RECUPERI_DEFAULT, suoni: true, vibrazione: true, notifiche: false, stripping: false };
const profilo: Pick<Profilo, 'sostituzioni' | 'esercizi_personalizzati' | 'impostazioni'> & { fondamentali_promossi?: string[] } = { sostituzioni: {}, esercizi_personalizzati: [], impostazioni: imp };

function testaTutto(b: Blocco, promossi: string[] = []): void {
  for (const s of b.sedute.filter((x) => x.fase === 'test')) for (const e of s.esercizi) {
    const stima = modoTest(e, promossi) === 'stima';
    b.test[chiaveCarico(e)] = { esercizio_id: e.esercizio_id, kg: 40, rip: stima ? 5 : ripetizioniTest(e), modo: modoTest(e, promossi), rm1: stima ? 90 : undefined };
  }
}
/** Blocco con i primi `fatti` cicli completati (il test è il ciclo 1). */
function blocco(fatti: number, rientro = false, p = par): Blocco {
  const b = nuovoBloccoPreservazione(p, profilo, 13, true, 1, false, rientro);
  if (fatti > 0) testaTutto(b);
  for (const s of b.sedute) if (s.ciclo <= fatti) s.stato = 'completata';
  if (fatti > 0) b.stato = 'in_corso';
  return b;
}
const tipi = (b: Blocco) => [...new Set(b.sedute.filter((s) => s.fase !== 'test').map((s) => s.ciclo))].map((c) => {
  const s = b.sedute.find((x) => x.ciclo === c)!;
  return s.modulo === 'rientro' ? `R${s.rigaTabella}` : s.cicloTipo;
});
const senzaKg = (b: Blocco, promossi: string[] = []) =>
  [...new Set(b.sedute.filter((s) => s.fase !== 'test' && s.stato === 'futura').flatMap((s) => s.esercizi.filter((e) => !e.senza_carico && prescrizione(e, s, b.test, imp, 0, promossi, b.carichiCorrenti?.[chiaveCarico(e)]).kg === undefined).map(chiaveCarico)))];

describe('Rigenerazione del piano in Dimagrimento', () => {
  const cambi: [string, ParametriGeneratore][] = [
    ['45 minuti', { ...par, T: 45 }],
    ['90 minuti', { ...par, T: 90 }],
    ['priorità petto e dorso', { ...par, priorita: ['petto', 'dorso'] }],
    ['esclusioni', { ...par, esclusi: ['leg_curl', 'panca_multipower', 't_bar'] }],
    ['intensità alta', { ...par, intensita: 'alta' }],
    ['3 sedute', { ...par, N: 3 }],
    ['5 sedute', { ...par, N: 5 }],
  ];
  for (const rientro of [false, true]) for (const fatti of [0, 1, 3, 6, 12]) for (const [nome, nuovi] of cambi) {
    it(`${nome}, ${fatti} cicli fatti${rientro ? ', con rientro' : ''}: stessa sequenza, sedute fatte intatte, nessun esercizio senza carico`, () => {
      const b = blocco(fatti, rientro);
      const r = rigeneraPiano(b, nuovi, profilo);
      expect(r.modulo).toBe('preservazione');
      expect(tipi(r)).toEqual(tipi(b));
      expect(r.sedute.slice(0, fatti * 4)).toEqual(b.sedute.slice(0, fatti * 4));
      expect(r.sedute.some((s) => s.fase === 'fase3' || (s.fase !== 'test' && !s.modulo))).toBe(false);
      expect(r.sedute.filter((s) => s.stato === 'futura' && s.fase !== 'test').length).toBe((13 - Math.max(1, fatti)) * nuovi.N);
      expect(r.sedute.map((s) => s.numero)).toEqual(r.sedute.map((_, i) => i + 1));
      expect(new Set(r.sedute.map((s) => s.id)).size).toBe(r.sedute.length);
      // Nessuna tecnica tolta dal Dimagrimento rientra con la rigenerazione.
      for (const s of r.sedute.filter((x) => x.modulo === 'preservazione')) expect(s.esercizi.some((e) => e.rest_pause || e.seconda_riga)).toBe(false);
      // I carichi già misurati non si toccano e, fatto l'eventuale test breve, nessun esercizio è senza carico.
      for (const [k, t] of Object.entries(b.test)) expect(r.test[k]).toEqual(t);
      const c: Blocco = { ...r, test: { ...r.test } };
      for (const s of c.sedute.filter((x) => x.fase === 'test' && x.stato === 'futura')) for (const e of s.esercizi) if (s.testBreve) expect(b.test[chiaveCarico(e)]).toBeUndefined();
      testaTutto({ ...c, sedute: c.sedute.filter((s) => s.stato === 'futura') } as Blocco);
      expect(senzaKg(c)).toEqual([]);
      expect(r.stato).toBe(r.sedute.find((s) => s.stato !== 'completata')?.fase === 'test' ? 'test' : 'in_corso');
    });
  }

  it('con gli stessi parametri le sedute restano identiche, a qualunque punto del piano', () => {
    for (const rientro of [false, true]) for (const fatti of [0, 1, 2, 5, 9, 12]) {
      const b = blocco(fatti, rientro);
      expect(rigeneraPreservazione(b, par, profilo).sedute).toEqual(b.sedute);
    }
  });

  it('il ciclo ponte e il test breve iniziale restano', () => {
    const carichi: Record<string, CaricoProfilo> = Object.fromEntries(Object.entries(blocco(1, true).test).map(([k, t]) => [k, { esercizio_id: t.esercizio_id, kg: t.kg, rip: t.rip, modo: t.modo, massimale: t.rm1, data: '2026-11-01', origine: 'test' as const }]));
    const p = { ...profilo, carichi };
    const b = avvioDimagrimento(par, p, { tipo: 'definizione', dal: '', settimane: 13, energia: 'deficit', regolare: true }, 2, true);
    expect(b.sedute[0].testBreve).toBe(true);
    expect(rigeneraPreservazione(b, par, p).sedute).toEqual(b.sedute);
    expect(rigeneraPreservazione(b, par, p).sedute.find((s) => s.fase !== 'test')!.cicloTipo).toBe('ponte');
  });

  it('un carico già nel profilo evita il test breve', () => {
    const b = blocco(3);
    const nuovi = { ...par, esclusi: ['t_bar'] };
    const r = rigeneraPiano(b, nuovi, profilo);
    const breve = r.sedute.filter((s) => s.testBreve).flatMap((s) => s.esercizi);
    expect(breve.length).toBeGreaterThan(0);
    const carichi = Object.fromEntries(breve.map((e) => [e.esercizio_id, { esercizio_id: e.esercizio_id, kg: 33, rip: 10, modo: modoTest(e), massimale: modoTest(e) === 'stima' ? 60 : undefined, data: '', origine: 'test' as const }]));
    const r2 = rigeneraPiano(b, nuovi, { ...profilo, carichi });
    expect(r2.sedute.some((s) => s.testBreve)).toBe(false);
    expect(senzaKg(r2)).toEqual([]);
  });

  it('due cambi di fila: il test breve non fatto si ricalcola, quello fatto resta e la sequenza non si accorcia', () => {
    const b = blocco(3);
    const r1 = rigeneraPiano(b, { ...par, esclusi: ['t_bar'] }, profilo);
    expect(rigeneraPiano(r1, par, profilo).sedute).toEqual(b.sedute);
    testaTutto(r1);
    for (const s of r1.sedute) if (s.testBreve || s.ciclo <= 5) s.stato = 'completata';
    const r2 = rigeneraPiano(r1, { ...par, esclusi: ['t_bar'], T: 45 }, profilo);
    expect(tipi(r2)).toEqual(tipi(b));
    expect(senzaKg(r2)).toEqual([]);
  });

  it('a metà della settimana di test: le sedute di test restano e non si testa due volte lo stesso esercizio', () => {
    const b = blocco(0);
    b.sedute[0].stato = 'completata';
    const r = rigeneraPiano(b, { ...par, T: 45 }, profilo);
    expect(r.sedute.slice(0, 4)).toEqual(b.sedute.slice(0, 4));
    const brevi = r.sedute.filter((s) => s.testBreve).flatMap((s) => s.esercizi.map(chiaveCarico));
    const normali = new Set(b.sedute.slice(1, 4).flatMap((s) => s.esercizi.map(chiaveCarico)));
    expect(brevi.filter((k) => normali.has(k))).toEqual([]);
    expect(tipi(r)).toEqual(tipi(b));
  });

  it('un piano già rovinato (rigenerato come Massa) si riconosce e si ripristina con la sua sequenza', () => {
    for (const fatti of [1, 3, 6]) {
      const b = blocco(fatti);
      expect(pianoRovinato(b)).toBe(false);
      // Com'era prima: dal confine di ciclo le sedute di un blocco di Massa, senza modulo.
      const massa = nuovoBlocco({ ...par, T: 75 }, profilo, 1).sedute.filter((x) => x.ciclo > fatti).map((x) => ({ ...x, id: `${b.id}-${x.numero}` }));
      const rotto: Blocco = { ...b, sedute: [...b.sedute.filter((x) => x.ciclo <= fatti), ...massa] };
      expect(pianoRovinato(rotto)).toBe(true);
      const r = rigeneraPiano(rotto, par, profilo);
      expect(pianoRovinato(r)).toBe(false);
      expect(r.sedute).toEqual(b.sedute);
    }
  });
});

describe('Dallo stato dell\'app', () => {
  const p = { id: 'p', nome: 'Prova', sesso: 'M', parametri: par, creato: '', carichi: {}, ...profilo } as unknown as Profilo;

  it('cambiaParametri in Dimagrimento tiene il piano', async () => {
    const b = blocco(2);
    stato.value = { ...STATO_VUOTO, profilo: p, blocco: b, registro: {} };
    await cambiaParametri({ ...par, T: 45 });
    expect(stato.value.blocco!.modulo).toBe('preservazione');
    expect(tipi(stato.value.blocco!)).toEqual(tipi(b));
    expect(stato.value.profilo!.parametri.T).toBe(45);
  });

  it('promuovere la guida: test breve con la stima, il carico di oggi resta; tornando indietro il piano è quello di prima', async () => {
    const b = blocco(3);
    stato.value = { ...STATO_VUOTO, profilo: p, blocco: b, registro: {} };
    await promuoviFondamentale('spinte_manubri_seduto', true);
    const n = stato.value.blocco!;
    expect(tipi(n)).toEqual(tipi(b));
    expect(n.test.spinte_manubri_seduto).toEqual(b.test.spinte_manubri_seduto);
    expect(n.sedute.filter((s) => s.testBreve).flatMap((s) => s.esercizi.map((e) => [e.esercizio_id, modoTest(e, ['spinte_manubri_seduto'])]))).toEqual([['spinte_manubri_seduto', 'stima']]);
    await promuoviFondamentale('spinte_manubri_seduto', false);
    expect(stato.value.blocco!.sedute).toEqual(b.sedute);
  });
});
