"""Keep the two original covers and replace their topic text; standard library only."""
import json, sys, zipfile, xml.etree.ElementTree as E
from pathlib import Path
from prepend_covers import merge
P='http://schemas.openxmlformats.org/presentationml/2006/main'
A='http://schemas.openxmlformats.org/drawingml/2006/main'

def prepare(source, target, topic):
    with zipfile.ZipFile(source) as z:
        data={n:z.read(n) for n in z.namelist()}
    pres=E.fromstring(data['ppt/presentation.xml'])
    ids=pres.find('{'+P+'}sldIdLst')
    for node in list(ids)[2:]: ids.remove(node)
    data['ppt/presentation.xml']=E.tostring(pres, encoding='utf-8',xml_declaration=True)
    for i in (1,2):
        name=f'ppt/slides/slide{i}.xml'
        root=E.fromstring(data[name])
        for shape in root.findall('.//{'+P+'}sp'):
            texts=shape.findall('.//{'+A+'}t')
            value=''.join(t.text or '' for t in texts)
            replace = '' if i==1 and value.strip()=='Chapter 2' else None
            if (i==1 and value.strip()=='Limits and Continuity') or (i==2 and 'Rates of Change' in value): replace=topic
            elif i==2 and value.strip().startswith('Section 2.1'): replace=''
            if replace is not None and texts:
                texts[0].text=replace
                for t in texts[1:]: t.text=''
        data[name]=E.tostring(root, encoding='utf-8',xml_declaration=True)
    with zipfile.ZipFile(target,'w',zipfile.ZIP_DEFLATED) as z:
        for name,blob in data.items(): z.writestr(name,blob)

def normalize_content_types(source, output):
    # PptxGenJS 3.x may declare unused slide masters. Remove only absent overrides.
    with zipfile.ZipFile(source) as z:
        parts={n:z.read(n) for n in z.namelist()}
    ct=E.fromstring(parts['[Content_Types].xml'])
    for node in list(ct):
        if node.tag.endswith('Override') and node.get('PartName','').lstrip('/') not in parts:
            ct.remove(node)
    parts['[Content_Types].xml']=E.tostring(ct,encoding='utf-8',xml_declaration=True)
    with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED) as z:
        for name,blob in parts.items(): z.writestr(name,blob)


if __name__ == '__main__':
    if len(sys.argv) == 4 and sys.argv[1] == '--normalize':
        normalize_content_types(sys.argv[2], sys.argv[3])
    elif len(sys.argv) == 5:
        source, body, output, topic = sys.argv[1:]
        covers = Path(body).with_name('covers.pptx')
        merged = Path(body).with_name('with-covers.pptx')
        prepare(source, covers, topic)
        merge(covers, body, merged)
        normalize_content_types(merged, output)
    else:
        raise SystemExit('Usage: portable_covers.py --normalize BODY OUTPUT or SOURCE BODY OUTPUT TOPIC')
