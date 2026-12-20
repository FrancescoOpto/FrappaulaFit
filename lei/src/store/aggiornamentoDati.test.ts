import { expect, it, vi } from 'vitest';

const salvato = vi.hoisted(() => ({ stato: null as unknown }));
vi.mock('./db', async (orig) => ({ ...(await orig<typeof import('./db')>()), salvaChiave: vi.fn(async () => {}), salvaMeta: vi.fn(async () => {}), caricaMeta: vi.fn(async () => ({ modificato: {}, daInviare: [] })), caricaStato: vi.fn(async () => salvato.stato) }));

import { sessione } from '../data/programma';
import { tipoTest } from '../motore/prescrizione';
import { avvia, creaProfilo, iniziaSeduta, pianoDi, salvaTest, stato } from './stato';

// Aggiornamento dell'app con il programma cambiato (20/12/2026): i dati salvati con le sedute di prima restano.
it('dopo l’aggiornamento massimali, carichi scelti e sedute fatte restano; senza carico solo gli esercizi mai testati', async () => {
  await creaProfilo({ nome: 'Prova', esperienza: 'intermedio', obiettivo: 'mantenimento', mesi: 6 });
  await salvaTest('stacco', 60, 5, 'stima');
  await salvaTest('hip_thrust', 80, 5, 'stima');
  for (const id of ['squat', 'squat_fermo', 'stacco_rumeno', 'lat_larga', 'panca_inclinata_manubri', 'alzate_laterali', 'crunch_cavo', 'squat_bulgaro', 'pull_through', 'rematore_manubrio', 'spinte_manubri_seduto', 'chest_press', 'hip_thrust_banda', 'abduzioni_cavo', 'pulley', 'lat_inversa', 'face_pull', 'curl_manubri', 'push_down_corda']) await salvaTest(id, 20, 12, 'serie_unica');
  const pr = stato.value.programma!;
  // Salvataggio del programma di prima: etichette vecchie e una seduta A con lo squat già completata.
  const fatta = pr.sedute.find((s) => s.fase === 'fase1' && s.giorno === 'A')!;
  salvato.stato = JSON.parse(JSON.stringify({
    ...stato.value,
    programma: { ...pr, carichiCorrenti: { lat_larga: { kg: 30, aggiornato: '', origine: 'manuale' } }, sedute: pr.sedute.map((s) => ({ ...s, etichetta: 'vecchia', stato: s.id === fatta.id ? 'completata' : s.stato })) },
    registro: { [fatta.id]: { seduta_id: fatta.id, iniziata: '', modo: 'classica', voci: { A1: { esercizio_id: 'squat', serie: [{ n: 1, kg_prev: 40, kg: 40, rip_prev: 5, rip: 5, fatta: true }] } }, snapshot: { test: {}, carichiCorrenti: {}, note: [] } } },
  }));
  await avvia();
  const dopo = stato.value.programma!;
  expect(dopo.test).toEqual(pr.test);
  expect(dopo.carichiCorrenti.lat_larga.kg).toBe(30);
  expect(dopo.sedute.find((s) => s.id === fatta.id)!.stato).toBe('completata');
  expect(stato.value.registro[fatta.id].voci.A1.serie[0].kg).toBe(40);
  expect(pianoDi(fatta).voci.map((v) => v.p.esercizio_id)).toEqual(['squat']);
  const nuovi = (['A', 'B', 'C'] as const).flatMap((g) => sessione(g).voci.map((v) => v.esercizio.fase1)).filter((id) => tipoTest(id) !== 'nessuno' && !dopo.test[id]);
  expect(nuovi).toEqual(['affondi_dietro', 'abductor', 'stacco_rumeno_manubri', 'adductor']);
  const c = dopo.sedute.find((s) => s.fase === 'fase1' && s.giorno === 'C')!;
  expect(pianoDi(c).voci.find((v) => v.p.esercizio_id === 'stacco')!.p.kg).toBeGreaterThan(0);
});

it('una seduta in corso aperta con 2 serie recupera la terza, senza toccare quelle già fatte', async () => {
  await creaProfilo({ nome: 'Prova', esperienza: 'intermedio', obiettivo: 'definizione', mesi: 6 });
  const [a, b, c] = stato.value.programma!.sedute.filter((s) => s.fase === 'fase1');
  await iniziaSeduta(a.id, 'classica');
  await iniziaSeduta(b.id, 'classica');
  await iniziaSeduta(c.id, 'classica');
  // Salvataggio di prima: 2 serie invece di 3; nella A una serie fatta, la C già completata una volta e riaperta.
  const salvati = JSON.parse(JSON.stringify(stato.value)) as typeof stato.value;
  for (const s of [a, b, c]) for (const v of Object.values(salvati.registro[s.id].voci)) v.serie = v.serie.slice(0, 2);
  Object.assign(salvati.registro[a.id].voci.A3.serie[0], { fatta: true, kg: 40, rip: 10 });
  salvati.registro[c.id].completata = '2026-12-20';
  salvato.stato = salvati;
  await avvia();
  const reg = stato.value.registro;
  expect(Object.values(reg[a.id].voci).map((v) => v.serie.length)).toEqual([3, 3, 3, 3, 3, 2, 3]);
  expect(reg[a.id].voci.A3.serie[0]).toMatchObject({ fatta: true, kg: 40, rip: 10 });
  expect(reg[a.id].voci.A3.serie[2]).toMatchObject({ n: 3, fatta: false, rip_prev: 10 });
  expect(Object.values(reg[b.id].voci).every((v) => v.serie.length === 3)).toBe(true);
  expect(reg[b.id].modo).toBe('pha');
  expect(Object.values(reg[c.id].voci).every((v) => v.serie.length === 2)).toBe(true);
});
