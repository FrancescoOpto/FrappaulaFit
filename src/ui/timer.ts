import { signal, computed } from '@preact/signals';
import { bipFinaliSubito, CODA_S, sequenzaBip, type Bip } from './bip';

// Timer di recupero (SPEC §9.4): basato su timestamp, sopravvive al blocco schermo e al reload.
// A fine recupero: bip (programmati sull'orologio audio all'avvio, con conto alla rovescia), vibrazione e notifica.
// Durante il recupero un segnale audio non udibile tiene viva la pagina in secondo piano (opzione "sfondo").

interface StatoTimer {
  fine: number;
  durata: number;
  etichetta: string;
}

const CHIAVE = 'frappaula-timer';

function leggi(): StatoTimer | null {
  try {
    const v = localStorage.getItem(CHIAVE);
    return v ? (JSON.parse(v) as StatoTimer) : null;
  } catch {
    return null;
  }
}

export const timer = signal<StatoTimer | null>(leggi());
export const adesso = signal(Date.now());
export const rimanente = computed(() => (timer.value ? Math.max(0, Math.ceil((timer.value.fine - adesso.value) / 1000)) : 0));
export const attivo = computed(() => timer.value !== null && rimanente.value > 0);

let opzioni = { suoni: true, vibrazione: true, notifiche: false, sfondo: true };
export function configuraTimer(o: Partial<typeof opzioni>) {
  opzioni = { ...opzioni, ...o };
}

let audio: AudioContext | null = null;
/** Va chiamato da un gesto dell'utente (iOS blocca l'audio altrimenti). */
export function sbloccaAudio(): void {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!audio) audio = new AC();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    /* nessun audio */
  }
}

// Volume generale dei bip. Onda quadra: sugli altoparlanti del telefono si sente molto più del seno a parità di volume.
const VOLUME = 0.8;

function suona(bip: Bip[], base: number): AudioScheduledSourceNode[] {
  if (!audio) return [];
  const nodi: AudioScheduledSourceNode[] = [];
  for (const b of bip) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = 'square';
    o.frequency.value = b.freq;
    const t = base + b.t;
    const v = VOLUME * b.vol;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.01);
    g.gain.setValueAtTime(v, t + b.durata - 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + b.durata);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + b.durata + 0.01);
    nodi.push(o);
  }
  return nodi;
}

/**
 * Segnale di mantenimento: sinusoide a 25 Hz a −50 dB, non udibile. Tiene la pagina "in riproduzione audio",
 * così il telefono non la sospende e i bip programmati suonano anche con l'app in secondo piano o lo schermo spento.
 */
function mantieni(da: number, a: number): AudioScheduledSourceNode | null {
  if (!audio) return null;
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.frequency.value = 25;
  g.gain.value = 0.003;
  o.connect(g).connect(audio.destination);
  o.start(da);
  o.stop(a);
  return o;
}

// Bip della fine corrente già programmati sull'orologio audio (in quel caso il controllo a fine recupero non li ripete).
let programmati: AudioScheduledSourceNode[] = [];
let suonoProgrammato = false;
let generazione = 0;

function annullaProgrammati(): void {
  generazione++;
  for (const n of programmati) {
    try {
      n.stop();
    } catch {
      /* già fermo */
    }
  }
  programmati = [];
  suonoProgrammato = false;
}

async function programmaSuoni(fine: number): Promise<void> {
  annullaProgrammati();
  const mia = generazione;
  if (!audio || !(opzioni.suoni || (opzioni.sfondo && opzioni.notifiche))) return;
  try {
    if (audio.state !== 'running') await audio.resume();
  } catch {
    /* resta sospeso */
  }
  if (mia !== generazione || !audio || audio.state !== 'running') return;
  const mancano = (fine - Date.now()) / 1000;
  if (mancano <= 0) return;
  const ora = audio.currentTime;
  const nodi = opzioni.suoni ? suona(sequenzaBip(mancano), ora) : [];
  if (opzioni.sfondo) {
    const m = mantieni(ora, ora + mancano + CODA_S);
    if (m) nodi.push(m);
  }
  programmati = nodi;
  suonoProgrammato = opzioni.suoni;
}

function beep(): void {
  if (!opzioni.suoni || !audio) return;
  try {
    suona(bipFinaliSubito(), audio.currentTime);
  } catch {
    /* ignora */
  }
}

function vibra(): void {
  if (!opzioni.vibrazione) return;
  try {
    navigator.vibrate?.([300, 150, 300, 150, 500]);
  } catch {
    /* ignora */
  }
}

async function notifica(etichetta: string): Promise<void> {
  if (!opzioni.notifiche || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts: NotificationOptions & { vibrate?: number[] } = { body: etichetta, tag: 'recupero', silent: false, vibrate: [300, 150, 300, 150, 500] };
    if (reg) await reg.showNotification('Recupero finito', opts);
    else new Notification('Recupero finito', opts);
  } catch {
    /* ignora */
  }
}

export async function chiediPermessoNotifiche(): Promise<NotificationPermission | 'non_supportato'> {
  if (typeof Notification === 'undefined') return 'non_supportato';
  if (Notification.permission === 'granted') return 'granted';
  return Notification.requestPermission();
}

let scaduto = false;
let intervallo: number | undefined;

function controlla(): void {
  adesso.value = Date.now();
  const t = timer.value;
  if (!t) return;
  if (t.fine <= adesso.value && !scaduto) {
    scaduto = true;
    if (!suonoProgrammato) beep();
    suonoProgrammato = false;
    vibra();
    void notifica(t.etichetta);
  }
}

function avviaControllo(): void {
  if (intervallo !== undefined) return;
  intervallo = window.setInterval(controlla, 250);
  document.addEventListener('visibilitychange', controlla);
}

export function avviaTimer(secondi: number, etichetta: string): void {
  sbloccaAudio();
  const t: StatoTimer = { fine: Date.now() + secondi * 1000, durata: secondi, etichetta };
  timer.value = t;
  scaduto = false;
  localStorage.setItem(CHIAVE, JSON.stringify(t));
  void programmaSuoni(t.fine);
  avviaControllo();
}

export function fermaTimer(): void {
  timer.value = null;
  scaduto = true;
  annullaProgrammati();
  localStorage.removeItem(CHIAVE);
}

export function aggiungiSecondi(n: number): void {
  const t = timer.value;
  if (!t) return;
  const nuovo = { ...t, fine: Math.max(Date.now(), t.fine) + n * 1000, durata: t.durata + n };
  timer.value = nuovo;
  scaduto = false;
  localStorage.setItem(CHIAVE, JSON.stringify(nuovo));
  void programmaSuoni(nuovo.fine);
}

export function formatoMMSS(s: number): string {
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

// Se c'era un timer in corso al reload, riprende il controllo.
if (timer.value) {
  scaduto = timer.value.fine <= Date.now();
  avviaControllo();
}
