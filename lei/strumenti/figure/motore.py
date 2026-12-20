"""Disegna le figure 3D degli esercizi: manichino a superfici morbide (SDF), attrezzi, luci e ombra a terra.
Solo numpy e Pillow. Assi: x avanti (la figura guarda verso +x), y alto, z lato vicino alla camera. Unità: metri."""
import numpy as np
from PIL import Image

F = np.float32


def V(*a): return np.array(a, dtype=float)
def norm(v): return np.asarray(v, float) / (np.linalg.norm(v) + 1e-9)


PELLE, TOP, LEGG, CAPELLI, SCARPE = (.89, .68, .57), (.30, .25, .33), (.42, .37, .47), (.22, .13, .11), (.93, .92, .95)
ACCIAIO, GOMMA, IMBOTT, TELAIO, CAVO, BANDA, TAPPETO = (.80, .82, .86), (.17, .17, .20), (.25, .24, .29), (.62, .63, .68), (.45, .46, .50), (.98, .36, .58), (.55, .47, .58)
EVID = np.array([1.0, .20, .42])
COSCIA = GAMBA = .42
BRACCIO, AVAMB = .28, .29


def ik(a, t, l1, l2, polo):
    """Articolazione intermedia (ginocchio, gomito) che si piega verso `polo`; l'estremo è accorciato se fuori portata."""
    a, t = np.array(a, float), np.array(t, float)
    d = t - a
    n = np.linalg.norm(d)
    lim = (l1 + l2) * .998
    fuori = max(n - lim, 0)
    if n > lim:
        t = a + d / n * lim
        n = lim
    u = (t - a) / n
    h = (l1 * l1 - l2 * l2 + n * n) / (2 * n)
    p = np.array(polo, float)
    p = norm(p - u * np.dot(p, u))
    return a + u * h + p * np.sqrt(max(l1 * l1 - h * h, 0)), t, fuori


class Scena:
    def __init__(s):
        s.cc, s.ce, s.ac, s.ab, s.ay, s.muscoli, s.avvisi = [], [], [], [], [], [], []

    # corpo (si fonde in modo morbido)
    def capsula(s, a, b, r1, r2, col): s.cc.append((a, b, r1, r2, col))
    def ellisse(s, c, R, r, col): s.ce.append((c, R, r, col))

    # attrezzi (spigoli netti)
    def tubo(s, a, b, r, col=TELAIO): s.ac.append((V(*a), V(*b), r, col))

    def blocco(s, c, mezzi, col=IMBOTT, ang=0, tondo=.025, R=None):
        g = np.radians(ang)
        if R is None: R = np.array([[np.cos(g), np.sin(g), 0], [-np.sin(g), np.cos(g), 0], [0, 0, 1]])
        s.ab.append((V(*c), R, V(*mezzi), min(tondo, min(mezzi)), col))

    def disco(s, c, asse, r, h, col=GOMMA): s.ay.append((V(*c), norm(asse), r, h, col))

    def bilanciere(s, c, r=.225, mezza=.78):
        c = V(*c)
        s.tubo(c - V(0, 0, mezza), c + V(0, 0, mezza), .014, ACCIAIO)
        for k in (-1, 1):
            s.disco(c + V(0, 0, k * (mezza - .17)), (0, 0, 1), r, .025)
            s.disco(c + V(0, 0, k * (mezza - .17)), (0, 0, 1), r * .32, .032, ACCIAIO)
            s.disco(c + V(0, 0, k * (mezza - .115)), (0, 0, 1), r * .8, .02)

    def manubrio(s, c, asse=(1, 0, 0)):
        c, a = V(*c), norm(asse)
        s.tubo(c - a * .09, c + a * .09, .014, ACCIAIO)
        for k in (-1, 1): s.disco(c + a * k * .105, a, .062, .038)


def corpo(S, anca=(0, .92), busto=0, bacino=None, testa=None, piedi=((0, .08, -.1), (0, .08, .1)), ginocchia=((1, 0, -.1), (1, 0, .1)),
          mani=((.04, .80, -.24), (.04, .80, .24)), gomiti=((-1, 0, -.3), (-1, 0, .3)), punte=(0, 0), apri=12, muscoli='', ruota=None):
    """Posa del corpo. `busto`/`bacino`/`testa`: gradi in avanti dalla verticale. Ordine dei lati: lontano (−z), vicino (+z)."""
    P = V(anca[0], anca[1], 0)
    Mr, Mo = ruota if ruota else (np.eye(3), np.zeros(3))
    elenco = muscoli.split()

    def M(v): return Mr @ np.asarray(v, float) + Mo

    def terna(g):
        g = np.radians(g)
        return V(np.cos(g), -np.sin(g), 0), V(np.sin(g), np.cos(g), 0)

    def assi(f, u): return (Mr @ np.stack([f, u, np.cross(f, u)]).T).T
    def cap(a, b, r1, r2, c): S.capsula(M(a), M(b), r1, r2, c)
    def ell(c, f, u, r, col): S.ellisse(M(c), assi(f, u), r, col)

    def mus(nome, c, f, u, r):
        if nome in elenco: S.muscoli.append((M(c), assi(f, u), np.array(r, float)))

    bacino = busto if bacino is None else bacino
    fp, up = terna(bacino)
    fc, uc = terna(busto)
    fm, um = terna((bacino + busto) / 2)
    ft, ut = terna(busto * .6 if testa is None else testa)
    Z = V(0, 0, 1)
    W = P + up * .10 + um * .07
    C = W + uc * .15
    N = W + uc * .32
    ell(P + up * .01, fp, up, (.100, .115, .160), LEGG)
    ell(W, fm, um, (.082, .13, .118), PELLE)
    ell(C, fc, uc, (.100, .155, .138), TOP)
    cap(N - uc * .045 - Z * .125, N - uc * .045 + Z * .125, .055, .055, PELLE)
    ell(C + uc * .05 - fc * .03, fc, uc, (.075, .12, .15), TOP)
    for k in (-1, 1):
        ell(P - fp * .060 - up * .040 + Z * k * .078, fp, up, (.098, .100, .088), LEGG)
        ell(C + fc * .070 + uc * .035 + Z * k * .066, fc, uc, (.058, .058, .058), TOP)
        mus('glutei', P - fp * .085 - up * .035 + Z * k * .08, fp, up, (.115, .125, .10))
        mus('medio', P - fp * .03 + up * .035 + Z * k * .145, fp, up, (.095, .08, .07))
        mus('dorso', C - fc * .06 - uc * .02 + Z * k * .105, fc, uc, (.09, .17, .085))
        mus('petto', C + fc * .085 + uc * .085 + Z * k * .07, fc, uc, (.07, .075, .085))
        mus('lombari', W - fm * .085 + Z * k * .035, fm, um, (.05, .14, .035))
    mus('alta_schiena', C - fc * .09 + uc * .09, fc, uc, (.06, .10, .13))
    mus('addome', W + fm * .075 + um * .02, fm, um, (.062, .15, .115))
    H = N + ut * .155 + ft * .018
    cap(N - uc * .02, N + ut * .09, .048, .043, PELLE)
    ell(H, ft, ut, (.083, .108, .074), PELLE)
    ell(H + ft * .045 - ut * .045, ft, ut, (.045, .050, .048), PELLE)
    ell(H - ft * .022 + ut * .022, ft, ut, (.088, .104, .083), CAPELLI)
    ell(H - ft * .105 + ut * .055, ft, ut, (.048, .048, .048), CAPELLI)
    ris = {'P': P, 'H': H, 'ginocchio': [], 'mano': [], 'caviglia': []}
    for i, k in enumerate((-1, 1)):
        # gamba
        A = P - up * .03 + Z * k * .088
        G, Cv, f = ik(A, piedi[i], COSCIA, GAMBA, ginocchia[i])
        if f > .02: S.avvisi.append(f'gamba {k:+d} corta di {f:.2f}')
        d, s = norm(G - A), norm(Cv - G)
        av = G - (A + Cv) / 2
        if np.linalg.norm(av) < .05: av = np.array(ginocchia[i], float)
        avg = norm(av - s * np.dot(av, s))
        av = norm(av - d * np.dot(av, d))
        cap(A, G, .086, .053, LEGG)
        ell(A + (G - A) * .42 + av * .020, av, d, (.070, .17, .070), LEGG)
        cap(G, Cv, .050, .034, LEGG)
        ell(G + (Cv - G) * .30 - avg * .020, avg, s, (.045, .115, .045), LEGG)
        mus('quadricipiti', A + (G - A) * .52 + av * .062, av, d, (.062, .20, .085))
        mus('femorali', A + (G - A) * .55 - av * .062, av, d, (.062, .19, .085))
        interno = norm(-Z * k + d * np.dot(Z * k, d))
        mus('adduttori', A + (G - A) * .38 + interno * .070, interno, d, (.060, .18, .085))
        if punte[i] is None:
            tf = norm(avg * .9 + s * .35)
        else:
            g, o = np.radians(punte[i]), np.radians(apri) * k
            tf = V(np.cos(g) * np.cos(o), np.sin(g), np.cos(g) * np.sin(o))
        giu = norm(s - tf * np.dot(s, tf))
        cap(Cv + giu * .035 - tf * .035, Cv + giu * .045 + tf * .135, .036, .030, SCARPE)
        ris['ginocchio'].append(M(G))
        ris['caviglia'].append(M(Cv))
        # braccio
        B = N - uc * .050 + Z * k * .170
        E, T, f = ik(B, mani[i], BRACCIO, AVAMB, gomiti[i])
        if f > .02: S.avvisi.append(f'braccio {k:+d} corto di {f:.2f}')
        pol = E + (T - E) * .80
        ell(B, fc, uc, (.056, .058, .052), PELLE)
        cap(B, E, .044, .034, PELLE)
        cap(E, pol, .036, .024, PELLE)
        db = norm(E - B)
        av = E - (B + pol) / 2
        av = av - db * np.dot(av, db)
        if np.linalg.norm(av) < .03: av = np.array(gomiti[i], float)
        dietro = norm(av - db * np.dot(av, db))
        ell(B + (E - B) * .5 - dietro * .012, dietro, db, (.038, .085, .038), PELLE)
        asse = norm(T - E)
        lato = np.cross(Z, asse)
        lato = norm(lato) if np.linalg.norm(lato) > .05 else V(1, 0, 0)
        ell(T, asse, lato, (.048, .036, .030), PELLE)
        mus('bicipiti', B + (E - B) * .55 - dietro * .035, dietro, db, (.040, .115, .055))
        mus('tricipiti', B + (E - B) * .50 + dietro * .035, dietro, db, (.040, .125, .055))
        mus('spalle', B + Z * k * .022 + uc * .01, fc, uc, (.080, .080, .062))
        mus('spalle_dietro', B + Z * k * .010 - fc * .045, fc, uc, (.050, .070, .065))
        ris['mano'].append(M(T))
    return ris


# ---------------------------------------------------------------- disegno

def _prep(S):
    def a(L, i): return np.array([x[i] for x in L], F)
    S.Cc = [a(S.cc, i) for i in range(5)]
    S.Ce = [a(S.ce, i) for i in range(4)]
    S.Ac = [a(S.ac, i) for i in range(4)] if S.ac else None
    S.Ab = [a(S.ab, i) for i in range(5)] if S.ab else None
    S.Ay = [a(S.ay, i) for i in range(5)] if S.ay else None


def _caps(p, A, B, r1, r2):
    ba = B - A
    pa = p[:, None] - A
    h = np.clip((pa * ba).sum(-1) / (ba * ba).sum(-1), 0, 1)
    q = pa - ba * h[..., None]
    return np.sqrt((q * q).sum(-1)) - (r1 + (r2 - r1) * h)


def _corpo(p, S):
    d1 = _caps(p, *S.Cc[:4])
    q = np.einsum('mij,nmj->nmi', S.Ce[1], p[:, None] - S.Ce[0])
    k0 = np.sqrt(((q / S.Ce[2]) ** 2).sum(-1))
    k1 = np.sqrt(((q / S.Ce[2] ** 2) ** 2).sum(-1)) + 1e-6
    return np.concatenate([d1, k0 * (k0 - 1) / k1], 1)


def _attrezzi(p, S):
    D = []
    if S.Ac: D.append(_caps(p, S.Ac[0], S.Ac[1], S.Ac[2], S.Ac[2]))
    if S.Ab:
        q = np.abs(np.einsum('mij,nmj->nmi', S.Ab[1], p[:, None] - S.Ab[0])) - S.Ab[2] + S.Ab[3][:, None]
        D.append(np.sqrt((np.maximum(q, 0) ** 2).sum(-1)) + np.minimum(q.max(-1), 0) - S.Ab[3])
    if S.Ay:
        q = p[:, None] - S.Ay[0]
        h = (q * S.Ay[1]).sum(-1)
        r = np.sqrt(np.maximum((q * q).sum(-1) - h * h, 0))
        a, b = r - S.Ay[2] + .008, np.abs(h) - S.Ay[3] + .008
        D.append(np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2) + np.minimum(np.maximum(a, b), 0) - .008)
    return np.concatenate(D, 1) if D else np.full((len(p), 1), 9, F)


K = .013  # morbidezza delle giunture del corpo
PEZZO = 12000


def _sd(p, S):
    if not len(p): return np.zeros(0, F)
    out = []
    for i in range(0, len(p), PEZZO):
        q = p[i:i + PEZZO]
        b = _corpo(q, S)
        m = b.min(1)
        out.append(np.minimum(m - K * np.log(np.exp(-(b - m[:, None]) / K).sum(1)), _attrezzi(q, S).min(1)))
    return np.concatenate(out)


def _colore(p, S):
    cb = np.concatenate([S.Cc[4], S.Ce[3]])
    L = [x[-1] for x in (S.Ac, S.Ab, S.Ay) if x]
    ca = np.concatenate(L) if L else np.zeros((1, 3), F)
    out = []
    for i in range(0, len(p), PEZZO):
        q = p[i:i + PEZZO]
        b = _corpo(q, S)
        m = b.min(1, keepdims=True)
        w = np.exp(-(b - m) / .004)
        col = (w[..., None] * cb).sum(1) / w.sum(1, keepdims=True)
        e = np.zeros(len(q), F)
        for c, R, r in S.muscoli:
            k = np.sqrt((((q - c.astype(F)) @ R.T.astype(F) / r.astype(F)) ** 2).sum(1))
            e = np.maximum(e, np.clip((1.12 - k) / .30, 0, 1))
        e = (e * e * (3 - 2 * e))[:, None]
        col = col * (1 - e) + EVID * (.80 + .35 * col.mean(1, keepdims=True)) * e
        a = _attrezzi(q, S)
        ia = a.argmin(1)
        att = a[np.arange(len(q)), ia] < m[:, 0] - .004
        col[att] = ca[ia[att]]
        e[att] = 0
        out.append(np.concatenate([col, att[:, None], e], 1))
    return np.concatenate(out).astype(F)


def _camera(giro, alza):
    g, e = np.radians(giro), np.radians(alza)
    vista = norm(V(np.sin(g) * np.cos(e), np.sin(e), np.cos(g) * np.cos(e)))
    dx = norm(np.cross((0, 1, 0), vista))
    return vista, dx, np.cross(vista, dx)


def inquadra(scene, giro, alza, margine=.06):
    """Centro e mezza larghezza che contengono tutte le scene date (stessa inquadratura per partenza e arrivo)."""
    _, dx, su = _camera(giro, alza)
    L = []

    def agg(p, r):
        x, y = np.dot(p, dx), np.dot(p, su)
        L.extend([(x - r, y - r), (x + r, y + r)])

    for S in scene:
        for a, b, r1, r2, _ in S.cc: agg(a, r1); agg(b, r2)
        for c, _, r, _ in S.ce: agg(c, max(r) * .8)
        for a, b, r, _ in S.ac: agg(a, r); agg(b, r)
        for c, R, m, _, _ in S.ab:
            for k in np.ndindex(2, 2, 2): agg(c + R.T @ (m * (np.array(k) * 2 - 1)), 0)
        for c, _, r, _, _ in S.ay: agg(c, r * .9)
    L = np.array(L)
    lo, hi = L.min(0), L.max(0)
    return (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (hi - lo).max() / 2 * (1 + margine * 2)


def disegna(S, lato=480, aa=2, giro=30, alza=12, quadro=None):
    """Immagine RGBA su fondo trasparente. `giro`: 0 = di profilo, 90 = di fronte."""
    _prep(S)
    vista, dx, su = _camera(giro, alza)
    cx, cy, mz = quadro or inquadra([S], giro, alza)
    n = lato * aa
    u = ((np.arange(n) + .5) / n * 2 - 1) * mz
    X, Y = np.meshgrid(cx + u, cy - u)
    dist = 7.0
    O = dx * cx + su * cy + vista * dist
    D = X.ravel()[:, None] * dx + Y.ravel()[:, None] * su - O
    D = (D / np.linalg.norm(D, axis=1, keepdims=True)).astype(F)
    O = O.astype(F)
    t = np.full(n * n, dist - 1.9, F)
    vivi = np.arange(n * n)
    colpo = np.zeros(n * n, bool)
    for _ in range(90):
        d = _sd(O + D[vivi] * t[vivi, None], S)
        t[vivi] += d * .88
        c = d < .0012
        colpo[vivi[c]] = True
        vivi = vivi[~c & (t[vivi] < dist + 2.0)]
        if not len(vivi): break
    ih = np.where(colpo)[0]
    p = O + D[ih] * t[ih, None]
    N = np.zeros_like(p)
    for v in np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], F): N += v * _sd(p + v * .0015, S)[:, None]
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
    ca = _colore(p, S)
    col, att, ev = ca[:, :3], ca[:, 3], ca[:, 4]
    luce = norm(vista * .75 - dx * .55 + su * .85).astype(F)
    contro = norm(-vista * .55 + dx * .8 + su * .45).astype(F)
    nl = np.clip(N @ luce, 0, 1)
    om, s = np.ones(len(p), F), np.full(len(p), .03, F)
    for _ in range(16):
        d = _sd(p + N * .006 + luce * s[:, None], S)
        om = np.minimum(om, np.clip(9 * d / s, 0, 1))
        s += np.clip(d, .025, .12)
    occ = np.zeros(len(p), F)
    for i, h in enumerate((.02, .05, .10, .17)): occ += np.clip(h - _sd(p + N * h, S), 0, 1) * .62 ** i
    ao = np.clip(1 - 2.6 * occ, .25, 1)
    sp = np.clip(N @ norm(luce + vista).astype(F), 0, 1)
    fres = (1 - np.clip(-(N * D[ih]).sum(1), 0, 1)) ** 3
    lum = (nl * om * .92)[:, None] * np.array([1.0, .97, .93], F) + (ao * (.44 + .14 * N[:, 1]))[:, None] * np.array([.92, .93, 1.0], F)
    c = col ** 2 * lum * 1.18
    c += (np.clip(N @ contro, 0, 1) ** 2 * ao * .30)[:, None] * np.array([1, .82, .90], F) * (.35 + col)
    c += (sp ** 60 * om * np.where(att > .5, .45, .05) + sp ** 14 * om * .06 + fres * ao * .16)[:, None]
    c += (ev * .07)[:, None] * EVID.astype(F)
    c = np.clip(c, 0, None)
    c = c * (1 + c / 6.0) / (1 + c * .55) * 1.28
    img = np.zeros((n * n, 4), F)
    img[ih, :3] = np.clip(c, 0, 1) ** (1 / 2.1)
    img[ih, 3] = 1
    # ombra morbida a terra
    im = np.where(~colpo & (D[:, 1] < -.02))[0]
    q = O + D[im] * (-O[1] / D[im, 1])[:, None]
    q[:, 1] = .002
    vic = np.abs(q).max(1) < 2.4
    im, q = im[vic], q[vic]
    d0, d1 = _sd(q, S), _sd(q + np.array([0, .10, 0], F), S)
    img[im, 3] = np.clip(.46 * np.clip(1 - d0 / .16, 0, 1) ** 2 + .26 * np.clip(1 - d1 / .34, 0, 1) ** 2, 0, .6)
    img[:, :3] *= img[:, 3:]
    img = img.reshape(lato, aa, lato, aa, 4).mean((1, 3))
    al = img[..., 3:]
    img[..., :3] = np.where(al > 0, img[..., :3] / np.maximum(al, 1e-6), 0)
    return Image.fromarray((np.clip(img, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
