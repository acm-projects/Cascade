"""The phone opener: the top of iOS Control Center rises over the first shot, playing the edit's song, then flies off.

Drawn like the phone (the connectivity group, Now Playing with the song, rotation lock, silent mode, brightness,
volume and Focus) in iOS glass: each piece frosts the picture behind it. The pieces rise one after another from
behind `horizon` (a line in the picture, such as the top of a waterfall), play is tapped, then they all rush toward
the camera and off the screen. Plan: VisualPlan.phone_intro; drawn by render.Composer for the 'phone' overlay.
"""
import math
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

from . import look

SECONDS = 2.5                          # how long the opener lasts
RISE, STAGGER, TAP, FLY0, FLY1 = .75, .07, 1.25, 1.75, 2.45
BLUE, GREEN, RED, YELLOW, PURPLE = (10, 132, 255), (48, 209, 88), (255, 59, 48), (255, 204, 0), (94, 92, 230)
SF = Path('/System/Library/Fonts/SFNS.ttf')   # the phone's own face when this machine has it


def _font(size, weight='Regular'):
    size = max(1, int(size))
    if SF.is_file():
        f = ImageFont.truetype(str(SF), size)
        try: f.set_variation_by_name(weight)
        except Exception: pass
        return f
    return look.SANS(size, 650 if weight == 'Semibold' else 450)


class Layout:
    """Sizes in the screenshot's "phone pixels", drawn at `u` picture pixels each, centred above `horizon`."""
    def __init__(self, W, H, horizon, across=.5):
        self.W, self.H, self.horizon = W, H, horizon
        self.u = .62*min(W/1920, H/1080) if W >= H else .62*W/1080*1.4
        mid = min(max(W*across, 363*self.u+W*.02), W-363*self.u-W*.02)   # kept inside the picture
        self.left = mid-363*self.u
        self.top = max(H*.06, horizon-725*self.u-H*.03)
        self.center = (mid, self.top+362*self.u)


def _glass(L, w, h, radius, tint=(255, 255, 255, 46), solid=None):
    """A glass piece: its shape, and its face (a light tint, a rim bright at the top fading down, a soft top sheen)."""
    u = L.u
    w, h, radius = max(2, int(w*u)), max(2, int(h*u)), max(1, int(radius*u))
    body = Image.new('L', (w, h), 0)
    ImageDraw.Draw(body).rounded_rectangle((0, 0, w-1, h-1), radius, fill=255)
    face = Image.new('RGBA', (w, h), solid or tint)
    sheen = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(sheen).rounded_rectangle((w*.06, 2, w*.94, h*.4), radius, fill=(255, 255, 255, 40 if solid else 34))
    face.alpha_composite(sheen.filter(ImageFilter.GaussianBlur(max(2, min(w, h)*.08))))
    rim = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(rim).rounded_rectangle((1, 1, w-2, h-2), radius, outline=(255, 255, 255, 150), width=max(2, int(3*u)))
    fade = Image.linear_gradient('L').resize((w, h)).point(lambda a: 255-int(a*.75))
    rim.putalpha(ImageChops.multiply(rim.getchannel('A'), fade))
    face.alpha_composite(rim)
    face.putalpha(ImageChops.multiply(face.getchannel('A'), body))
    return body, face


def _plane(d, cx, cy, k):
    d.rounded_rectangle((cx-.11*k, cy-.6*k, cx+.11*k, cy+.56*k), max(1, int(.11*k)), fill='white')
    d.polygon([(cx-.11*k, cy-.15*k), (cx-.62*k, cy+.18*k), (cx-.62*k, cy+.3*k), (cx-.11*k, cy+.12*k), (cx+.11*k, cy+.12*k),
               (cx+.62*k, cy+.3*k), (cx+.62*k, cy+.18*k), (cx+.11*k, cy-.15*k)], fill='white')
    d.polygon([(cx-.09*k, cy+.37*k), (cx-.32*k, cy+.56*k), (cx-.32*k, cy+.65*k), (cx+.32*k, cy+.65*k), (cx+.32*k, cy+.56*k), (cx+.09*k, cy+.37*k)], fill='white')


def _airdrop(d, cx, cy, k):
    for rr in (k*.62, k*.42):
        d.arc((cx-rr, cy-rr, cx+rr, cy+rr), 130, 410, fill='white', width=max(2, int(k*.09)))
    d.ellipse((cx-k*.13, cy-k*.13, cx+k*.13, cy+k*.13), fill='white')


def _wifi(d, cx, cy, k):
    for rr in (k*.72, k*.47, k*.22):
        d.arc((cx-rr, cy-rr+k*.25, cx+rr, cy+rr+k*.25), 225, 315, fill='white', width=max(3, int(k*.14)))
    d.ellipse((cx-k*.09, cy+k*.17, cx+k*.09, cy+k*.35), fill='white')


def _bars(d, cx, cy, k):
    for i in range(4):
        h = k*(.28+.2*i); x = cx-k*.5+i*k*.28
        d.rounded_rectangle((x, cy+k*.4-h, x+k*.17, cy+k*.4), max(1, int(k*.06)), fill='white')


def _bluetooth(d, cx, cy, k):
    w = max(2, int(k*.09))
    d.line([(cx, cy-k*.5), (cx, cy+k*.5)], fill='white', width=w)
    d.line([(cx-k*.26, cy-k*.24), (cx+k*.26, cy+k*.24), (cx, cy+k*.5)], fill='white', width=w, joint='curve')
    d.line([(cx-k*.26, cy+k*.24), (cx+k*.26, cy-k*.24), (cx, cy-k*.5)], fill='white', width=w, joint='curve')


def _connectivity(L):
    u = L.u
    body, face = _glass(L, 344, 343, 72)
    d = ImageDraw.Draw(face)
    for cx, cy, r, fill in ((94, 94, 62, (255, 255, 255, 70)), (252, 94, 62, (*BLUE, 255)), (94, 251, 62, (*BLUE, 255)),
                            (219, 216, 28, (*GREEN, 255)), (287, 216, 28, (*BLUE, 255)), (219, 286, 28, (255, 255, 255, 60)), (287, 286, 28, (255, 255, 255, 60))):
        d.ellipse(((cx-r)*u, (cy-r)*u, (cx+r)*u, (cy+r)*u), fill=fill)
    _plane(d, 94*u, 94*u, 60*u)
    _airdrop(d, 252*u, 94*u, 62*u)
    _wifi(d, 94*u, 244*u, 62*u)
    _bars(d, 219*u, 214*u, 30*u)
    _bluetooth(d, 287*u, 216*u, 30*u)
    for cx in (219, 287):   # two dimmed toggles
        d.ellipse(((cx-12)*u, (286-12)*u, (cx+12)*u, (286+12)*u), outline=(255, 255, 255, 170), width=max(2, int(4*u)))
    return body, face


def _now_playing(L, playing, title, artist, cover):
    u = L.u
    body, face = _glass(L, 344, 343, 72)
    d = ImageDraw.Draw(face)
    side = max(2, int(118*u))
    art = Image.open(cover).convert('RGBA').resize((side, side)) if cover else Image.new('RGBA', (side, side), (255, 255, 255, 60))
    mask = Image.new('L', (side, side), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, side-1, side-1), int(22*u), fill=255)
    face.paste(art, (int(30*u), int(30*u)), mask)
    cx, cy, k = 267*u, 74*u, 46*u   # AirPlay
    d.ellipse((cx-k, cy+3*u-k, cx+k, cy+3*u+k), fill=(255, 255, 255, 60))
    for rr in (k*.55, k*.34):
        d.arc((cx-rr, cy-rr, cx+rr, cy+rr), 150, 390, fill='white', width=max(2, int(5*u)))
    d.polygon([(cx-k*.28, cy+k*.5), (cx+k*.28, cy+k*.5), (cx, cy+k*.12)], fill='white')
    d.text((35*u, 205*u), title, font=_font(34*u, 'Semibold'), fill='white', anchor='ls')
    if artist: d.text((35*u, 238*u), artist, font=_font(24*u), fill=(255, 255, 255, 175), anchor='ls')
    y = 288*u
    for x, back in ((73*u, True), (267*u, False)):   # previous / next: two triangles each
        for off in (-11*u, 11*u):
            a, b = (x+off+12*u, x+off-12*u) if back else (x+off-12*u, x+off+12*u)
            d.polygon([(a, y-15*u), (a, y+15*u), (b, y)], fill='white')
    x = 172*u
    if playing:
        d.rounded_rectangle((x-17*u, y-24*u, x-5*u, y+24*u), int(4*u), fill='white')
        d.rounded_rectangle((x+5*u, y-24*u, x+17*u, y+24*u), int(4*u), fill='white')
    else:
        d.polygon([(x-16*u, y-26*u), (x-16*u, y+26*u), (x+26*u, y)], fill='white')
    return body, face


def _rotation_lock(L):
    u = L.u
    body, face = _glass(L, 156, 156, 78, solid=(250, 246, 247, 245))
    d = ImageDraw.Draw(face); c = 78*u
    d.arc((c-46*u, c-46*u, c+46*u, c+46*u), 200, 520, fill=(255, 120, 115), width=max(3, int(8*u)))
    d.polygon([(c+40*u, c-6*u), (c+56*u, c+12*u), (c+30*u, c+14*u)], fill=(255, 120, 115))
    d.rounded_rectangle((c-20*u, c-4*u, c+20*u, c+26*u), int(5*u), fill=RED)
    d.arc((c-13*u, c-22*u, c+13*u, c+6*u), 180, 360, fill=RED, width=max(3, int(6*u)))
    return body, face


def _silent(L):
    u = L.u
    body, face = _glass(L, 156, 156, 78, solid=(250, 246, 247, 245))
    d = ImageDraw.Draw(face); c = 78*u
    d.chord((c-28*u, c-34*u, c+28*u, c+22*u), 180, 360, fill=RED); d.rectangle((c-28*u, c-6*u, c+28*u, c+14*u), fill=RED)
    d.polygon([(c-36*u, c+14*u), (c+36*u, c+14*u), (c+28*u, c+4*u), (c-28*u, c+4*u)], fill=RED)
    d.ellipse((c-8*u, c+16*u, c+8*u, c+30*u), fill=RED)
    d.line((c-36*u, c-38*u, c+36*u, c+34*u), fill=(250, 246, 247), width=max(4, int(12*u)))
    d.line((c-36*u, c-38*u, c+36*u, c+34*u), fill=RED, width=max(2, int(5*u)))
    return body, face


def _brightness(L):
    u = L.u
    body, face = _glass(L, 153, 345, 77, solid=(248, 243, 245, 245))
    d = ImageDraw.Draw(face); cx, cy = 76*u, 268*u
    d.ellipse((cx-17*u, cy-17*u, cx+17*u, cy+17*u), fill=YELLOW)
    for k in range(8):
        a = k*math.pi/4
        d.line((cx+math.cos(a)*26*u, cy+math.sin(a)*26*u, cx+math.cos(a)*36*u, cy+math.sin(a)*36*u), fill=YELLOW, width=max(2, int(5*u)))
    return body, face


def _volume(L):
    u = L.u
    body, face = _glass(L, 155, 345, 77)
    level = Image.new('RGBA', face.size, (0, 0, 0, 0))
    ImageDraw.Draw(level).rectangle((0, 303*u, face.width, face.height), fill=(250, 246, 247, 245))
    level.putalpha(ImageChops.multiply(level.getchannel('A'), body))
    face.alpha_composite(level)
    d = ImageDraw.Draw(face); cx, cy = 70*u, 268*u
    d.rectangle((cx-20*u, cy-10*u, cx-8*u, cy+10*u), fill='white')
    d.polygon([(cx-8*u, cy-10*u), (cx+10*u, cy-24*u), (cx+10*u, cy+24*u), (cx-8*u, cy+10*u)], fill='white')
    d.arc((cx+8*u, cy-14*u, cx+30*u, cy+14*u), 300, 60, fill=(255, 255, 255, 190), width=max(2, int(5*u)))
    return body, face


def _focus(L):
    u = L.u
    body, face = _glass(L, 346, 154, 77)
    d = ImageDraw.Draw(face)
    d.ellipse((30*u, 38*u, 82*u, 90*u), fill='white')
    d.ellipse((42*u, 48*u, 72*u, 78*u), fill=PURPLE); d.ellipse((50*u, 44*u, 80*u, 74*u), fill='white')   # the moon
    d.ellipse((84*u, 42*u, 128*u, 86*u), fill='white')
    d.rounded_rectangle((94*u, 58*u, 118*u, 72*u), max(1, int(3*u)), fill=PURPLE)                         # the bed
    d.ellipse((70*u, 88*u, 98*u, 116*u), fill='white'); d.rounded_rectangle((79*u, 96*u, 89*u, 108*u), max(1, int(2*u)), fill=(0, 160, 170))
    d.text((143*u, 77*u), 'Focus', font=_font(32*u, 'Semibold'), fill='white', anchor='lm')
    x = 262*u
    d.line((x-7*u, 70*u, x, 63*u, x+7*u, 70*u), fill=(255, 255, 255, 200), width=max(2, int(4*u)), joint='curve')
    d.line((x-7*u, 84*u, x, 91*u, x+7*u, 84*u), fill=(255, 255, 255, 200), width=max(2, int(4*u)), joint='curve')
    return body, face


# each piece's middle on the phone (screenshot pixels from the group's top-left)
PLACES = [('connectivity', 172, 172), ('playing', 555, 172), ('rotation', 78, 458), ('silent', 268, 458),
          ('brightness', 459, 553), ('volume', 649, 553), ('focus', 173, 647)]


@lru_cache(maxsize=8)
def _pieces(W, H, horizon, playing, title, artist, cover, across=.5):
    L = Layout(W, H, horizon, across)
    makers = {'connectivity': lambda: _connectivity(L), 'playing': lambda: _now_playing(L, playing, title, artist, cover),
              'rotation': lambda: _rotation_lock(L), 'silent': lambda: _silent(L), 'brightness': lambda: _brightness(L),
              'volume': lambda: _volume(L), 'focus': lambda: _focus(L)}
    return L, [(*makers[name](), L.left+x*L.u, L.top+y*L.u) for name, x, y in PLACES]


def _spring(x):
    x = max(0., min(1., x)); c = 1.2
    return 1+(c+1)*(x-1)**3+c*(x-1)**2


def _grown(im, k):
    return im.resize((max(1, int(im.width*k)), max(1, int(im.height*k))), Image.LANCZOS)


def draw(frame, t, data):
    """The opener over `frame` (H x W x 3 uint8) at `t` seconds into it. data: title, artist, cover (path or None),
    horizon (0-1 from the top), across (where its middle sits, 0-1 from the left; .5 = centred)."""
    H, W = frame.shape[:2]
    horizon = int(H*data.get('horizon', .51))
    L, pieces = _pieces(W, H, horizon, t >= TAP+.1, data.get('title', ''), data.get('artist', ''), data.get('cover'),
                          data.get('across', .5))
    base = Image.fromarray(frame).convert('RGBA')
    frost = base.filter(ImageFilter.GaussianBlur(max(4, W/80)))
    out = base.copy()
    above = Image.new('L', (W, H), 0); ImageDraw.Draw(above).rectangle((0, 0, W, horizon), fill=255)
    cx0, cy0 = L.center
    for n, (body, face, hx, hy) in enumerate(pieces):
        r = (t-.15-n*STAGGER)/RISE
        if r <= 0: continue
        fly = max(0., (t-FLY0)/(FLY1-FLY0))
        ghosts = [fly] if fly <= 0 else [max(0., fly-k*.02) for k in range(7, -1, -1)]   # motion blur while flying
        for g, f in enumerate(ghosts):
            p = f*f
            scale = (.85+.15*_spring(r))*(1+3.2*p)
            start_y = horizon+body.height/2+20   # hidden just under the horizon
            x = cx0+(hx-cx0)*(1+4.5*p)
            y = (start_y+(hy-start_y)*_spring(r)) if r < 1 else cy0+(hy-cy0)*(1+4.5*p)
            last = g == len(ghosts)-1
            alpha = min(1., r*2.5)*(1-max(0., (f-.55)/.45))*(1 if last else .22)*(1-min(1., max(0., (fly-.85)/.15)))   # (trails included, gone by the end)
            if alpha <= 0: continue
            b, fc = _grown(body, scale), _grown(face, scale)
            pos = (int(x-b.width/2), int(y-b.height/2))
            if not (-b.width < pos[0] < W and -b.height < pos[1] < H): continue
            place = Image.new('L', (W, H), 0); place.paste(b, pos)
            shape = place.point(lambda a: int(a*alpha))
            if r < 1: shape = ImageChops.multiply(shape, above)   # still behind the horizon
            if last:   # the glass frosts what is behind it, a touch darker, with a soft shadow
                shadow = Image.new('RGBA', (W, H), (10, 20, 30, 0))
                shadow.putalpha(shape.point(lambda a: int(a*.22)).filter(ImageFilter.GaussianBlur(16)))
                out.alpha_composite(shadow, (0, 8))
                out = Image.composite(frost, out, shape)
                dim = Image.new('RGBA', (W, H), (20, 20, 28, 0)); dim.putalpha(shape.point(lambda a: int(a*.18)))
                out.alpha_composite(dim)
            top = Image.new('RGBA', (W, H), (0, 0, 0, 0)); top.paste(fc, pos)
            top.putalpha(ImageChops.multiply(top.getchannel('A'), shape))
            out.alpha_composite(top)
    if TAP <= t <= TAP+.4:   # the finger on play
        k = (t-TAP)/.4; rr = (30+k*26)*L.u/.62
        px, py = L.left+(383+172)*L.u, L.top+288*L.u
        touch = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(touch).ellipse((px-rr, py-rr, px+rr, py+rr), fill=(255, 255, 255, int(140*(1-k))))
        out.alpha_composite(touch)
    return np.asarray(out.convert('RGB')).copy()
