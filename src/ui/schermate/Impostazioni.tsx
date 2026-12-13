import { useState } from 'preact/hooks';
import type { CaricoModo, Classe, Esercizio, Gruppo, Intensita, Obiettivo, ParametriGeneratore, Ruolo, TestMode } from '../../tipi';
import { CARICO_MODO, ESERCIZI, NOMI_GRUPPI, NOMI_RUOLI, ROTAZIONE_GUIDA, esercizio as trovaEsercizio } from '../../data/esercizi';
import { RECUPERI_DEFAULT } from '../../data/tabelle';
import { bloccoRiferimento, eserciziDaTestare, generaSettimana, primoCicloModificabile } from '../../motore/generatore';
import { chiaveCarico, modoTest, ripetizioniTest } from '../../motore/prescrizione';
import { esportaJSON, importaJSON } from '../../store/db';
import {
  aggiornaImpostazioni,
  aggiornaProfilo,
  cambiaObiettivo,
  impostazioni,
  aggiungiEsercizioPersonalizzato,
  azzeraDatiProva,
  azzeraTutto,
  blocco,
  cambiaParametri,
  impostaCorrezione,
  nuovoBloccoSuccessivo,
  profilo,
  promuoviFondamentale,
  rimuoviTest,
  ripristinaCaricoPiano,
  ripristinaPianoDimagrimento,
  salvaTest,
  sostituisciStato,
  stato,
  ultimoSalvataggio,
} from '../../store/stato';
import { accedi, configSync, erroreSync, esci, registrati, salvaConfigSync, sessioneSync, sincronizza, statoSync, ultimaSync } from '../../store/sync';
import { Avviso, Scelte, Testata, formatoData } from '../componenti/comuni';
import { Icona } from '../componenti/IconaEsercizio';
import { Energia } from './Energia';
import { DESCRIZIONE_INTENSITA, DESCRIZIONE_OBIETTIVO_DONNA, NOMI_INTENSITA, NOMI_MODULO, NOMI_OBIETTIVO, NOMI_OBIETTIVO_DONNA, OBIETTIVI_DONNA, nomeObiettivo } from './Setup';
import { ENERGIA_PER_OBIETTIVO, MESI_DURATA, cicliPerObiettivo, mesiDaCicli, percheIbrido, proponiPiano } from '../../motore/pianificatore';
import { NOMI_FASI } from '../../data/tabelle';
import { bloccoSorgente, eIbrido, pianoDaObiettivo, pianoRovinato, serveRientro, testPerCambio, type TestCambio } from '../../motore/moduli';
import { descriviComposizione } from '../../motore/composizione';
import type { ObiettivoAttivo } from '../../tipi';
import { avviaTimer, chiediPermessoNotifiche, sbloccaAudio } from '../timer';
import { vai } from '../router';
import { cercaAggiornamento } from '../aggiornamento';

const GRUPPI: Gruppo[] = ['petto', 'dorso', 'spalle', 'gambe', 'bicipiti', 'tricipiti', 'addome'];
const RUOLI: Ruolo[] = ['R1', 'R2', 'R3', 'L', 'C', 'AB'];
const CLASSI: Classe[] = ['spinta_orizzontale', 'spinta_inclinata', 'spinta_verticale', 'trazione_verticale', 'trazione_orizzontale', 'squat', 'cerniera_anca', 'hip_thrust', 'quadricipiti_isolamento', 'femorali_isolamento', 'bicipiti', 'tricipiti', 'spalle_laterali', 'spalle_posteriori', 'petto_isolamento', 'polpacci', 'addome'];

function Sezione({ id, titolo, aperta, onToggle, children }: { id: string; titolo: string; aperta: boolean; onToggle: () => void; children: preact.ComponentChildren }) {
  return (
    <div class="carta" id={id}>
      <button class="riga spazio" style="background:none;border:0;padding:0;cursor:pointer;text-align:left;color:inherit" onClick={onToggle}>
        <h2>{titolo}</h2>
        <span class="piccolo"><Icona nome={aperta ? 'su' : 'giu'} dimensione={18} /></span>
      </button>
      {aperta ? children : null}
    </div>
  );
}

function Programma() {
  const p = profilo.value!;
  const b = blocco.value;
  const [par, setPar] = useState<ParametriGeneratore>({ ...p.parametri, priorita: [...p.parametri.priorita], esclusi: [...p.parametri.esclusi] });
  const [mostraEsclusi, setMostraEsclusi] = useState(false);
  const [esito, setEsito] = useState<string | null>(null);
  const cambiato = JSON.stringify(par) !== JSON.stringify(p.parametri);
  const dimagrimento = b?.modulo === 'preservazione' && b.stato !== 'completato';
  const anteprima = generaSettimana(par, p, dimagrimento ? bloccoSorgente(par, Boolean(b.tappe?.some((t) => t.modulo === 'rientro')), b.numero) : b && b.stato !== 'completato' ? bloccoRiferimento(b) : b?.numero ?? 1);
  const daCiclo = b ? primoCicloModificabile(b) : 1;
  const applica = async () => {
    await cambiaParametri(par);
    const nuovo = blocco.value;
    const daTestare = nuovo?.sedute.filter((s) => s.testBreve && s.ciclo === daCiclo).reduce((a, s) => a + s.esercizi.length, 0) ?? 0;
    setEsito(b && nuovo && b.stato !== 'completato' ? `Applicato: le sedute dal ciclo ${daCiclo} sono state rigenerate (${nuovo.sedute.length} sedute in totale nel blocco).${daTestare ? ` Prima un test breve: ${daTestare} ${daTestare === 1 ? 'esercizio nuovo' : 'esercizi nuovi'} senza carico.` : ''}` : 'Parametri salvati per il prossimo blocco.');
  };
  return (
    <div class="colonna" style="gap:14px">
      <p class="muto">Le modifiche valgono dal prossimo confine di ciclo: le sedute già fatte e i carichi restano.</p>
      {b && pianoRovinato(b) ? (
        <>
          <Avviso>Il piano di Dimagrimento è stato trasformato in un blocco di Massa da un difetto di una versione precedente. Le sedute fatte e i carichi restano: si rimettono a posto le sedute dal ciclo {daCiclo}.</Avviso>
          <button class="bottone primario pieno" onClick={() => void ripristinaPianoDimagrimento()}>Ripristina il piano di Dimagrimento</button>
        </>
      ) : null}
      <div class="campo"><label>Sedute a settimana</label><Scelte valori={[2, 3, 4, 5]} valore={par.N} onCambia={(N) => setPar({ ...par, N })} /><p class="piccolo">{par.preset === 'donna_glutei' ? 'Default 3: le sedute ibride con circuito esistono a 3 sedute; con altri valori la struttura è quella generica provvisoria.' : 'Default 4: il programma dei video esiste a 4 giorni; con altri valori la struttura è generica (regole nostre).'}</p></div>
      <div class="campo"><label>Minuti per seduta (tetto)</label><Scelte valori={[45, 60, 75, 90]} valore={par.T} onCambia={(T) => setPar({ ...par, T })} /></div>
      <div class="campo">
        <label>Intensità desiderata</label>
        <Scelte valori={['moderata', 'standard', 'alta'] as Intensita[]} valore={par.intensita ?? 'standard'} onCambia={(intensita) => setPar({ ...par, intensita })} etichette={NOMI_INTENSITA} />
        <p class="piccolo">{DESCRIZIONE_INTENSITA[par.intensita ?? 'standard']} I carichi non cambiano mai.</p>
      </div>
      <label class="riga spazio" style="padding:4px 0"><span class="cresce">Tecniche avanzate sui Blocchi 1–2<br /><span class="piccolo">Rest-pause 1×40 sull'ultimo isolamento di bicipiti e tricipiti e seconda riga ×12 sul primo Target, come nel Blocco 3; mai sui fondamentali. Spente di default (prove deboli); l'intensità "alta" le accende da sola.</span></span><input type="checkbox" checked={Boolean(par.tecniche_avanzate)} onChange={(e) => setPar({ ...par, tecniche_avanzate: (e.target as HTMLInputElement).checked })} /></label>
      {p.obiettivoAttivo?.tipo === 'mantenimento' ? <div class="campo"><label>Blocco di riferimento (mantenimento)</label><Scelte valori={[1, 2] as const} valore={par.bloccoBase ?? 1} onCambia={(bloccoBase) => setPar({ ...par, bloccoBase })} etichette={{ 1: 'Blocco 1', 2: 'Blocco 2' }} /></div> : null}
      <div class="campo">
        <label>Gruppi prioritari (max 2)</label>
        <div class="scelte">
          {GRUPPI.filter((g) => g !== 'addome').map((g) => (
            <button type="button" class={`scelta ${par.priorita.includes(g) ? 'attiva' : ''}`} onClick={() => setPar({ ...par, priorita: par.priorita.includes(g) ? par.priorita.filter((x) => x !== g) : par.priorita.length < 2 ? [...par.priorita, g] : par.priorita })}>{NOMI_GRUPPI[g]}</button>
          ))}
        </div>
      </div>
      <button type="button" class="bottone fantasma" onClick={() => setMostraEsclusi(!mostraEsclusi)}>Esercizi esclusi ({par.esclusi.length}) <Icona nome={mostraEsclusi ? 'su' : 'giu'} dimensione={18} /></button>
      {mostraEsclusi ? GRUPPI.map((g) => (
        <div class="colonna">
          <div class="etichetta">{NOMI_GRUPPI[g]}</div>
          <div class="scelte">
            {[...ESERCIZI, ...p.esercizi_personalizzati].filter((e) => e.gruppo === g).map((e) => (
              <button type="button" class={`scelta ${par.esclusi.includes(e.id) ? 'attiva' : ''}`} style="min-height:38px;padding:6px 10px;font-size:14px;font-weight:500" onClick={() => setPar({ ...par, esclusi: par.esclusi.includes(e.id) ? par.esclusi.filter((x) => x !== e.id) : [...par.esclusi, e.id] })}>{par.esclusi.includes(e.id) ? 'via · ' : ''}{e.nome}</button>
            ))}
          </div>
        </div>
      )) : null}
      {anteprima.avvisi.map((a) => <Avviso>{a}</Avviso>)}
      <div class="riga" style="flex-wrap:wrap;gap:6px">
        {GRUPPI.map((g) => <span class="chip">{NOMI_GRUPPI[g]} {anteprima.volume[g]}</span>)}
      </div>
      <button class="bottone primario pieno" disabled={!cambiato} onClick={applica}>{b && b.stato !== 'completato' ? `Applica dal ciclo ${daCiclo}` : 'Salva'}</button>
      {esito ? <Avviso tipo="info">{esito}</Avviso> : null}
    </div>
  );
}

/**
 * Cambio di obiettivo. Con `fine` (fine o chiusura del Dimagrimento) l'obiettivo si sceglie da zero e il piano parte subito.
 */
function CambioObiettivo({ fine = false, onAvviato }: { fine?: boolean; onAvviato?: () => void }) {
  const p = profilo.value!;
  const b = blocco.value;
  const attuale = p.obiettivoAttivo;
  const ibrido = eIbrido(p.parametri);
  const [tipo, setTipo] = useState<Obiettivo>(attuale?.tipo === 'massa' && ibrido ? 'mantenimento' : attuale?.tipo ?? (ibrido ? 'mantenimento' : 'massa'));
  const [mesi, setMesi] = useState<number>(attuale?.mesi ?? 3);
  const settimane = cicliPerObiettivo(tipo, mesi, ibrido);
  const [kgTarget, setKgTarget] = useState(attuale?.kgTarget ? String(attuale.kgTarget) : '');
  const [resistenza, setResistenza] = useState(attuale?.resistenza ?? false);
  const [macchine, setMacchine] = useState(attuale?.preferisciMacchine ?? false);
  const [regolare, setRegolare] = useState(fine || (attuale?.regolare ?? true));
  const [scelto, setScelto] = useState(!fine);
  const [testCompleto, setTestCompleto] = useState(testPerCambio(b, p.carichi) === 'auto');
  // Regola di avvio del Dimagrimento (§4.3): allenamento regolare da almeno 1 mese e massimali salvati, altrimenti rientro.
  const rientro = tipo === 'definizione' && !ibrido && serveRientro({ regolare }, p.carichi);
  const [esito, setEsito] = useState<string | null>(null);
  const [confermaSubito, setConfermaSubito] = useState(false);
  const scegli = (o: Obiettivo) => { setTipo(o); setScelto(true); };
  // L'energia discende dall'obiettivo (v2 §1): non si chiede.
  const energia = ENERGIA_PER_OBIETTIVO[tipo];
  const conCarichi = Object.keys(p.carichi ?? {}).length > 0;
  const testCambio: TestCambio = fine ? (testCompleto ? 'completo' : 'breve') : testPerCambio(b, p.carichi);
  // Test breve (§4.3, 30/11): gli esercizi del nuovo piano che non hanno ancora un carico.
  const vero = !ibrido ? pianoDaObiettivo(p.parametri, p, { tipo, dal: '', settimane: Math.max(1, settimane), energia: ENERGIA_PER_OBIETTIVO[tipo], resistenza, preferisciMacchine: macchine, regolare }, 1, true, testCambio) : null;
  const daTestare = vero ? vero.sedute.filter((s) => s.testBreve).reduce((a, s) => a + s.esercizi.length, 0) : 0;
  const settimanaTest = vero ? vero.sedute.some((s) => s.ciclo === 1 && s.fase === 'test' && !s.testBreve) : !conCarichi;
  const piano = proponiPiano({ obiettivo: ibrido ? 'mantenimento' : tipo, settimane, N: p.parametri.N, carichiRecenti: !settimanaTest, testBreve: daTestare, bloccoBase: ibrido ? 1 : p.parametri.bloccoBase, rientro });
  const nuovo = (): ObiettivoAttivo => ({ tipo, dal: new Date().toISOString(), settimane: Math.max(1, settimane), mesi, energia, kgTarget: tipo === 'definizione' ? parseFloat(kgTarget.replace(',', '.')) || undefined : undefined, resistenza: tipo === 'definizione' ? resistenza : undefined, preferisciMacchine: tipo === 'definizione' ? macchine : undefined, regolare: tipo === 'definizione' && !ibrido ? regolare : undefined, kcalTarget: tipo === attuale?.tipo ? attuale?.kcalTarget : undefined });
  const applica = async (quando: 'confine' | 'subito') => {
    const msg = await cambiaObiettivo(nuovo(), quando);
    setEsito(msg);
    setConfermaSubito(false);
  };
  const avvia = async () => {
    await cambiaObiettivo(nuovo(), 'subito', testCambio);
    onAvviato?.();
  };
  return (
    <div class="colonna" style="gap:12px">
      {attuale && !fine ? <p class="muto">Obiettivo attuale: <b>{nomeObiettivo(attuale.tipo, ibrido)}</b> per {attuale.mesi ?? mesiDaCicli(attuale.settimane)} mesi ({attuale.settimane} settimane){b?.modulo && !ibrido ? ` · modulo ${NOMI_MODULO[b.modulo] ?? b.modulo}` : ''}.</p> : null}
      {p.obiettivoInAttesa && !fine ? <Avviso tipo="info">Cambio in attesa: {nomeObiettivo(p.obiettivoInAttesa.tipo, ibrido)} dal prossimo confine di ciclo.</Avviso> : null}
      {ibrido ? (
        <div class="campo"><label>Obiettivo</label><Scelte valori={OBIETTIVI_DONNA} valore={tipo} onCambia={scegli} etichette={NOMI_OBIETTIVO_DONNA} /><p class="piccolo">{DESCRIZIONE_OBIETTIVO_DONNA[tipo === 'definizione' ? 'definizione' : 'mantenimento']}</p></div>
      ) : (
        <div class="campo"><label>Obiettivo</label><Scelte valori={['massa', 'mantenimento', 'definizione'] as Obiettivo[]} valore={scelto ? tipo : ('' as Obiettivo)} onCambia={scegli} etichette={NOMI_OBIETTIVO} /></div>
      )}
      {!scelto ? <p class="piccolo">Scegli come continuare: l'app prepara il piano con i carichi che hai già.</p> : (<>
      <div class="campo"><label>Per quanto tempo?</label><Scelte valori={[...MESI_DURATA]} valore={mesi} onCambia={setMesi} etichette={{ 3: '3 mesi', 6: '6 mesi', 9: '9 mesi', 12: '12 mesi' }} /><p class="piccolo">{mesi} mesi ≈ {cicliPerObiettivo('massa', mesi)} settimane, {cicliPerObiettivo('massa', mesi) * p.parametri.N} sedute.</p></div>
      {tipo === 'definizione' && !ibrido ? (
        <>
          <div class="campo">
            <label>Ti alleni con regolarità da almeno 1 mese?</label>
            <Scelte valori={['si', 'no']} valore={regolare ? 'si' : 'no'} onCambia={(v) => setRegolare(v === 'si')} etichette={{ si: 'Sì', no: 'No' }} />
            {rientro ? <p class="piccolo">{regolare ? 'Mancano i massimali di panca, squat e stacco: ' : ''}prima 3 settimane di Fase 1 del Blocco 1, poi il Dimagrimento.</p> : null}
          </div>
          <div class="campo"><label>Kg da perdere (facoltativo)</label><input type="number" inputMode="decimal" step="0.5" value={kgTarget} onInput={(e) => setKgTarget((e.target as HTMLInputElement).value)} placeholder="—" /></div>
          <label class="riga spazio" style="padding:4px 0"><span>Allenare anche la resistenza</span><input type="checkbox" checked={resistenza} onChange={(e) => setResistenza((e.target as HTMLInputElement).checked)} /></label>
          <label class="riga spazio" style="padding:4px 0"><span>Preferisci le macchine</span><input type="checkbox" checked={macchine} onChange={(e) => setMacchine((e.target as HTMLInputElement).checked)} /></label>
        </>
      ) : null}
      {fine ? <label class="riga spazio" style="padding:4px 0"><span class="cresce">Rifai la settimana di test completa<br /><span class="piccolo">{testPerCambio(b, p.carichi) === 'auto' ? 'Consigliato: sono passate più di 6 settimane dall\'ultima seduta. ' : ''}Se è spento si usano i carichi che hai già e si testano solo gli esercizi che non ne hanno.</span></span><input type="checkbox" checked={testCompleto} onChange={(e) => setTestCompleto((e.target as HTMLInputElement).checked)} /></label> : null}
      {piano[0] ? (
        <div class="colonna" style="gap:4px">
          {piano[0].composizione ? <p><b>{descriviComposizione(piano[0].composizione)}</b></p> : null}
          {piano[0].tappe?.map((t) => <div class="riga spazio piccolo"><span><b>{ibrido && t.fase ? NOMI_FASI[t.fase] : NOMI_MODULO[t.modulo]}</b>{t.cicliPreservazione ? ` · ${t.cicliPreservazione.filter((c) => c === 'S').length} di scarico` : ''}{t.bloccoRif && !ibrido ? ` · Blocco ${t.bloccoRif}` : ''}</span><span>{t.cicli} {ibrido ? (t.cicli === 1 ? 'settimana' : 'settimane') : t.cicli === 1 ? 'ciclo' : 'cicli'}</span></div>)}
          <p class="piccolo">{ibrido && piano[0].composizione ? percheIbrido(piano[0].composizione, tipo) : piano[0].perche}</p>
        </div>
      ) : null}
      {fine ? <button class="bottone primario pieno" onClick={() => void avvia()}>Avvia: {NOMI_OBIETTIVO[tipo]}, {mesi} mesi</button> : (<>
      <p class="piccolo">Il cambio parte alla fine del ciclo in corso (meglio allo scarico): le sedute fatte e i carichi del profilo restano; {daTestare ? 'prima si fa un test breve dei soli esercizi senza carico.' : settimanaTest ? 'si parte dalla settimana di test.' : 'il primo ciclo del nuovo modulo è un ciclo ponte, senza rifare i test.'}</p>
      <div class="griglia2">
        <button class="bottone primario" onClick={() => applica('confine')}>Al prossimo ciclo</button>
        {!confermaSubito ? <button class="bottone" onClick={() => setConfermaSubito(true)}>Subito…</button> : <button class="bottone pericolo" onClick={() => applica('subito')}>Conferma: subito</button>}
      </div>
      </>)}
      </>)}
      {esito ? <Avviso tipo="info">{esito}</Avviso> : null}
    </div>
  );
}

function Test() {
  const b = blocco.value;
  const p = profilo.value!;
  const [modifica, setModifica] = useState<string | null>(null);
  const [kg, setKg] = useState('');
  const [rip, setRip] = useState('');
  const [rir, setRir] = useState(0);
  if (!b) return null;
  const promossi = p.fondamentali_promossi ?? [];
  const lista = eserciziDaTestare(b).sort((x, y) => GRUPPI.indexOf(x.gruppo) - GRUPPI.indexOf(y.gruppo));
  const guide = Object.values(ROTAZIONE_GUIDA).flat();
  const salva = async (id: string, modo: TestMode, ripFisse: number, rm_test?: number) => {
    const k = parseFloat(kg.replace(',', '.'));
    const r = modo === 'stima' ? parseInt(rip, 10) : ripFisse;
    if (k >= 0 && r > 0) await salvaTest(id, k, r, modo, modo === 'stima' ? rir : 0, rm_test);
    setModifica(null);
  };
  return (
    <div class="colonna" style="gap:6px">
      <p class="muto">Carichi di riferimento del blocco {b.numero}. Correggerli qui ricalcola tutte le sedute future.</p>
      <div class="colonna" style="gap:6px;padding:8px 0">
        <div class="etichetta">Esercizi guida da trattare come fondamentali (stima + scala RM)</div>
        <p class="piccolo">Di default, come nell'app di riferimento, la guida del gruppo (es. military press) è un Target a carico fisso.</p>
        {guide.map((id) => (
          <label class="riga spazio" style="padding:4px 0">
            <span>{trovaEsercizio(id)?.nome ?? id}</span>
            <input type="checkbox" checked={promossi.includes(id)} onChange={(ev) => void promuoviFondamentale(id, (ev.target as HTMLInputElement).checked)} />
          </label>
        ))}
      </div>
      {lista.map((e) => {
        const chiave = chiaveCarico(e);
        const t = b.test[chiave];
        const def = trovaEsercizio(e.esercizio_id, p.esercizi_personalizzati);
        const modo = modoTest(e, promossi);
        const ripFisse = ripetizioniTest(e);
        const corr = b.correzioni[e.esercizio_id] ?? 0;
        const cc = b.carichiCorrenti?.[chiave];
        return (
          <div class="colonna" style="padding:10px 0;border-top:1px solid var(--bordo)">
            <div class="riga spazio">
              <div class="cresce">
                <div style="font-weight:500">{def?.nome ?? e.esercizio_id}</div>
                <div class="piccolo">{NOMI_RUOLI[e.ruolo]} · {modo === 'stima' ? 'stima' : `serie unica ${ripFisse}RM`} · {t ? (t.modo === 'stima' ? `1@${t.rm1} kg (${t.rip}×${t.kg})` : `${t.rip}@${t.kg} kg`) : 'nessun test'}{corr ? ` · correzione ${Math.round(corr * 1000) / 10}%` : ''}{cc ? ` · scelto da te: ${cc.kg !== undefined ? `${cc.kg} kg` : `×${cc.fattore}`}` : ''}</div>
                {cc ? <button class="bottone piccolo fantasma" style="align-self:flex-start;margin-top:4px" onClick={() => void ripristinaCaricoPiano(chiave)}>Ripristina carico del piano</button> : null}
              </div>
              <button class="bottone piccolo" onClick={() => { setModifica(chiave); setKg(t ? String(t.kg) : ''); setRip(t?.modo === 'stima' ? String(t.rip) : '3'); setRir(t?.rir ?? 0); }}>Modifica</button>
            </div>
            {modifica === chiave ? (
              <div class="colonna" style="gap:8px">
                <div class="riga" style="gap:8px">
                  {modo === 'stima' ? (
                    <input type="number" inputMode="numeric" min="1" max="12" value={rip} onInput={(ev) => setRip((ev.target as HTMLInputElement).value)} placeholder="reps" />
                  ) : (
                    <div class="input" style="display:flex;align-items:center;justify-content:center;opacity:.7">{ripFisse} rip</div>
                  )}
                  <input type="number" inputMode="decimal" step="0.5" value={kg} onInput={(ev) => setKg((ev.target as HTMLInputElement).value)} placeholder="kg" />
                  <button class="bottone primario piccolo" style="min-height:46px" onClick={() => salva(e.esercizio_id, modo, ripFisse, e.rm_test)}>Salva</button>
                </div>
                {modo === 'stima' ? <div class="campo"><label>Ripetizioni di riserva</label><Scelte valori={[0, 1, 2, 3, 4]} valore={rir} onCambia={setRir} /></div> : null}
                <div class="riga" style="gap:8px">
                  {corr ? <button class="bottone piccolo fantasma" onClick={() => void impostaCorrezione(e.esercizio_id, 0)}>Azzera correzione</button> : null}
                  {t ? <button class="bottone piccolo fantasma pericolo" onClick={() => { void rimuoviTest(chiave); setModifica(null); }}>Elimina test</button> : null}
                  <button class="bottone piccolo fantasma" onClick={() => setModifica(null)}>Annulla</button>
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function Sync() {
  const [url, setUrl] = useState(configSync.value?.url ?? '');
  const [key, setKey] = useState(configSync.value?.anonKey ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [lavoro, setLavoro] = useState(false);
  const s = sessioneSync.value;
  const azione = async (fn: () => Promise<unknown>) => {
    setLavoro(true);
    setMsg(null);
    try {
      const r = await fn();
      if (typeof r === 'string') setMsg(r);
      setPassword('');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setLavoro(false);
    }
  };
  return (
    <div class="colonna" style="gap:12px">
      <p class="muto">Database gratuito Supabase con due account (uno per persona). Serve un progetto creato su supabase.com con la tabella dello schema in <code>supabase/schema.sql</code>. Funziona anche senza: i dati restano sul telefono.</p>
      {!configSync.value ? (
        <>
          <div class="campo"><label>URL progetto</label><input type="text" value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} placeholder="https://xxxx.supabase.co" autocapitalize="off" /></div>
          <div class="campo"><label>Chiave anon (pubblica)</label><input type="text" value={key} onInput={(e) => setKey((e.target as HTMLInputElement).value)} placeholder="eyJ…" autocapitalize="off" /></div>
          <button class="bottone pieno" disabled={!url.startsWith('https://') || key.length < 20} onClick={() => salvaConfigSync({ url: url.trim(), anonKey: key.trim() })}>Salva configurazione</button>
        </>
      ) : s ? (
        <>
          <p>Connesso come <b>{s.email}</b></p>
          <p class="piccolo">Stato: {statoSync.value}{ultimaSync.value ? ` · ultima sincronizzazione ${new Date(ultimaSync.value).toLocaleString('it-IT')}` : ''}</p>
          {erroreSync.value ? <Avviso tipo="errore">{erroreSync.value}</Avviso> : null}
          <div class="griglia2">
            <button class="bottone primario" onClick={() => void sincronizza()}>Sincronizza ora</button>
            <button class="bottone" onClick={esci}>Esci</button>
          </div>
        </>
      ) : (
        <>
          <p class="piccolo">Progetto: {configSync.value.url} <button class="bottone piccolo fantasma" onClick={() => salvaConfigSync(null)}>cambia</button></p>
          <div class="campo"><label>Email</label><input type="email" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} autocomplete="username" /></div>
          <div class="campo"><label>Password</label><input type="password" value={password} onInput={(e) => setPassword((e.target as HTMLInputElement).value)} autocomplete="current-password" /></div>
          <div class="griglia2">
            <button class="bottone primario" disabled={lavoro || !email || !password} onClick={() => azione(() => accedi(email, password))}>Accedi</button>
            <button class="bottone" disabled={lavoro || !email || password.length < 6} onClick={() => azione(() => registrati(email, password))}>Crea account</button>
          </div>
        </>
      )}
      {msg ? <Avviso tipo="info">{msg}</Avviso> : null}
    </div>
  );
}

function NuovoEsercizio() {
  const [nome, setNome] = useState('');
  const [gruppo, setGruppo] = useState<Gruppo>('petto');
  const [classe, setClasse] = useState<Classe>('spinta_orizzontale');
  const [tipo, setTipo] = useState<'multi' | 'isolamento'>('isolamento');
  const [rip, setRip] = useState<10 | 12 | 14>(12);
  const [caricoModo, setCaricoModo] = useState<CaricoModo>('macchina');
  const [fatto, setFatto] = useState(false);
  const salva = async () => {
    const e: Esercizio = { id: 'x_' + nome.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + Date.now().toString(36), nome: nome.trim(), gruppo, classe, tipo, unilaterale: false, ripetizioni_test: rip, carico_modo: caricoModo, query_youtube: nome.trim() + ' esercizio' };
    await aggiungiEsercizioPersonalizzato(e);
    setNome('');
    setFatto(true);
    setTimeout(() => setFatto(false), 2000);
  };
  return (
    <div class="colonna" style="gap:10px">
      <p class="muto">Un esercizio tuo diventa un'alternativa della classe scelta: comparirà tra le sostituzioni.</p>
      <div class="campo"><label>Nome</label><input type="text" value={nome} onInput={(e) => setNome((e.target as HTMLInputElement).value)} /></div>
      <div class="griglia2">
        <div class="campo"><label>Gruppo</label><select value={gruppo} onChange={(e) => setGruppo((e.target as HTMLSelectElement).value as Gruppo)}>{GRUPPI.map((g) => <option value={g}>{NOMI_GRUPPI[g]}</option>)}</select></div>
        <div class="campo"><label>Classe</label><select value={classe} onChange={(e) => setClasse((e.target as HTMLSelectElement).value as Classe)}>{CLASSI.map((c) => <option value={c}>{c.replace(/_/g, ' ')}</option>)}</select></div>
      </div>
      <div class="griglia2">
        <div class="campo"><label>Tipo</label><Scelte valori={['multi', 'isolamento'] as const} valore={tipo} onCambia={setTipo} etichette={{ multi: 'Multiarticolare', isolamento: 'Isolamento' }} /></div>
        <div class="campo"><label>Ripetizioni di test (riserva)</label><Scelte valori={[10, 12, 14] as const} valore={rip} onCambia={setRip} /></div>
      </div>
      <div class="campo"><label>Come si inserisce il carico</label><select value={caricoModo} onChange={(e) => setCaricoModo((e.target as HTMLSelectElement).value as CaricoModo)}>{(Object.keys(CARICO_MODO) as CaricoModo[]).map((m) => <option value={m}>{CARICO_MODO[m].breve}</option>)}</select></div>
      <button class="bottone pieno" disabled={nome.trim().length < 3} onClick={salva}>{fatto ? 'Aggiunto' : 'Aggiungi'}</button>
      {profilo.value!.esercizi_personalizzati.length ? <p class="piccolo">Tuoi: {profilo.value!.esercizi_personalizzati.map((e) => e.nome).join(', ')}</p> : null}
    </div>
  );
}

/** Controllo manuale degli aggiornamenti dell'app installata. */
function Aggiornamenti() {
  const [msg, setMsg] = useState<string | null>(null);
  const [lavoro, setLavoro] = useState(false);
  return (
    <div class="colonna" style="gap:8px">
      <button class="bottone pieno" disabled={lavoro} onClick={async () => { setLavoro(true); setMsg(await cercaAggiornamento()); setLavoro(false); }}>{lavoro ? 'Controllo…' : 'Cerca aggiornamenti'}</button>
      {msg ? <Avviso tipo="info">{msg}</Avviso> : null}
    </div>
  );
}

export function Impostazioni({ sezione }: { sezione?: string }) {
  void stato.value;
  const p = profilo.value!;
  const b = blocco.value;
  const imp = impostazioni.value;
  const [aperta, setAperta] = useState<string | null>(sezione ?? null);
  const [confermaReset, setConfermaReset] = useState(false);
  const [confermaBlocco, setConfermaBlocco] = useState(false);
  // A fine Dimagrimento si sceglie il nuovo obiettivo: non parte da solo un blocco di Massa (30/11).
  const fineDimagrimento = b?.modulo === 'preservazione' && !eIbrido(p.parametri);
  const [confermaAzzeraProva, setConfermaAzzeraProva] = useState(false);
  const [msgProva, setMsgProva] = useState<string | null>(null);
  const [msgImport, setMsgImport] = useState<string | null>(null);
  const [nome, setNome] = useState(p.nome);
  const toggle = (id: string) => setAperta(aperta === id ? null : id);

  const esporta = () => {
    const blob = new Blob([esportaJSON(stato.value)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `frappaula-fit-${p.nome.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const importa = async (f: File | undefined) => {
    if (!f) return;
    try {
      const nuovo = importaJSON(await f.text());
      await sostituisciStato(nuovo);
      setMsgImport('Backup ripristinato.');
    } catch (e) {
      setMsgImport(e instanceof Error ? e.message : 'File non valido.');
    }
  };
  const notifiche = async (on: boolean) => {
    if (!on) return aggiornaImpostazioni({ notifiche: false });
    const r = await chiediPermessoNotifiche();
    await aggiornaImpostazioni({ notifiche: r === 'granted' });
    if (r !== 'granted') setMsgImport(r === 'non_supportato' ? 'Questo browser non supporta le notifiche (su iPhone servono iOS 16.4+ e app installata in Home).' : 'Permesso negato dal sistema.');
  };

  return (
    <div class="pagina">
      <Testata senzaIndietro />
      <h1>Impostazioni</h1>
      <p class="piccolo">{ultimoSalvataggio.value ? `Ultimo salvataggio ${new Date(ultimoSalvataggio.value).toLocaleTimeString('it-IT')}` : 'Dati salvati sul dispositivo'}</p>

      <Sezione id="profilo" titolo="Profilo" aperta={aperta === 'profilo'} onToggle={() => toggle('profilo')}>
        <div class="campo"><label>Nome</label><div class="riga"><input type="text" value={nome} onInput={(e) => setNome((e.target as HTMLInputElement).value)} /><button class="bottone piccolo" style="min-height:46px" disabled={nome.trim() === p.nome || !nome.trim()} onClick={() => void aggiornaProfilo({ nome: nome.trim() })}>Salva</button></div></div>
        <div class="campo"><label>Profilo</label><Scelte valori={['M', 'F']} valore={p.sesso} onCambia={(v) => void aggiornaProfilo({ sesso: v })} etichette={{ M: 'Uomo', F: 'Donna' }} /><p class="piccolo">Cambia l'accento dei colori e i calcoli dell'energia. Il programma resta quello creato all'avvio: per passare alle sedute dell'altro profilo crea un nuovo profilo.</p></div>
        <div class="campo"><label>Tema</label><Scelte valori={['scuro', 'chiaro'] as const} valore={imp.tema ?? 'scuro'} onCambia={(v) => void aggiornaImpostazioni({ tema: v })} etichette={{ scuro: 'Scuro', chiaro: 'Chiaro' }} /><p class="piccolo">Salvato nel profilo. Su iPhone la barra di stato si adegua alla prossima apertura dell'app.</p></div>
        <button class="bottone fantasma pieno" onClick={() => vai('/nuovo-profilo')}>Crea un nuovo profilo su questo dispositivo…</button>
      </Sezione>

      <Sezione id="obiettivo" titolo="Obiettivo" aperta={aperta === 'obiettivo'} onToggle={() => toggle('obiettivo')}><CambioObiettivo /></Sezione>

      <Sezione id="energia" titolo="Energia" aperta={aperta === 'energia'} onToggle={() => toggle('energia')}><Energia /></Sezione>

      <Sezione id="programma" titolo="Programma" aperta={aperta === 'programma'} onToggle={() => toggle('programma')}><Programma /></Sezione>

      <Sezione id="test" titolo="Test e carichi" aperta={aperta === 'test'} onToggle={() => toggle('test')}>
        <div class="campo"><label>Arrotondamento dei carichi</label><Scelte valori={[0.5, 1, 2.5] as const} valore={imp.arrotondamento} onCambia={(v) => void aggiornaImpostazioni({ arrotondamento: v })} etichette={{ 0.5: '0,5 kg', 1: '1 kg', 2.5: '2,5 kg' }} /></div>
        <div class="campo">
          <label>Fattore di lavoro sul massimale stimato</label>
          <Scelte valori={[0.85, 0.9, 0.95, 1] as const} valore={(imp.fattore_lavoro ?? 0.9) as 0.85 | 0.9 | 0.95 | 1} onCambia={(v) => void aggiornaImpostazioni({ fattore_lavoro: v })} etichette={{ 0.85: '85%', 0.9: '90%', 0.95: '95%', 1: '100%' }} />
          <p class="piccolo">I carichi dei fondamentali sono fattore × massimale stimato × (37 − n)/36. L'app di riferimento usa il 90% (stima 87,5 → 9RM 61,5). Vale per le sedute non ancora iniziate.</p>
        </div>
        <Test />
      </Sezione>

      <Sezione id="timer" titolo="Timer e recuperi" aperta={aperta === 'timer'} onToggle={() => toggle('timer')}>
        <div class="griglia2">
          {RUOLI.map((r) => (
            <div class="campo"><label>{NOMI_RUOLI[r]} ({r})</label><input type="number" inputMode="numeric" step="15" min="30" max="300" value={imp.recuperi[r]} onChange={(e) => { const v = parseInt((e.target as HTMLInputElement).value, 10); if (v >= 15) void aggiornaImpostazioni({ recuperi: { ...imp.recuperi, [r]: v } }); }} /></div>
          ))}
        </div>
        <button class="bottone piccolo fantasma" onClick={() => void aggiornaImpostazioni({ recuperi: { ...RECUPERI_DEFAULT } })}>Ripristina i recuperi di default</button>
        <div class="separatore" />
        <label class="riga spazio" style="padding:6px 0"><span>Suono a fine recupero</span><input type="checkbox" checked={imp.suoni} onChange={(e) => void aggiornaImpostazioni({ suoni: (e.target as HTMLInputElement).checked })} /></label>
        <label class="riga spazio" style="padding:6px 0"><span>Vibrazione</span><input type="checkbox" checked={imp.vibrazione} onChange={(e) => void aggiornaImpostazioni({ vibrazione: (e.target as HTMLInputElement).checked })} /></label>
        <label class="riga spazio" style="padding:6px 0"><span>Notifica di sistema</span><input type="checkbox" checked={imp.notifiche} onChange={(e) => void notifiche((e.target as HTMLInputElement).checked)} /></label>
        <label class="riga spazio" style="padding:6px 0"><span class="cresce">Avviso anche fuori dall'app<br /><span class="piccolo">Durante il recupero l'app tiene acceso l'audio con un segnale che non si sente, così il telefono non la sospende: i bip (e la notifica, se attiva) arrivano anche se passi a un'altra app o spegni lo schermo. Consuma un po' di batteria in più solo durante i recuperi.</span></span><input type="checkbox" checked={imp.suono_sfondo !== false} onChange={(e) => void aggiornaImpostazioni({ suono_sfondo: (e.target as HTMLInputElement).checked })} /></label>
        <p class="piccolo">I bip usano il volume multimediale del telefono (quello della musica), non quello della suoneria. Su iPhone le notifiche funzionano solo con l'app installata in Home (Condividi → Aggiungi a Home) e iOS 16.4 o superiore.</p>
        <button class="bottone pieno" onClick={() => { sbloccaAudio(); avviaTimer(5, 'Prova timer'); }}>Prova: timer di 5 secondi</button>
      </Sezione>

      <Sezione id="opzioni" titolo="Opzioni di allenamento" aperta={aperta === 'opzioni'} onToggle={() => toggle('opzioni')}>
        <label class="riga spazio" style="padding:6px 0"><span class="cresce">Stripping −20% in Fase 2<br /><span class="piccolo">Serie extra a −20% fino al cedimento sull'ultimo esercizio di ogni gruppo (il −30% delle note Keep non era verificato; il libro indica −20%). Spento di default; mai nel circuito e mai in Dimagrimento per lei.</span></span><input type="checkbox" checked={imp.stripping} onChange={(e) => void aggiornaImpostazioni({ stripping: (e.target as HTMLInputElement).checked })} /></label>
        <div class="separatore" />
        <label class="riga spazio" style="padding:6px 0"><span class="cresce">Modalità prova<br /><span class="piccolo">Permette di avviare e completare qualsiasi seduta fuori ordine, per collaudare l'app. Le sedute fatte in prova aggiornano carichi e massimali come quelle vere: usa "Annulla seduta" o il pulsante qui sotto. Attiva di default in questa fase; da spegnere quando ti alleni davvero.</span></span><input type="checkbox" checked={imp.modalita_prova ?? true} onChange={(e) => void aggiornaImpostazioni({ modalita_prova: (e.target as HTMLInputElement).checked })} /></label>
        {!confermaAzzeraProva ? (
          <button class="bottone pieno" onClick={() => setConfermaAzzeraProva(true)}>Azzera dati di prova…</button>
        ) : (
          <div class="colonna" style="gap:8px">
            <p class="muto">Tutte le sedute di lavoro tornano da fare, le serie registrate spariscono, carichi e massimali tornano a quelli dell'ultimo test. I test restano.</p>
            <div class="griglia2">
              <button class="bottone" onClick={() => setConfermaAzzeraProva(false)}>Annulla</button>
              <button class="bottone pericolo" onClick={async () => { await azzeraDatiProva(); setConfermaAzzeraProva(false); setMsgProva('Dati di prova azzerati: carichi e massimali riportati all’ultimo test.'); }}>Sì, azzera</button>
            </div>
          </div>
        )}
        {msgProva ? <Avviso tipo="info">{msgProva}</Avviso> : null}
      </Sezione>

      <Sezione id="esercizi" titolo="Esercizi personalizzati" aperta={aperta === 'esercizi'} onToggle={() => toggle('esercizi')}><NuovoEsercizio /></Sezione>

      <Sezione id="backup" titolo="Backup" aperta={aperta === 'backup'} onToggle={() => toggle('backup')}>
        <p class="muto">Esporta tutto (profilo, programma, test, serie registrate, check-in) in un file JSON. Fallo ogni tanto, soprattutto senza sincronizzazione.</p>
        <button class="bottone primario pieno" onClick={esporta}>Esporta backup</button>
        <label class="bottone pieno" style="cursor:pointer">
          Importa backup…
          <input type="file" accept="application/json,.json" style="display:none" onChange={(e) => void importa((e.target as HTMLInputElement).files?.[0])} />
        </label>
        {msgImport ? <Avviso tipo="info">{msgImport}</Avviso> : null}
      </Sezione>

      <Sezione id="sync" titolo="Sincronizzazione" aperta={aperta === 'sync'} onToggle={() => toggle('sync')}><Sync /></Sezione>

      <Sezione id="blocco" titolo="Blocco" aperta={aperta === 'blocco'} onToggle={() => toggle('blocco')}>
        {b ? <p class="muto">Blocco {b.numero}: {b.sedute.filter((s) => s.stato === 'completata').length}/{b.sedute.length} sedute, iniziato il {formatoData(b.creato)}. Stato: {b.stato === 'test' ? 'settimana di test' : b.stato === 'in_corso' ? 'in corso' : 'completato'}.</p> : null}
        {fineDimagrimento ? (
          b!.stato === 'completato' || confermaBlocco ? (
            <>
              {b!.stato !== 'completato' ? <Avviso>Il Dimagrimento non è finito: restano {b!.sedute.filter((s) => s.stato !== 'completata').length} sedute. Avviando il nuovo piano si chiude qui; le sedute fatte e i carichi restano.</Avviso> : null}
              <h3>Come vuoi continuare?</h3>
              <CambioObiettivo fine onAvviato={() => { setConfermaBlocco(false); vai('/'); }} />
              {b!.stato !== 'completato' ? <button class="bottone fantasma" onClick={() => setConfermaBlocco(false)}>Annulla</button> : null}
            </>
          ) : <button class="bottone pieno" onClick={() => setConfermaBlocco(true)}>Chiudi il Dimagrimento e scegli come continuare…</button>
        ) : (<>
        <p class="piccolo">Il blocco successivo riparte da una nuova settimana di test con gli stessi parametri (modificabili prima in “Programma”). Lo storico delle serie resta nei Progressi.</p>
        {!confermaBlocco ? (
          <button class="bottone pieno" onClick={() => setConfermaBlocco(true)}>Chiudi questo blocco e avvia il {(b?.numero ?? 0) + 1}</button>
        ) : (
          <div class="griglia2">
            <button class="bottone" onClick={() => setConfermaBlocco(false)}>Annulla</button>
            <button class="bottone primario" onClick={async () => { await nuovoBloccoSuccessivo(); setConfermaBlocco(false); vai('/'); }}>Conferma</button>
          </div>
        )}
        </>)}
        {stato.value.blocchiPassati.length ? <p class="piccolo">Blocchi passati: {stato.value.blocchiPassati.map((x) => `B${x.numero} (${x.sedute.filter((s) => s.stato === 'completata').length} sedute)`).join(', ')}</p> : null}
      </Sezione>

      <Sezione id="reset" titolo="Azzera tutto" aperta={aperta === 'reset'} onToggle={() => toggle('reset')}>
        <p class="muto">Cancella profilo, programma e storico da questo dispositivo. I dati sul server (se sincronizzati) non vengono toccati.</p>
        {!confermaReset ? (
          <button class="bottone pericolo pieno" onClick={() => setConfermaReset(true)}>Azzera…</button>
        ) : (
          <div class="griglia2">
            <button class="bottone" onClick={() => setConfermaReset(false)}>Annulla</button>
            <button class="bottone pericolo" onClick={async () => { await azzeraTutto(); vai('/'); }}>Sì, cancella</button>
          </div>
        )}
      </Sezione>

      <Aggiornamenti />
      <p class="piccolo centrato">Frappaula Fit · versione {__APP_VERSION__} · build {__APP_BUILD__}</p>
    </div>
  );
}
