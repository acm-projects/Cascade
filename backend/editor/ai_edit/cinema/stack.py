"""The "stack" style for the big count words (VisualPlan.big_words_style = 'stack').

The count words (ONE, TWO, THREE) appear small in the distance and stack up line by line while the camera pushes
toward them, then the camera rushes past them just as the last word (the title, CASCADE) lands; the title lands big
in the middle and holds to the end, drifting a touch closer. All white, in a tight condensed grotesque.
Drawn by render.Composer for the 'stack' and 'holdword' overlays.
"""
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from . import look

CONDENSED = Path('/System/Library/Fonts/HelveticaNeue.ttc')   # Helvetica Neue Condensed Bold where the machine has it


def condensed(size):
    size = max(1, int(size))
    if CONDENSED.is_file():
        return ImageFont.truetype(str(CONDENSED), size, index=4)
    return look.HEAVY(size)   # Anton, a condensed display face that ships with Cascade


def _ease(x):
    x = max(0., min(1., x)); return 1-(1-x)**3


def _smooth(x):
    x = max(0., min(1., x)); return x*x*(3-2*x)


def _tight(d, x, y, text, f, fill, centre=False):
    """Text set a little tighter than the font's own spacing. (x, y): its top-left, or its middle when centre."""
    track = -.02*f.size
    width = sum(f.getlength(c) for c in text)+track*(len(text)-1)
    if centre:
        top, bottom = f.getbbox(text)[1], f.getbbox(text)[3]
        x, y = x-width/2, y-(top+bottom)/2
    for c in text:
        d.text((x, y), c, font=f, fill=fill)
        x += f.getlength(c)+track
    return width


def _white(frame, mask, strength=1., blur=9):
    """Plain white letters with a soft dark shadow, so they read over bright footage."""
    if strength <= 0 or not mask.getbbox(): return frame
    img = Image.fromarray(frame).convert('RGBA')
    W, H = img.size
    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    shadow.putalpha(mask.point(lambda a: int(a*.5*strength)).filter(ImageFilter.GaussianBlur(blur)))
    img.alpha_composite(shadow, (max(1, W//640), max(2, H//180)))
    white = Image.new('RGBA', (W, H), (255, 255, 255, 0))
    white.putalpha(mask.point(lambda a: int(a*strength)))
    img.alpha_composite(white)
    return np.asarray(img.convert('RGB')).copy()


def push(t, first, title_at):
    """How big the stacked words are: a slow push in, then the camera rushes past them as the title arrives."""
    rush = title_at-.21
    s = .55*math.exp(.6*(min(t, rush)-first))
    if t > rush: s *= math.exp(9*(t-rush))
    return s


def draw_stack(frame, t, data):
    """data: words [(word, at)], title_at (when the camera has rushed past them)."""
    H, W = frame.shape[:2]
    words, title_at = data['words'], data['title_at']
    s = push(t, words[0][1], title_at)
    size = 170*s*H/1080
    f = condensed(size)
    line = size*.92
    widest = max(sum(f.getlength(c) for c in w)-.02*size*(len(w)-1) for w, _ in words)
    cx, cy = W*.656-330*s*W/1920, H*.565-90*s*H/1080   # away from where the camera is heading
    left, top = cx-widest/2, cy-line*len(words)/2
    mask = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(mask)
    for k, (word, at) in enumerate(words):
        if at <= t: _tight(d, left, top+k*line, word, f, int(255*_ease((t-at)/.12)))
    passing = 1-_smooth((t-(title_at-.14))/.16)   # fading as the camera rushes past
    return _white(frame, mask, passing, blur=min(40, 9*s))


def draw_title(frame, t, data):
    """data: text, at. The title lands big with a pop and drifts a touch closer to the end."""
    H, W = frame.shape[:2]
    since = t-data['at']
    grow = (1+.14*(1-_ease(since/.12)))*(1+.06*since)
    f = condensed(.305*H*grow)
    if f.getlength(data['text']) > W*.9: f = condensed(f.size*W*.9/f.getlength(data['text']))
    mask = Image.new('L', (W, H), 0)
    _tight(ImageDraw.Draw(mask), W/2, H*.52, data['text'], f, 255, centre=True)
    return _white(frame, mask)
