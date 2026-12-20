import { describe, expect, it } from 'vitest';
import type { RegistroVoce, RisultatoTest, Seduta } from '../tipi';
import { ESERCIZI_PER_ID } from '../data/esercizi';
import { SEDUTE, sessione } from '../data/programma';
import { componi, generaSedute, righe, settimaneDaMesi, sigla, sommaSettimane } from './calendario';
import { caricoPiano, massimaleDaSerie, percentualeRM, prescrivi, rigaDi, ripetizioniTest, tipoTest, type Contesto } from './prescrizione';
import { pianoSeduta, progressioneDoppia, stazioneCorrente } from './seduta';

// App di lei: programma del libro "Glutei" (cap. II) su 3 sedute, docs/PROPOSTA_PROGRAMMA_DONNA.md.

const test = (id: string, rm1: number): RisultatoTest => ({ esercizio_id: id, kg: rm1, rip: 1, modo: 'stima', rm1, data: '' });
const ctx = (over: Partial<Contesto> = {}): Contesto => ({ test: {}, carichiCorrenti: {}, sostituzioni: {}, obiettivo: 'mantenimento', passo: 0.5, ...over });
const sed = (giorno: 'A' | 'B' | 'C', fase: Seduta['fase'], riga = 1, faseRif: Seduta['faseRif'] = fase === 'fase2' || fase === 'fase3' ? fase : 'fase1') => ({ giorno, fase, riga, faseRif });

describe('calendario: fasi da 6 settimane, scarichi e durate in mesi', () => {
  it('3/6/9/12 mesi = 13/26/39/52 settimane; la somma della composizione è sempre la durata', () => {
    expect([3, 6, 9, 12].map(settimaneDaMesi)).toEqual([13, 26, 39, 52]);
    for (const D of [1, 4, 7, 11, 12, 13, 19, 20, 21, 26, 39, 52]) expect(sommaSettimane(componi(D)), `D=${D}`).toBe(D);
  });

  it('6 mesi: test + programma intero del libro (6 + scarico + 6 + scarico + 6), poi scarico, nuovo test e si riparte', () => {
    expect(sigla(componi(26))).toBe('T F1×6 S F2×6 S F3×6 S T F1×3');
  });

  it('3 mesi: fasi accorciate 4 + 3 + 3 con i due scarichi, così si arriva comunque all’intensificazione', () => {
    expect(sigla(componi(13))).toBe('T F1×4 S F2×3 S F3×3');
    expect(sigla(componi(39))).toBe('T F1×6 S F2×6 S F3×6 S T F1×5 S F2×5 S F3×4');
    expect(sigla(componi(52))).toBe('T F1×6 S F2×6 S F3×6 S T F1×6 S F2×6 S F3×6 S T F1×3 S F2×3');
  });

  it('fasi accorciate: righe della tabella a gradini, prima e ultima sempre', () => {
    expect([righe(6), righe(5), righe(4), righe(3), righe(2), righe(1)]).toEqual([[1, 2, 3, 4, 5, 6], [1, 2, 4, 5, 6], [1, 3, 4, 6], [1, 4, 6], [1, 6], [1]]);
  });

  it('sedute: 3 a settimana (A, B, C), la prima settimana di test; lo scarico usa la fase appena finita', () => {
    const s = generaSedute(componi(13), 'p');
    expect(s.length).toBe(39);
    expect(s.slice(0, 3).map((x) => `${x.fase}${x.giorno}`)).toEqual(['testA', 'testB', 'testC']);
    const scarico = s.filter((x) => x.fase === 'scarico');
    expect(scarico.map((x) => x.faseRif)).toEqual(['fase1', 'fase1', 'fase1', 'fase2', 'fase2', 'fase2']);
    expect(s.filter((x) => x.fase === 'fase1' && x.giorno === 'A').map((x) => x.riga)).toEqual([1, 3, 4, 6]);
  });
});

describe('programma: le tre sedute del libro (Tab. 2.25) più la parte alta', () => {
  it('ogni esercizio esiste; glutei con 6 settimane per fase; parte alta uguale in tutte le fasi', () => {
    for (const s of SEDUTE) {
      for (const v of s.voci) {
        for (const f of ['fase1', 'fase2', 'fase3'] as const) {
          expect(ESERCIZI_PER_ID[v.esercizio[f]], `${s.giorno} ${v.id} ${f}`).toBeDefined();
          expect(v.righe[f].length, `${v.id} ${f}`).toBe(6);
        }
      }
    }
  });

  it('le tre sedute scelte il 20/12/2026, uguali in tutte le fasi', () => {
    for (const f of ['fase1', 'fase2', 'fase3'] as const) {
      const ids = (g: 'A' | 'B' | 'C') => sessione(g).voci.map((v) => v.esercizio[f]);
      expect(ids('A')).toEqual(['hip_thrust', 'stacco_rumeno', 'affondi_dietro', 'abductor', 'lat_larga', 'push_down_corda', 'crunch_cavo']);
      expect(ids('B')).toEqual(['hip_thrust', 'stacco_rumeno_manubri', 'clam_shell', 'lat_larga', 'spinte_manubri_seduto', 'chest_press', 'plank']);
      expect(ids('C')).toEqual(['stacco', 'squat_bulgaro', 'hip_thrust_banda', 'adductor', 'spinte_manubri_seduto', 'curl_manubri', 'knee_tuck']);
    }
    const prima = (g: 'A' | 'B' | 'C') => sessione(g).voci.map((v) => `${v.righe.fase1[0].s}x${v.righe.fase1[0].r}`);
    expect(prima('A')).toEqual(['3x8', '3x10', '3x10', '3x12', '3x10', '2x10', '3x15']);
    expect(prima('C')).toEqual(['3x5', '3x12', '3x10', '3x12', '3x10', '2x12', '3x12']);
  });

  it('in sala pesi i primi quattro esercizi sono di gambe', () => {
    for (const g of ['A', 'C'] as const) expect(sessione(g).voci.slice(0, 4).every((v) => v.parte === 'glutei')).toBe(true);
  });

  it('stacco: progressioni del libro (Fase 1 volume al 65 %, Fase 2 alternata, Fase 3 dal 75 al 90 %)', () => {
    const a1 = sessione('C').voci[0];
    expect(a1.righe.fase1.map((r) => `${r.s}x${r.r}@${r.pct}`)).toEqual(['3x5@0.65', '3x5@0.65', '4x5@0.65', '4x5@0.65', '5x5@0.65', '5x5@0.65']);
    expect(a1.righe.fase2.map((r) => `${r.s}x${r.r}@${r.pct}`)).toEqual(['3x6@0.65', '4x6@0.65', '4x5@0.7', '5x5@0.7', '5x4@0.75', '6x4@0.75']);
    expect(a1.righe.fase3.map((r) => `${r.s}x${r.r}@${r.pct}`)).toEqual(['4x5@0.75', '4x5@0.75', '4x4@0.8', '4x4@0.8', '4x3@0.85', '4x2@0.9']);
    expect(a1.recupero).toEqual({ fase1: 120, fase2: 150, fase3: 180 });
  });
});

describe('carichi', () => {
  it('quota del massimale per n RM: Brzycki fino a 14, poi la tabella del libro (60 % a 16, 55 % a 20, 50 % a 25)', () => {
    expect(percentualeRM(10)).toBeCloseTo(0.75, 3);
    expect(percentualeRM(12)).toBeCloseTo(0.6944, 3);
    expect(percentualeRM(16)).toBeCloseTo(0.6, 3);
    expect(percentualeRM(20)).toBeCloseTo(0.55, 3);
    expect(percentualeRM(22)).toBeCloseTo(0.53, 3);
    expect(percentualeRM(25)).toBeCloseTo(0.5, 3);
    expect(massimaleDaSerie(10, 14)).toBeCloseTo(15.65, 2);
  });

  it('test: stima per squat, stacco e hip thrust; serie unica a 10/12/14 RM per gli altri; niente test per elastico e corpo libero', () => {
    expect(['squat', 'stacco', 'hip_thrust'].map(tipoTest)).toEqual(['stima', 'stima', 'stima']);
    expect([tipoTest('stacco_rumeno'), tipoTest('clam_shell'), tipoTest('plank'), tipoTest('crunch_inverso')]).toEqual(['serie_unica', 'nessuno', 'nessuno', 'nessuno']);
    const a = sessione('A').voci;
    expect(a.map((v) => ripetizioniTest(v.righe.fase1[0]))).toEqual([10, 12, 12, 14, 12, 12, 14]);
  });

  it('stacco al 65 % in Fase 1 e al 90 % in Fase 3; hip thrust da 10 RM; aumenti "+10 %" mai oltre una ripetizione di riserva', () => {
    const c = ctx({ test: { stacco: test('stacco', 60), hip_thrust: test('hip_thrust', 100) } });
    const a1 = sessione('C').voci[0];
    const a2 = sessione('A').voci[0];
    expect(prescrivi(a1, sed('C', 'fase1', 1), c)).toMatchObject({ serie: 3, rip: 5, kg: 39, pct: 0.65, recupero: 120, pesante: true });
    expect(prescrivi(a1, sed('C', 'fase3', 6), c)).toMatchObject({ serie: 4, rip: 2, kg: 54 });
    expect(prescrivi(a2, sed('A', 'fase1', 1), c).kg).toBe(75);
    expect(prescrivi(a2, sed('A', 'fase2', 1), c).kg).toBe(69.5);
    // Settimana 3 della Fase 2: 3×9 a 12 RM +10 % = 76,4 → tetto 10 RM = 75.
    expect(caricoPiano(100, a2.righe.fase2[2], 0.5)).toBe(75);
  });

  it('il carico scelto da lei sostituisce il piano e ne segue gli aumenti (rapporto col piano)', () => {
    const a2 = sessione('A').voci[0];
    const c = ctx({ test: { hip_thrust: test('hip_thrust', 100) }, carichiCorrenti: { hip_thrust: { kg: 80, rif: 75, aggiornato: '', origine: 'manuale' } } });
    expect(prescrivi(a2, sed('A', 'fase1', 4), c).kg).toBe(80);
    expect(prescrivi(a2, sed('A', 'fase2', 1), c).kg).toBe(74);
    // Esercizio senza test: vale il suo carico così com'è.
    const a3 = sessione('A').voci[2];
    expect(prescrivi(a3, sed('A', 'fase2', 1), ctx({ carichiCorrenti: { affondi_dietro: { kg: 12, aggiornato: '', origine: 'manuale' } } })).kg).toBe(12);
    expect(prescrivi(a3, sed('A', 'fase2', 1), ctx()).kg).toBeUndefined();
  });

  it('serie a cedimento ("max") con il carico da n RM; elastico senza kg', () => {
    const p = prescrivi({ id: 'x', parte: 'glutei', esercizio: { fase1: 'pull_through', fase2: 'pull_through', fase3: 'pull_through' }, righe: { fase1: [{ s: 3, r: 12, rm: 12, max: true }], fase2: [], fase3: [] }, recupero: { fase1: 60, fase2: 60, fase3: 60 } }, sed('B', 'fase1', 1), ctx({ test: { pull_through: test('pull_through', 40) } }));
    expect(p).toMatchObject({ serie: 3, max: true, rm: 12, kg: 28 });
    expect(prescrivi(sessione('B').voci[2], sed('B', 'fase1', 1), ctx())).toMatchObject({ senzaCarico: true, kg: undefined, max: true });
  });

  it('scarico: prima settimana della fase finita con metà delle serie (minimo 2); in Dimagrimento le serie non cambiano', () => {
    const a1 = sessione('C').voci[0];
    expect(rigaDi(a1, { fase: 'scarico', faseRif: 'fase2', riga: 1 })).toMatchObject({ s: 2, r: 6, pct: 0.65 });
    const d = ctx({ obiettivo: 'definizione' });
    expect(prescrivi(sessione('A').voci[4], sed('A', 'fase1', 1), d).serie).toBe(3);
    // Una serie sola resta una, in Dimagrimento e nello scarico.
    const tuck = { ...sessione('C').voci[6], righe: { fase1: [{ s: 1, r: 12 }], fase2: [], fase3: [] } };
    expect(prescrivi(tuck, sed('C', 'fase1', 1), d).serie).toBe(1);
    expect(rigaDi(tuck, { fase: 'scarico', faseRif: 'fase1', riga: 1 }).s).toBe(1);
    expect(prescrivi(a1, sed('C', 'fase1', 1), d).serie).toBe(3);
    expect(prescrivi(sessione('A').voci[1], sed('A', 'fase1', 1), d).serie).toBe(3);
  });
});

describe('seduta: durata, serie, circuito PHA', () => {
  it('classica: A circa 50′ e C circa 50′ in settimana 1', () => {
    expect(pianoSeduta(sed('A', 'fase1', 1), ctx(), 'classica').durataS).toBe(3030);
    expect(pianoSeduta(sed('C', 'fase1', 1), ctx(), 'classica').durataS).toBe(3030);
  });

  it('progressioni: ogni fase fa salire serie, ripetizioni o carico su fondamentale, secondo di gambe e primo della parte alta', () => {
    const riga = (g: 'A' | 'B' | 'C', i: number, f: 'fase1' | 'fase2' | 'fase3' = 'fase1') => sessione(g).voci[i].righe[f].map((r) => `${r.s}x${r.r}`);
    for (const g of ['A', 'C'] as const) for (const i of [0, 1, 4]) for (const f of ['fase1', 'fase2', 'fase3'] as const) {
      expect(new Set(sessione(g).voci[i].righe[f].map((r) => JSON.stringify(r))).size, `${g} voce ${i} ${f}`).toBeGreaterThan(1);
    }
    expect(riga('A', 1)).toEqual(['3x10', '3x10', '3x11', '3x11', '4x10', '4x10']);
    expect(riga('A', 4)).toEqual(['3x10', '3x10', '3x11', '3x11', '3x12', '3x10']);
    expect(riga('C', 1)).toEqual(['3x12', '3x12', '3x13', '3x13', '3x14', '3x14']);
    expect(riga('C', 4)).toEqual(riga('A', 4));
    // B: sempre 3 giri, salgono le ripetizioni.
    expect(riga('B', 0)).toEqual(['3x12', '3x12', '3x13', '3x13', '3x14', '3x14']);
    expect(riga('B', 1)).toEqual(['3x12', '3x12', '3x13', '3x13', '3x14', '3x12']);
    expect(sessione('B').voci.every((v) => (['fase1', 'fase2', 'fase3'] as const).every((f) => v.righe[f].every((r) => r.s === 3)))).toBe(true);
    // Salendo di ripetizioni il carico non scende, e l'hip thrust della B resta più leggero di quello della A.
    const c = ctx({ test: { hip_thrust: test('hip_thrust', 100), lat_larga: test('lat_larga', 40), stacco_rumeno: test('stacco_rumeno', 60) } });
    const kg = (g: 'A' | 'B', i: number, f: 'fase1' | 'fase2' | 'fase3', r: number) => prescrivi(sessione(g).voci[i], sed(g, f, r, f), c).kg!;
    expect([1, 2, 3, 4, 5, 6].map((r) => kg('A', 4, 'fase1', r))).toEqual([28, 28, 28, 28, 28, 28]);
    const rdl = [1, 2, 3, 4, 5, 6].map((r) => kg('A', 1, 'fase3', r));
    expect(rdl).toEqual([...rdl].sort((a, b) => a - b));
    expect(rdl[5]).toBeGreaterThan(rdl[0]);
    for (const f of ['fase1', 'fase2', 'fase3'] as const) for (let r = 1; r <= 6; r++) expect(kg('B', 0, f, r)).toBeLessThan(kg('A', 0, f, r));
  });

  it('le serie sono quelle scelte, con qualsiasi obiettivo e in ogni settimana delle tre fasi', () => {
    const serie = (g: 'A' | 'B' | 'C', obiettivo: 'mantenimento' | 'definizione', fase: 'fase1' | 'fase2' | 'fase3' = 'fase1', riga = 1) =>
      pianoSeduta(sed(g, fase, riga, fase), ctx({ obiettivo }), g === 'B' ? 'pha' : 'classica').voci.map((v) => v.p.serie);
    for (const o of ['mantenimento', 'definizione'] as const) {
      expect(serie('A', o)).toEqual([3, 3, 3, 3, 3, 2, 3]);
      expect(serie('B', o)).toEqual([3, 3, 3, 3, 3, 3, 3]);
      expect(serie('C', o)).toEqual([3, 3, 3, 3, 3, 2, 3]);
    }
    // Nelle settimane dopo il programma può aggiungere serie, mai toglierne rispetto alla prima.
    for (const g of ['A', 'B', 'C'] as const) for (const f of ['fase1', 'fase2', 'fase3'] as const) for (let r = 1; r <= 6; r++) {
      serie(g, 'definizione', f, r).forEach((n, i) => expect(n, `${g} ${f} sett. ${r} voce ${i}`).toBeGreaterThanOrEqual(serie(g, 'definizione')[i]));
    }
  });

  it('PHA della B: tutta in circuito, con l’hip thrust leggero (62 kg contro i 75 della A) come prima stazione', () => {
    const c = ctx({ test: { hip_thrust: test('hip_thrust', 100) } });
    const p = pianoSeduta(sed('B', 'fase1', 1), c, 'pha');
    expect(p.voci.every((v) => v.circuito)).toBe(true);
    expect(p.voci.map((v) => v.p.esercizio_id)).toEqual(['hip_thrust', 'lat_larga', 'stacco_rumeno_manubri', 'spinte_manubri_seduto', 'clam_shell', 'chest_press', 'plank']);
    expect(p.voci[0].p).toMatchObject({ serie: 3, rip: 12, kg: 62 });
    expect(prescrivi(sessione('A').voci[0], sed('A', 'fase1', 1), c).kg).toBe(75);
    expect(p.giri).toBe(3);
    expect(p.durataS).toBe(2415);
    // Ogni giro è completo: tutte le stazioni hanno le stesse serie, in ogni fase, obiettivo e nello scarico.
    for (const f of ['fase1', 'fase2', 'fase3'] as const) for (const fase of [f, 'scarico'] as const) for (const obiettivo of ['mantenimento', 'definizione'] as const) {
      const x = pianoSeduta(sed('B', fase, 1, f), ctx({ obiettivo }), 'pha');
      expect(new Set(x.voci.map((v) => v.p.serie)).size, `${f} ${fase} ${obiettivo}`).toBe(1);
    }
    // Il test dell'hip thrust si fa nella A, non anche nella B.
    expect(pianoSeduta(sed('B', 'test', 1, 'fase1'), c, 'classica').voci.map((v) => v.voce.id)).not.toContain('B8');
  });

  it('PHA su A e C: hip thrust pesante e stacco restano a serie normali', () => {
    const fuori = (g: 'A' | 'C') => pianoSeduta(sed(g, 'fase1', 1), ctx(), 'pha').voci.filter((v) => !v.circuito).map((v) => v.p.esercizio_id);
    expect(fuori('A')).toEqual(['hip_thrust']);
    expect(fuori('C')).toEqual(['stacco']);
  });

  it('seduta già iniziata col programma di prima: restano i suoi esercizi, anche quelli tolti', () => {
    const reg: Record<string, RegistroVoce> = {
      A1: { esercizio_id: 'squat', serie: [1, 2, 3].map((n) => ({ n, kg_prev: 40, rip_prev: 5, fatta: true })) },
      A2: { esercizio_id: 'hip_thrust', serie: [1, 2, 3].map((n) => ({ n, kg_prev: 75, rip_prev: 8, fatta: false })) },
    };
    const p = pianoSeduta(sed('A', 'fase1', 1), ctx(), 'classica', reg);
    expect(p.voci.map((v) => v.p.esercizio_id)).toEqual(['squat', 'hip_thrust']);
    expect(p.voci[0].p).toMatchObject({ serie: 3, rip: 5 });
  });

  it('circuito con stazioni da 2 e da 3 serie: al terzo giro restano solo quelle da 3', () => {
    const reg: Record<string, RegistroVoce> = {
      x: { esercizio_id: 'a', serie: [1, 2, 3].map((n) => ({ n, kg_prev: 0, rip_prev: 10, fatta: n <= 2 })) },
      y: { esercizio_id: 'b', serie: [1, 2].map((n) => ({ n, kg_prev: 0, rip_prev: 10, fatta: true })) },
      z: { esercizio_id: 'c', serie: [1, 2, 3].map((n) => ({ n, kg_prev: 0, rip_prev: 10, fatta: n <= 2 })) },
    };
    expect(stazioneCorrente(['x', 'y', 'z'], reg, 3)).toEqual({ voce: 'x', giro: 3 });
    reg.x.serie[2].fatta = true;
    expect(stazioneCorrente(['x', 'y', 'z'], reg, 3)).toEqual({ voce: 'z', giro: 3 });
  });

  it('progressione doppia: parte alta in cima al range in tutte le serie → +1 passo; altrimenti niente', () => {
    const piano = pianoSeduta(sed('A', 'fase1', 1), ctx(), 'classica');
    const reg: Record<string, RegistroVoce> = {
      A5: { esercizio_id: 'lat_larga', serie: [1, 2, 3].map((n) => ({ n, kg_prev: 30, rip_prev: 10, kg: 30, rip: 12, fatta: true })) },
      A6: { esercizio_id: 'panca_inclinata_manubri', serie: [1, 2, 3].map((n) => ({ n, kg_prev: 10, rip_prev: 10, kg: 10, rip: n === 3 ? 11 : 12, fatta: true })) },
    };
    const out = progressioneDoppia(piano, reg, 0.5, 's1', 'ora');
    expect(Object.keys(out)).toEqual(['lat_larga']);
    expect(out.lat_larga.kg).toBe(32.5);
  });
});
