import { expect, it } from 'vitest';
import { FIGURA_UNICA } from '../ui/componenti/IconaEsercizio';
import { ESERCIZI } from './esercizi';

// Ogni esercizio della libreria ha le sue figure (strumenti/figure/genera.py): partenza e, se si muove, arrivo.
it('tutte le figure degli esercizi esistono', () => {
  const presenti = Object.keys(import.meta.glob('../../public/figure/*.webp')).map((p) => p.split('/').pop());
  const mancanti = ESERCIZI.flatMap((e) => (FIGURA_UNICA.has(e.id) ? [1] : [1, 2]).map((n) => `${e.id}-${n}.webp`))
    .filter((f) => !presenti.includes(f));
  expect(presenti.length).toBeGreaterThan(0);
  expect(mancanti).toEqual([]);
});
