import argparse,zipfile,posixpath as pp,xml.etree.ElementTree as E
from pathlib import Path
P='http://schemas.openxmlformats.org/presentationml/2006/main';R='http://schemas.openxmlformats.org/officeDocument/2006/relationships';Q='http://schemas.openxmlformats.org/package/2006/relationships';C='http://schemas.openxmlformats.org/package/2006/content-types'
E.register_namespace('p',P);E.register_namespace('r',R);E.register_namespace('',C)
def xml(e):return E.tostring(e,encoding='utf-8',xml_declaration=True)
def relpath(part):return pp.join(pp.dirname(part),'_rels',pp.basename(part)+'.rels')
def merge(covers,body,output):
 if Path(output).exists():raise FileExistsError(output)
 with zipfile.ZipFile(body) as b,zipfile.ZipFile(covers) as c:
  data={n:b.read(n) for n in b.namelist()};ct=E.fromstring(data['[Content_Types].xml']);srcct=E.fromstring(c.read('[Content_Types].xml'))
  overrides={e.attrib['PartName'].lstrip('/'):e.attrib['ContentType'] for e in srcct if e.tag.endswith('Override')}
  defaults={e.attrib['Extension']:e.attrib['ContentType'] for e in srcct if e.tag.endswith('Default')}
  copied={}
  def copy(part):
   if part in copied:return copied[part]
   dest=('ppt/slides/cover-'+pp.basename(part)) if part.startswith('ppt/slides/') and part.endswith('.xml') else 'ppt/cover-import/'+part;copied[part]=dest;data[dest]=c.read(part)
   typ=overrides.get(part,defaults.get(part.rsplit('.',1)[-1]))
   if typ:E.SubElement(ct,'{'+C+'}Override',{'PartName':'/'+dest,'ContentType':typ})
   rp=relpath(part)
   if rp in c.namelist():
    rr=E.fromstring(c.read(rp))
    for e in rr:
     if e.get('TargetMode')=='External':continue
     target=e.attrib['Target'];resolved=pp.normpath(pp.join(pp.dirname(part),target)) if not target.startswith('/') else target.lstrip('/')
     e.set('Target',pp.relpath(copy(resolved),pp.dirname(dest)))
    data[relpath(dest)]=xml(rr)
   return dest
  pres=E.fromstring(data['ppt/presentation.xml']);rels=E.fromstring(data['ppt/_rels/presentation.xml.rels']);ids={e.get('Id') for e in rels}
  def addrel(typ,target):
   i=1
   while 'coverRel'+str(i) in ids:i+=1
   rid='coverRel'+str(i);ids.add(rid);E.SubElement(rels,'{'+Q+'}Relationship',{'Id':rid,'Type':R+'/'+typ,'Target':pp.relpath(target,'ppt')});return rid
  cp=E.fromstring(c.read('ppt/presentation.xml'));cr={e.get('Id'):e.get('Target') for e in E.fromstring(c.read('ppt/_rels/presentation.xml.rels'))}
  lst=pres.find('{'+P+'}sldIdLst');n=max(int(e.get('id')) for e in lst)+1
  added=[]
  for e in cp.find('{'+P+'}sldIdLst'):
   target=pp.normpath(pp.join('ppt',cr[e.get('{'+R+'}id')])).lstrip('/')
   dest=copy(target);rid=addrel('slide',dest);added.append(E.Element('{'+P+'}sldId',{'id':str(n),'{'+R+'}id':rid}));n+=1
  for i,e in enumerate(added):lst.insert(i,e)
  masters=pres.find('{'+P+'}sldMasterIdLst')
  if masters is None:masters=E.Element('{'+P+'}sldMasterIdLst');pres.insert(0,masters)
  mid=max([int(e.get('id')) for e in masters]+[2147483647])+1
  for src,dest in copied.items():
   if overrides.get(src)=='application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml':
    rid=addrel('slideMaster',dest);E.SubElement(masters,'{'+P+'}sldMasterId',{'id':str(mid),'{'+R+'}id':rid});mid+=1
  data['ppt/presentation.xml']=xml(pres);data['ppt/_rels/presentation.xml.rels']=xml(rels);data['[Content_Types].xml']=xml(ct)
  Path(output).parent.mkdir(parents=True,exist_ok=True)
  with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED) as z:
   for name,value in data.items():z.writestr(name,value)
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--covers',required=True);a.add_argument('--body',required=True);a.add_argument('--output',required=True);v=a.parse_args();merge(v.covers,v.body,v.output)
