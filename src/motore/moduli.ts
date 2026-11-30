import type { Blocco, CaricoProfilo, CicloPreservazione, EsercizioSeduta, Fase, Obiettivo, ObiettivoAttivo, ParametriGeneratore, Profilo, RisultatoTest, Seduta, Tappa } from '../tipi';
import { contenitorePer } from '../data/contenitori';
import { eserciziPerFase, generaSettimana, nuovoBlocco, nuovoBloccoComposto, primoCicloModificabile, rigeneraSeduteFuture, type ProfiloGen } from './generatore';
import { compongoPiano, righeTabella } from './composizione';
import { faseDelCiclo, percentualeLeggera, pianoDimagrimento, trasformaPreservazione } from './preservazione';
import { chiaveCarico, modoTest, testDi } from './prescrizione';
import { doppiRM, segnaDoppiRM, testBreve, testDegliUsati } from './carichiTest';
import { ENERGIA_PER_OBIETTIVO } from './pianificatore';
import { FATTORE_LAVORO_DEFAULT, RECUPERI_DEFAULT } from '../data/tabelle';

// Moduli di programma (SPEC_PIANIFICATORE §4, §6, §7): Preservazione come blocco, cambio obiettivo
// senza test, profilo carichi come fonte dei moduli. Funzioni pure.

export type ProfiloModulo = ProfiloGen & Partial<Pick<Profilo, 'carichi' | 'obiettivoAttivo' | 'parametri'>>;

/** Carichi del profilo trasformati in test del blocco (nessun nuovo test, §7.4). */
export function testDalProfilo(carichi: Record<string, CaricoProfilo> = {}): Record<string, RisultatoTest> {
  const out: Record<string, RisultatoTest> = {};
  for (const c of Object.values(carichi)) {
    out[c.chiave ?? c.esercizio_id] = { esercizio_id: c.esercizio_id, kg: c.caricoCorrente ?? c.kg, rip: c.rip, modo: c.modo, rm1: c.massimale };
  }
  return out;
}

/** True se il profilo ha carichi aggiornati da non più di `giorni` giorni. */
export function carichiRecenti(carichi: Record<string, CaricoProfilo> = {}, giorni = 42, adesso = Date.now()): boolean {
  const v = Object.values(carichi);
  if (!v.length) return false;
  const ultimo = Math.max(...v.map((c) => new Date(c.data).getTime()));
  return adesso - ultimo <= giorni * 86_400_000;
}

/** Il test iniziale serve solo se manca almeno un esercizio del blocco nel profilo carichi. */
export function serveTest(blocco: Blocco, carichi: Record<string, CaricoProfilo> = {}): boolean {
  const ids = new Set<string>();
  for (const s of blocco.sedute) if (s.fase !== 'test') for (const e of s.esercizi) if (!e.senza_carico && !e.eredita_da) ids.add(e.esercizio_id);
  return [...ids].some((id) => !carichi[id]);
}

/** I tre fondamentali dell'uomo hanno un massimale salvato nel profilo (regola di avvio del Dimagrimento, §4.3). */
export const FONDAMENTALI_UOMO = ['panca_piana', 'squat', 'stacco_da_terra'] as const;
export function massimaliSalvati(carichi: Record<string, CaricoProfilo> = {}): boolean {
  return FONDAMENTALI_UOMO.every((id) => (carichi[id]?.massimale ?? 0) > 0);
}

/**
 * Regola di avvio del Dimagrimento (SPEC_PIANIFICATORE §4.3, soglie dell'utente del 18/11): si parte subito dalla
 * Preservazione solo con allenamento regolare da almeno 1 mese **e** massimali salvati; altrimenti prima 3 cicli di
 * Fase 1 del Blocco 1. Al primo avvio i massimali arrivano dal test della prima settimana, quindi conta solo la regolarità.
 */
export function serveRientro(obiettivo: Pick<ObiettivoAttivo, 'regolare'> | undefined, carichi: Record<string, CaricoProfilo> = {}, primoAvvio = false): boolean {
  if (obiettivo?.regolare === false) return true;
  return primoAvvio ? false : !massimaliSalvati(carichi);
}

/** Un ciclo del piano di Dimagrimento (test escluso). `ponte`: primo ciclo dopo un cambio di modulo. */
interface CicloPiano {
  tipo: CicloPreservazione | 'rientro';
  cicloFase: number;
  rigaTabella?: number;
  ponte?: boolean;
}

function schemaCicli(nRientro: number, seq: CicloPreservazione[], ponte: boolean): CicloPiano[] {
  const righe = righeTabella(nRientro);
  const rientro: CicloPiano[] = Array.from({ length: nRientro }, (_, i) => ({ tipo: 'rientro', cicloFase: i + 1, rigaTabella: righe[i] }));
  return [...rientro, ...seq.map((c, i): CicloPiano => ({ tipo: c, cicloFase: seq.slice(0, i + 1).filter((x) => x === c).length, ponte: ponte && i === 0 && !nRientro }))];
}

/** Blocco da cui il Dimagrimento prende gli esercizi: 1 con il rientro, 3 a 4 giorni, altrimenti il contenitore generico. */
export function bloccoSorgente(parametri: ParametriGeneratore, rientro: boolean, numero: number): number {
  return rientro ? 1 : parametri.N === 4 && parametri.preset === 'uomo_base' ? 3 : numero;
}

/** Sedute di lavoro (un elenco per ciclo dello schema) e sedute di test complete del piano di Dimagrimento. */
function sedutePreservazione(parametri: ParametriGeneratore, profilo: ProfiloModulo, schema: CicloPiano[], rientro: boolean, numero: number) {
  const settimana = generaSettimana(parametri, profilo, bloccoSorgente(parametri, rientro, numero));
  // v2 §4.3/§4.7: stesse serie del blocco; la scala per tempo interviene solo se la seduta stimata supera T.
  const opz = { preferisciMacchine: profilo.obiettivoAttivo?.preferisciMacchine, resistenza: profilo.obiettivoAttivo?.resistenza, T: parametri.T, recuperi: profilo.impostazioni?.recuperi ?? RECUPERI_DEFAULT, leggera: rientro ? percentualeLeggera(profilo.impostazioni?.fattore_lavoro ?? FATTORE_LAVORO_DEFAULT) : undefined };
  const eserciziDi = (g: number, fase: 'test' | 'fase1' | 'scarico') => eserciziPerFase(settimana.sessioni[g], settimana.contenitore.sessioni[g], fase, parametri, profilo.sostituzioni);
  const nuovaSeduta = (fase: Fase, cicloFase: number, g: number, esercizi: Seduta['esercizi'], extra: Partial<Seduta>): Seduta => ({
    id: '', numero: 0, nome: '', fase, ciclo: 1, cicloFase, giorno: g + 1, etichetta: `${settimana.sessioni[g].nome} · ${settimana.sessioni[g].etichetta}`, stato: 'futura', esercizi, ...extra,
  });
  const giorni = Array.from({ length: parametri.N }, (_, g) => g);
  // Test: solo gli esercizi che il piano usa davvero, compresi quelli che compaiono solo nello scarico (30/11).
  const testBase = giorni.map((g) => nuovaSeduta('test', 1, g, eserciziDi(g, 'test'), { modulo: 'test' }));
  const doppi = doppiRM(testBase);
  const lavoro = schema.map((c) => {
    const sedute = giorni.map((g) => {
      // Rientro: Fase 1 del Blocco 1 accorciata con la regola dei gradini (§6b), carichi del blocco (nessuna trasformazione).
      if (c.tipo === 'rientro') return nuovaSeduta('fase1', c.cicloFase, g, eserciziDi(g, 'fase1'), { modulo: 'rientro', rigaTabella: c.rigaTabella, bloccoRif: 1 });
      const fase = faseDelCiclo(c.tipo);
      // Lo scarico della Preservazione è lo scarico del blocco di riferimento, senza modifiche (v2 §4.3).
      const esercizi = trasformaPreservazione(eserciziDi(g, fase === 'scarico' ? 'scarico' : 'fase1'), c.tipo, opz, parametri.esclusi);
      return nuovaSeduta(fase, c.cicloFase, g, esercizi, { modulo: fase === 'scarico' ? 'scarico' : 'preservazione', cicloTipo: c.ponte ? 'ponte' : c.tipo });
    });
    return segnaDoppiRM(sedute, doppi);
  });
  return { settimana, lavoro, test: testDegliUsati(segnaDoppiRM(testBase, doppi), lavoro.flat()) };
}

/** Numero, id e nome progressivi; le sedute già presenti (`prima`) restano com'erano. */
function numera(id: string, prima: Seduta[], nuove: Seduta[]): Seduta[] {
  const conta: Partial<Record<Fase, number>> = {};
  for (const s of prima) if (!s.testBreve) conta[s.fase] = (conta[s.fase] ?? 0) + 1;
  return [...prima, ...nuove.map((s, i) => {
    const numero = prima.length + i + 1;
    if (s.testBreve) return { ...s, numero, id: `${id}-${numero}` };
    conta[s.fase] = (conta[s.fase] ?? 0) + 1;
    return { ...s, numero, id: `${id}-${numero}`, nome: `${s.fase === 'test' ? 'Test' : s.fase === 'scarico' ? 'Scarico' : 'Seduta'} ${conta[s.fase]}` };
  })];
}

/** Esercizi distinti delle sedute di test che non hanno un carico. */
function mancantiDi(test: Seduta[], ha: (e: EsercizioSeduta) => boolean): EsercizioSeduta[] {
  return test.flatMap((s) => s.esercizi).filter((e, i, v) => !ha(e) && v.findIndex((x) => chiaveCarico(x) === chiaveCarico(e)) === i);
}

/**
 * Blocco di Preservazione (dimagrimento) per `cicli` cicli totali (test e rientro inclusi, §4.3 e §4.4).
 * Senza rientro: sessioni del Blocco 3 (a 4 giorni, altrimenti il contenitore generico) trasformate.
 * Con `rientro`: tutto sul Blocco 1 (stessi esercizi per test, Fase 1 e Preservazione, quindi un solo test copre
 * tutti i carichi): Test + 3 cicli di Fase 1 (righe di tabella 1, 3, 5) + Preservazione con il resto.
 * `conTest`: true = test di tutti gli esercizi usati; 'breve' = solo quelli senza carico nel profilo; false = nessuno.
 */
export function nuovoBloccoPreservazione(parametri: ParametriGeneratore, profilo: ProfiloModulo, cicli: number, conTest: boolean | 'breve', numero = 1, ponte = false, rientro = false): Blocco {
  const piano = pianoDimagrimento(cicli, Boolean(conTest), rientro);
  const id = `p${numero}-${Date.now().toString(36)}`;
  const seq = piano.seq;
  const gen = sedutePreservazione(parametri, profilo, schemaCicli(piano.rientro, seq, ponte), piano.rientro > 0, numero);
  const carichi = profilo.carichi ?? {};
  const test = conTest === true && piano.test ? {} : testDalProfilo(carichi);
  let sediTest: Seduta[] = [];
  if (piano.test && conTest === 'breve') {
    const mancanti = mancantiDi(gen.test, (e) => haCarico(e, carichi, profilo.fondamentali_promossi));
    for (const e of mancanti) delete test[chiaveCarico(e)];
    sediTest = testBreve(mancanti, gen.test[0]);
  } else if (piano.test) sediTest = gen.test;
  const primo = piano.test ? 2 : 1;
  const sedute = numera(id, [], [...sediTest, ...gen.lavoro.flatMap((c, i) => c.map((s) => ({ ...s, ciclo: primo + i })))]);
  const energia = profilo.obiettivoAttivo?.energia ?? ENERGIA_PER_OBIETTIVO.definizione;
  const tappe: Tappa[] = [];
  if (sediTest.length) tappe.push({ modulo: 'test', obiettivo: 'definizione', cicli: 1, energia });
  if (piano.rientro) tappe.push({ modulo: 'rientro', obiettivo: 'definizione', cicli: piano.rientro, energia, fase: 'fase1', bloccoRif: 1 });
  tappe.push({ modulo: 'preservazione', obiettivo: 'definizione', cicli: seq.length, energia, cicliPreservazione: seq });
  return {
    id,
    numero,
    stato: sediTest.length ? 'test' : 'in_corso',
    contenitore_id: gen.settimana.contenitore.id,
    sedute,
    test,
    correzioni: {},
    parametri: { ...parametri, priorita: [...parametri.priorita], esclusi: [...parametri.esclusi] },
    creato: new Date().toISOString(),
    modulo: 'preservazione',
    tappe,
  };
}

/** L'esercizio ha un carico nel profilo, misurato nel modo che serve (per i fondamentali: un massimale). */
function haCarico(e: EsercizioSeduta, carichi: Record<string, CaricoProfilo>, promossi: string[] = []): boolean {
  const c = carichi[chiaveCarico(e)] ?? carichi[e.esercizio_id];
  return modoTest(e, promossi) === 'stima' ? (c?.massimale ?? 0) > 0 : c?.modo === 'serie_unica';
}

/** Sequenza dei cicli di un blocco di Dimagrimento, dalle tappe salvate (indipendente dalle sedute). */
function tappePreservazione(b: Blocco): { test: boolean; rientro: number; seq: CicloPreservazione[] } | undefined {
  const seq = b.tappe?.find((t) => t.modulo === 'preservazione')?.cicliPreservazione;
  if (!seq?.length) return undefined;
  return { test: Boolean(b.tappe?.some((t) => t.modulo === 'test')), rientro: b.tappe?.find((t) => t.modulo === 'rientro')?.cicli ?? 0, seq };
}

/**
 * Rigenera le sedute future di un blocco di Dimagrimento (30/11): dal confine di ciclo, con la stessa sequenza di cicli
 * (test, rientro, 77/82/S). Se i nuovi parametri portano esercizi senza carico, prima dei cicli nuovi si aggiunge un
 * test breve. Sedute già iniziate, carichi e massimali restano.
 */
export function rigeneraPreservazione(blocco: Blocco, nuovi: ParametriGeneratore, profilo: ProfiloModulo): Blocco {
  const tappe = tappePreservazione(blocco);
  if (!tappe) return blocco;
  const daCiclo = primoCicloModificabile(blocco);
  const conservate = blocco.sedute.filter((s) => s.ciclo < daCiclo);
  const ponte = blocco.sedute.some((s) => s.cicloTipo === 'ponte');
  const gen = sedutePreservazione(nuovi, profilo, schemaCicli(tappe.rientro, tappe.seq, ponte), tappe.rientro > 0, blocco.numero);
  // I test brevi aggiunti da una rigenerazione precedente sono cicli in più: non contano nella sequenza.
  const aggiunto = (s: Seduta) => Boolean(s.testBreve) && !(tappe.test && s.ciclo === 1);
  const cicliFatti = new Set(conservate.filter((s) => !aggiunto(s)).map((s) => s.ciclo)).size;
  const testIniziale = tappe.test && cicliFatti === 0;
  const lavoro = gen.lavoro.slice(Math.max(0, cicliFatti - (tappe.test ? 1 : 0)));
  const carichi = profilo.carichi ?? {};
  const promossi = profilo.fondamentali_promossi ?? [];
  const daFare = new Set(conservate.filter((s) => s.fase === 'test' && s.stato !== 'completata').flatMap((s) => s.esercizi.map(chiaveCarico)));
  const test = { ...blocco.test };
  const dalProfilo = testDalProfilo(carichi);
  const usati = new Set(lavoro.flat().flatMap((s) => s.esercizi.flatMap((e) => [chiaveCarico(e), e.eredita_da ?? ''])));
  const haNelBlocco = (e: EsercizioSeduta): boolean => {
    const t = testDi(e, test);
    if (modoTest(e, promossi) === 'stima') return t?.modo === 'stima' && (t.rm1 ?? 0) > 0;
    return t?.modo === 'serie_unica' || blocco.carichiCorrenti?.[chiaveCarico(e)]?.kg !== undefined;
  };
  const ha = (e: EsercizioSeduta): boolean => {
    const chiave = chiaveCarico(e);
    if (!usati.has(chiave) || daFare.has(chiave) || haNelBlocco(e)) return true;
    if (!haCarico(e, carichi, promossi)) return false;
    const k = dalProfilo[chiave] ? chiave : e.esercizio_id;
    test[k] = dalProfilo[k];
    return true;
  };
  const completo = testIniziale && !blocco.sedute.some((s) => s.testBreve);
  const sediTest = completo ? gen.test : testBreve(mancantiDi(gen.test, ha), gen.test[0]);
  const nuove = [...sediTest.map((s) => ({ ...s, ciclo: daCiclo })), ...lavoro.flatMap((c, i) => c.map((s) => ({ ...s, ciclo: daCiclo + (sediTest.length ? 1 : 0) + i })))];
  const sedute = numera(blocco.id, conservate, nuove);
  const prossima = sedute.find((s) => s.stato !== 'completata');
  return {
    ...blocco,
    sedute,
    test,
    stato: !prossima ? 'completato' : prossima.fase === 'test' ? 'test' : 'in_corso',
    parametri: { ...nuovi },
    parametriInAttesa: undefined,
    contenitore_id: gen.settimana.contenitore.id,
  };
}

/** Rigenera le sedute future secondo il modulo del blocco. */
export function rigeneraPiano(blocco: Blocco, nuovi: ParametriGeneratore, profilo: ProfiloModulo): Blocco {
  return blocco.modulo === 'preservazione' ? rigeneraPreservazione(blocco, nuovi, profilo) : rigeneraSeduteFuture(blocco, nuovi, profilo);
}

/**
 * Blocco di Dimagrimento rovinato dal difetto precedente al 30/11 (rigenerato come blocco di Massa): le sedute di lavoro
 * non hanno più il modulo, oppure c'è una Fase 3, che nel Dimagrimento non esiste.
 */
export function pianoRovinato(b: Blocco): boolean {
  return b.modulo === 'preservazione' && Boolean(tappePreservazione(b)) && b.sedute.some((s) => s.stato === 'futura' && (s.fase === 'fase3' || (s.fase !== 'test' && !s.modulo)));
}

/**
 * Dimagrimento da un profilo esistente (§4.3): senza nessun carico test completo; con i carichi, test breve dei soli
 * esercizi che ne sono privi (nessun test se ci sono tutti). La regola di avvio decide il rientro.
 */
export function avvioDimagrimento(parametri: ParametriGeneratore, profilo: ProfiloModulo, obiettivo: ObiettivoAttivo, numero: number, ponte: boolean): Blocco {
  const carichi = profilo.carichi ?? {};
  const p: ProfiloModulo = { ...profilo, obiettivoAttivo: obiettivo };
  const rientro = serveRientro(obiettivo, carichi);
  if (!Object.keys(carichi).length) return nuovoBloccoPreservazione(parametri, p, obiettivo.settimane, true, numero, false, rientro);
  const breve = nuovoBloccoPreservazione(parametri, p, obiettivo.settimane, 'breve', numero, ponte, rientro);
  return breve.sedute.some((s) => s.fase === 'test') ? breve : nuovoBloccoPreservazione(parametri, p, obiettivo.settimane, false, numero, ponte, rientro);
}

/**
 * Blocco di massa o mantenimento, con o senza test; il primo ciclo di lavoro può essere marcato "ponte".
 * Con `cicli` (durata richiesta, Test incluso) il programma è composto su misura (SPEC_PIANIFICATORE v2 §6b);
 * senza, resta il blocco di riferimento intero (o breve) come prima.
 */
export function nuovoBloccoIpertrofia(parametri: ParametriGeneratore, profilo: ProfiloModulo, obiettivo: 'massa' | 'mantenimento', conTest: boolean | 'breve', numero: number, ponte = false, cicli?: number): Blocco {
  const energia = profilo.obiettivoAttivo?.energia ?? ENERGIA_PER_OBIETTIVO[obiettivo];
  if (cicli && cicli > 0) {
    const comp = compongoPiano(cicli, Boolean(conTest), obiettivo, obiettivo === 'mantenimento' ? parametri.bloccoBase ?? 1 : 1);
    const b = nuovoBloccoComposto(parametri, profilo, comp, numero);
    let sedute: Seduta[] = b.sedute.map((s) => ({ ...s, modulo: (s.fase === 'test' ? 'test' : s.fase === 'scarico' ? 'scarico' : obiettivo === 'mantenimento' ? 'mantenimento' : 'ipertrofia') as Seduta['modulo'] }));
    if (ponte) {
      const primo = sedute.find((s) => s.fase !== 'test')?.ciclo;
      sedute = sedute.map((s) => (s.ciclo === primo ? { ...s, cicloTipo: 'ponte' } : s));
    }
    const test = conTest === true ? {} : testDalProfilo(profilo.carichi);
    if (conTest === 'breve') {
      // Test breve (30/11): nel primo ciclo solo gli esercizi del primo blocco che non hanno un carico nel profilo.
      const primoTest = sedute.filter((s) => s.ciclo === 1);
      const nuovoTest = sedute.find((s) => s.ciclo > 1 && s.fase === 'test')?.ciclo ?? Infinity;
      const lavoro = sedute.filter((s) => s.ciclo > 1 && s.ciclo < nuovoTest && s.bloccoRif === comp[0]?.bloccoRif);
      const mancanti = mancantiDi(testDegliUsati(primoTest, lavoro), (e) => haCarico(e, profilo.carichi ?? {}, profilo.fondamentali_promossi));
      if (!mancanti.length) return nuovoBloccoIpertrofia(parametri, profilo, obiettivo, false, numero, ponte, cicli);
      for (const e of mancanti) delete test[chiaveCarico(e)];
      sedute = [...testBreve(mancanti, primoTest[0]), ...sedute.filter((s) => s.ciclo > 1)].map((s, i) => ({ ...s, numero: i + 1, id: `${b.id}-${i + 1}` }));
    }
    const tappe: Tappa[] = comp.map((s) => ({ modulo: s.fase === 'test' ? 'test' : s.fase === 'scarico' ? 'scarico' : obiettivo === 'mantenimento' ? 'mantenimento' : 'ipertrofia', obiettivo, cicli: s.cicli, energia, fase: s.fase, bloccoRif: s.bloccoRif }));
    return { ...b, sedute, stato: sedute[0]?.fase === 'test' ? 'test' : 'in_corso', test, modulo: obiettivo === 'mantenimento' ? 'mantenimento' : 'ipertrofia', tappe };
  }
  const par = { ...parametri, bloccoBreve: obiettivo === 'mantenimento' ? true : parametri.bloccoBreve };
  const b = nuovoBlocco(par, profilo, numero);
  let sedute = b.sedute.map((s) => ({ ...s, modulo: (s.fase === 'test' ? 'test' : s.fase === 'scarico' ? 'scarico' : obiettivo === 'mantenimento' ? 'mantenimento' : 'ipertrofia') as Seduta['modulo'] }));
  if (!conTest) {
    sedute = sedute.filter((s) => s.fase !== 'test').map((s, i) => ({ ...s, numero: i + 1, id: `${b.id}-${i + 1}`, ciclo: s.ciclo - 1 }));
  }
  if (ponte) {
    const primo = sedute.find((s) => s.fase !== 'test')?.ciclo;
    sedute = sedute.map((s) => (s.ciclo === primo ? { ...s, cicloTipo: 'ponte' } : s));
  }
  const cicliLavoro = new Set(sedute.filter((s) => s.fase !== 'test' && s.fase !== 'scarico').map((s) => s.ciclo)).size;
  const tappe: Tappa[] = [];
  if (conTest) tappe.push({ modulo: 'test', obiettivo, cicli: 1, energia });
  tappe.push({ modulo: obiettivo === 'mantenimento' ? 'mantenimento' : 'ipertrofia', obiettivo, cicli: cicliLavoro, energia });
  tappe.push({ modulo: 'scarico', obiettivo, cicli: 1, energia });
  return { ...b, sedute, stato: conTest ? 'test' : 'in_corso', test: conTest ? {} : testDalProfilo(profilo.carichi), modulo: obiettivo === 'mantenimento' ? 'mantenimento' : 'ipertrofia', tappe };
}

/** Profilo donna a sedute ibride (§12b): preset donna a 3 sedute. */
export function eIbrido(parametri: Pick<ParametriGeneratore, 'preset' | 'N'>): boolean {
  return parametri.preset === 'donna_glutei' && parametri.N === 3;
}

/** Parametri con l'obiettivo del profilo ibrido (§12b): "massa" non esiste per lei e vale come mantenimento e costruzione. */
export function parametriPerObiettivo(parametri: ParametriGeneratore, tipo: Obiettivo): ParametriGeneratore {
  if (!eIbrido(parametri)) return parametri;
  return { ...parametri, obiettivoIbrido: tipo === 'definizione' ? 'definizione' : 'mantenimento', bloccoBreve: true, bloccoBase: undefined };
}

/**
 * Blocco del profilo donna a sedute ibride (§12b): stesso piano su misura del Mantenimento (Fase 1, Fase 2, scarico,
 * nuovo test a fine blocco) con le sedute A-B-C. L'obiettivo cambia solo la parte classica e i tempi del circuito.
 */
export function nuovoBloccoIbrido(parametri: ParametriGeneratore, profilo: ProfiloModulo, tipo: Obiettivo, conTest: boolean, numero: number, ponte = false, cicli = 13): Blocco {
  const par = parametriPerObiettivo(parametri, tipo);
  const b = nuovoBloccoIpertrofia(par, profilo, 'mantenimento', conTest, numero, ponte, cicli);
  const obiettivo: Obiettivo = tipo === 'definizione' ? 'definizione' : 'mantenimento';
  const energia = ENERGIA_PER_OBIETTIVO[obiettivo];
  return { ...b, tappe: b.tappe?.map((t) => ({ ...t, obiettivo, energia })) };
}

/** Quale test fa il piano del nuovo obiettivo: tutto, solo gli esercizi senza carico, o la regola del modulo. */
export type TestCambio = 'auto' | 'breve' | 'completo';

/**
 * Piano del nuovo obiettivo con i carichi del profilo (uomo). `auto`: Dimagrimento con test breve; Massa e Mantenimento
 * senza test se i carichi sono recenti. `breve`: si testano solo gli esercizi senza carico. `completo`: settimana di test.
 */
export function pianoDaObiettivo(parametri: ParametriGeneratore, profilo: ProfiloModulo, obiettivo: ObiettivoAttivo, numero: number, ponte: boolean, test: TestCambio = 'auto'): Blocco {
  const p: ProfiloModulo = { ...profilo, obiettivoAttivo: obiettivo };
  const carichi = profilo.carichi ?? {};
  const tutto = test === 'completo' || !Object.keys(carichi).length;
  if (obiettivo.tipo === 'definizione') return tutto ? nuovoBloccoPreservazione(parametri, p, obiettivo.settimane, true, numero, false, serveRientro(obiettivo, carichi)) : avvioDimagrimento(parametri, p, obiettivo, numero, ponte);
  const crea = (conTest: boolean | 'breve', conPonte: boolean) => nuovoBloccoIpertrofia(parametri, p, obiettivo.tipo as 'massa' | 'mantenimento', conTest, numero, conPonte, obiettivo.settimane);
  if (tutto) return crea(true, false);
  if (test === 'breve') return crea('breve', ponte);
  const senza = crea(false, ponte);
  return serveTest(senza, carichi) && !carichiRecenti(carichi) ? crea(true, false) : senza;
}

/**
 * Test di default quando si lascia un blocco: dal Dimagrimento solo gli esercizi senza carico, se i carichi sono in uso
 * (una seduta completata, o un carico aggiornato, nelle ultime 6 settimane). Dopo uno stop più lungo vale la regola normale.
 */
export function testPerCambio(blocco: Pick<Blocco, 'modulo' | 'sedute'> | null | undefined, carichi: Record<string, CaricoProfilo> = {}, adesso = Date.now()): TestCambio {
  if (blocco?.modulo !== 'preservazione') return 'auto';
  const inUso = blocco.sedute.some((s) => s.stato === 'completata' && s.data && adesso - new Date(s.data).getTime() <= 42 * 86_400_000);
  return inUso || carichiRecenti(carichi, 42, adesso) ? 'breve' : 'auto';
}

export interface EsitoCambio {
  /** Blocco in corso, chiuso al confine di ciclo (le sedute oltre vengono tolte). */
  chiuso: Blocco;
  nuovo: Blocco;
  perche: string;
}

/**
 * Cambio di obiettivo (SPEC_PIANIFICATORE §6): chiude il blocco al confine di ciclo (o subito, con `subito`)
 * e apre il blocco del nuovo modulo senza test, primo ciclo "ponte". Carichi del profilo e sedute passate intatti.
 */
export function cambiaObiettivo(blocco: Blocco, profilo: ProfiloModulo, obiettivo: ObiettivoAttivo, subito = false, test: TestCambio = testPerCambio(blocco, profilo.carichi)): EsitoCambio {
  const daCiclo = primoCicloModificabile(blocco);
  const confine = subito ? Math.max(1, daCiclo - 1) : daCiclo - 1;
  const tenute = blocco.sedute.filter((s) => s.ciclo <= confine || s.stato !== 'futura');
  const chiuso: Blocco = { ...blocco, sedute: tenute, stato: 'completato' };
  const parametri = profilo.parametri ?? blocco.parametri;
  const numero = blocco.numero + 1;
  const profiloConObiettivo: ProfiloModulo = { ...profilo, obiettivoAttivo: obiettivo };
  const carichi = profilo.carichi ?? {};
  let nuovo: Blocco;
  if (eIbrido(parametri)) {
    // Profilo ibrido (§12b): si cambia obiettivo in corsa senza rifare il test.
    const tentativo = nuovoBloccoIbrido(parametri, profiloConObiettivo, obiettivo.tipo, false, numero, true, obiettivo.settimane);
    nuovo = serveTest(tentativo, carichi) && !carichiRecenti(carichi) ? nuovoBloccoIbrido(parametri, profiloConObiettivo, obiettivo.tipo, true, numero, false, obiettivo.settimane) : tentativo;
  } else nuovo = pianoDaObiettivo(parametri, profiloConObiettivo, obiettivo, numero, true, test);
  return {
    chiuso,
    nuovo,
    perche: `Il blocco ${blocco.numero} si chiude al ciclo ${confine}; ${nuovo.sedute.some((s) => s.testBreve) ? 'prima un test breve dei soli esercizi senza carico, poi il nuovo modulo ai carichi del profilo.' : nuovo.sedute.some((s) => s.fase === 'test' && s.ciclo === 1) ? 'il nuovo modulo parte con la settimana di test.' : nuovo.sedute[0]?.modulo === 'rientro' ? 'il nuovo modulo parte con il rientro ai carichi del profilo, senza rifare i test.' : 'il nuovo modulo parte con un ciclo ponte ai carichi del profilo, senza rifare i test.'}`,
  };
}

/** Contenitore usato dal modulo, per l'anteprima. */
export function contenitoreModulo(parametri: ParametriGeneratore, numeroBlocco: number) {
  return contenitorePer(parametri.N, parametri.preset, numeroBlocco);
}
