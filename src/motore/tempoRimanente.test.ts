import { describe, expect, it } from 'vitest';
import { CIRCUITO, RECUPERI_DEFAULT, RISCALDAMENTO_S, ESECUZIONE_SERIE_S } from '../data/tabelle';
import { durataStimata, tempoRimanente } from './prescrizione';

// Tempo che manca per finire la seduta (13/12): stesse regole della durata stimata, sulle sole serie da fare.
const rec = RECUPERI_DEFAULT;
const seduta = [
  { ruolo: 'R1' as const, serie: 4 },
  { ruolo: 'R2' as const, serie: 3 },
  { ruolo: 'C' as const, serie: 3, superserie: 'b' },
  { ruolo: 'C' as const, serie: 3, superserie: 'b' },
];

describe('tempoRimanente', () => {
  it('a seduta non cominciata coincide con la durata stimata (riscaldamento compreso)', () => {
    expect(tempoRimanente(seduta, rec)).toBe(durataStimata(seduta, rec));
  });

  it('dopo la prima serie: niente riscaldamento, una serie del fondamentale in meno, più il recupero in corso', () => {
    const dopo = seduta.map((e, i) => (i === 0 ? { ...e, serie: 3 } : e));
    expect(tempoRimanente(dopo, rec, undefined, true, 90)).toBe(durataStimata(seduta, rec) - RISCALDAMENTO_S - (ESECUZIONE_SERIE_S + rec.R1) + 90);
  });

  it('serie finite: zero, anche con un recupero in corso', () => {
    expect(tempoRimanente(seduta.map((e) => ({ ...e, serie: 0 })), rec, undefined, true, 60)).toBe(0);
  });

  it('circuito: conta i giri rimasti', () => {
    const st = (serie: number) => Array.from({ length: 5 }, () => ({ ruolo: 'C' as const, serie, circuito: 'c' }));
    const t = CIRCUITO.mantenimento;
    const giro = 5 * ESECUZIONE_SERIE_S + 4 * t.transizione + t.recuperoGiro;
    expect(tempoRimanente(st(2), rec, t, true)).toBe(2 * giro);
    expect(tempoRimanente(st(3), rec, t, true) - tempoRimanente(st(2), rec, t, true)).toBe(giro);
  });
});
