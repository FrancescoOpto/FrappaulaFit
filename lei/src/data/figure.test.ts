import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { FIGURA_UNICA } from '../ui/componenti/IconaEsercizio';
import { ESERCIZI } from './esercizi';

// Ogni esercizio della libreria ha le sue figure (strumenti/figure/genera.py): partenza e, se si muove, arrivo.
it('tutte le figure degli esercizi esistono', () => {
  const mancanti = ESERCIZI.flatMap((e) => (FIGURA_UNICA.has(e.id) ? [1] : [1, 2]).map((n) => `${e.id}-${n}.webp`))
    .filter((f) => !existsSync(resolve(__dirname, '../../public/figure', f)));
  expect(mancanti).toEqual([]);
});
