import { describe, expect, it } from 'vitest';
import { RECUPERI_DEFAULT } from '../data/tabelle';
import { bloccoRiferimento, nuovoBlocco, rigeneraSeduteFuture } from './generatore';
import { nuovoBloccoIbrido, nuovoBloccoIpertrofia, rigeneraPiano } from './moduli';
import type { Blocco, ParametriGeneratore, Profilo } from '../tipi';

// Rigenerazione di Massa e Mantenimento: il blocco di riferimento (1 o 2) non dipende dal contatore dei blocchi fatti.
// Prima, dal terzo blocco, cambiare le impostazioni prendeva gli esercizi dal blocco sbagliato (30/11).
const par: ParametriGeneratore = { N: 4, T: 60, priorita: [], esclusi: [], esperienza: 'intermedio', preset: 'uomo_base', bloccoBreve: false };
const imp = { arrotondamento: 0.5 as const, fattore_lavoro: 0.9, recuperi: RECUPERI_DEFAULT, suoni: true, vibrazione: true, notifiche: false, stripping: false };
const profilo: Pick<Profilo, 'sostituzioni' | 'esercizi_personalizzati' | 'impostazioni'> = { sostituzioni: {}, esercizi_personalizzati: [], impostazioni: imp };
const donna: ParametriGeneratore = { ...par, N: 3, preset: 'donna_glutei', obiettivoIbrido: 'mantenimento' };

function fatti(b: Blocco, cicli: number): Blocco {
  return { ...b, sedute: b.sedute.map((s) => (s.ciclo <= cicli ? { ...s, stato: 'completata' as const } : s)) };
}

const piani: [string, () => Blocco][] = [
  ...([[1, 1], [2, 2], [3, 1], [4, 2], [5, 1], [6, 2]] as const).map(([n, r]): [string, () => Blocco] => [`blocco n. ${n}, dati del Blocco ${r}`, () => nuovoBlocco(par, profilo, n, r)]),
  ['blocco n. 3 a 3 sedute', () => nuovoBlocco({ ...par, N: 3 }, profilo, 3, 1)],
  ['blocco breve', () => nuovoBlocco({ ...par, bloccoBreve: true }, profilo, 1)],
  ...[true, false].flatMap((t) => (['massa', 'mantenimento'] as const).flatMap((o): [string, () => Blocco][] => [
    [`${o} senza durata, ${t ? 'con' : 'senza'} test`, () => nuovoBloccoIpertrofia(par, profilo, o, t, 1)],
    [`${o} 26 settimane, ${t ? 'con' : 'senza'} test, ponte`, () => nuovoBloccoIpertrofia(par, profilo, o, t, 3, true, 26)],
  ])),
  ['profilo donna a sedute ibride', () => nuovoBloccoIbrido(donna, profilo, 'mantenimento', true, 1, false, 13)],
];

describe('Rigenerazione con gli stessi parametri: il piano resta identico', () => {
  for (const [nome, crea] of piani) for (const n of [0, 1, 4, 8]) {
    it(`${nome}, ${n} cicli fatti`, () => {
      const b = fatti(crea(), n);
      expect(rigeneraSeduteFuture(b, b.parametri, profilo).sedute).toEqual(b.sedute);
    });
  }
});

describe('Cambio di parametri dal terzo blocco in poi', () => {
  for (const [n, rif] of [[3, 1], [4, 2], [5, 1]] as const) {
    it(`blocco n. ${n}: stessi esercizi di un Blocco ${rif} nuovo con quei parametri`, () => {
      const nuovi: ParametriGeneratore = { ...par, T: 75, priorita: ['petto'], esclusi: ['croci_manubri'] };
      const b = fatti(nuovoBlocco(par, profilo, n, rif), 3);
      const r = rigeneraPiano(b, nuovi, profilo);
      const atteso = nuovoBlocco(nuovi, profilo, n, rif);
      const es = (x: Blocco) => x.sedute.filter((s) => s.ciclo > 3).map((s) => s.esercizi);
      expect(es(r)).toEqual(es(atteso));
      expect(r.sedute.every((s) => s.bloccoRif === rif)).toBe(true);
      expect(r.sedute.slice(0, 12)).toEqual(b.sedute.slice(0, 12));
    });
  }

  it('un blocco già rigenerato male torna al riferimento giusto al cambio successivo', () => {
    const b = fatti(nuovoBlocco(par, profilo, 3, 1), 3);
    // Com'era prima della correzione: le sedute future venivano dal Blocco 3 e perdevano il riferimento.
    const sbagliate = nuovoBlocco(par, profilo, 3, 3).sedute;
    const rotto: Blocco = { ...b, sedute: b.sedute.map((s, i) => (s.ciclo > 3 ? sbagliate[i] : s)) };
    expect(bloccoRiferimento(rotto)).toBe(1);
    expect(rigeneraPiano(rotto, par, profilo).sedute.map((s) => s.esercizi)).toEqual(b.sedute.map((s) => s.esercizi));
  });

  it('cambiando il numero di sedute i cicli restano gli stessi', () => {
    const b = fatti(nuovoBlocco(par, profilo, 3, 1), 3);
    const r = rigeneraPiano(b, { ...par, N: 3 }, profilo);
    const cicli = (x: Blocco) => [...new Set(x.sedute.map((s) => `${s.ciclo}${s.fase}${s.cicloFase}`))];
    expect(cicli(r)).toEqual(cicli(b));
    expect(r.sedute.map((s) => s.numero)).toEqual(r.sedute.map((_, i) => i + 1));
  });
});
