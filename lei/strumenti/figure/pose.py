"""Posizioni di partenza (t=0) e arrivo (t=1) di ogni esercizio della libreria (lei/src/data/esercizi.ts)."""
import numpy as np
from motore import ACCIAIO, BANDA, CAVO, GOMMA, IMBOTT, TAPPETO, TELAIO, Scena, V, corpo, norm

ESERCIZI = {}
UNA_SOLA = {'plank'}


def es(nomi, muscoli, giro=30, alza=12):
    def deco(f):
        for n in nomi.split(): ESERCIZI[n] = (f, muscoli, giro, alza)
        return f
    return deco


def due(x, y, z): return ((x, y, -z), (x, y, z))
def meta(r): return (r['mano'][0] + r['mano'][1]) / 2


def anello(S, r):
    """Banda elastica attorno alle cosce, poco sopra le ginocchia."""
    a, b = r['ginocchio']
    P = r.get('_P', r['P'])
    q = [g + norm(P - g) * .09 for g in (a, b)]
    lato = norm(b - a)
    n = norm(np.cross(norm(P - (a + b) / 2), lato)) * .066
    pti = [q[0] - lato * .064, q[0] + n, q[1] + n, q[1] + lato * .064, q[1] - n, q[0] - n]
    for i in range(6): S.tubo(pti[i], pti[(i + 1) % 6], .016, BANDA)


def colonna(S, x, h=1.9, z=0, largo=.13):
    """Colonna del cavo con il pacco pesi."""
    for k in (-1, 1): S.tubo((x, .03, z + k * largo), (x, h, z + k * largo), .022)
    S.tubo((x, h, z - largo), (x, h, z + largo), .026)
    S.tubo((x - .12, .03, z), (x + .12, .03, z), .03)
    for i in range(6): S.blocco((x, .12 + i * .062, z), (.055, .027, largo - .035), GOMMA, tondo=.008)


def carrucola(S, x, y, z=0): S.disco((x, y, z), (0, 0, 1), .05, .015, ACCIAIO)


def sedile(S, x=0, y=.39, schiena=None):
    S.blocco((x + .06, y - .045, 0), (.2, .045, .19), IMBOTT)
    S.tubo((x + .06, y - .08, 0), (x + .06, .04, 0), .035)
    S.tubo((x - .22, .03, 0), (x + .34, .03, 0), .03)
    if schiena is not None:
        g = np.radians(schiena)
        c = V(x, y + .10, 0) + V(np.sin(g), np.cos(g), 0) * .30 - V(np.cos(g), -np.sin(g), 0) * .165
        S.blocco(c, (.04, .33, .17), IMBOTT, ang=-schiena)
        S.tubo((x - .20, .03, 0), c - V(.03, .05, 0), .028)


def tappeto(S, x=-.15, lung=.85, z=0): S.blocco((x, .01, z), (lung, .01, .33), TAPPETO, tondo=.008)


# ---------- accosciata
@es('squat squat_fermo', 'quadricipiti glutei', 38)
def _(S, t, m):
    mani = due(-.06, 1.36, .34) if t == 0 else due(-.085, .86, .34)
    r = corpo(S, (-.02, .91) if t == 0 else (-.30, .46), 6 if t == 0 else 40, testa=5 if t == 0 else 15, piedi=due(0, .08, .17),
              ginocchia=due(1, .3, .35), apri=22, muscoli=m, mani=mani, gomiti=due(-.6, -1, .1))
    S.bilanciere(meta(r), .20, .72)


@es('squat_sumo_deficit', 'glutei adduttori quadricipiti', 55)
def _(S, t, m):
    for k in (-1, 1): S.blocco((.04, .06, k * .36), (.17, .06, .11), GOMMA, tondo=.015)
    r = corpo(S, (-.02, .95) if t == 0 else (-.14, .56), 8 if t == 0 else 24, testa=4, piedi=due(0, .20, .34), ginocchia=due(1, .2, .9),
              apri=38, muscoli=m, mani=due(.10, .84 if t == 0 else .42, .035), gomiti=due(-.3, 0, 1))
    c = meta(r)
    S.tubo(c + V(0, 0, -.05), c + V(0, 0, .05), .014, ACCIAIO)
    for k in (-1, 1): S.tubo(c + V(0, 0, k * .05), c + V(0, -.07, k * .065), .014, ACCIAIO)
    S.disco(c + V(0, -.15, 0), (0, 0, 1), .095, .075)


@es('pressa', 'quadricipiti glutei', 22)
def _(S, t, m):
    d = V(.74, .67, 0)
    pf = V(0, .36, 0) + d * (.80 if t == 0 else .50)
    S.blocco((-.01, .21, 0), (.17, .045, .19), IMBOTT, 25)
    S.blocco((-.36, .50, 0), (.36, .045, .18), IMBOTT, -42)
    corpo(S, (0, .36), -48, testa=-20, piedi=due(pf[0], pf[1], .13), ginocchia=due(-.6, 1, .25), punte=(132, 132), muscoli=m,
          mani=due(.10, .30, .27), gomiti=due(-1, 0, .4))
    S.blocco(pf + d * .085, (.025, .24, .28), TELAIO, 42, .012)
    for k in (-1, 1):
        S.tubo((.12, .16, k * .30), (.98, .94, k * .30), .024)
        S.tubo((.98, .94, k * .30), (.98, .03, k * .30), .024)
        S.tubo((-.42, .03, k * .2), (.98, .03, k * .30), .024)
        S.tubo((.10, .16, k * .27), (.10, .36, k * .27), .016)
        S.disco(pf + d * .15 + V(0, 0, k * .40), (0, 0, 1), .17, .03)
    S.tubo(pf + d * .15 + V(0, 0, -.42), pf + d * .15 + V(0, 0, .42), .018, ACCIAIO)
    S.tubo((-.5, .42, 0), (-.5, .03, 0), .03)


@es('squat_bulgaro', 'glutei quadricipiti', 28)
def _(S, t, m):
    S.blocco((-.66, .36, 0), (.14, .045, .30), IMBOTT)
    for k in (-1, 1): S.tubo((-.66, .32, k * .2), (-.66, .03, k * .2), .025)
    S.tubo((-.78, .03, 0), (-.54, .03, 0), .03)
    r = corpo(S, (-.02, .83) if t == 0 else (-.05, .50), 16 if t == 0 else 32, testa=8, piedi=((-.62, .47, -.10), (.20, .08, .10)),
              ginocchia=((.5, -1, -.05), (1, .2, .1)), punte=(188, 0), muscoli=m, mani=due(.12, .70, .25) if t == 0 else due(.18, .34, .25))
    for h in r['mano']: S.manubrio(h)


@es('affondi_dietro affondi_camminata', 'glutei quadricipiti', 28)
def _(S, t, m):
    if t == 0: r = corpo(S, (0, .91), 4, testa=0, muscoli=m, mani=due(.04, .82, .25))
    else: r = corpo(S, (-.04, .50), 18, testa=4, piedi=((-.46, .16, -.10), (.30, .08, .10)), ginocchia=((.4, -1, 0), (1, .5, .05)), punte=(-58, 0), muscoli=m, mani=due(.12, .37, .25))
    for h in r['mano']: S.manubrio(h)


# ---------- estensione d'anca
@es('stacco', 'glutei femorali lombari', 34)
def _(S, t, m):
    if t == 0: r = corpo(S, (-.33, .55), 57, testa=28, piedi=due(-.04, .08, .12), ginocchia=due(1, .3, .12), muscoli=m, mani=due(.08, .235, .22), gomiti=due(-1, 0, .3))
    else: r = corpo(S, (0, .92), 0, testa=0, piedi=due(0, .08, .12), muscoli=m, mani=due(.13, .80, .22))
    S.bilanciere(meta(r), .225, .74)


def rumeno(S, t, m, z):
    if t == 0: return corpo(S, (0, .92), 0, testa=0, piedi=due(0, .08, .11), muscoli=m, mani=due(.13, .80, z))
    return corpo(S, (-.30, .78), 76, testa=52, piedi=due(0, .08, .11), ginocchia=due(1, .2, .1), muscoli=m, mani=due(.13, .37, z))


@es('stacco_rumeno', 'femorali glutei', 34)
def _(S, t, m): S.bilanciere(meta(rumeno(S, t, m, .22)), .20, .72)


@es('stacco_rumeno_manubri', 'femorali glutei', 34)
def _(S, t, m):
    for h in rumeno(S, t, m, .17)['mano']: S.manubrio(h, (0, 0, 1))


@es('back_extension', 'glutei femorali lombari', 18)
def _(S, t, m):
    b = 128 if t == 0 else 46
    g = np.radians(b)
    f, u = V(np.cos(g), -np.sin(g), 0), V(np.sin(g), np.cos(g), 0)
    p = V(.10, .88, 0) + u * .34 + f * .15
    corpo(S, (.10, .88), b, bacino=85 if t == 0 else 42, testa=b, piedi=due(-.42, .27, .11), ginocchia=due(.5, -.4, .1), punte=(-52, -52), apri=30, muscoli=m,
          mani=((p[0], p[1], .05), (p[0], p[1], -.05)), gomiti=((f[0], f[1], -.6), (f[0], f[1], .6)))
    S.blocco((.135, .68, 0), (.05, .14, .19), IMBOTT, 40)
    S.tubo((.17, .62, 0), (.02, .06, 0), .03)
    S.blocco((-.40, .165, 0), (.15, .02, .20), TELAIO, -50, .01)
    S.tubo((-.36, .15, 0), (.10, .35, 0), .03)
    S.tubo((-.55, .03, 0), (.35, .03, 0), .03)
    S.tubo((-.40, .14, 0), (-.40, .03, 0), .03)
    S.tubo((-.49, .33, -.2), (-.49, .33, .2), .035, IMBOTT)


# ---------- spinta d'anca
def thrust(S, t, m, piedi=None, gin=None, mani=.30, punte=(0, 0), apri=12):
    h, b = ((-.07, .24), -54) if t == 0 else ((0, .50), -91)
    S.blocco((-.54, .335, 0), (.17, .05, .42), IMBOTT)
    for k in (-1, 1):
        S.tubo((-.54, .30, k * .3), (-.54, .03, k * .3), .028)
        S.tubo((-.70, .03, k * .3), (-.38, .03, k * .3), .028)
    g = np.radians(b)
    c = V(h[0] + .05, h[1], 0) + V(np.cos(g), -np.sin(g), 0) * .155
    r = corpo(S, h, b, testa=-35 if t == 0 else -62, piedi=piedi or due(.42, .08, .14), ginocchia=gin or due(0, 1, .12), punte=punte, apri=apri, muscoli=m,
              mani=due(c[0], c[1], mani), gomiti=due(-.4, -1, .5))
    return r, c


def bilanciere_fianchi(S, c):
    S.bilanciere(c, .20, .70)
    S.tubo(c - V(0, 0, .17), c + V(0, 0, .17), .042, IMBOTT)


@es('hip_thrust', 'glutei', 30)
def _(S, t, m): bilanciere_fianchi(S, thrust(S, t, m)[1])


@es('hip_thrust_banda', 'glutei medio', 30)
def _(S, t, m):
    r, c = thrust(S, t, m, piedi=due(.42, .08, .19), gin=due(0, 1, .25))
    bilanciere_fianchi(S, c)
    anello(S, r)


@es('hip_thrust_1gamba', 'glutei', 24)
def _(S, t, m):
    a = (.44, .52, -.10) if t == 0 else (.36, .86, -.10)
    _r, c = thrust(S, t, m, piedi=(a, (.42, .08, .10)), gin=((-.3, 1, 0), (0, 1, .1)), punte=(40, 0), mani=.14)
    S.manubrio(c, (0, 0, 1))


@es('frog_hip_thrust', 'glutei medio', 42)
def _(S, t, m): bilanciere_fianchi(S, thrust(S, t, m, piedi=due(.36, .08, .05), gin=due(0, .55, 1), apri=50)[1])


@es('hip_thrust_macchina', 'glutei', 30)
def _(S, t, m):
    _r, c = thrust(S, t, m)
    S.tubo(c - V(0, 0, .24), c + V(0, 0, .24), .055, IMBOTT)
    for k in (-1, 1):
        S.tubo(c + V(0, 0, k * .27), (.95, .32, k * .36), .024)
        S.disco((.78, .42, k * .42), (0, 0, 1), .16, .03)
    S.tubo((.95, .32, -.36), (.95, .32, .36), .026)
    S.tubo((.95, .32, 0), (.95, .03, 0), .03)
    S.blocco((.45, .015, 0), (.62, .015, .34), TELAIO, tondo=.008)


@es('glute_bridge', 'glutei', 28)
def _(S, t, m):
    h, b = ((0, .125), -90) if t == 0 else ((-.04, .35), -124)
    g = np.radians(b)
    c = V(h[0] + .05, h[1], 0) + V(np.cos(g), -np.sin(g), 0) * .155
    tappeto(S)
    corpo(S, h, b, testa=-88, piedi=due(.37, .09, .13), ginocchia=due(0, 1, .1), muscoli=m, mani=due(c[0], c[1], .30), gomiti=due(-.4, -.6, .6))
    bilanciere_fianchi(S, c)


@es('pull_through', 'glutei femorali', 24)
def _(S, t, m):
    if t == 0: r = corpo(S, (-.28, .78), 72, testa=45, piedi=due(0, .08, .20), ginocchia=due(1, .2, .2), muscoli=m, mani=due(-.16, .56, .035), gomiti=due(0, -.3, 1))
    else: r = corpo(S, (0, .90), 0, testa=0, piedi=due(0, .08, .20), muscoli=m, mani=due(.15, .80, .04), gomiti=due(-1, 0, .6))
    colonna(S, -1.0, 1.35)
    carrucola(S, -.93, .20)
    v = V(-.28, .47, 0) if t == 0 else V(-.10, .60, 0)
    for h in r['mano']: S.tubo(h, v, .013, CAVO)
    S.tubo(v, (-.93, .20, 0), .007, CAVO)


# ---------- abduzione e adduzione
@es('clam_shell', 'medio glutei', 18, 20)
def _(S, t, m):
    R = np.array([[0, -1, 0], [0, 0, 1], [1, 0, 0]], float)  # sul fianco: testa a sinistra, viso verso la camera
    o = V(0, .205, 0)
    tappeto(S, -.05, .85, .12)
    r = corpo(S, (0, 0), 4, testa=8, piedi=((.02, -.60, -.10), (.02, -.60, -.02)), ginocchia=((1, .1, -.12), (1, .1, .1) if t == 0 else (.62, 0, .95)),
              punte=(-10, -10), apri=0, muscoli=m, mani=((.12, .66, -.12), (.25, .14, -.02)), gomiti=((1, .3, 0), (1, 0, .5)), ruota=(R, o))
    r['_P'] = o
    anello(S, r)


def caviglia_cavo(S, r, z):
    c = r['caviglia'][1]
    S.tubo(c + V(0, .02, -.035), c + V(0, .02, .035), .045, BANDA)
    S.tubo(c + V(.04, 0, 0), (.08, .14, z), .008, CAVO)


@es('abduzioni_cavo', 'medio glutei', 68)
def _(S, t, m):
    colonna(S, .02, 1.5, z=-.85)
    r = corpo(S, (0, .92), 2, testa=0, piedi=((0, .08, -.08), (.02, .10, .10) if t == 0 else (-.03, .27, .56)), muscoli=m,
              mani=((.06, 1.12, -.66), (.02, .96, .22)), gomiti=((0, -1, -.2), (-1, 0, .9)))
    caviglia_cavo(S, r, -.74)


@es('adduzioni_cavo', 'adduttori', 68)
def _(S, t, m):
    colonna(S, .02, 1.5, z=.95)
    r = corpo(S, (0, .92), 2, testa=0, piedi=((0, .08, -.10), (.02, .16, .42) if t == 0 else (.14, .12, -.06)), muscoli=m,
              mani=((.02, .96, -.22), (.06, 1.16, .66)), gomiti=((-1, 0, -.9), (0, -1, .2)))
    caviglia_cavo(S, r, .84)


def coscia_macchina(S, t, m, esterno):
    gr = 6 if (t == 0) == esterno else 42
    g = np.radians(gr)
    x, z = .42 * np.cos(g), .088 + .42 * np.sin(g)
    sedile(S, 0, .40, -14)
    r = corpo(S, (0, .51), -12, testa=0, piedi=due(x, .12, z), ginocchia=due(np.cos(g), 1, np.sin(g)), apri=gr * .8, muscoli=m, mani=due(.03, .44, .27), gomiti=due(-1, 0, .5))
    for i, k in enumerate((-1, 1)):
        d = V(np.cos(g), 0, k * np.sin(g))
        n = V(-np.sin(g), 0, k * np.cos(g)) * (1 if esterno else -1)
        c = r['ginocchio'][i] + n * .085 - d * .05
        S.blocco(c, (.11, .075, .025), GOMMA, R=np.stack([d, V(0, 1, 0), n]))
        S.tubo(c + n * .03, (.16, .26, k * .10), .02)
        S.blocco((x + .05, .045, k * z), (.11, .015, .06), TELAIO, tondo=.01)
        S.tubo((.02, .36, k * .25), (.02, .43, k * .27), .018)
        S.tubo((.16, .26, k * .1), (.16, .05, 0), .022)
    S.tubo((.16, .05, 0), (.45, .05, 0), .025)


@es('abductor', 'medio glutei', 58, 18)
def _(S, t, m): coscia_macchina(S, t, m, True)


@es('adductor', 'adduttori', 58, 18)
def _(S, t, m): coscia_macchina(S, t, m, False)


# ---------- dorso
def lat(S, t, m, z, inversa=False):
    S.blocco((.05, .36, 0), (.19, .045, .19), IMBOTT)
    S.tubo((.05, .32, 0), (.05, .03, 0), .035)
    S.tubo((-.15, .03, 0), (.78, .03, 0), .03)
    S.tubo((.30, .655, -.2), (.30, .655, .2), .055, IMBOTT)
    S.tubo((.30, .64, 0), (.75, .55, 0), .022)
    r = corpo(S, (0, .51), 2 if t == 0 else -14, testa=-8, piedi=due(.40, .08, .13), ginocchia=due(.4, 1, .1), muscoli=m,
              mani=due(.10, 1.44 if t == 0 else 1.02, z), gomiti=due(.5, -1, .05) if inversa else due(.1, -1, .5))
    c = meta(r)
    w = max(z + .10, .3)
    S.tubo(c - V(0, 0, w), c + V(0, 0, w), .016, ACCIAIO)
    if z > .3:
        for k in (-1, 1): S.tubo(c + V(0, 0, k * w), c + V(0, -.07, k * (w + .09)), .016, ACCIAIO)
    colonna(S, .75, 1.86)
    S.tubo((.75, 1.86, 0), (.10, 1.86, 0), .026)
    carrucola(S, .12, 1.80)
    S.tubo(c, (.10, 1.78, 0), .008, CAVO)


@es('lat_larga', 'dorso', -38)
def _(S, t, m): lat(S, t, m, .36)


@es('lat_media', 'dorso', -38)
def _(S, t, m): lat(S, t, m, .24)


@es('lat_inversa', 'dorso bicipiti', -38)
def _(S, t, m): lat(S, t, m, .14, True)


@es('trazioni_assistite', 'dorso', -38, 10)
def _(S, t, m):
    y = .92 if t == 0 else 1.25
    corpo(S, (0, y), 4 if t == 0 else -6, testa=-5, piedi=due(-.40, y - .40, .10), ginocchia=due(1, -.6, .05), punte=(190, 190), muscoli=m,
          mani=due(.08, 1.86, .30), gomiti=due(.1, -1, .5))
    S.blocco((-.12, y - .52, 0), (.22, .04, .20), IMBOTT)
    S.tubo((-.05, y - .56, 0), (.55, y - .62, 0), .025)
    S.tubo((.08, 1.86, -.48), (.08, 1.86, .48), .018, ACCIAIO)
    for k in (-1, 1):
        S.tubo((.08, 1.86, k * .48), (.55, 1.86, k * .42), .022)
        S.tubo((.55, 1.86, k * .42), (.55, .03, k * .42), .026)
        S.tubo((.55, .03, k * .42), (-.25, .03, k * .42), .026)
    for h in (.03, y - .62): S.tubo((.55, h, -.42), (.55, h, .42), .026)


@es('rematore_manubrio', 'dorso', 28, 16)
def _(S, t, m):
    S.blocco((-.02, .40, -.10), (.60, .045, .14), IMBOTT)
    for x in (-.45, .42):
        S.tubo((x, .36, -.10), (x, .03, -.10), .025)
        S.tubo((x, .03, -.28), (x, .03, .08), .025)
    r = corpo(S, (-.22, .87), 80, testa=60, piedi=((-.60, .50, -.12), (-.30, .08, .16)), ginocchia=((.5, -1, 0), (1, 0, .1)), punte=(185, 0), muscoli=m,
              mani=((.30, .49, -.16), (.26, .42, .20) if t == 0 else (0, .78, .22)), gomiti=((-.4, 0, -1), (-.8, .5, .15)))
    S.manubrio(r['mano'][1])


@es('pulley', 'dorso alta_schiena', -36, 16)
def _(S, t, m):
    S.blocco((-.02, .30, 0), (.30, .045, .17), IMBOTT)
    for x in (-.22, .2): S.tubo((x, .26, 0), (x, .03, 0), .028)
    S.tubo((-.3, .03, 0), (1.12, .03, 0), .03)
    r = corpo(S, (0, .44), 22 if t == 0 else -6, testa=5 if t == 0 else -2, piedi=due(.72, .36, .11), ginocchia=due(0, 1, .05), punte=(80, 80), muscoli=m,
              mani=due(.64, .70, .05) if t == 0 else due(.18, .60, .05), gomiti=due(-1, -.6, .3))
    for k in (-1, 1): S.blocco((.79, .38, k * .11), (.015, .13, .07), TELAIO, -8, .008)
    S.tubo((.80, .33, -.12), (.80, .33, .12), .02)
    S.tubo((.80, .33, 0), (.80, .03, 0), .025)
    c = meta(r)
    for h in r['mano']:
        S.tubo(h - V(0, .06, 0), h + V(0, .06, 0), .015, ACCIAIO)
        S.tubo(h, c + V(.12, 0, 0), .012, ACCIAIO)
    colonna(S, 1.15, 1.2)
    S.tubo(c + V(.12, 0, 0), (1.10, .55, 0), .008, CAVO)


def appoggio_petto(S):
    sedile(S, 0, .40)
    S.blocco((.20, .86, 0), (.04, .15, .13), IMBOTT)


@es('rematore_macchina', 'dorso alta_schiena', -36, 16)
def _(S, t, m):
    appoggio_petto(S)
    S.tubo((.24, .82, 0), (.62, .60, 0), .025)
    S.tubo((.62, .03, 0), (.62, .95, 0), .035)
    S.tubo((.2, .03, 0), (.72, .03, 0), .03)
    r = corpo(S, (0, .51), 5, testa=0, piedi=due(.36, .08, .16), ginocchia=due(.5, 1, .2), muscoli=m,
              mani=due(.50, .84, .22) if t == 0 else due(.13, .78, .22), gomiti=due(-1, -.5, .35))
    for k, h in zip((-1, 1), r['mano']):
        S.tubo(h - V(0, .07, 0), h + V(0, .07, 0), .018, GOMMA)
        S.tubo(h + V(0, .07, 0), (.62, .98, k * .25), .02)
        S.tubo((.62, .95, 0), (.62, .98, k * .25), .025)


# ---------- petto
@es('panca_inclinata_manubri', 'petto spalle', 32, 18)
def _(S, t, m):
    S.blocco((.06, .345, 0), (.16, .045, .16), IMBOTT, 8)
    S.blocco((-.36, .53, 0), (.38, .045, .155), IMBOTT, -32)
    S.tubo((.1, .30, 0), (.1, .03, 0), .03)
    S.tubo((-.45, .52, 0), (-.50, .03, 0), .03)
    S.tubo((-.6, .03, 0), (.2, .03, 0), .03)
    for x in (.1, -.55): S.tubo((x, .03, -.2), (x, .03, .2), .026)
    r = corpo(S, (0, .49), -58, testa=-52, piedi=due(.44, .08, .22), ginocchia=due(.4, 1, .3), muscoli=m,
              mani=due(-.22, .86, .37) if t == 0 else due(-.28, 1.23, .15), gomiti=due(.1, -1, .55))
    for h in r['mano']: S.manubrio(h, (.15, 0, 1))


@es('panca_manubri', 'petto tricipiti', 34, 20)
def _(S, t, m):
    S.blocco((-.28, .385, 0), (.52, .045, .155), IMBOTT)
    for x in (-.65, .1):
        S.tubo((x, .35, 0), (x, .03, 0), .025)
        S.tubo((x, .03, -.18), (x, .03, .18), .025)
    r = corpo(S, (0, .53), -90, testa=-88, piedi=due(.44, .08, .22), ginocchia=due(.4, 1, .3), muscoli=m,
              mani=due(-.36, .68, .38) if t == 0 else due(-.40, 1.08, .14), gomiti=due(.2, -1, .55))
    for h in r['mano']: S.manubrio(h, (.15, 0, 1))


def spinta(S, t, m, perno, dal, al, gom, schiena=-12):
    """Macchina a leve: schienale, due bracci incernierati in `perno`, maniglie nelle mani."""
    sedile(S, 0, .40, schiena)
    r = corpo(S, (0, .51), schiena + 2, testa=0, piedi=due(.40, .08, .17), ginocchia=due(.4, 1, .2), muscoli=m, mani=due(*(dal if t == 0 else al)), gomiti=gom)
    px, py = perno
    for k, h in zip((-1, 1), r['mano']):
        S.tubo(h - V(0, 0, .06 * k), h + V(0, 0, .09 * k), .018, GOMMA)
        S.tubo(h + V(0, 0, .10 * k), (px, py, k * .38), .022)
        S.tubo((px, py, k * .38), (px, py, k * .12), .024)
        S.tubo((px, py, k * .12), (px, .03, k * .12), .026)
    S.tubo((px, .03, -.12), (px, .03, .12), .026)
    S.tubo((px, .03, 0), (0, .03, 0), .028)


@es('chest_press', 'petto tricipiti', 42, 14)
def _(S, t, m): spinta(S, t, m, (-.42, 1.30), (.15, .80, .30), (.44, .86, .20), due(-.6, -.3, 1))


@es('chest_press_inclinata', 'petto spalle', 42, 14)
def _(S, t, m): spinta(S, t, m, (-.48, .55), (.10, .90, .30), (.33, 1.16, .20), due(-.3, -.8, 1), -22)


@es('shoulder_press_macchina', 'spalle', 42)
def _(S, t, m): spinta(S, t, m, (-.45, .95), (.04, 1.04, .32), (0, 1.42, .22), due(.1, -1, .4))


# ---------- spalle
@es('spinte_manubri_seduto', 'spalle tricipiti', 48)
def _(S, t, m):
    sedile(S, 0, .40, -10)
    r = corpo(S, (0, .51), -8, testa=0, piedi=due(.40, .08, .18), ginocchia=due(.4, 1, .2), muscoli=m,
              mani=due(.02, 1.06, .34) if t == 0 else due(-.02, 1.45, .17), gomiti=due(.15, -1, .35))
    for h in r['mano']: S.manubrio(h, (0, 0, 1))


@es('alzate_laterali', 'spalle', 66)
def _(S, t, m):
    r = corpo(S, (0, .92), 5, testa=2, piedi=due(0, .08, .13), muscoli=m, mani=due(.08, .80, .22) if t == 0 else due(.08, 1.32, .69), gomiti=due(-1, .2, .3))
    for h in r['mano']: S.manubrio(h)


@es('alzate_laterali_cavo', 'spalle', 66)
def _(S, t, m):
    colonna(S, .05, 1.55, z=-.80)
    r = corpo(S, (0, .92), 3, testa=0, piedi=due(0, .08, .12), muscoli=m, mani=((.05, 1.14, -.62), (.13, .80, .08) if t == 0 else (.08, 1.32, .69)), gomiti=((0, -1, -.2), (-1, .2, .3)))
    h = r['mano'][1]
    S.tubo(h - V(0, 0, .05), h + V(0, 0, .05), .015, ACCIAIO)
    S.tubo(h, (.12, .16, -.70), .008, CAVO)


@es('face_pull', 'spalle_dietro alta_schiena', -36)
def _(S, t, m):
    r = corpo(S, (0, .91), -3, testa=0, piedi=((-.10, .08, -.12), (.10, .08, .12)), muscoli=m,
              mani=due(.52, 1.44, .05) if t == 0 else due(.16, 1.50, .25), gomiti=due(-.5, -.05, 1))
    c = V(.64 if t == 0 else .40, 1.50, 0)
    for h in r['mano']: S.tubo(h, c, .013, CAVO)
    colonna(S, 1.15, 1.75)
    carrucola(S, 1.10, 1.54)
    S.tubo(c, (1.12, 1.54, 0), .008, CAVO)


@es('reverse_fly', 'spalle_dietro alta_schiena', -38, 16)
def _(S, t, m):
    appoggio_petto(S)
    S.tubo((.24, .80, 0), (.50, .70, 0), .028)
    S.tubo((.50, .03, 0), (.50, 1.30, 0), .035)
    S.tubo((.2, .03, 0), (.6, .03, 0), .03)
    r = corpo(S, (0, .51), 5, testa=0, piedi=due(.34, .08, .18), ginocchia=due(.5, 1, .3), muscoli=m,
              mani=due(.55, .93, .12) if t == 0 else due(.06, .95, .70), gomiti=due(-.2, -.2, 1) if t == 0 else due(-1, -.1, .2))
    for k, h in zip((-1, 1), r['mano']):
        S.tubo(h - V(0, .07, 0), h + V(0, .07, 0), .018, GOMMA)
        S.tubo(h + V(0, .07, 0), h + V(.03, .33, 0), .02)
        S.tubo(h + V(.03, .33, 0), (.50, 1.30, k * .10), .02)


# ---------- braccia
@es('curl_manubri', 'bicipiti', 46)
def _(S, t, m):
    r = corpo(S, (0, .92), 0, testa=0, piedi=due(0, .08, .12), muscoli=m, mani=due(.07, .80, .24) if t == 0 else due(.24, 1.24, .22), gomiti=due(-1, -.2, .1) if t == 0 else due(-.6, -1, .1))
    for h in r['mano']: S.manubrio(h, (0, 0, 1))


@es('curl_cavo', 'bicipiti', 34)
def _(S, t, m):
    r = corpo(S, (0, .92), 0, testa=0, piedi=due(0, .08, .12), muscoli=m, mani=due(.14, .82, .20) if t == 0 else due(.24, 1.24, .20), gomiti=due(-1, -.2, .1) if t == 0 else due(-.6, -1, .1))
    c = meta(r)
    S.tubo(c - V(0, 0, .28), c + V(0, 0, .28), .016, ACCIAIO)
    colonna(S, .85, 1.35)
    carrucola(S, .79, .16)
    S.tubo(c, (.79, .16, 0), .008, CAVO)


def push(S, t, m, corda):
    z = (.04 if t == 0 else .13) if corda else .16
    r = corpo(S, (-.02, .90), 10, testa=4, piedi=due(0, .08, .11), ginocchia=due(1, 0, .1), muscoli=m,
              mani=due(.31, 1.12, z) if t == 0 else due(.19, .80, z), gomiti=due(-1, -.6, .1) if t == 0 else due(-1, .1, .1))
    c = n = meta(r)
    if corda:
        n = c + V(.02, .20, 0)
        for h in r['mano']: S.tubo(h - norm(n - h) * .05, n, .014, CAVO)
    else: S.tubo(c - V(0, 0, .25), c + V(0, 0, .25), .016, ACCIAIO)
    colonna(S, .78, 1.88)
    S.tubo((.78, 1.88, 0), (.40, 1.88, 0), .026)
    carrucola(S, .40, 1.82)
    S.tubo(n, (.40, 1.80, 0), .008, CAVO)


@es('push_down_corda', 'tricipiti', -30)
def _(S, t, m): push(S, t, m, True)


@es('push_down_barra', 'tricipiti', -30)
def _(S, t, m): push(S, t, m, False)


# ---------- addome
@es('crunch_cavo', 'addome', 32)
def _(S, t, m):
    tappeto(S, -.12, .55)
    b, p, te = (12, 6, 10) if t == 0 else (92, 38, 112)
    g = np.radians(te)
    H = corpo(Scena(), (-.12, .49), b, bacino=p, testa=te)['H'] + V(np.cos(g), -np.sin(g), 0) * .10 + V(0, .03, 0)
    r = corpo(S, (-.12, .49), b, bacino=p, testa=te, piedi=due(-.44, .07, .10), ginocchia=due(1, -.6, .05), punte=(190, 190), muscoli=m,
              mani=due(H[0], H[1], .09), gomiti=due(.6, -1, .4) if t == 0 else due(.2, -1, .5))
    c = meta(r) + (V(.05, .20, 0) if t == 0 else V(.07, .16, 0))
    for h in r['mano']: S.tubo(h, c, .014, CAVO)
    colonna(S, .80, 1.66)
    S.tubo((.80, 1.66, 0), (.45, 1.66, 0), .026)
    carrucola(S, .45, 1.60)
    S.tubo(c, (.45, 1.58, 0), .008, CAVO)


@es('crunch_inverso', 'addome', 24, 18)
def _(S, t, m):
    tappeto(S, -.15, .80)
    if t == 0: corpo(S, (0, .125), -90, testa=-82, piedi=due(.50, .34, .08), ginocchia=due(-.3, 1, .05), punte=(60, 60), muscoli=m, mani=due(.02, .06, .28), gomiti=due(0, .1, 1))
    else: corpo(S, (-.04, .26), -100, bacino=-138, testa=-82, piedi=due(-.02, .74, .08), ginocchia=due(-1, .6, .05), punte=(100, 100), muscoli=m, mani=due(0, .06, .28), gomiti=due(0, .1, 1))


@es('leg_raise', 'addome', 24, 18)
def _(S, t, m):
    tappeto(S, -.0, 1.0)
    if t == 0: corpo(S, (0, .125), -90, testa=-82, piedi=due(.832, .15, .07), ginocchia=due(0, 1, .05), punte=(40, 40), muscoli=m, mani=due(.02, .06, .28), gomiti=due(0, .1, 1))
    else: corpo(S, (0, .125), -90, testa=-82, piedi=due(.14, .94, .07), ginocchia=due(1, 0, .05), punte=(110, 110), muscoli=m, mani=due(.02, .06, .28), gomiti=due(0, .1, 1))


@es('plank', 'addome', 30, 6)
def _(S, t, m):
    tappeto(S, -.10, .95)
    corpo(S, (0, .37), 86, testa=72, piedi=due(-.82, .155, .09), ginocchia=due(0, -1, 0), punte=(-72, -72), muscoli=m, mani=due(.70, .065, .15), gomiti=due(-.2, -1, .05))


@es('knee_tuck', 'addome', 26, 6)
def _(S, t, m):
    tappeto(S, -.15, 1.0)
    if t == 0: r = corpo(S, (-.04, .50), 80, testa=64, piedi=due(-.86, .255, .08), ginocchia=due(0, -1, 0), punte=(188, 188), apri=0, muscoli=m, mani=due(.41, .065, .20), gomiti=due(-1, 0, .2))
    else: r = corpo(S, (-.10, .62), 96, bacino=76, testa=92, piedi=due(-.36, .255, .08), ginocchia=due(1, -.5, 0), punte=(188, 188), apri=0, muscoli=m, mani=due(.36, .065, .20), gomiti=due(-1, 0, .2))
    x = r['caviglia'][0][0] + .02
    S.tubo((x, .115, -.26), (x, .115, .26), .09, BANDA)
