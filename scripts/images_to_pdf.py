"""Create a same-size slide PDF from reviewed PNGs."""
import argparse
import json
from pathlib import Path
from PIL import Image
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import ImageReader
from pypdf import PdfReader


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--images', required=True)
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    paths = json.loads(Path(args.images).read_text(encoding='utf-8-sig'))
    out = Path(args.output)
    if out.exists():
        raise FileExistsError(out)
    if not paths:
        raise ValueError('No slide images')
    for p in paths:
        with Image.open(p) as im:
            if im.width * 3 != im.height * 4 or im.width < 1920:
                raise ValueError(f'Invalid slide dimensions: {p}')
            im.verify()
    out.parent.mkdir(parents=True, exist_ok=True)
    c = Canvas(str(out), pagesize=(720, 540), pageCompression=1)
    c.setTitle(out.stem)
    c.setSubject('Slide image PDF; text is not selectable')
    for p in paths:
        c.drawImage(ImageReader(p), 0, 0, width=720, height=540)
        c.showPage()
    c.save()
    doc = PdfReader(out)
    assert len(doc.pages) == len(paths), 'PDF page count mismatch'
    assert all(float(p.mediabox.width) == 720 and float(p.mediabox.height) == 540 for p in doc.pages)
    print(json.dumps({'pages': len(doc.pages), 'pdfMode': 'raster'}))


if __name__ == '__main__':
    main()
