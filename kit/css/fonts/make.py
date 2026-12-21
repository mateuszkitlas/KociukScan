# /// script
# dependencies = ["fonttools[woff]"]
# ///
"""Makes jost-300/400/500.woff2 here: Jost as Google Fonts has it, plus the Ukrainian and Belarusian letters it lacks
(the browser drew them in another font), made of its own shapes.

    uv run css/fonts/make.py <Jost[wght].ttf>   # google/fonts, ofl/jost (OFL.txt here: its licence)
"""
import sys
from pathlib import Path

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.reverseContourPen import ReverseContourPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

# the same shape as a letter it has
SAME = {"і": "i", "І": "I", "ї": "ï", "Ї": "Ï", "ʼ": "’"}
MIRRORED = {"є": "э", "Є": "Э"}
# with an upturn at the right end of its bar, this high for the letter's height
UPTURNED = {"ґ": ("г", 0.3), "Ґ": ("Г", 0.2)}


def outline(font, char):
    glyphs = font.getGlyphSet()
    name = font.getBestCmap()[ord(char)]
    pen = DecomposingRecordingPen(glyphs)
    glyphs[name].draw(pen)
    return pen, font["hmtx"][name][0]


def add(font, char, glyph, advance):
    name = f"uni{ord(char):04X}"
    glyf = font["glyf"]
    glyf[name] = glyph
    font.setGlyphOrder(glyf.glyphOrder)
    glyph.recalcBounds(glyf)
    font["hmtx"][name] = (advance, glyph.xMin)
    map_to(font, char, name)


def map_to(font, char, name):
    for table in font["cmap"].tables:
        if table.isUnicode():
            table.cmap[ord(char)] = name


def mirrored(font, source):
    recording, advance = outline(font, source)
    pen = TTGlyphPen(None)
    # mirrored contours turn the other way round: turned back
    recording.replay(TransformPen(ReverseContourPen(pen), (-1, 0, 0, 1, advance, 0)))
    return pen.glyph(), advance


def upturned(font, source, rise):
    recording, advance = outline(font, source)
    points = [point for _, args in recording.value for point in args]
    xs = sorted({x for x, _ in points})
    top = max(y for _, y in points)
    end = xs[-1]
    # the bar's thickness, at its right end; the upturn as thick as the stem
    bar = top - min(y for x, y in points if x == end)
    stem = xs[1] - xs[0]
    pen = TTGlyphPen(None)
    recording.replay(pen)
    low, high = top - bar, top + round(top * rise)
    # the same way round as the letter's contour (Jost's: counterclockwise), or the overlap would be a hole
    pen.moveTo((end - stem, high))
    pen.lineTo((end - stem, low))
    pen.lineTo((end, low))
    pen.lineTo((end, high))
    pen.closePath()
    return pen.glyph(), advance


def make(source, weight, target):
    font = instancer.instantiateVariableFont(TTFont(source), {"wght": weight})
    cmap = font.getBestCmap()
    for char, like in SAME.items():
        if ord(char) not in cmap:
            map_to(font, char, cmap[ord(like)])
    for char, like in MIRRORED.items():
        add(font, char, *mirrored(font, like))
    for char, (like, rise) in UPTURNED.items():
        add(font, char, *upturned(font, like, rise))
    font.flavor = "woff2"
    font.save(target)


if __name__ == "__main__":
    for weight in (300, 400, 500):
        make(sys.argv[1], weight, Path(__file__).parent / f"jost-{weight}.woff2")
