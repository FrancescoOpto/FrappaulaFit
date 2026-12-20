"""Genera le figure degli esercizi.
  python genera.py [id …]                      → lei/public/figure/<id>-1.webp (partenza) e -2.webp (arrivo)
  python genera.py --prova foglio.png [id …]   → un solo foglio di prova, veloce e a bassa risoluzione"""
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')

from PIL import Image, ImageDraw  # noqa: E402
from motore import Scena, disegna, inquadra  # noqa: E402
from pose import ESERCIZI, UNA_SOLA  # noqa: E402

USCITA = Path(__file__).resolve().parents[2] / 'public' / 'figure'


def scena(nome, t):
    f, muscoli, _, _ = ESERCIZI[nome]
    S = Scena()
    f(S, t, muscoli)
    return S


def tempi(nome): return (0,) if nome in UNA_SOLA else (0, 1)


def una(arg):
    nome, t, lato, aa = arg
    _, _, giro, alza = ESERCIZI[nome]
    sc = [scena(nome, x) for x in tempi(nome)]
    return nome, t, disegna(sc[t], lato, aa, giro, alza, inquadra(sc, giro, alza)), sc[t].avvisi


def main():
    arg = sys.argv[1:]
    foglio = None
    if arg and arg[0] == '--prova': foglio, arg = arg[1], arg[2:]
    ids = arg or list(ESERCIZI)
    t0 = time.time()
    with ProcessPoolExecutor(min(12, max(1, (os.cpu_count() or 2) - 4))) as ex:
        ris = list(ex.map(una, [(n, t, 250 if foglio else 480, 1 if foglio else 2) for n in ids for t in tempi(n)]))
    for n, t, _, avvisi in ris:
        for a in avvisi: print('ATTENZIONE', n, t, a)
    if foglio:
        col = 8
        tela = Image.new('RGB', (col * 250, -(-len(ris) // col) * 268), (44, 39, 50))
        penna = ImageDraw.Draw(tela)
        for i, (n, t, im, _) in enumerate(ris):
            x, y = i % col * 250, i // col * 268
            tela.paste(im, (x, y), im)
            penna.text((x + 6, y + 252), f'{n} {t + 1}', fill=(230, 220, 230))
        tela.save(foglio)
    else:
        USCITA.mkdir(parents=True, exist_ok=True)
        for n, t, im, _ in ris: im.save(USCITA / f'{n}-{t + 1}.webp', quality=84, method=6, alpha_quality=85)
    print(f'{len(ris)} figure in {time.time() - t0:.0f} s')


if __name__ == '__main__': main()
