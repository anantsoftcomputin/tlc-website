"""Verify exported content and page fragmentation. Requires PyMuPDF; reads PDFs only."""
import json
import re
import sys
from pathlib import Path
import pymupdf as fitz

folder = Path(__file__).resolve().parent
source = fitz.open(sys.argv[1])
revised = fitz.open(folder / 'family-bangkok-revised.pdf')
fixture = json.loads((folder / 'bangkok-fixture.json').read_text())
flat = lambda copy: re.sub(r'\s+', ' ', copy).strip()
text = flat(' '.join(page.get_text() for page in revised))
assert len(revised) < len(source), 'Revised document should remove wasteful page breaks'
assert 'the a sightseeing stop' not in text
for day in fixture['plan']['days']:
    assert day['title'] in text, day['title']
    for activity in day['activities']:
        assert activity['title'] in text, activity['title']
for extra in fixture['plan']['design']['extras']:
    assert extra['title'] in text
    assert extra['description'] in text
for note in fixture['plan']['design']['travelNotes']:
    assert note in text, note
for required in ['Your itinerary is a proposal', 'Hotels and prices', 'Changes and cancellations', 'Travel arrangements', 'Travel documents', 'Before you confirm', 'info@tlcholidays.in', '+91 89488 88873', 'Karmin Apartments']:
    assert required in text, required
rows = []
for index, page in enumerate(revised):
    body_rect = fitz.Rect(0, 25, page.rect.width, page.rect.height - 35)
    body = page.get_text(clip=body_rect, sort=True).strip()
    assert not body.startswith('Overnight'), f'Isolated overnight on page {index + 1}'
    letters = re.sub(r'[^A-Z]', '', body.upper())
    for label, heading in [('THEFINISHINGTOUCHES','STAYSNOTESOPTIONALEXTRAS'),('BEFOREYOUTRAVEL','TERMSPLANNINGCONDITIONS')]:
        if label in letters:
            assert heading in letters, f'Stranded section label on page {index + 1}'
    blocks = page.get_text('blocks', clip=body_rect)
    rows.append({'page': index+1, 'body_bottom_pt': round(max((block[3] for block in blocks),default=0),1), 'text': page.get_text()})
    page.get_pixmap(matrix=fitz.Matrix(1.2,1.2)).save(str(folder / f'after-page-{index+1}.png'))
for old in folder.glob('after-page-*.png'):
    if int(old.stem.split('-')[-1]) > len(revised): old.unlink()
(folder / 'revised-pdf-analysis.json').write_text(json.dumps({'status':'passed','original_pages':len(source),'revised_pages':len(revised),'checks':['all day titles and activities retained','all optional requests and travel notes retained','all planning terms and contacts retained','no isolated overnight or section label','legacy placeholder grammar normalized'],'pages':rows},indent=2))
if len(sys.argv)>2:
    stress=fitz.open(sys.argv[2])
    first=next(i for i,p in enumerate(stress) if 'Layout stress visit 1\n' in p.get_text())
    last=next(i for i,p in enumerate(stress) if 'Layout stress visit 10\n' in p.get_text())
    assert last>first, 'Long days should flow across pages rather than force one giant block'
    print('Long-day fragmentation: passed')
print(json.dumps({'status':'passed','original_pages':len(source),'revised_pages':len(revised)}))
