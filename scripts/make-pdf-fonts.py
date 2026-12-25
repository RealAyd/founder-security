"""Makes the two font files that PDFs are set in, from the web fonts in node_modules.

The web fonts come in pieces (Latin, extended Latin, Vietnamese) so that pages load
quickly. A PDF needs whole fonts, so this joins the pieces and fixes the weight.
Only needed when the font package changes:

    pip install fonttools brotli
    python scripts/make-pdf-fonts.py
"""
import os, tempfile
from fontTools.merge import Merger
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

SOURCE = 'node_modules/@fontsource-variable/public-sans/files/public-sans-{}-wght-normal.woff2'
PIECES = ['latin', 'latin-ext', 'vietnamese']

for weight in (400, 700):
    with tempfile.TemporaryDirectory() as folder:
        paths = []
        for piece in PIECES:
            font = TTFont(SOURCE.format(piece))
            instantiateVariableFont(font, {'wght': weight}, inplace=True)
            font.flavor = None
            for table in ('GSUB', 'GDEF', 'STAT', 'DSIG', 'MVAR', 'HVAR'):
                if table in font:
                    del font[table]
            path = os.path.join(folder, piece + '.ttf')
            font.save(path)
            paths.append(path)
        merged = Merger().merge(paths)
        out = f'public/fonts/public-sans-{weight}.ttf'
        merged.save(out)
        print(out, os.path.getsize(out), 'bytes', len(merged.getBestCmap()), 'characters')
