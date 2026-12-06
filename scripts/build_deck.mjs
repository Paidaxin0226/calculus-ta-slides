import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {renderLatex} from './latex.mjs';

const args = Object.create(null);
for (let i=2;i<process.argv.length;i+=2) {
  const k=process.argv[i];
  if(!k.startsWith('--') || !process.argv[i+1]) throw Error('Expected --flag value pairs');
  args[k.slice(2)]=process.argv[i+1];
}
for(const k of ['manifest','output-dir','work-dir','name','python','presentation-skill-dir'])
  if(!args[k]) throw Error(`Missing --${k}`);
if(/[<>:"/\\|?*]/.test(args.name) || args.name==='.' || args.name==='..') throw Error('Unsafe output filename');
const nm=process.env.RUNTIME_NODE_MODULES;
if(!nm)throw Error('Set RUNTIME_NODE_MODULES from workspace dependency loader');
const require=createRequire(path.join(nm,'__skill_loader.cjs'));
const {FileBlob,PresentationFile}=await import(pathToFileURL(require.resolve('@oai/artifact-tool')).href);
const skill=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const ps=path.resolve(args['presentation-skill-dir']);
const {finalizePresentation}=await import(pathToFileURL(path.join(ps,'container_tools/artifact_tool_utils.mjs')).href);
const manifestPath=path.resolve(args.manifest),out=path.resolve(args['output-dir']),work=path.resolve(args['work-dir']);
const manifest=JSON.parse((await fs.readFile(manifestPath,'utf8')).replace(/^\uFEFF/,''));
if(manifest.topicTitle!==undefined&&(typeof manifest.topicTitle!=='string'||!manifest.topicTitle.trim()))throw Error('topicTitle must be nonempty English text');
const layouts={section:0,text:1,image:2,split:3,worked:4,answer:5,cumulative:1};
const fields={section:[],text:['body'],image:['image'],split:['body','image'],worked:['body','solution'],answer:['body','result'],cumulative:['body','translation']};
if(!Array.isArray(manifest.slides)||!manifest.slides.length)throw Error('slides must be a non-empty array');
function nonempty(x){return typeof x==='string'&&x.trim().length>0;}
function content(x){return nonempty(x)||(Array.isArray(x)&&x.length>0&&x.every(b=>b&&((nonempty(b.text)&&b.latex===undefined)||(nonempty(b.latex)&&b.text===undefined))));}
for(const [i,d] of manifest.slides.entries()){
  if(!Object.hasOwn(layouts,d.layout))throw Error(`Slide ${i+1}: invalid layout`);
  for(const k of ['title','source',...fields[d.layout]])if(!(['body','solution','result'].includes(k)?content(d[k]):nonempty(d[k])))throw Error(`Slide ${i+1}: missing or invalid ${k}`);
  if(!['extracted','generated','adapted'].includes(d.origin))throw Error(`Slide ${i+1}: invalid origin`);
  if(d.bodyFontSize!==undefined&&(!Number.isFinite(d.bodyFontSize)||d.bodyFontSize<24||d.bodyFontSize>38))throw Error('bodyFontSize must be 24–38');
  if(d.layout==='cumulative'){
    if(!nonempty(d.prompt))throw Error('Cumulative layout requires a topic-specific English prompt');
    if(!nonempty(d.body)||!Array.isArray(d.steps)||d.steps.length>4)throw Error('Cumulative layout requires LaTeX body and up to four steps; use a custom layout for longer proofs');
    if(d.rowCount!==undefined&&(!Number.isInteger(d.rowCount)||d.rowCount<1||d.rowCount>4||d.steps.length>d.rowCount))throw Error('rowCount must be 1–4 and cover every revealed step');
    for(const step of d.steps){
      for(const key of ['text','zh'])if(!nonempty(step[key]))throw Error('Each step needs text and zh');
      if(step.latex!==undefined&&!nonempty(step.latex))throw Error('Optional step latex must be nonempty');
    }
  }
  if(d.image){
    d.image=path.resolve(path.dirname(manifestPath),d.image);
    if(!/\.(png|jpe?g)$/i.test(d.image))throw Error('Only PNG/JPEG images supported');
    await fs.access(d.image);
  }
}
await fs.mkdir(out,{recursive:true});await fs.mkdir(work,{recursive:true});
const pptx=path.join(out,args.name+'.pptx'),pdf=path.join(out,args.name+'.pdf');
for(const f of [pptx,pdf]){try{await fs.access(f);throw Error(`Refusing to overwrite ${f}`);}catch(e){if(e.code!=='ENOENT')throw e;}}
const p=await PresentationFile.importPptx(await FileBlob.load(path.join(skill,'assets/question-template.pptx')));
const templates=[...p.slides.items];
if(templates.length!==6)throw Error('Expected six-slide bundled template');
function fill(shape,text,size,color='#111111'){
  shape.text=text;shape.text.style={typeface:'Arial',fontSize:size,color,autoFit:'none',verticalAlignment:'top',insets:{top:8,left:8,bottom:8,right:8}};
}
let equationIndex=0;
async function fillContent(slide,slot,value,size,color='#111111'){
  if(typeof value==='string'){fill(slot,value,size,color);return;}
  const f={...slot.frame};slot.delete();let y=f.top+8;
  for(const block of value){
    if(block.latex){
      const eq=await renderLatex(block.latex,size,color);
      if(eq.width>f.width-16||y+eq.height>f.top+f.height-8)throw Error('LaTeX does not fit; split the expression or use a larger layout.');
      const prefix=path.join(work,`equation-${++equationIndex}`);
      await fs.writeFile(prefix+'.tex',block.latex);await fs.writeFile(prefix+'.svg',eq.svg);
      slide.images.add({blob:new Uint8Array(eq.png),contentType:'image/png',alt:'LaTeX: '+block.latex,fit:'contain',position:{left:f.left+8,top:y,width:eq.width,height:eq.height}});
      y+=eq.height+18;
    }else{
      const lines=block.text.split('\n');
      const height=lines.length*size*1.35+8;
      if(y+height>f.top+f.height-8)throw Error('Text blocks do not fit; split the content.');
      const sh=slide.shapes.add({geometry:'textbox',position:{left:f.left+8,top:y,width:f.width-16,height},fill:'none',line:{fill:'none',width:0}});
      fill(sh,block.text,size,color);y+=height+10;
    }
  }
}
async function replaceImage(s,slot,d){
  const position={...slot.frame};slot.delete();
  s.images.add({blob:new Uint8Array(await fs.readFile(d.image)),contentType:/\.png$/i.test(d.image)?'image/png':'image/jpeg',alt:d.imageAlt||d.title,fit:'contain',position});
}
async function cumulative(s,slot,d){
  slot.delete();
  function label(text,x,y,w,h,size,color='#111111',chinese=false){
    const sh=s.shapes.add({geometry:'textbox',position:{left:x,top:y,width:w,height:h},fill:'none',line:{fill:'none',width:0}});
    sh.text=text;sh.text.style={typeface:chinese?'Microsoft JhengHei':'Arial',fontSize:size,color,autoFit:'none',insets:{left:0,right:0,top:0,bottom:0}};
  }
  async function math(tex,y,size,maxHeight,color='#111111'){
    const eq=await renderLatex(tex,size,color);
    if(eq.width>610||eq.height>maxHeight)throw Error(`Cumulative formula (${eq.width.toFixed(1)} x ${eq.height.toFixed(1)}) exceeds its area (610 x ${maxHeight.toFixed(1)}); use aligned lines or a custom layout: ${tex}`);
    s.images.add({blob:new Uint8Array(eq.png),contentType:'image/png',alt:'LaTeX: '+tex,fit:'contain',position:{left:56,top:y,width:eq.width,height:eq.height}});
    const prefix=path.join(work,`equation-${++equationIndex}`);await fs.writeFile(prefix+'.tex',tex);await fs.writeFile(prefix+'.svg',eq.svg);
    return eq.height;
  }
  label(d.prompt,56,158,610,30,24);
  const questionHeight=await math(d.body,196,28,110);
  label(d.translation,712,164,200,92,18,'#555555',true);
  const stepsTop=Math.max(276,196+questionHeight+18);
  const rowHeight=(644-stepsTop)/(d.rowCount||4);
  for(let i=0;i<d.steps.length;i++){
    const step=d.steps[i],y=stepsTop+i*rowHeight,color=i===d.steps.length-1?'#007FA3':'#333333';
    label(`${i+1}. ${step.text}`,56,y,610,29,22,color);
    if(step.latex)await math(step.latex,y+31,25,rowHeight-30,color);
    label(`${i+1}. ${step.zh}`,712,y,200,rowHeight-7,17,'#555555',true);
  }
}
for(const d of manifest.slides){
  const s=templates[layouts[d.layout]].duplicate();
  const sh=[...s.shapes.items];
  sh[0].text=d.title;
  // Retain the template title style; body copy is black, not placeholder gray.
  const size=d.bodyFontSize||30;
  if(d.layout==='cumulative')await cumulative(s,sh[1],d);
  if(d.layout==='text')await fillContent(s,sh[1],d.body,size);
  if(d.layout==='image')await replaceImage(s,sh[1],d);
  if(d.layout==='split'){await fillContent(s,sh[1],d.body,size);await replaceImage(s,sh[2],d);}
  if(d.layout==='worked'){await fillContent(s,sh[1],d.body,size);await fillContent(s,sh[3],d.solution,size);}
  if(d.layout==='answer'){await fillContent(s,sh[1],d.body,size);await fillContent(s,sh[2],typeof d.result==='string'?'Answer: '+d.result:d.result,size,'#007FA3');}
  const latex=[d.body,d.solution,d.result].filter(Array.isArray).flat().filter(b=>b.latex).map(b=>b.latex);
  if(d.layout==='cumulative')latex.push(d.body,...d.steps.map(x=>x.latex).filter(Boolean));
  s.speakerNotes.textFrame.setText(`Origin: ${d.origin}\nSource: ${d.source}${d.notes?'\n'+d.notes:''}${latex.length?'\nLaTeX source:\n'+latex.join('\n'):''}`);
  // duplicate() places a copy next to the original; move it to the end explicitly.
  s.moveTo(p.slides.items.length-1);
}
for(const s of templates)s.delete();
const candidate=path.join(work,'candidate.pptx');
await(await PresentationFile.exportPptx(p)).save(candidate);
let finalCandidate=candidate,coverCount=0;
if(manifest.topicTitle){
  const covers=await PresentationFile.importPptx(await FileBlob.load(path.join(skill,'assets/original-reference.pptx')));
  const keep=covers.slides.items.slice(0,2);
  if(keep.length!==2)throw Error('Reference requires textbook cover and chapter divider');
  for(const slide of [...covers.slides.items])if(!keep.includes(slide))slide.delete();
  // Keep the textbook artwork and branding, but remove the source chapter label.
  // Find the two native placeholders by content instead of shape order.
  let coverTopicFound=false;
  for(const shape of keep[0].shapes.items){
    const text=String(shape.text).replace(/\s+/g,' ').trim();
    if(text==='Chapter 2')shape.text=manifest.chapterLabel||'';
    if(text==='Limits and Continuity'){
      shape.text=manifest.coverTitle||manifest.topicTitle.replace(' and ','\nand ');
      coverTopicFound=true;
    }
  }
  if(!coverTopicFound)throw Error('Could not locate the textbook cover topic placeholder');
  keep[1].shapes.items[0].text=manifest.topicTitle;
  const coversPath=path.join(work,'covers.pptx');
  await(await PresentationFile.exportPptx(covers)).save(coversPath);
  finalCandidate=path.join(work,'with-covers.pptx');
  const merge=spawnSync(args.python,[path.join(skill,'scripts/prepend_covers.py'),'--covers',coversPath,'--body',candidate,'--output',finalCandidate],{encoding:'utf8'});
  if(merge.error||merge.status!==0)throw Error(`Cover merge failed: ${merge.error||merge.stderr}`);
  coverCount=2;
}
await finalizePresentation({workspaceDir:path.dirname(manifestPath),candidatePath:finalCandidate,finalPath:pptx,
  pythonExecutable:args.python,integrityValidatorPath:path.join(ps,'container_tools/inspect_presentation_package_integrity.py'),
  layoutValidatorPath:path.join(ps,'container_tools/inspect_presentation_layout_geometry.py'),
  layoutArgs:['--expected-slide-size-emu','9144000,6858000','--validate-heading-fit'],
  explicitTotalSlideCount:manifest.slides.length+coverCount,verifyArtifactToolImport:true,receiptPath:path.join(work,'validation.json')});
const final=await PresentationFile.importPptx(await FileBlob.load(pptx));
if(final.slides.items.length!==manifest.slides.length+coverCount)throw Error('Slide count mismatch after export');
const pngs=[];
for(let i=0;i<final.slides.items.length;i++){
  const s=final.slides.getItem(i);
  if(i>=coverCount&&String(s.shapes.items[0].text)!==manifest.slides[i-coverCount].title)throw Error(`Slide ${i+1} order/title mismatch`);
  const png=await s.export({format:'png',scale:2});
  const f=path.join(work,`slide-${String(i+1).padStart(3,'0')}.png`);
  await fs.writeFile(f,new Uint8Array(await png.arrayBuffer()));pngs.push(f);
  const l=await s.export({format:'layout'});await fs.writeFile(path.join(work,`slide-${i+1}.layout.json`),await l.text());
}
const images=path.join(work,'images.json');await fs.writeFile(images,JSON.stringify(pngs,null,2));
const result=spawnSync(args.python,[path.join(skill,'scripts/images_to_pdf.py'),'--images',images,'--output',pdf],{encoding:'utf8'});
if(result.error||result.status!==0)throw Error(`PDF generation failed: ${result.error||result.stderr}`);
await fs.writeFile(path.join(work,'sources.json'),JSON.stringify(manifest.slides.map((d,i)=>({slide:i+1+coverCount,title:d.title,origin:d.origin,source:d.source})),null,2));
console.log(JSON.stringify({pptx,pdf,slides:pngs.length,pdfMode:'raster',reviewImages:pngs,visualReviewRequired:true}));
