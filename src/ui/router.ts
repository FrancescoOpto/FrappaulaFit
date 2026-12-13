import { signal } from '@preact/signals';

// Router a hash: su GitHub Pages evita i 404 delle rotte e funziona offline.

export const rotta = signal<string>(leggi());
/** Rotta da cui si è arrivati alla rotta attuale (per tornare indietro senza giri a vuoto nella cronologia). */
let precedente: string | null = null;
let sostituendo = false;

function leggi(): string {
  const h = location.hash.replace(/^#/, '');
  return h.startsWith('/') ? h : '/';
}

window.addEventListener('hashchange', () => {
  // Una sostituzione (es. esercizio precedente / successivo) non cambia la pagina da cui si era arrivati.
  if (!sostituendo) precedente = rotta.value;
  sostituendo = false;
  rotta.value = leggi();
  window.scrollTo(0, 0);
});

/** Va a `percorso`; con `sostituisci` prende il posto della pagina attuale nella cronologia (niente voce in più). */
export function vai(percorso: string, sostituisci = false): void {
  if (location.hash === '#' + percorso) return;
  if (sostituisci) {
    sostituendo = true;
    location.replace('#' + percorso);
  } else location.hash = percorso;
}

/** Torna a `percorso`: indietro nella cronologia se si arrivava da lì, altrimenti al suo posto. */
export function tornaA(percorso: string): void {
  if (precedente === percorso && history.length > 1) history.back();
  else vai(percorso, true);
}

export function indietro(): void {
  if (history.length > 1) history.back();
  else vai('/');
}

/** Scompone la rotta: "/seduta/abc" → ['seduta', 'abc']. */
export function parti(r: string): string[] {
  return r.split('/').filter(Boolean);
}
