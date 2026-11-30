import { signal, computed, batch } from '@preact/signals';
import type {
  Blocco,
  CaricoCorrente,
  Checkin,
  Esercizio,
  EsercizioSeduta,
  Obiettivo,
  ObiettivoAttivo,
  DatiCorporei,
  CaricoProfilo,
  Impostazioni,
  ParametriGeneratore,
  Profilo,
  RegistroEsercizio,
  RegistroSeduta,
  RisultatoTest,
  Seduta,
  SerieRegistrata,
  Stato,
  TestMode,
} from '../tipi';
import { CHIAVI, type Chiave, caricaMeta, caricaStato, salvaChiave, salvaMeta, cancellaTutto, STATO_VUOTO } from './db';
import { AUTOCORREZIONE_CICLO, AUTOCORREZIONE_SERIE, FATTORE_LAVORO_DEFAULT, RECUPERI_DEFAULT, STRIPPING, tempiCircuito } from '../data/tabelle';
import { nuovoBlocco } from '../motore/generatore';
import { bloccoSuccessivo } from '../motore/composizione';
import { chiaveCarico, prescrizione, testDi } from '../motore/prescrizione';
import { progressioneCircuito, ridistribuisciGiri } from '../motore/circuito';
import { arrotonda, stimaMassimale } from '../motore/carichi';
import { nuovoCaricoCorrente } from '../motore/correnti';
import { valutaRicalcolo } from '../motore/ricalcolo';
import { separaDoppiSalvati } from '../motore/carichiTest';
import { cambiaObiettivo as cambiaObiettivoPuro, carichiRecenti, eIbrido, nuovoBloccoIbrido, nuovoBloccoIpertrofia, nuovoBloccoPreservazione, parametriPerObiettivo, pianoDaObiettivo, rigeneraPiano, serveRientro, serveTest, testPerCambio, type TestCambio } from '../motore/moduli';
import { ENERGIA_PER_OBIETTIVO } from '../motore/pianificatore';
import { ESERCIZI_PER_ID } from '../data/esercizi';

// Stato globale con signals. Ogni mutazione passa da `aggiorna`, che salva la chiave toccata.

export const stato = signal<Stato>({ ...STATO_VUOTO });
export const pronto = signal(false);
export const ultimoSalvataggio = signal<string | null>(null);

export const profilo = computed(() => stato.value.profilo);
export const blocco = computed(() => stato.value.blocco);
/** Impostazioni del profilo con i default per i campi aggiunti dopo (migrazione implicita). */
export function impostazioniDi(p: Profilo | null | undefined): Impostazioni {
  if (!p) return IMPOSTAZIONI_DEFAULT;
  return { ...IMPOSTAZIONI_DEFAULT, ...p.impostazioni, recuperi: { ...RECUPERI_DEFAULT, ...p.impostazioni.recuperi } };
}
export const impostazioni = computed<Impostazioni>(() => impostazioniDi(stato.value.profilo));

export const IMPOSTAZIONI_DEFAULT: Impostazioni = {
  arrotondamento: 0.5,
  fattore_lavoro: FATTORE_LAVORO_DEFAULT,
  recuperi: { ...RECUPERI_DEFAULT },
  suoni: true,
  vibrazione: true,
  notifiche: false,
  stripping: false,
  // Collaudo (SPEC_PIANIFICATORE §11b): attiva di default, da spegnere poi.
  modalita_prova: true,
};

let meta = { modificato: {} as Partial<Record<Chiave, string>>, daInviare: [] as Chiave[] };
const ascoltatori = new Set<(chiavi: Chiave[]) => void>();

/** Chi vuole sapere quando cambiano i dati (es. la sincronizzazione). */
export function suModifica(fn: (chiavi: Chiave[]) => void): () => void {
  ascoltatori.add(fn);
  return () => ascoltatori.delete(fn);
}

export async function avvia(): Promise<void> {
  stato.value = normalizza(await caricaStato());
  meta = await caricaMeta();
  pronto.value = true;
}

/** Adatta i dati salvati da versioni precedenti (nessun carico cambia). */
function normalizza(s: Stato): Stato {
  return s.blocco ? { ...s, blocco: separaDoppiSalvati(s.blocco) } : s;
}

async function aggiorna(mod: Partial<Stato>, chiavi: Chiave[]): Promise<void> {
  stato.value = { ...stato.value, ...mod };
  const ora = new Date().toISOString();
  for (const k of chiavi) {
    await salvaChiave(k, (stato.value as unknown as Record<string, unknown>)[k]);
    meta.modificato[k] = ora;
    if (!meta.daInviare.includes(k)) meta.daInviare.push(k);
  }
  await salvaMeta(meta);
  ultimoSalvataggio.value = ora;
  for (const fn of ascoltatori) fn(chiavi);
}

export function metaSync() {
  return meta;
}
export async function segnaInviate(chiavi: Chiave[]) {
  meta.daInviare = meta.daInviare.filter((k) => !chiavi.includes(k));
  await salvaMeta(meta);
}

/** Sostituisce tutto lo stato (import backup o pull dal server). */
export async function sostituisciStato(nuovo: Stato, chiavi: Chiave[] = [...CHIAVI]): Promise<void> {
  await aggiorna(normalizza(nuovo), chiavi);
}

export async function azzeraTutto(): Promise<void> {
  await cancellaTutto();
  meta = { modificato: {}, daInviare: [] };
  stato.value = { ...STATO_VUOTO };
}

// ---------- Profilo e blocco ----------

/** Blocco iniziale per l'obiettivo attivo (SPEC_PIANIFICATORE §4): massa/mantenimento con test, dimagrimento = test + Preservazione. */
function bloccoPerObiettivo(p: Profilo, numero: number, conTest: boolean, ponte = false, primoAvvio = false): Blocco {
  const ob = p.obiettivoAttivo;
  // Profilo donna a sedute ibride (§12b): Dimagrimento oppure Mantenimento e costruzione, stessa struttura.
  if (eIbrido(p.parametri)) return nuovoBloccoIbrido(p.parametri, p, ob?.tipo ?? 'mantenimento', conTest, numero, ponte, ob?.settimane);
  // Regola di avvio (§4.3): senza allenamento regolare (o senza massimali salvati) prima 3 cicli di Fase 1 del Blocco 1.
  if (ob?.tipo === 'definizione') return nuovoBloccoPreservazione(p.parametri, p, ob.settimane, conTest, numero, ponte, serveRientro(ob, p.carichi, primoAvvio));
  // Massa e Mantenimento: piano su misura per la durata richiesta (SPEC_PIANIFICATORE v2 §6b).
  if (ob?.tipo === 'mantenimento') return nuovoBloccoIpertrofia(p.parametri, p, 'mantenimento', conTest, numero, ponte, ob.settimane);
  return nuovoBloccoIpertrofia(p.parametri, p, 'massa', conTest, numero, ponte, ob?.settimane);
}

/** Stato del blocco dalle sedute: "test" se la prossima seduta è di test (anche a metà piano), "completato" se sono tutte fatte. */
export function statoBlocco(sedute: Seduta[]): Blocco['stato'] {
  const prossima = sedute.find((s) => s.stato !== 'completata');
  if (!prossima) return 'completato';
  return prossima.fase === 'test' ? 'test' : 'in_corso';
}

export async function creaProfilo(nome: string, sesso: 'M' | 'F', parametri: ParametriGeneratore, obiettivo: Obiettivo | ObiettivoAttivo = 'massa', datiCorporei?: DatiCorporei): Promise<void> {
  const ob: ObiettivoAttivo = typeof obiettivo === 'string' ? { tipo: obiettivo, dal: new Date().toISOString(), settimane: obiettivo === 'definizione' ? 4 : obiettivo === 'mantenimento' ? 12 : 17, energia: ENERGIA_PER_OBIETTIVO[obiettivo] } : obiettivo;
  const p: Profilo = {
    id: 'p-' + Date.now().toString(36),
    nome,
    sesso,
    parametri,
    impostazioni: { ...IMPOSTAZIONI_DEFAULT, recuperi: { ...RECUPERI_DEFAULT } },
    creato: new Date().toISOString(),
    sostituzioni: {},
    esercizi_personalizzati: [],
    fondamentali_promossi: [],
    obiettivo: ob.tipo,
    obiettivoAttivo: ob,
    datiCorporei,
    carichi: {},
  };
  const b = bloccoPerObiettivo(p, 1, true, false, true);
  await aggiorna({ profilo: p, blocco: b }, ['profilo', 'blocco']);
}

export async function aggiornaDatiCorporei(d: DatiCorporei): Promise<void> {
  const p = stato.value.profilo;
  if (!p) return;
  await aggiorna({ profilo: { ...p, datiCorporei: d } }, ['profilo']);
}

export async function aggiornaObiettivoAttivo(mod: Partial<ObiettivoAttivo>): Promise<void> {
  const p = stato.value.profilo;
  if (!p?.obiettivoAttivo) return;
  await aggiorna({ profilo: { ...p, obiettivoAttivo: { ...p.obiettivoAttivo, ...mod } } }, ['profilo']);
}

/**
 * Cambio di obiettivo (SPEC_PIANIFICATORE §6): al confine di ciclo (default) o subito. Senza blocco attivo
 * apre direttamente il blocco del nuovo modulo; il test si fa solo se mancano i carichi nel profilo.
 */
export async function cambiaObiettivo(ob: ObiettivoAttivo, quando: 'confine' | 'subito' = 'confine', test: TestCambio = testPerCambio(stato.value.blocco, stato.value.profilo?.carichi)): Promise<string> {
  const p = stato.value.profilo;
  const b = stato.value.blocco;
  if (!p) return '';
  const profiloNuovo: Profilo = { ...p, obiettivo: ob.tipo, obiettivoAttivo: ob, obiettivoInAttesa: undefined, parametri: parametriPerObiettivo(p.parametri, ob.tipo) };
  if (!b || b.stato === 'completato') {
    const numero = (b?.numero ?? 0) + 1;
    const passati = b ? [...stato.value.blocchiPassati, b] : stato.value.blocchiPassati;
    let nuovo: Blocco;
    if (eIbrido(profiloNuovo.parametri)) {
      const tentativo = bloccoPerObiettivo(profiloNuovo, numero, false, false);
      nuovo = serveTest(tentativo, p.carichi) && !carichiRecenti(p.carichi) ? bloccoPerObiettivo(profiloNuovo, numero, true) : tentativo;
    } else {
      // Dal Dimagrimento a un altro modulo il primo ciclo è un ciclo ponte (SPEC_PIANIFICATORE §7.4).
      nuovo = pianoDaObiettivo(profiloNuovo.parametri, profiloNuovo, ob, numero, b?.modulo === 'preservazione' && ob.tipo !== 'definizione', test);
    }
    await aggiorna({ profilo: profiloNuovo, blocco: nuovo, blocchiPassati: passati }, ['profilo', 'blocco', 'blocchiPassati']);
    return 'Nuovo obiettivo avviato.';
  }
  const inCorso = b.sedute.some((s) => s.stato === 'in_corso');
  const cicloAperto = (() => {
    const toccati = b.sedute.filter((s) => s.stato !== 'futura');
    if (!toccati.length) return false;
    const ultimo = Math.max(...toccati.map((s) => s.ciclo));
    return b.sedute.some((s) => s.ciclo === ultimo && s.stato !== 'completata');
  })();
  if (quando === 'confine' && (inCorso || cicloAperto)) {
    await aggiorna({ profilo: { ...p, obiettivoInAttesa: ob } }, ['profilo']);
    return 'Il nuovo obiettivo parte alla fine del ciclo in corso.';
  }
  const esito = cambiaObiettivoPuro(b, profiloNuovo, ob, quando === 'subito', test);
  await aggiorna({ profilo: profiloNuovo, blocco: esito.nuovo, blocchiPassati: [...stato.value.blocchiPassati, esito.chiuso] }, ['profilo', 'blocco', 'blocchiPassati']);
  return esito.perche;
}

/** Passo di carico per "Facile" sull'ultima serie, secondo l'attrezzo (SPEC_PIANIFICATORE §7.2). */
function passoCarico(esercizio_id: string): number {
  const modo = ESERCIZI_PER_ID[esercizio_id]?.carico_modo;
  if (modo === 'manubrio_singolo') return 2;
  if (modo === 'macchina' || modo === 'cavo') return 5;
  return 2.5;
}

function aggiornaProfiloCarichi(p: Profilo, c: CaricoProfilo): Profilo {
  return { ...p, carichi: { ...(p.carichi ?? {}), [c.chiave ?? c.esercizio_id]: c } };
}

export async function aggiornaImpostazioni(mod: Partial<Impostazioni>): Promise<void> {
  const p = stato.value.profilo;
  if (!p) return;
  await aggiorna({ profilo: { ...p, impostazioni: { ...p.impostazioni, ...mod } } }, ['profilo']);
}

export async function aggiornaProfilo(mod: Partial<Pick<Profilo, 'nome' | 'sesso' | 'obiettivo'>>): Promise<void> {
  const p = stato.value.profilo;
  if (!p) return;
  await aggiorna({ profilo: { ...p, ...mod } }, ['profilo']);
}

/** Rimette il piano di Dimagrimento dal prossimo ciclo, se una versione precedente lo aveva rigenerato come Massa. */
export async function ripristinaPianoDimagrimento(): Promise<void> {
  const p = stato.value.profilo;
  const b = stato.value.blocco;
  if (!p || !b) return;
  await aggiorna({ blocco: rigeneraPiano(b, p.parametri, p) }, ['blocco']);
}

/** Cambio di N/T/priorità/esclusi: si applica al confine di ciclo (SPEC §4.7). */
export async function cambiaParametri(nuovi: ParametriGeneratore): Promise<void> {
  const p = stato.value.profilo;
  const b = stato.value.blocco;
  if (!p) return;
  const profiloNuovo = { ...p, parametri: nuovi };
  if (!b || b.stato === 'completato') {
    await aggiorna({ profilo: profiloNuovo }, ['profilo']);
    return;
  }
  const bloccoNuovo = rigeneraPiano(b, nuovi, profiloNuovo);
  await aggiorna({ profilo: profiloNuovo, blocco: bloccoNuovo }, ['profilo', 'blocco']);
}

export async function aggiungiEsercizioPersonalizzato(e: Esercizio): Promise<void> {
  const p = stato.value.profilo;
  if (!p) return;
  await aggiorna({ profilo: { ...p, esercizi_personalizzati: [...p.esercizi_personalizzati, { ...e, personalizzato: true }] } }, ['profilo']);
}

/** Chiude il blocco corrente e ne apre uno nuovo con settimana di test (SPEC §6.1). */
export async function nuovoBloccoSuccessivo(): Promise<void> {
  const p = stato.value.profilo;
  const b = stato.value.blocco;
  if (!p) return;
  const passati = b ? [...stato.value.blocchiPassati, { ...b, stato: 'completato' as const }] : stato.value.blocchiPassati;
  // Massa e Mantenimento alternano i Blocchi 1 e 2; il Blocco 3 è solo per il Dimagrimento (SPEC_PIANIFICATORE §4.3, 31/10).
  const ultimoRif = b ? b.sedute[b.sedute.length - 1]?.bloccoRif ?? (b.numero % 2 === 1 ? 1 : 2) : 2;
  const numero = (b?.numero ?? 0) + 1;
  const nuovo = eIbrido(p.parametri) ? bloccoPerObiettivo(p, numero, true) : nuovoBlocco(p.parametri, p, numero, b ? bloccoSuccessivo(ultimoRif === 3 ? 2 : ultimoRif, 'massa') : 1);
  await aggiorna({ blocco: nuovo, blocchiPassati: passati }, ['blocco', 'blocchiPassati']);
}

// ---------- Test ----------

/**
 * Salva un test (TEST_INIZIO_BLOCCO §2): `stima` = reps e carico della prova → 1RM Brzycki arrotondato;
 * `serie_unica` = N RM fisso e carico di lavoro, usato com'è per tutto il blocco.
 */
export async function salvaTest(esercizio_id: string, kg: number, rip: number, modo: TestMode, rir = 0, rm_test?: number): Promise<void> {
  const b = stato.value.blocco;
  const p = stato.value.profilo;
  if (!b || !p) return;
  const r: RisultatoTest = { esercizio_id, kg, rip, modo };
  const chiave = chiaveCarico({ esercizio_id, rm_test });
  // Stima con ripetizioni di riserva (SPEC_PIANIFICATORE §7.4): reps effettive = reps + RIR.
  if (modo === 'stima') {
    r.rm1 = stimaMassimale(rip, kg, impostazioniDi(p).arrotondamento, rir);
    if (rir > 0) r.rir = rir;
  }
  // Un nuovo test è un nuovo carico base: il carico corrente scelto prima non vale più.
  const carichiCorrenti = { ...(b.carichiCorrenti ?? {}) };
  delete carichiCorrenti[chiave];
  const profiloNuovo = aggiornaProfiloCarichi(p, { esercizio_id, chiave: rm_test ? chiave : undefined, kg, rip, modo, massimale: r.rm1, rir: r.rir, data: new Date().toISOString(), origine: 'test' });
  await aggiorna({ profilo: profiloNuovo, blocco: { ...b, test: { ...b.test, [chiave]: r }, carichiCorrenti } }, ['profilo', 'blocco']);
}

/** Ultimo test dello stesso esercizio nei blocchi passati (suggerimento per il ritest, TEST_INIZIO_BLOCCO §3). */
export function testBloccoPrecedente(chiave: string): RisultatoTest | undefined {
  const passati = stato.value.blocchiPassati;
  for (let i = passati.length - 1; i >= 0; i--) {
    const t = passati[i].test[chiave];
    if (t) return t;
  }
  return undefined;
}

/** Promuove (o retrocede) un esercizio guida a fondamentale: stima + scala RM; rigenera le sedute future. */
export async function promuoviFondamentale(esercizio_id: string, promosso: boolean): Promise<void> {
  const p = stato.value.profilo;
  const b = stato.value.blocco;
  if (!p) return;
  const attuali = p.fondamentali_promossi ?? [];
  const lista = promosso ? [...new Set([...attuali, esercizio_id])] : attuali.filter((x) => x !== esercizio_id);
  const profiloNuovo: Profilo = { ...p, fondamentali_promossi: lista };
  if (!b || b.stato === 'completato') {
    await aggiorna({ profilo: profiloNuovo }, ['profilo']);
    return;
  }
  const bloccoNuovo = rigeneraPiano(b, b.parametri, profiloNuovo);
  // Un test fatto con l'altro modo non vale più: va rifatto. Nel Dimagrimento resta per il ciclo in corso: lo rifà il test breve.
  const test = { ...bloccoNuovo.test };
  const t = test[esercizio_id];
  if (b.modulo !== 'preservazione' && t && t.modo !== (promosso ? 'stima' : 'serie_unica')) delete test[esercizio_id];
  await aggiorna({ profilo: profiloNuovo, blocco: { ...bloccoNuovo, test } }, ['profilo', 'blocco']);
}

/** `chiave` = id dell'esercizio o "id@RM" (`chiaveCarico`). */
export async function rimuoviTest(chiave: string): Promise<void> {
  const b = stato.value.blocco;
  if (!b) return;
  const test = { ...b.test };
  delete test[chiave];
  await aggiorna({ blocco: { ...b, test } }, ['blocco']);
}

// ---------- Sedute ----------

export function sedutaPerId(id: string): Seduta | undefined {
  return stato.value.blocco?.sedute.find((s) => s.id === id);
}

/** La prossima seduta avviabile: la prima non completata (la sequenza non cambia mai, SPEC §3). */
export const prossimaSeduta = computed<Seduta | undefined>(() => stato.value.blocco?.sedute.find((s) => s.stato !== 'completata'));

/** La prossima seduta è sempre avviabile; in modalità prova (§11b) lo è qualsiasi seduta non completata. */
export function avviabile(s: Seduta): boolean {
  if (prossimaSeduta.value?.id === s.id) return true;
  return Boolean(impostazioni.value.modalita_prova) && s.stato !== 'completata';
}

/** True se la seduta è futura e non è la prossima: si apre in anteprima (§11b). */
export function inAnteprima(s: Seduta): boolean {
  return s.stato === 'futura' && prossimaSeduta.value?.id !== s.id;
}

async function salvaSeduta(seduta: Seduta, bloccoMod: Partial<Blocco> = {}): Promise<void> {
  const b = stato.value.blocco;
  if (!b) return;
  const sedute = b.sedute.map((s) => (s.id === seduta.id ? seduta : s));
  await aggiorna({ blocco: { ...b, ...bloccoMod, sedute } }, ['blocco']);
}

/** Avvia la seduta: crea il registro con i valori previsti. */
export async function iniziaSeduta(id: string): Promise<void> {
  const b = stato.value.blocco;
  const p = stato.value.profilo;
  const s = sedutaPerId(id);
  if (!b || !p || !s || s.stato === 'completata') return;
  if (stato.value.registro[id]) {
    if (s.stato !== 'in_corso') await salvaSeduta({ ...s, stato: 'in_corso' });
    return;
  }
  // Fotografia dei carichi all'avvio: serve ad "Annulla seduta" (§11b) per tornare indietro.
  const snapshot = { carichiCorrenti: b.carichiCorrenti, test: b.test, correzioni: b.correzioni, carichi: p.carichi, note: b.note };
  const reg: RegistroSeduta = { seduta_id: id, iniziata: new Date().toISOString(), esercizi: {}, snapshot };
  for (const e of s.esercizi) {
    const pr = prescrizioneDi(e, s);
    const serie: SerieRegistrata[] = [];
    for (let n = 1; n <= pr.serie; n++) serie.push({ n, kg_prev: pr.kg ?? 0, kg_piano: pr.kgPiano, rip_prev: pr.rip, fatta: false, rest_pause: e.rest_pause });
    reg.esercizi[e.slot] = { esercizio_id: e.esercizio_id, serie };
  }
  // Circuito (§12b): i giri di default sono le serie delle stazioni (3, nello scarico 2); si cambiano in seduta.
  const stazioni = s.esercizi.filter((e) => e.circuito);
  if (stazioni.length && s.fase !== 'test') reg.giri = Math.max(...stazioni.map((e) => reg.esercizi[e.slot]?.serie.length ?? 0));
  batch(() => {});
  await aggiorna({ registro: { ...stato.value.registro, [id]: reg } }, ['registro']);
  await salvaSeduta({ ...s, stato: 'in_corso', data: reg.iniziata });
}

export function registroDi(id: string): RegistroSeduta | undefined {
  return stato.value.registro[id];
}

/**
 * Giri del circuito per una seduta in corso (§12b, 2–4). Le stazioni ricevono o perdono i giri non ancora fatti;
 * se con più giri la seduta supera il tetto T, la parte classica perde serie non fatte (dall'ultimo Target o
 * complementare, mai i fondamentali, mai sotto 2) finché rientra. Tornando a meno giri le serie tornano.
 */
export async function impostaGiri(sedutaId: string, giri: number): Promise<void> {
  const reg = stato.value.registro[sedutaId];
  const s = sedutaPerId(sedutaId);
  const b = stato.value.blocco;
  const p = stato.value.profilo;
  if (!reg || !s || !b || !p || s.fase === 'test') return;
  const esito = ridistribuisciGiri(s, reg.esercizi, giri, (e) => prescrizioneDi(e, s), impostazioniDi(p).recuperi, b.parametri.T, tempiCircuito(b.parametri.obiettivoIbrido));
  const notaGiri = esito.tolte ? `Con ${esito.giri} giri la parte classica ha ${esito.tolte} serie in meno, per stare nei ${b.parametri.T}′.` : undefined;
  await aggiorna({ registro: { ...stato.value.registro, [sedutaId]: { ...reg, esercizi: esito.esercizi, giri: esito.giri, notaGiri } } }, ['registro']);
}

/** Chiave del carico corrente: la seconda riga ×12 ha un carico suo, separato dal Target dello stesso esercizio. */
export function chiaveCorrente(e: Pick<EsercizioSeduta, 'esercizio_id' | 'seconda_riga' | 'rm_test'>): string {
  return e.seconda_riga ? `${e.esercizio_id}#2` : chiaveCarico(e);
}

/** Carico corrente di un esercizio nel blocco (SPEC §9.2b). */
export function caricoCorrenteDi(e: Pick<EsercizioSeduta, 'esercizio_id' | 'seconda_riga' | 'rm_test'>): CaricoCorrente | undefined {
  return stato.value.blocco?.carichiCorrenti?.[chiaveCorrente(e)];
}

/** Prescrizione completa di un esercizio in una seduta: test, correzioni, promozioni e carico corrente. */
export function prescrizioneDi(e: EsercizioSeduta, s: Pick<Seduta, 'fase' | 'cicloFase' | 'rigaTabella'>) {
  const b = stato.value.blocco!;
  const p = stato.value.profilo!;
  return prescrizione(e, s, b.test, impostazioniDi(p), b.correzioni[e.esercizio_id] ?? 0, p.fondamentali_promossi ?? [], b.carichiCorrenti?.[chiaveCorrente(e)]);
}

/**
 * Aggiorna una serie (kg/rip/fatta). Autocorrezione in seduta: rip < previste → serie successiva a −5% (SPEC §7).
 * Un kg scritto dall'utente diverso dal precompilato diventa il carico corrente dell'esercizio e precompila
 * le serie rimanenti e le sedute successive (SPEC §9.2b).
 */
export async function aggiornaSerie(sedutaId: string, slot: number, n: number, mod: Partial<SerieRegistrata>): Promise<void> {
  const reg = stato.value.registro[sedutaId];
  const p = stato.value.profilo;
  const b = stato.value.blocco;
  const s = sedutaPerId(sedutaId);
  if (!reg || !p || !b || !s) return;
  const es = reg.esercizi[slot];
  if (!es) return;
  const serie = es.serie.map((x) => (x.n === n ? { ...x, ...mod } : { ...x }));
  const corrente = serie.find((x) => x.n === n)!;
  const prima = es.serie.find((x) => x.n === n)!;
  let carichiCorrenti = b.carichiCorrenti;
  let profiloNuovo = p;
  let test = b.test;
  let note = b.note;
  const esSedutaRiga = s.esercizi.find((e) => e.slot === slot);
  const fondamentale = esSedutaRiga?.ruolo === 'R1' || esSedutaRiga?.ruolo === 'L';

  // Carico scelto dall'utente (non una serie di stripping, non il semplice "fatta" sul precompilato).
  if (mod.kg !== undefined && !corrente.stripping && mod.kg !== prima.kg_prev) {
    const esSeduta = s.esercizi.find((e) => e.slot === slot);
    const ruolo = esSeduta?.ruolo ?? 'C';
    const chiave = chiaveCorrente(esSeduta ?? { esercizio_id: es.esercizio_id });
    const nuovo = nuovoCaricoCorrente(ruolo, mod.kg, prima.kg_piano, sedutaId);
    carichiCorrenti = { ...(b.carichiCorrenti ?? {}) };
    if (nuovo) carichiCorrenti[chiave] = nuovo;
    else delete carichiCorrenti[chiave];
    for (const x of serie) if (x.n > n && !x.fatta && !x.stripping) x.kg_prev = mod.kg;
    corrente.kg_prev = mod.kg;
    // Profilo carichi: il carico scelto a mano diventa il carico corrente dell'esercizio (ruoli a carico fisso).
    if (!fondamentale && esSedutaRiga && !esSedutaRiga.seconda_riga) {
      const prec = p.carichi?.[chiave] ?? b.test[chiave] ?? p.carichi?.[es.esercizio_id] ?? b.test[es.esercizio_id];
      profiloNuovo = aggiornaProfiloCarichi(profiloNuovo, { esercizio_id: es.esercizio_id, chiave: esSedutaRiga.rm_test ? chiave : undefined, kg: prec?.kg ?? mod.kg, rip: prec?.rip ?? corrente.rip_prev, modo: prec?.modo ?? 'serie_unica', caricoCorrente: mod.kg, massimale: (prec as CaricoProfilo | undefined)?.massimale, data: new Date().toISOString(), origine: 'manuale' });
    }
  }
  if (mod.fatta && corrente.rip !== undefined && corrente.rip < corrente.rip_prev) {
    const succ = serie.find((x) => x.n > n && !x.fatta && !x.stripping);
    if (succ && succ.kg === undefined && succ.kg_prev > 0) succ.kg_prev = arrotonda(succ.kg_prev * (1 + AUTOCORREZIONE_SERIE), p.impostazioni.arrotondamento);
  }
  // Ricalcolo del massimale (SPEC_PIANIFICATORE §7.2): peso alzato e ripetizioni completate su un fondamentale.
  // Il giudizio dell'ultima serie arriva dopo "Serie fatta": se cambia, il ricalcolo si rifà dal massimale di prima.
  const giudizioCambiato = mod.sforzo !== undefined && mod.sforzo !== prima.sforzo && corrente.fatta;
  if ((mod.fatta || giudizioCambiato) && fondamentale && !corrente.stripping) {
    const t = b.test[es.esercizio_id];
    const base = corrente.rm1_prima ?? t?.rm1;
    const valida = corrente.kg !== undefined && corrente.rip !== undefined && corrente.kg > (corrente.kg_piano ?? corrente.kg_prev) && corrente.rip >= corrente.rip_prev;
    const rir = corrente.rir ?? (corrente.sforzo === 'facile' ? 2 : corrente.sforzo === 'giusto' ? 1 : 0);
    const esito = valida ? valutaRicalcolo(base, corrente.kg!, corrente.rip!, rir) : undefined;
    const nome = ESERCIZI_PER_ID[es.esercizio_id]?.nome ?? es.esercizio_id;
    const chiave = chiaveCorrente(esSedutaRiga!);
    if (esito?.aggiorna && t) {
      if (esito.stima !== t.rm1) {
        test = { ...b.test, [es.esercizio_id]: { ...t, rm1: esito.stima, rm1_test: t.rm1_test ?? t.rm1 } };
        corrente.rm1_prima = base;
        carichiCorrenti = { ...(carichiCorrenti ?? {}) };
        delete carichiCorrenti[chiave];
        profiloNuovo = aggiornaProfiloCarichi(profiloNuovo, { esercizio_id: es.esercizio_id, kg: corrente.kg!, rip: corrente.rip!, modo: 'stima', massimale: esito.stima, data: new Date().toISOString(), origine: 'ricalcolo' });
        note = [...(b.note ?? []), { data: new Date().toISOString(), testo: `${nome}: nuovo massimale ${esito.stima} kg (era ${base ?? t.rm1}).`, perche: esito.perche }];
      }
    } else if (giudizioCambiato && corrente.rm1_prima !== undefined && t) {
      // Con il nuovo giudizio la serie non giustifica più l'aumento: torna il massimale di prima e il carico scelto.
      const tornato = corrente.rm1_prima;
      test = { ...b.test, [es.esercizio_id]: { ...t, rm1: tornato } };
      corrente.rm1_prima = undefined;
      carichiCorrenti = { ...(carichiCorrenti ?? {}) };
      const scelto = corrente.kg !== undefined ? nuovoCaricoCorrente(esSedutaRiga!.ruolo, corrente.kg, corrente.kg_piano, sedutaId) : undefined;
      if (scelto) carichiCorrenti[chiave] = scelto;
      else delete carichiCorrenti[chiave];
      const pc = profiloNuovo.carichi?.[es.esercizio_id];
      if (pc?.origine === 'ricalcolo') profiloNuovo = aggiornaProfiloCarichi(profiloNuovo, { ...pc, massimale: tornato });
      note = [...(b.note ?? []), { data: new Date().toISOString(), testo: `${nome}: massimale riportato a ${tornato} kg (giudizio cambiato sull'ultima serie).` }];
    }
  }
  // "Facile" sull'ultima serie di Target e complementari: proposta di +1 passo alla seduta successiva.
  // Se poi il giudizio diventa "Giusto" o "Al limite", la proposta si toglie e resta il carico usato oggi.
  if (giudizioCambiato && !fondamentale && esSedutaRiga && !esSedutaRiga.seconda_riga && !corrente.stripping) {
    const ultima = Math.max(...serie.filter((x) => !x.stripping).map((x) => x.n));
    const chiave = chiaveCorrente(esSedutaRiga);
    const kgBase = corrente.kg ?? corrente.kg_prev;
    if (n === ultima && mod.sforzo === 'facile' && kgBase > 0) {
      carichiCorrenti = { ...(carichiCorrenti ?? {}), [chiave]: { kg: arrotonda(kgBase + passoCarico(es.esercizio_id), p.impostazioni.arrotondamento), aggiornato: new Date().toISOString(), seduta_id: sedutaId, origine: 'proposta' } };
    } else if (n === ultima && prima.sforzo === 'facile' && carichiCorrenti?.[chiave]?.origine === 'proposta' && carichiCorrenti[chiave].seduta_id === sedutaId) {
      carichiCorrenti = { ...carichiCorrenti };
      const scelto = corrente.kg !== undefined ? nuovoCaricoCorrente(esSedutaRiga.ruolo, corrente.kg, corrente.kg_piano, sedutaId) : undefined;
      if (scelto) carichiCorrenti[chiave] = scelto;
      else delete carichiCorrenti[chiave];
    }
  }
  const nuovoReg: RegistroSeduta = { ...reg, esercizi: { ...reg.esercizi, [slot]: { ...es, serie } } };
  const bloccoCambiato = carichiCorrenti !== b.carichiCorrenti || test !== b.test || note !== b.note;
  const chiavi: Chiave[] = ['registro', ...(bloccoCambiato ? ['blocco' as const] : []), ...(profiloNuovo !== p ? ['profilo' as const] : [])];
  await aggiorna({ registro: { ...stato.value.registro, [sedutaId]: nuovoReg }, blocco: { ...b, carichiCorrenti, test, note }, profilo: profiloNuovo }, chiavi);
}

/** Torna al carico del piano per un esercizio (SPEC §9.2b punto 5); nella seduta in corso ricalcola le serie non fatte. */
export async function ripristinaCaricoPiano(chiave: string, sedutaId?: string): Promise<void> {
  const b = stato.value.blocco;
  if (!b) return;
  const carichiCorrenti = { ...(b.carichiCorrenti ?? {}) };
  delete carichiCorrenti[chiave];
  const registro = { ...stato.value.registro };
  const reg = sedutaId ? registro[sedutaId] : undefined;
  const sd = sedutaId ? sedutaPerId(sedutaId) : undefined;
  if (reg) {
    const esercizi = { ...reg.esercizi };
    for (const [slot, es] of Object.entries(esercizi)) {
      const esSeduta = sd?.esercizi.find((e) => e.slot === Number(slot));
      if (chiaveCorrente(esSeduta ?? { esercizio_id: es.esercizio_id }) !== chiave) continue;
      esercizi[Number(slot)] = { ...es, serie: es.serie.map((x) => (x.fatta || x.stripping || x.kg_piano === undefined ? x : { ...x, kg_prev: x.kg_piano })) };
    }
    registro[sedutaId!] = { ...reg, esercizi };
  }
  await aggiorna({ blocco: { ...b, carichiCorrenti }, registro }, ['blocco', 'registro']);
}

export async function aggiornaNota(sedutaId: string, slot: number, nota: string): Promise<void> {
  const reg = stato.value.registro[sedutaId];
  if (!reg || !reg.esercizi[slot]) return;
  const nuovoReg: RegistroSeduta = { ...reg, esercizi: { ...reg.esercizi, [slot]: { ...reg.esercizi[slot], nota } } };
  await aggiorna({ registro: { ...stato.value.registro, [sedutaId]: nuovoReg } }, ['registro']);
}

/** Aggiunge la serie di stripping (−20 %) all'esercizio (opzione, SPEC §7 e SPEC_PIANIFICATORE §12b). */
export async function aggiungiStripping(sedutaId: string, slot: number): Promise<void> {
  const reg = stato.value.registro[sedutaId];
  const p = stato.value.profilo;
  if (!reg || !p || !reg.esercizi[slot]) return;
  const es = reg.esercizi[slot];
  if (es.serie.some((x) => x.stripping)) return;
  const ultima = es.serie[es.serie.length - 1];
  const kgBase = ultima.kg ?? ultima.kg_prev;
  const nuova: SerieRegistrata = { n: ultima.n + 1, kg_prev: arrotonda(kgBase * (1 + STRIPPING), p.impostazioni.arrotondamento), rip_prev: ultima.rip_prev, fatta: false, stripping: true };
  const nuovoReg: RegistroSeduta = { ...reg, esercizi: { ...reg.esercizi, [slot]: { ...es, serie: [...es.serie, nuova] } } };
  await aggiorna({ registro: { ...stato.value.registro, [sedutaId]: nuovoReg } }, ['registro']);
}

/** Sostituisce un esercizio nella seduta (SPEC §9.3); `permanente` lo applica anche alle sedute future. */
export async function sostituisciEsercizio(sedutaId: string, slot: number, nuovoId: string, permanente: boolean): Promise<void> {
  const b = stato.value.blocco;
  const p = stato.value.profilo;
  const s = sedutaPerId(sedutaId);
  if (!b || !p || !s) return;
  const es = s.esercizi.find((e) => e.slot === slot);
  if (!es) return;
  const vecchioId = es.esercizio_id;
  const test = { ...b.test };
  // Carico: se l'alternativa ha un test usa quello, altrimenti eredita quello dell'originale (modificabile).
  // In fase di test l'alternativa si testa da sé: niente eredità.
  if (s.fase !== 'test' && !test[nuovoId] && testDi(es, test)) test[nuovoId] = { ...testDi(es, test)!, esercizio_id: nuovoId };
  const carichiCorrenti = { ...(b.carichiCorrenti ?? {}) };
  if (s.fase !== 'test' && !carichiCorrenti[nuovoId] && carichiCorrenti[chiaveCarico(es)]) carichiCorrenti[nuovoId] = { ...carichiCorrenti[chiaveCarico(es)] };

  const aggiornaEs = (sd: Seduta): Seduta => ({ ...sd, esercizi: sd.esercizi.map((e) => ((e.slot === slot || s.testBreve) && chiaveCarico(e) === chiaveCarico(es) ? { ...e, esercizio_id: nuovoId, rm_test: undefined } : e)) });
  const sedute = b.sedute.map((sd) => {
    if (sd.id === sedutaId) return aggiornaEs(sd);
    if (permanente && sd.stato === 'futura' && (sd.giorno === s.giorno || s.testBreve)) return aggiornaEs(sd);
    return sd;
  });
  const profiloNuovo = permanente ? { ...p, sostituzioni: { ...p.sostituzioni, [vecchioId]: nuovoId } } : p;

  // Se la seduta è in corso, ricalcola le serie non ancora fatte.
  const registro = { ...stato.value.registro };
  const reg = registro[sedutaId];
  if (reg && reg.esercizi[slot]) {
    const sd = sedute.find((x) => x.id === sedutaId)!;
    const eNuovo = sd.esercizi.find((e) => e.slot === slot)!;
    const pr = prescrizione(eNuovo, sd, test, impostazioniDi(p), b.correzioni[nuovoId] ?? 0, p.fondamentali_promossi, carichiCorrenti[nuovoId]);
    const serie = reg.esercizi[slot].serie.map((x) => (x.fatta ? x : { ...x, kg_prev: pr.kg ?? 0, kg_piano: pr.kgPiano, rip_prev: pr.rip }));
    registro[sedutaId] = { ...reg, esercizi: { ...reg.esercizi, [slot]: { esercizio_id: nuovoId, serie } } };
  }
  await aggiorna({ profilo: profiloNuovo, blocco: { ...b, sedute, test, carichiCorrenti }, registro }, ['profilo', 'blocco', 'registro']);
}

/** Registro precedente dello stesso esercizio (seduta equivalente del ciclo prima, SPEC §9.2). */
export function registroPrecedente(sedutaId: string, esercizio_id: string): { seduta: Seduta; es: RegistroEsercizio } | undefined {
  const b = stato.value.blocco;
  const s = sedutaPerId(sedutaId);
  if (!b || !s) return undefined;
  const precedenti = b.sedute.filter((x) => x.numero < s.numero && x.stato === 'completata' && x.fase !== 'test').sort((a, c) => c.numero - a.numero);
  for (const sd of precedenti) {
    const reg = stato.value.registro[sd.id];
    if (!reg) continue;
    const es = Object.values(reg.esercizi).find((e) => e.esercizio_id === esercizio_id && e.serie.some((x) => x.fatta));
    if (es) return { seduta: sd, es };
  }
  return undefined;
}

/** Completa la seduta; autocorrezione di ciclo: 2 sedute di fila con rip mancanti → −2,5 % (SPEC §7). */
export async function completaSeduta(id: string): Promise<void> {
  const b = stato.value.blocco;
  const s = sedutaPerId(id);
  if (!b || !s) return;
  const reg = stato.value.registro[id];
  const correzioni = { ...b.correzioni };
  if (reg) {
    for (const es of Object.values(reg.esercizi)) {
      const def = ESERCIZI_PER_ID[es.esercizio_id];
      if (!def?.fondamentale && b.test[es.esercizio_id]?.modo !== 'stima') continue;
      const mancate = es.serie.some((x) => x.fatta && !x.stripping && x.rip !== undefined && x.rip < x.rip_prev);
      if (!mancate) continue;
      const prec = registroPrecedente(id, es.esercizio_id);
      const mancatePrec = prec?.es.serie.some((x) => x.fatta && !x.stripping && x.rip !== undefined && x.rip < x.rip_prev);
      if (mancatePrec) correzioni[es.esercizio_id] = Math.round(((correzioni[es.esercizio_id] ?? 0) + AUTOCORREZIONE_CICLO) * 1000) / 1000;
    }
  }
  // Doppia progressione del circuito (§12b) [Ipotesi]: 15 ripetizioni in tutti i giri → +1 passo la volta dopo.
  let carichiCorrenti = b.carichiCorrenti;
  const pp = stato.value.profilo;
  if (reg && pp) {
    const nuovi = progressioneCircuito(s, reg.esercizi, passoCarico, impostazioniDi(pp).arrotondamento);
    for (const [eid, kg] of Object.entries(nuovi)) carichiCorrenti = { ...(carichiCorrenti ?? {}), [eid]: { kg, aggiornato: new Date().toISOString(), seduta_id: id, origine: 'proposta' } };
  }
  const sedute = b.sedute.map((x) => (x.id === id ? { ...x, stato: 'completata' as const, data: x.data ?? new Date().toISOString() } : x));
  const registro = reg ? { ...stato.value.registro, [id]: { ...reg, completata: new Date().toISOString() } } : stato.value.registro;
  await aggiorna({ blocco: { ...b, sedute, correzioni, carichiCorrenti, stato: statoBlocco(sedute) }, registro }, ['blocco', 'registro']);
  // Cambio di obiettivo in attesa: si applica appena il ciclo è completo (SPEC_PIANIFICATORE §6).
  const p = stato.value.profilo;
  const cicloCompleto = sedute.filter((x) => x.ciclo === s.ciclo).every((x) => x.stato === 'completata');
  if (p?.obiettivoInAttesa && cicloCompleto) await cambiaObiettivo(p.obiettivoInAttesa, 'subito');
}

export async function impostaCorrezione(esercizio_id: string, frazione: number): Promise<void> {
  const b = stato.value.blocco;
  if (!b) return;
  await aggiorna({ blocco: { ...b, correzioni: { ...b.correzioni, [esercizio_id]: frazione } } }, ['blocco']);
}

/**
 * Annulla una seduta avviata o completata (§11b): cancella il registro, riporta la seduta a "futura" e ripristina
 * carichi correnti, test, correzioni, profilo carichi e note com'erano all'avvio (dalla fotografia).
 */
export async function annullaSeduta(id: string): Promise<void> {
  const b = stato.value.blocco;
  const p = stato.value.profilo;
  const s = sedutaPerId(id);
  if (!b || !p || !s) return;
  const reg = stato.value.registro[id];
  const registro = { ...stato.value.registro };
  delete registro[id];
  const snap = reg?.snapshot;
  const sedute = b.sedute.map((x) => (x.id === id ? { ...x, stato: 'futura' as const, data: undefined } : x));
  const bloccoNuovo: Blocco = {
    ...b,
    sedute,
    stato: statoBlocco(sedute),
    carichiCorrenti: snap ? snap.carichiCorrenti : b.carichiCorrenti,
    test: snap ? snap.test : b.test,
    correzioni: snap ? snap.correzioni : b.correzioni,
    note: snap ? snap.note : b.note,
  };
  const profiloNuovo: Profilo = snap ? { ...p, carichi: snap.carichi } : p;
  await aggiorna({ blocco: bloccoNuovo, registro, profilo: profiloNuovo }, ['blocco', 'registro', 'profilo']);
}

/**
 * Azzera i dati di prova (§11b): tutte le sedute di lavoro tornano "future", i registri spariscono,
 * carichi correnti, correzioni e note si azzerano, i massimali tornano a quelli dell'ultimo test
 * e il profilo carichi viene ricostruito dai test. I test restano. [Ipotesi: la spec parla solo di carichi e massimali;
 * senza riportare indietro anche le sedute il collaudo lascerebbe sedute sporche.]
 */
export async function azzeraDatiProva(): Promise<void> {
  const b = stato.value.blocco;
  const p = stato.value.profilo;
  if (!b || !p) return;
  const test: Record<string, RisultatoTest> = {};
  for (const [id, t] of Object.entries(b.test)) {
    const { rm1_test, ...resto } = t;
    test[id] = { ...resto, rm1: rm1_test ?? t.rm1 };
  }
  const carichi: Record<string, CaricoProfilo> = { ...(p.carichi ?? {}) };
  for (const [chiave, c] of Object.entries(carichi)) {
    const t = test[chiave];
    carichi[chiave] = t
      ? { esercizio_id: c.esercizio_id, chiave: c.chiave, kg: t.kg, rip: t.rip, modo: t.modo, massimale: t.rm1, rir: t.rir, data: c.data, origine: 'test' }
      : { ...c, caricoCorrente: undefined, massimale: c.origine === 'ricalcolo' ? undefined : c.massimale, origine: c.origine === 'ricalcolo' ? 'test' : c.origine };
  }
  const registro = { ...stato.value.registro };
  const sedute = b.sedute.map((x) => {
    if (x.fase === 'test') return x;
    delete registro[x.id];
    return { ...x, stato: 'futura' as const, data: undefined };
  });
  const bloccoNuovo: Blocco = { ...b, sedute, test, carichiCorrenti: {}, correzioni: {}, note: [], stato: statoBlocco(sedute) };
  await aggiorna({ blocco: bloccoNuovo, registro, profilo: { ...p, carichi } }, ['blocco', 'registro', 'profilo']);
}

/** Riapre una seduta completata (per correggere errori). */
export async function riapriSeduta(id: string): Promise<void> {
  const b = stato.value.blocco;
  if (!b) return;
  const sedute = b.sedute.map((x) => (x.id === id ? { ...x, stato: 'in_corso' as const } : x));
  await aggiorna({ blocco: { ...b, sedute, stato: statoBlocco(sedute) } }, ['blocco']);
}

// ---------- Check-in ----------

export async function aggiungiCheckin(c: Checkin): Promise<void> {
  const altri = stato.value.checkin.filter((x) => x.data !== c.data);
  await aggiorna({ checkin: [...altri, c].sort((a, b) => a.data.localeCompare(b.data)) }, ['checkin']);
}

export async function rimuoviCheckin(data: string): Promise<void> {
  await aggiorna({ checkin: stato.value.checkin.filter((x) => x.data !== data) }, ['checkin']);
}

/** Giorni dall'ultima seduta completata (per il consiglio di rientro). */
export const giorniDallUltimaSeduta = computed<number | null>(() => {
  const b = stato.value.blocco;
  if (!b) return null;
  const date = b.sedute.filter((s) => s.stato === 'completata' && s.data).map((s) => new Date(s.data!).getTime());
  if (!date.length) return null;
  return Math.floor((Date.now() - Math.max(...date)) / 86_400_000);
});
