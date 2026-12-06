import {createRequire} from 'node:module';
import path from 'node:path';
const local=createRequire(import.meta.url);
const {mathjax}=local('mathjax-full/js/mathjax.js');
const {TeX}=local('mathjax-full/js/input/tex.js');
const {SVG}=local('mathjax-full/js/output/svg.js');
const {liteAdaptor}=local('mathjax-full/js/adaptors/liteAdaptor.js');
const {RegisterHTMLHandler}=local('mathjax-full/js/handlers/html.js');
local('mathjax-full/js/input/tex/ams/AmsConfiguration.js');
let sharp;
try { sharp=local('sharp'); }
catch(error) {
  if(!process.env.RUNTIME_NODE_MODULES) throw error;
  sharp=createRequire(path.join(process.env.RUNTIME_NODE_MODULES,'latex-loader.cjs'))('sharp');
}
const adaptor=liteAdaptor();RegisterHTMLHandler(adaptor);
const doc=mathjax.document('',{InputJax:new TeX({packages:['base','ams'],formatError:(_jax,error)=>{throw Error('LaTeX: '+error.message);}}),OutputJax:new SVG({fontCache:'none'})});

export async function renderLatex(latex,size=32,color='#111111'){
  if(typeof latex!=='string'||!latex.trim())throw Error('Empty LaTeX expression');
  const container=doc.convert(latex,{display:true});
  let svg=adaptor.outerHTML(adaptor.firstChild(container));
  if(svg.includes('data-mml-node="merror"'))throw Error('Invalid LaTeX expression');
  const m=svg.match(/viewBox="([^"]+)"/);
  if(!m)throw Error('LaTeX SVG has no viewBox');
  const [,,w,h]=m[1].split(/\s+/).map(Number);
  const width=w/1000*size,height=h/1000*size;
  svg=svg.replace(/width="[^"]+"/,`width="${width}"`).replace(/height="[^"]+"/,`height="${height}"`).replaceAll('currentColor',color);
  const png=await sharp(Buffer.from(svg)).resize(Math.ceil(width*3),Math.ceil(height*3)).png().toBuffer();
  return {svg,png,width,height};
}
