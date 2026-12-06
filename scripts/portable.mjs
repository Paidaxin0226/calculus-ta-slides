// Public dependencies only. Same CLI on Windows, macOS and Linux.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import pptxgen from 'pptxgenjs';
import {renderLatex} from './latex.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args={};
for(let i=2;i<process.argv.length;i+=2){if(!process.argv[i+1])throw Error('Use --key value');args[process.argv[i].replace(/^--/,'')]=process.argv[i+1];}
if(!args.input||!args.out)throw Error('Usage: node scripts/portable.mjs --input questions.json --out OUTPUT [--python python3] [--soffice PATH]');
const out=path.resolve(args.out);
await fs.mkdir(out,{recursive:true});
const name=args.name||'Calculus';
if(!/^[\p{L}\p{N}_ -]+$/u.test(name))throw Error('Use a simple filename');
for(const ext of ['pptx','pdf']){try{await fs.access(path.join(out,name+'.'+ext));throw Error('Output exists; choose a new directory');}catch(e){if(e.code!=='ENOENT')throw e;}}
function run(cmd, args) {
  const result = spawnSync(cmd, args, {encoding: 'utf8', timeout: 180000, env: {...process.env, PYTHONUTF8: '1'}});
  if (result.error || result.status !== 0) {
    throw new Error(`${cmd}: ${result.error?.message || result.stderr || result.stdout || `exit ${result.status}`}`, {cause: result.error});
  }
  return result.stdout;
}
const python=args.python||(process.platform==='win32'?'python':'python3');
const work=await fs.mkdtemp(path.join(os.tmpdir(),'calc-deck-'));
const data=JSON.parse((await fs.readFile(args.input,'utf8')).replace(/^\uFEFF/,''));
if(!data.topicTitle?.trim())throw Error('topicTitle is required');
run(python,[path.join(root,'scripts/expand_questions.py'),'--input',path.resolve(args.input),'--output',path.join(work,'deck.json')]);
const deck=JSON.parse(await fs.readFile(path.join(work,'deck.json'),'utf8'));
const pptx=new pptxgen();pptx.defineLayout({name:'CALC',width:10,height:7.5});pptx.layout='CALC';
pptx.author='Calculus teaching';pptx.subject=data.topicTitle;pptx.title=data.topicTitle;pptx.lang='en-US';
const S=1/96,blue='007FA3';
function text(slide,value,x,y,w,h,size,color='111111',zh=false){
  // Conservative overflow check; never silently shrink a proof.
  const units=[...value].reduce((n,c)=>n+(c.charCodeAt(0)>255?1:0.53),0);
  if(Math.ceil(units/(w/size))*size*1.2>h+size*.3)throw Error('Text too long: '+value+'; split into natural subparts');
  slide.addText(value,{x:x*S,y:y*S,w:w*S,h:h*S,fontFace:zh?'Microsoft JhengHei':'Arial',fontSize:size*.75,color,margin:0,breakLine:false,paraSpaceAfterPt:0,valign:'top'});
}
const referenceCover = path.join(root, 'assets/original-reference.pptx');
const hasReferenceCover = await fs.access(referenceCover).then(() => true, error => {
  if (error.code === 'ENOENT') return false;
  throw error;
});
if (!hasReferenceCover) {
  const cover = pptx.addSlide();
  cover.background = {color: 'FFFFFF'};
  text(cover, 'Calculus TA Session', 56, 164, 848, 80, 54, blue);
  text(cover, data.topicTitle, 56, 276, 848, 170, 42);

  const divider = pptx.addSlide();
  divider.background = {color: 'FFFFFF'};
  text(divider, data.topicTitle, 56, 252, 848, 190, 52, blue);
}
async function math(slide,latex,x,y,size,maxW,maxH,color='111111'){
  const eq=await renderLatex(latex,size,'#'+color);
  if(eq.width>maxW||eq.height>maxH)throw Error('Formula exceeds available space; split the derivation: '+latex);
  slide.addImage({data:'image/png;base64,'+eq.png.toString('base64'),x:x*S,y:y*S,w:eq.width*S,h:eq.height*S,altText:'LaTeX: '+latex});return eq.height;
}
for(const d of deck.slides){
 const s=pptx.addSlide();s.background={color:'FFFFFF'};
 text(s,d.title,56,64,840,65,36,blue);
 text(s,d.prompt,56,158,610,34,24);
 const height=await math(s,d.body,56,196,28,610,110);
 text(s,d.translation,712,164,200,100,18,'666666',true);
 const top=Math.max(276,196+height+18),row=(644-top)/d.rowCount;
 for(const [i,step]of d.steps.entries()){
  const y=top+i*row,color=i===d.steps.length-1?blue:'333333';
  text(s,`${i+1}. ${step.text}`,56,y,610,30,22,color);
  if(step.latex)await math(s,step.latex,56,y+31,25,610,row-32,color);
  text(s,`${i+1}. ${step.zh}`,712,y,200,row-7,17,color,true);
 }
 s.addNotes(JSON.stringify({source:d.source,origin:d.origin,latex:d.body,steps:d.steps},null,2));
}
const final=path.join(out,name+'.pptx');
const body = path.join(work, 'body.pptx');
const coverScript = path.join(root, 'scripts/portable_covers.py');
await pptx.writeFile({fileName: body});
if (hasReferenceCover) {
  run(python, [coverScript, referenceCover, body, final, data.topicTitle]);
} else {
  run(python, [coverScript, '--normalize', body, final]);
}
await fs.writeFile(path.join(out,'sources.json'),JSON.stringify(data,null,2));
if(args['pptx-only']==='true'){console.log('PPTX-only diagnostic complete: '+final);process.exit(0);}
const defaultConverters = process.platform === 'win32'
  ? ['soffice.com', 'C:/Program Files/LibreOffice/program/soffice.com', 'soffice', 'C:/Program Files/LibreOffice/program/soffice.exe']
  : ['soffice', ...(process.platform === 'darwin' ? ['/Applications/LibreOffice.app/Contents/MacOS/soffice'] : [])];
const converters = [...new Set([args.soffice, process.env.SOFFICE, ...defaultConverters].filter(Boolean))];
const converterArgs = [`-env:UserInstallation=${pathToFileURL(path.join(work, 'lo-profile')).href}`, '--headless', '--convert-to', 'pdf', '--outdir', out, final];
let converted = false;
for (const converter of converters) {
  try {
    run(converter, converterArgs);
    converted = true;
    break;
  } catch (error) {
    if (error.cause?.code !== 'ENOENT') throw error;
  }
}
if (!converted) throw Error('PPTX created, PDF unfinished. Install LibreOffice or provide --soffice PATH.');
const pdf=path.join(out,name+'.pdf');if((await fs.stat(pdf)).size<1000)throw Error('PDF export failed');
await fs.writeFile(path.join(out,'build-report.json'),JSON.stringify({engine:'portable',slides:deck.slides.length+2,pptx:final,pdf,visualReviewRequired:true},null,2));
console.log('Created PPTX and PDF. Review every rendered page before delivery.');
