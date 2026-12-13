import {readFileSync,realpathSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {RISK_LEVELS} from './policy.mjs';
import {checkProfileName} from './setup.mjs';

// Suggested profile templates: author-written, exact route IDs, filtered by what the session catalog offers.
// Nothing here reads credentials or ranks models; availability is the only signal.
const ROLES=['planning','coder','quality','security'];
const MAX_TEMPLATES=64,MAX_FILE_BYTES=100*1024;
const CONTROL=/[\x00-\x1f\x7f-\x9f]/;
const ROUTE=/^[^\s/\x00-\x1f\x7f-\x9f]+\/[^\s\x00-\x1f\x7f-\x9f]+$/;
const isPlain=value=>value && typeof value==='object' && !Array.isArray(value);

export function validateTemplateFile(data,source='templates') {
  if(!isPlain(data))throw new Error(`${source}: expected an object`);
  for(const key of Object.keys(data))if(!['version','templates'].includes(key))throw new Error(`${source}: unsupported field ${key}`);
  if(data.version!==1)throw new Error(`${source}: version must be 1`);
  if(!Array.isArray(data.templates) || data.templates.length>MAX_TEMPLATES)throw new Error(`${source}: templates must be an array of at most ${MAX_TEMPLATES}`);
  const seen=new Set();
  return data.templates.map((template,index)=>{
    const at=`${source}.templates[${index}]`;
    if(!isPlain(template))throw new Error(`${at}: expected an object`);
    for(const key of Object.keys(template))if(!['name','description','routes','riskLevels'].includes(key))throw new Error(`${at}: unsupported field ${key}`);
    try{checkProfileName(template.name);}catch(error){throw new Error(`${at}.name: ${error.message}`);}
    if(seen.has(template.name))throw new Error(`${at}.name: duplicate template "${template.name}"`);
    seen.add(template.name);
    if(typeof template.description!=='string' || !template.description.trim() || template.description.length>200 || CONTROL.test(template.description))throw new Error(`${at}.description: expected 1-200 characters of plain text`);
    if(!isPlain(template.routes))throw new Error(`${at}.routes: expected an object`);
    for(const key of Object.keys(template.routes))if(!ROLES.includes(key))throw new Error(`${at}.routes: unsupported role ${key}`);
    const routes={};
    for(const role of ROLES){
      const route=template.routes[role];
      if(typeof route!=='string' || route.length>256 || !ROUTE.test(route))throw new Error(`${at}.routes.${role}: expected an exact provider/model ID`);
      routes[role]=route;
    }
    let riskLevels;
    if(template.riskLevels!==undefined){
      if(!Array.isArray(template.riskLevels) || template.riskLevels.some(level=>!RISK_LEVELS.includes(level)) || new Set(template.riskLevels).size!==template.riskLevels.length)throw new Error(`${at}.riskLevels: expected unique values of ${RISK_LEVELS.join(', ')}`);
      riskLevels=[...template.riskLevels];
    }
    return {name:template.name,description:template.description,routes,...(riskLevels?{riskLevels}:{})};
  });
}

const defaultRead=path=>readFileSync(path,'utf8');
function readTemplates(path,read,optional) {
  let text;
  try {text=read(path);}
  catch(error){if(optional && error?.code==='ENOENT')return {templates:[],error:null};return {templates:[],error:`${path}: ${error.message}`};}
  if(Buffer.byteLength(text)>MAX_FILE_BYTES)return {templates:[],error:`${path}: larger than ${MAX_FILE_BYTES} bytes`};
  let data;
  try {data=JSON.parse(text);}catch(error){return {templates:[],error:`${path}: invalid JSON: ${error.message}`};}
  try {return {templates:validateTemplateFile(data,path),error:null};}
  catch(error){return {templates:[],error:error.message};}
}
export function shippedTemplatesPath() {
  return resolve(dirname(realpathSync(fileURLToPath(import.meta.url))),'..','..','templates','profiles.json');
}
// A malformed file is reported and skipped as a whole; the other file still loads.
export function loadTemplates({shippedPath=shippedTemplatesPath(),userPath,read=defaultRead}={}) {
  const shipped=readTemplates(shippedPath,read,false),user=userPath?readTemplates(userPath,read,true):{templates:[],error:null};
  const errors=[shipped.error,user.error].filter(Boolean),notes=[];
  const byName=new Map(shipped.templates.map(template=>[template.name,template]));
  for(const template of user.templates){
    if(byName.has(template.name))notes.push(`User template "${template.name}" replaces the shipped one.`);
    byName.set(template.name,template);
  }
  return {templates:[...byName.values()],errors,notes};
}

export function usableProviders(models) {
  const counts=new Map();
  for(const model of models)counts.set(model.provider,(counts.get(model.provider)||0)+1);
  return [...counts].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([provider,models])=>({provider,models}));
}
// Offered only when all four routes are available. Never trimmed, rewritten or substituted.
export function matchTemplates(templates,availableIds) {
  const available=new Set(availableIds),offered=[],unavailable=[];
  for(const template of templates){
    const missing=[...new Set(Object.values(template.routes).filter(route=>!available.has(route)))];
    if(!missing.length){offered.push(template);continue;}
    const reasons=[...new Set(missing.map(route=>{
      const provider=route.split('/')[0];
      return availableIds.some(id=>id.startsWith(`${provider}/`))?`model not in catalog: ${route}`:`provider not logged in: ${provider}`;
    }))];
    unavailable.push({name:template.name,description:template.description,reasons});
  }
  return {offered,unavailable};
}
// First offered template per level in file order. Levels without a template stay unmapped; nothing is guessed.
export function proposeRiskProfiles(templates) {
  const mapping={},missingLevels=[];
  for(const level of RISK_LEVELS){
    const found=templates.find(template=>template.riskLevels?.includes(level));
    if(found)mapping[level]=found.name;else missingLevels.push(level);
  }
  return {mapping,missingLevels,complete:missingLevels.length===0};
}
