// Derive the defaults from the same rules as a new photograph. Never inherit
// orchestration from the historical catalogue. Keep scores and photos separate.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {mainStyles,structure} from '../BuildingScore_v03/engine.mjs';
import {matchInstrumentation} from '../BuildingScore_v03/style-match.mjs';

const root=new URL('../BuildingScore_v03/',import.meta.url);
const read=path=>readFileSync(new URL(path,root));
const entries=JSON.parse(read('assets/library-097.json')).map(item=>{
  const {id,architecture,image,score}=item;
  const {components}=JSON.parse(read(score||'assets/'+id+'.json'));
  const match=matchInstrumentation(components,structure(components),{id,architecture,exact:true});
  if(!match || !mainStyles.includes(match.key) || match.key==='neutral')
    throw Error('No playable default for '+id);
  const sha256=createHash('sha256').update(read(image)).digest('hex');
  if(item.sha256 && sha256!==item.sha256)throw Error('Unexpected source photo for '+id);
  return {...item,sha256,style:match.key,styleReason:match.reason,styleBasis:match.basis};
});
if(new Set(entries.map(item=>item.sha256)).size!==entries.length)
  throw Error('Duplicate catalogue photograph');
const output=new URL('assets/library-0911.json',root);
const content=JSON.stringify(entries,null,2)+'\n';
if(process.argv.includes('--check')){
  if(readFileSync(output,'utf8')!==content)throw Error('Run node tools/build_library.mjs to update the library');
}else writeFileSync(output,content);
console.log('Verified',entries.length,'photo defaults and',new Set(entries.map(e=>e.style)).size,'creative styles');
