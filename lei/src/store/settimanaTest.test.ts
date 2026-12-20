import { describe, expect, it, vi } from 'vitest';

vi.mock('./db', async (orig) => ({ ...(await orig<typeof import('./db')>()), salvaChiave: vi.fn(async () => {}), salvaMeta: vi.fn(async () => {}) }));

import { creaProfilo, IMPOSTAZIONI_DEFAULT, modoDi, modoPredefinito, pianoDi, salvaTest, sostituisciEsercizio, stato } from './stato';

// Richieste del 13/12/2026: settimana "2 in sala pesi + 1 PHA" e cambio dell'esercizio nella seduta di test.
describe('Lei: settimana 2 + 1 PHA', () => {
  it('di default A e C sono in sala pesi, B è in PHA', () => {
    expect(IMPOSTAZIONI_DEFAULT.giornoPha).toBe('B');
    expect(modoPredefinito('A', IMPOSTAZIONI_DEFAULT)).toBe('classica');
    expect(modoPredefinito('B', IMPOSTAZIONI_DEFAULT)).toBe('pha');
    expect(modoPredefinito('C', IMPOSTAZIONI_DEFAULT)).toBe('classica');
  });
  it('"3 PHA" prevale sul giorno; "3 sala pesi" non ne ha nessuno', () => {
    expect(modoPredefinito('A', { phaDefault: true, giornoPha: 'C' })).toBe('pha');
    expect(modoPredefinito('C', { phaDefault: false, giornoPha: null })).toBe('classica');
    expect(modoPredefinito('B', { phaDefault: false, giornoPha: 'B' })).toBe('pha');
  });
  it('nel programma le sedute B partono in circuito con l’hip thrust leggero, le A e C no (i test sempre a serie normali)', async () => {
    await creaProfilo({ nome: 'Prova', esperienza: 'intermedio', obiettivo: 'mantenimento', mesi: 6 });
    const sedute = stato.value.programma!.sedute.filter((s) => s.fase === 'fase1').slice(0, 3);
    expect(sedute.map((s) => modoDi(s))).toEqual(['classica', 'pha', 'classica']);
    const b = pianoDi(sedute[1]);
    expect(b.stazioni).toContain('B8');
    const testB = stato.value.programma!.sedute.find((s) => s.fase === 'test' && s.giorno === 'B')!;
    expect(pianoDi(testB).voci.map((v) => v.voce.id)).not.toContain('B8');
  });
});

describe('Lei: cambio esercizio nel test', () => {
  it('scegliere un altro esercizio nel test cambia il test e le sedute del programma', async () => {
    await creaProfilo({ nome: 'Prova', esperienza: 'intermedio', obiettivo: 'mantenimento', mesi: 6 });
    const pr = stato.value.programma!;
    const testA = pr.sedute.find((s) => s.fase === 'test' && s.giorno === 'C')!;
    expect(pianoDi(testA).voci.find((v) => v.voce.id === 'C10')!.p.esercizio_id).toBe('stacco');
    await sostituisciEsercizio(testA.id, 'C10', 'pressa', true);
    expect(stato.value.profilo!.sostituzioni.stacco).toBe('pressa');
    expect(pianoDi(testA).voci.find((v) => v.voce.id === 'C10')!.p.esercizio_id).toBe('pressa');
    // Il carico delle sedute viene dal test della pressa (serie unica): 65 % del massimale stimato.
    await salvaTest('pressa', 100, 10, 'serie_unica');
    const lavoroA = stato.value.programma!.sedute.find((s) => s.fase === 'fase1' && s.giorno === 'C')!;
    const a1 = pianoDi(lavoroA).voci.find((v) => v.voce.id === 'C10')!;
    expect(a1.p.esercizio_id).toBe('pressa');
    expect(a1.p.kg).toBeGreaterThan(0);
    // Tornare all'esercizio del programma toglie la sostituzione.
    await sostituisciEsercizio(testA.id, 'C10', 'stacco', true);
    expect(stato.value.profilo!.sostituzioni.stacco).toBeUndefined();
  });
});
