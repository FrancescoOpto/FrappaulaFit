import { describe, expect, it } from 'vitest';
import { bipFinaliSubito, sequenzaBip } from './bip';

describe('bip di fine recupero', () => {
  it('90 secondi: conto alla rovescia a 87, 88, 89 e sei bip finali da 90', () => {
    const s = sequenzaBip(90);
    expect(s.slice(0, 3).map((b) => b.t)).toEqual([87, 88, 89]);
    const finali = s.slice(3);
    expect(finali).toHaveLength(6);
    expect(finali[0].t).toBe(90);
    expect(finali.every((b) => b.t >= 90 && b.vol === 1)).toBe(true);
  });

  it('a 2 secondi dalla fine il bip di −3 non suona più', () => {
    const s = sequenzaBip(2);
    expect(s.filter((b) => b.t < 2).map((b) => b.t)).toEqual([0, 1]);
    expect(s).toHaveLength(8);
  });

  it('recupero già finito: niente bip programmati', () => {
    expect(sequenzaBip(0)).toEqual([]);
    expect(sequenzaBip(-5)).toEqual([]);
    expect(sequenzaBip(Number.NaN)).toEqual([]);
  });

  it('i bip non si sovrappongono e i finali partono subito', () => {
    const s = sequenzaBip(30);
    for (let i = 1; i < s.length; i++) expect(s[i].t).toBeGreaterThanOrEqual(s[i - 1].t + s[i - 1].durata);
    expect(bipFinaliSubito()[0].t).toBe(0);
  });
});
