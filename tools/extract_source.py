"""Extract source text without OCR. Page numbers are physical pages / slide order."""
import argparse
from pathlib import Path, PurePosixPath
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

NS = {'p': 'http://schemas.openxmlformats.org/presentationml/2006/main',
      'a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
      'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}

def xml_text(data):
    # One line per paragraph: a word may be split across runs when its formatting changes.
    root = ET.fromstring(data)
    text, br = '{' + NS['a'] + '}t', '{' + NS['a'] + '}br'
    return '\n'.join(''.join('\n' if e.tag == br else e.text or '' for e in p.iter() if e.tag in (text, br))
                     for p in root.findall('.//a:p', NS))

def target_path(base, target):
    import posixpath
    return posixpath.normpath(posixpath.join(posixpath.dirname(base), target)) if not target.startswith('/') else target.lstrip('/')

def relations(archive, filename):
    p = PurePosixPath(filename)
    rel = str(p.parent / '_rels' / (p.name + '.rels'))
    if rel not in archive.namelist():
        return {}
    return {r.attrib['Id']: (target_path(filename, r.attrib['Target']), r.attrib.get('Type', ''))
            for r in ET.fromstring(archive.read(rel)) if r.attrib.get('TargetMode') != 'External'}

def extract(path):
    suffix = path.suffix.lower()
    if suffix == '.pdf':
        from pypdf import PdfReader
        pages = [p.extract_text() or '' for p in PdfReader(path).pages]
        if pages and sum(len(re.sub(r'\s', '', p)) < 30 for p in pages) > len(pages) / 2:
            print('AVISO: a maioria das páginas quase não tem texto. Parece digitalizado; precisa de OCR.', file=sys.stderr)
        return pages
    if suffix == '.pptx':
        with zipfile.ZipFile(path) as z:
            rels = relations(z, 'ppt/presentation.xml')
            presentation = ET.fromstring(z.read('ppt/presentation.xml'))
            pages = []
            for slide in presentation.findall('.//p:sldId', NS):
                filename = rels[slide.attrib['{' + NS['r'] + '}id']][0]
                text = xml_text(z.read(filename))
                for note, kind in relations(z, filename).values():
                    if kind.endswith('/notesSlide'):
                        text += '\nNotas:\n' + xml_text(z.read(note))
                pages.append(text)
            return pages
    if suffix == '.txt':
        text = path.read_text(encoding='utf-8-sig')
        return text.split('\f')
    raise ValueError('Use um arquivo .pdf, .pptx ou .txt.')

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('file', type=Path)
    parser.add_argument('sourceId')
    parser.add_argument('--out', type=Path, default=Path('conteudo/fontes'))
    args = parser.parse_args()
    if not re.fullmatch(r'[a-zA-Z0-9_-]+', args.sourceId):
        parser.error('sourceId deve conter apenas letras, números, _ e hífen.')
    pages = extract(args.file)
    args.out.mkdir(parents=True, exist_ok=True)
    output = args.out / (args.sourceId + '.txt')
    output.write_text('\n\n'.join(f'=== p. {i} ===\n{text}' for i, text in enumerate(pages, 1)), encoding='utf-8')
    print(f'{len(pages)} páginas extraídas: {output}')

if __name__ == '__main__':
    main()
