#!/usr/bin/env python3
"""Draws Coop's office sprites (static/oficina/objetos.png and sala.png).

Every sprite is drawn from scratch with flat shapes, at the positions and sizes listed in
web/oficina-datos.js (OBJ), so the office engine (web/app-6c-sala.js) can use them as an atlas.
Run it again after changing a shape:  python3 tools/generar-oficina.py
"""
import json, os, re
from PIL import Image, ImageDraw

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OBJ = json.loads(re.search(r'const OBJ = (\{.*?\});', open(os.path.join(RAIZ, 'web/oficina-datos.js')).read(), re.S).group(1))
PANT = json.loads(re.search(r'const PANT = (\{.*?\});', open(os.path.join(RAIZ, 'web/oficina-datos.js')).read(), re.S).group(1))

LINEA = (43, 45, 58, 255)
SOMBRA = (0, 0, 0, 60)


def rgb(h, a=255):
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def mezcla(c, k):
    """k > 0 aclara, k < 0 oscurece."""
    if k >= 0:
        return tuple(int(v + (255 - v) * k) for v in c[:3]) + (c[3],)
    return tuple(int(v * (1 + k)) for v in c[:3]) + (c[3],)


class Lienzo:
    def __init__(self, img, x, y, w, h):
        self.d = ImageDraw.Draw(img)
        self.x, self.y, self.w, self.h = x, y, w, h

    def r(self, x, y, w, h, c, borde=None):
        if w <= 0 or h <= 0:
            return
        x0, y0 = self.x + max(0, x), self.y + max(0, y)
        x1, y1 = self.x + min(self.w, x + w) - 1, self.y + min(self.h, y + h) - 1
        if x1 < x0 or y1 < y0:
            return
        self.d.rectangle([x0, y0, x1, y1], fill=c, outline=borde)

    def caja(self, x, y, w, h, c, luz=True):
        """Rectángulo con contorno, brillo arriba y sombra abajo."""
        self.r(x, y, w, h, c, LINEA)
        if luz and w > 4 and h > 4:
            self.r(x + 1, y + 1, w - 2, 1, mezcla(c, 0.25))
            self.r(x + 1, y + h - 2, w - 2, 1, mezcla(c, -0.2))

    def elipse(self, x, y, w, h, c, borde=LINEA):
        self.d.ellipse([self.x + x, self.y + y, self.x + x + w - 1, self.y + y + h - 1], fill=c, outline=borde)


# ---------------------------------------------------------------- piezas
CUADROS = ['#e4574f', '#f0b43c', '#3f8fd6', '#47a86b', '#9b6bd6', '#e98bb0']


def cuadro(L, w, h, n):
    marco = rgb(['#7a5a3a', '#e8e8ec', '#3a3d52'][n % 3])
    L.caja(0, 0, w, h - 1, marco, luz=False)
    L.r(2, 2, w - 4, h - 5, rgb('#f6f4ee'))
    for k in range(3):
        c = rgb(CUADROS[(n + k * 2) % len(CUADROS)])
        bw, bh = max(2, (w - 6) // (2 + k % 2)), max(2, (h - 7) // (2 + (k + n) % 2))
        L.r(3 + (k * 5 + n * 3) % max(1, w - 6 - bw), 3 + (k * 4 + n) % max(1, h - 7 - bh), bw, bh, c)


def pizarra(L, w, h, n):
    L.caja(0, 0, w, h - 4, rgb('#9aa0ad'), luz=False)
    L.r(2, 2, w - 4, h - 8, rgb('#fbfbfd'))
    if n:
        pts = [(4 + k * (w - 10) // 5, h - 10 - ((k * 7 + n * 3) % (h - 14))) for k in range(6)]
        L.d.line([(L.x + a, L.y + b) for a, b in pts], fill=rgb('#e4574f'), width=1)
        L.r(5, h - 9, w // 3, 1, rgb('#3f8fd6'))
    L.r(4, h - 4, w - 8, 2, rgb('#6c7280'))


def planta(L, w, h, n):
    maceta = rgb(['#c8ccd6', '#b8653a', '#3a3d52'][n % 3])
    ph = max(6, h // 3)
    hoja = rgb(['#3f9a55', '#2f7f45', '#5bb36a'][n % 3])
    for k in range(5):
        cx = w // 2 + (-1) ** k * (k * w // 10)
        L.elipse(cx - w // 4, 1 + k * (h - ph - 4) // 6, w // 2, (h - ph) // 2, mezcla(hoja, 0.12 * (k % 2)))
    L.caja(w // 2 - w // 4, h - ph, w // 2, ph, maceta)


def silla(L, w, h, n):
    c = rgb(['#3b3f52', '#c0612e', '#3b3f52', '#c0612e'][n % 4])
    L.caja(2, 0, w - 4, h * 3 // 5, c)
    L.caja(1, h * 3 // 5 - 2, w - 2, 7, mezcla(c, 0.1))
    L.r(w // 2 - 1, h * 3 // 5 + 5, 3, h - h * 3 // 5 - 9, rgb('#2b2d3a'))
    L.r(3, h - 4, w - 6, 2, rgb('#2b2d3a'))


def pantalla(L, w, h, id_):
    z = PANT.get(id_)
    claro = int(id_) in (131, 132, 134, 136, 139, 276, 278, 312, 314)
    carcasa = rgb('#e8e9ee' if claro else '#2e3140')
    if z:
        sx, sy, sw, sh = z
        L.caja(sx - 2, sy - 2, sw + 4, sh + 4, carcasa, luz=False)
        L.r(sx, sy, sw, sh, rgb('#1d2333'))
        L.r(sx + sw // 2 - 1, sy + sh + 2, 3, max(1, h - sy - sh - 5), carcasa)
        L.r(sx + sw // 2 - 5, h - 3, 11, 2, carcasa)
    else:
        sw, sh = max(8, w - 6), max(6, h * 2 // 3 - 4)
        L.caja(3, 2, sw, sh, carcasa, luz=False)
        L.r(5, 4, sw - 4, sh - 4, rgb('#2f6fe0'))
        L.r(w // 2 - 1, sh + 2, 3, max(1, h - sh - 5), carcasa)
        L.r(w // 2 - 5, h - 3, 11, 2, carcasa)


def aparato(L, w, h, n):
    c = rgb(['#d9dbe2', '#3a3d52', '#a7adbb', '#e8e9ee'][n % 4])
    L.caja(0, max(0, h // 4), w, h - max(0, h // 4) - 1, c)
    L.r(2, h // 4 + 3, w - 4, 2, mezcla(c, -0.25))
    L.r(w - 6, h - 6, 3, 2, rgb('#47c26b'))


def lampara(L, w, h, n):
    c = rgb(['#d9dbe2', '#3a3d52', '#e9b949'][n % 3])
    L.r(w // 2 - 5, h - 3, 10, 2, c, LINEA)
    L.r(w // 2 - 1, h // 3, 2, h - h // 3 - 3, rgb('#6c7280'))
    L.caja(w // 2 - 6, h // 3 - 6, 12, 7, c)
    L.r(w // 2 - 4, h // 3 + 1, 8, 2, rgb('#fff1a8'))


def maquina(L, w, h, n):
    if n == 0:  # fuente de agua
        L.caja(w // 2 - 7, h // 3, 14, h - h // 3 - 1, rgb('#d9dbe2'))
        L.elipse(w // 2 - 6, 1, 12, h // 3 + 2, rgb('#9fd3f2'))
        L.r(w // 2 - 2, h // 3 + 6, 4, 3, rgb('#2f6fe0'))
        return
    c = rgb(['#3a3d52', '#3a3d52', '#2e3140', '#d9dbe2', '#3a3d52'][n % 5])
    L.caja(0, 0, w, h - 1, c)
    for k in range(3):
        for j in range(2):
            L.r(4 + j * (w - 8) // 2, 6 + k * (h - 16) // 3, (w - 12) // 2, (h - 22) // 3, rgb(CUADROS[(k + j + n) % 6], 220))
    L.r(w - 7, h // 2, 3, 6, rgb('#47c26b'))


def mesa(L, w, h, c, pieza):
    """pieza: 'i' izquierda, 'c' centro, 'd' derecha o 'u' entera."""
    alto = min(h - 4, max(10, h * 2 // 3))
    L.r(0, 0, w, alto, c)
    L.r(0, 0, w, 1, LINEA)
    L.r(0, alto, w, 4, mezcla(c, -0.3))
    L.r(0, alto + 4, w, 1, LINEA)
    if pieza in 'iu':
        L.r(0, 0, 1, alto + 5, LINEA)
        L.r(2, alto + 5, 3, h - alto - 5, rgb('#4a4d5e'))
    if pieza in 'du':
        L.r(w - 1, 0, 1, alto + 5, LINEA)
        L.r(w - 5, alto + 5, 3, h - alto - 5, rgb('#4a4d5e'))
    L.r(1 if pieza in 'iu' else 0, 1, w - (2 if pieza == 'u' else 1), 1, mezcla(c, 0.3))


def sofa(L, w, h, n):
    c = rgb(['#9fd3f2', '#6c7280', '#d6d3e6', '#d9a34a', '#454a60'][n % 5])
    L.caja(0, 0, w, h * 2 // 3, c)
    L.caja(0, h // 3, w, h - h // 3 - 2, mezcla(c, 0.12))
    L.caja(0, h // 4, 5, h - h // 4 - 2, mezcla(c, -0.15))
    L.caja(w - 5, h // 4, 5, h - h // 4 - 2, mezcla(c, -0.15))


def mampara(L, w, h, n):
    L.caja(0, 0, w, h, rgb('#b8c0cc'), luz=False)
    L.r(1, 1, max(1, w - 2), 2, rgb('#dfe5ec'))


def mochila(L, w, h, n):
    c = rgb(['#3f8fd6', '#3f8fd6', '#c0612e', '#c0612e', '#4a4d5e', '#4a4d5e', '#b8873a', '#b8873a'][n % 8])
    L.r(w // 2 - 3, 0, 6, 4, None, LINEA)
    L.caja(2, 3, w - 4, h - 4, c)
    L.caja(4, h // 2, w - 8, h // 3, mezcla(c, -0.15))


def billetes(L, w, h, n):
    for k in range(2 + n * 3):
        x, y = (k * 7) % max(1, w - 12), (k * 5) % max(1, h - 8)
        L.caja(x, y, 12, 7, rgb('#5aa86a'))
        L.r(x + 5, y + 2, 2, 3, rgb('#2f7f45'))


def mostrador(L, w, h, c, encima):
    mesa(L, w, h - 0, c, 'u') if False else None
    top = h // 2
    L.r(0, top, w, h - top - 1, c, LINEA)
    L.r(1, top + 1, w - 2, 1, mezcla(c, 0.3))
    L.r(0, top + 4, w, 1, LINEA)
    if encima == 'cafe':
        L.caja(4, top - 18, 14, 18, rgb('#3a3d52'))
        L.r(7, top - 14, 8, 4, rgb('#9fd3f2'))
        L.caja(w - 16, top - 8, 7, 8, rgb('#f6f4ee'))
    else:
        L.caja(4, top - 10, 12, 10, rgb('#f6f4ee'))
        L.caja(w - 30, top - 16, 24, 16, rgb('#d9dbe2'))
        L.r(w - 26, top - 13, 16, 2, rgb('#3a3d52'))


# ---------------------------------------------------------------- qué es cada pieza
MADERAS = {
    (179, 180, 181): '#d8c49a', (182, 183, 184): '#e9b45a', (185, 186, 187): '#c47a43', (213, 214, 215): '#6f7466',
    (216, 217, 218): '#dcd9e8', (219, 220, 221): '#d4b98a', (222, 223, 224): '#e6d3a6',
}


def dibujar(img, id_, x, y, w, h):
    L = Lienzo(img, x, y, w, h)
    i = int(id_)
    for trio, color in MADERAS.items():
        if i in trio:
            return mesa(L, w, h, rgb(color), 'icd'[trio.index(i)])
    if i in (96, 97, 113, 114, 115, 116, 161, 162, 163, 164):
        return cuadro(L, w, h, i)
    if i in (170, 171, 172):
        return pizarra(L, w, h, i - 170)
    if i in (98, 99, 100):
        return planta(L, w, h, i)
    if 101 <= i <= 112 or i in (271, 306, 307, 270):
        return silla(L, w, h, 0 if i <= 106 or i in (270, 307) else 1)
    if 129 <= i <= 140 or i in (121, 122, 123, 125, 126, 127, 275, 276, 277, 278, 311, 312, 313, 314):
        return pantalla(L, w, h, id_)
    if 141 <= i <= 146 or 237 <= i <= 239:
        return lampara(L, w, h, i)
    if i in (173, 174, 175, 176, 279, 280, 315, 316, 317, 318, 319):
        return maquina(L, w, h, 0 if i == 173 else i)
    if 196 <= i <= 206:
        return sofa(L, w, h, i)
    if 207 <= i <= 209:
        return mampara(L, w, h, i)
    if 320 <= i <= 328:
        return mostrador(L, w, h, rgb(['#d4b98a', '#e9b45a', '#c47a43'][(i - 320) % 3]), 'cafe' if i <= 322 else 'impresora')
    if 329 <= i <= 336:
        return mochila(L, w, h, i - 329)
    if 337 <= i <= 339:
        return billetes(L, w, h, i - 337)
    if 188 <= i <= 195 or 210 <= i <= 212 or 245 <= i <= 305:
        tonos = ['#d8c49a', '#d4b98a', '#e6d3a6', '#dcd9e8', '#6f7466', '#e9b45a']
        return mesa(L, w, h, rgb(tonos[i % len(tonos)]), 'u')
    return aparato(L, w, h, i)


def objetos():
    img = Image.new('RGBA', (1024, 420), (0, 0, 0, 0))
    for id_, (x, y, w, h, *_r) in OBJ.items():
        dibujar(img, id_, x, y, w, h)
    return img


# ---------------------------------------------------------------- suelos y pared (sala.png)
T = 32
SUELOS = {(10, 5): ('#c9ccd6', '#bfc3ce'), (13, 5): ('#cdb48c', '#c2a87f'), (10, 7): ('#b7d0c4', '#a9c4b7'),
          (13, 7): ('#d8c3a5', '#cdb697'), (10, 9): ('#a9b5cf', '#9da9c4'), (13, 9): ('#e2d5c3', '#d7c8b4'),
          (10, 11): ('#c3b3cf', '#b7a6c4'), (13, 11): ('#9fb39a', '#93a88e')}


def sala():
    img = Image.new('RGBA', (512, 448), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for (cx, cy), (a, b) in SUELOS.items():
        for ty in range(2):
            for tx in range(3):
                x0, y0 = (cx + tx) * T, (cy + ty) * T
                d.rectangle([x0, y0, x0 + T - 1, y0 + T - 1], fill=rgb(a if (tx + ty) % 2 == 0 else b))
                d.line([x0, y0, x0 + T - 1, y0], fill=mezcla(rgb(b), -0.08))
                d.line([x0, y0, x0, y0 + T - 1], fill=mezcla(rgb(b), -0.08))
    # pared: tres columnas (borde izquierdo, centro, borde derecho), dos baldosas de alto
    for col in range(3):
        x0, y0 = col * T, 11 * T
        d.rectangle([x0, y0, x0 + T - 1, y0 + 2 * T - 1], fill=rgb('#e9e6df'))
        d.rectangle([x0, y0 + 2 * T - 12, x0 + T - 1, y0 + 2 * T - 1], fill=rgb('#b9b3a6'))
        d.line([x0, y0 + 2 * T - 12, x0 + T - 1, y0 + 2 * T - 12], fill=LINEA)
        d.line([x0, y0, x0 + T - 1, y0], fill=LINEA)
        if col == 0:
            d.line([x0, y0, x0, y0 + 2 * T - 1], fill=LINEA)
        if col == 2:
            d.line([x0 + T - 1, y0, x0 + T - 1, y0 + 2 * T - 1], fill=LINEA)
    return img


if __name__ == '__main__':
    destino = os.path.join(RAIZ, 'static/oficina')
    os.makedirs(destino, exist_ok=True)
    objetos().save(os.path.join(destino, 'objetos.png'), optimize=True)
    sala().save(os.path.join(destino, 'sala.png'), optimize=True)
    print('ok:', destino)
