"""Tests generate their own tiny sources; never read repository PDFs."""
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile
import subprocess
from pypdf import PdfWriter
from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject

SCRIPT = Path(__file__).resolve().parents[1] / 'tools' / 'extract_source.py'

class ExtractionTests(unittest.TestCase):
    def run_extract(self, source, directory):
        return subprocess.run([sys.executable,'-X','utf8',str(SCRIPT),str(source),'test','--out',str(directory)],capture_output=True,text=True,encoding='utf-8')

    def test_txt(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); source=root/'source.txt'
            source.write_text('Primeira página\fSegunda página',encoding='utf-8')
            result=self.run_extract(source,root/'out')
            self.assertEqual(result.returncode,0,result.stderr)
            self.assertIn('=== p. 2 ===\nSegunda página',(root/'out/test.txt').read_text(encoding='utf-8'))

    def test_pdf_and_scanned_warning(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); source=root/'generated.pdf'; writer=PdfWriter()
            for text in ('Physical first page has enough selectable text for testing.','Physical second page has distinct selectable text for testing.'):
                page=writer.add_blank_page(width=300,height=200)
                font=DictionaryObject({NameObject('/Type'):NameObject('/Font'),NameObject('/Subtype'):NameObject('/Type1'),NameObject('/BaseFont'):NameObject('/Helvetica')})
                page[NameObject('/Resources')]=DictionaryObject({NameObject('/Font'):DictionaryObject({NameObject('/F1'):writer._add_object(font)})})
                stream=DecodedStreamObject(); stream.set_data(f'BT /F1 12 Tf 10 100 Td ({text}) Tj ET'.encode())
                page[NameObject('/Contents')]=writer._add_object(stream)
            writer.write(source)
            result=self.run_extract(source,root/'out'); self.assertEqual(result.returncode,0,result.stderr)
            output=(root/'out/test.txt').read_text(encoding='utf-8')
            self.assertIn('=== p. 1 ===\nPhysical first',output); self.assertIn('=== p. 2 ===\nPhysical second',output)
            blank=PdfWriter(); blank.add_blank_page(width=100,height=100); blank.write(source)
            result=self.run_extract(source,root/'out'); self.assertIn('OCR',result.stderr)

    def test_pptx_order_and_notes(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); source=root/'generated.pptx'
            prefix='<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            relprefix='<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            def slide(text): return f'<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>{text}</a:t></a:r></a:p></p:sld>'
            with zipfile.ZipFile(source,'w') as z:
                z.writestr('ppt/presentation.xml',prefix+'<p:sldIdLst><p:sldId id="1" r:id="rB"/><p:sldId id="2" r:id="rA"/></p:sldIdLst></p:presentation>')
                z.writestr('ppt/_rels/presentation.xml.rels',relprefix+'<Relationship Id="rA" Target="slides/slide1.xml" Type="slide"/><Relationship Id="rB" Target="slides/slide2.xml" Type="slide"/></Relationships>')
                z.writestr('ppt/slides/slide1.xml',slide('Second in presentation</a:t></a:r></a:p><a:p><a:r><a:t>vasodila</a:t></a:r><a:r><a:t>tação'))
                z.writestr('ppt/slides/slide2.xml',slide('First in presentation'))
                z.writestr('ppt/slides/_rels/slide2.xml.rels',relprefix+'<Relationship Id="note" Target="../notesSlides/notesSlide1.xml" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide"/></Relationships>')
                z.writestr('ppt/notesSlides/notesSlide1.xml',slide('Important speaker note'))
            result=self.run_extract(source,root/'out'); self.assertEqual(result.returncode,0,result.stderr)
            output=(root/'out/test.txt').read_text(encoding='utf-8')
            self.assertTrue(output.index('First in presentation') < output.index('Second in presentation'))
            self.assertIn('Important speaker note',output)
            self.assertIn('presentation\nvasodilatação',output)

if __name__ == '__main__':
    unittest.main()
