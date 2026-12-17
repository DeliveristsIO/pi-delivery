import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateTemplateFile,loadTemplates,usableProviders,matchTemplates,shippedTemplatesPath} from '../extensions/delivery/templates.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const routes={planning:'a/p',coder:'a/c',quality:'a/q',security:'a/s'};
const tpl=(over={})=>({name:'daily',description:'Standard work.',routes:{...routes},...over});
const file=(...templates)=>({version:1,templates});

test('valid template files load; every malformed shape is rejected with its location',()=>{
 assert.deepEqual(validateTemplateFile(file(tpl())),[tpl()]);
 const tiered=tpl({routes:{...routes,coder:{low:'a/l',medium:'a/m',high:'a/h'}}});
 assert.deepEqual(validateTemplateFile(file(tiered)),[tiered]);
 const bad=[
  [null,/expected an object/],[{version:2,templates:[]},/version/],[{version:1,templates:{}},/array/],[{version:1,templates:[],extra:1},/unsupported field extra/],
  [file(tpl({name:'list'})),/reserved/],[file(tpl({name:'suggest'})),/reserved/],[file(tpl({name:'bad name'})),/Profile name/],
  [file(tpl(),tpl()),/duplicate/],[file(tpl({description:''})),/description/],[file(tpl({description:'x'.repeat(201)})),/description/],[file(tpl({description:'a\u0007b'})),/description/],
  [file(tpl({routes:{...routes,coder:undefined}})),/routes\.coder/],[file(tpl({routes:{...routes,coder:'nomodel'}})),/routes\.coder/],[file(tpl({routes:{...routes,coder:'a/b c'}})),/routes\.coder/],
  [file(tpl({routes:{...routes,coder:'a/'+'x'.repeat(260)}})),/routes\.coder/],[file(tpl({routes:{...routes,extra:'a/b'}})),/unsupported role/],
  [file(tpl({riskLevels:['low']})),/unsupported field riskLevels/],[file(tpl({routes:{...routes,coder:{low:'a/l',medium:'a/m'}}})),/routes\.coder\.high/],
  [file(tpl({routes:{...routes,coder:{low:'a/l',medium:'a/m',high:'a/h',extreme:'a/x'}}})),/unsupported tier extreme/],[file(tpl({routes:{...routes,planning:{low:'a/l',medium:'a/m',high:'a/h'}}})),/routes\.planning/],[file(tpl({unknown:1})),/unsupported field unknown/],
  [{version:1,templates:Array.from({length:65},(_,i)=>tpl({name:`n${i}`}))},/at most 64/]
 ];
 for(const [value,pattern] of bad)assert.throws(()=>validateTemplateFile(value),pattern);
});
test('the shipped templates validate, resolve from the package layout and carry no provider-specific code',()=>{
 const loaded=loadTemplates({userPath:resolve(root,'nonexistent-user-templates.json')});
 assert.deepEqual(loaded.errors,[]);
 assert.deepEqual(loaded.templates.map(t=>t.name),['claude','codex','ollama']);
 for(const t of loaded.templates){assert.deepEqual(Object.keys(t.routes.coder),['low','medium','high']);assert.notEqual(t.routes.quality.split('/')[0],t.routes.planning.split('/')[0],`${t.name}: quality review comes from another provider`);}
 assert.ok(Object.values(loaded.templates.find(t=>t.name==='ollama').routes).flatMap(r=>typeof r==='string'?[r]:Object.values(r)).filter(r=>r.startsWith('ollama-cloud/')).every(r=>/flash/.test(r)),'ollama uses flash models only');
 assert.equal(shippedTemplatesPath(),resolve(root,'templates/profiles.json'));
 const code=readFileSync(resolve(root,'extensions/delivery/templates.mjs'),'utf8');
 assert.doesNotMatch(code,/anthropic|openai|ollama|claude|gpt-/i);
});
test('every shipped route exists in the refreshed catalog snapshot, so a renamed model fails here and not in a user\'s setup',()=>{
 const snapshot=new Set(JSON.parse(readFileSync(resolve(root,'tests/fixtures/catalog-ids.json'),'utf8')).ids);
 const {templates}=loadTemplates({userPath:resolve(root,'nonexistent-user-templates.json')});
 for(const template of templates)for(const route of Object.values(template.routes).flatMap(r=>typeof r==='string'?[r]:Object.values(r)))assert.ok(snapshot.has(route),`${template.name}: ${route} is not in tests/fixtures/catalog-ids.json`);
});
test('user templates replace shipped ones by name and a malformed file is skipped without hiding the other',()=>{
 const shipped=JSON.stringify(file(tpl({name:'one'}),tpl({name:'two'})));
 const user=JSON.stringify(file(tpl({name:'two',description:'Mine.',routes:{...routes,coder:'b/c'}}),tpl({name:'three'})));
 const read=path=>({s:shipped,u:user,bad:'{not json',big:' '.repeat(100*1024+1)})[path]??(()=>{const e=new Error('missing');e.code='ENOENT';throw e;})();
 const merged=loadTemplates({shippedPath:'s',userPath:'u',read});
 assert.deepEqual(merged.templates.map(t=>t.name),['one','two','three']);assert.equal(merged.templates[1].description,'Mine.');
 assert.match(merged.notes[0],/User template "two" replaces the shipped one/);assert.deepEqual(merged.errors,[]);
 for(const path of ['bad','big']){
  const broken=loadTemplates({shippedPath:'s',userPath:path,read});
  assert.deepEqual(broken.templates.map(t=>t.name),['one','two']);assert.equal(broken.errors.length,1);assert.match(broken.errors[0],new RegExp(path));
 }
 assert.deepEqual(loadTemplates({shippedPath:'s',userPath:'absent',read}).errors,[]);
 const noShipped=loadTemplates({shippedPath:'absent',userPath:'u',read});
 assert.deepEqual(noShipped.templates.map(t=>t.name),['two','three']);assert.equal(noShipped.errors.length,1);
});
test('matching offers only fully available templates and explains the rest without substitution',()=>{
 const templates=validateTemplateFile(file(tpl({name:'whole'}),tpl({name:'partial',routes:{...routes,coder:'a/missing'}}),tpl({name:'foreign',routes:{...routes,security:'z/s'}}),tpl({name:'mixed',routes:{...routes,coder:'z/c',quality:'a/gone'}})));
 const result=matchTemplates(templates,['a/p','a/c','a/q','a/s']);
 assert.deepEqual(result.offered.map(t=>t.name),['whole']);
 assert.deepEqual(result.unavailable.map(t=>[t.name,t.reasons]),[['partial',['model not in catalog: a/missing']],['foreign',['provider not logged in: z']],['mixed',['provider not logged in: z','model not in catalog: a/gone']]]);
 assert.deepEqual(result.offered[0].routes,routes);
 assert.deepEqual(usableProviders([{provider:'b',id:'1'},{provider:'a',id:'1'},{provider:'a',id:'2'}]),[{provider:'a',models:2},{provider:'b',models:1}]);
 const tierGap=matchTemplates(validateTemplateFile(file(tpl({name:'tiers',routes:{...routes,coder:{low:'a/c',medium:'a/c',high:'a/gone'}}}))),['a/p','a/c','a/q','a/s']);
 assert.deepEqual(tierGap.unavailable.map(t=>[t.name,t.reasons]),[['tiers',['model not in catalog: a/gone']]]);
});
test('template code never touches credentials',()=>{
 const code=readFileSync(resolve(root,'extensions/delivery/templates.mjs'),'utf8')+readFileSync(resolve(root,'extensions/delivery/extension.mjs'),'utf8');
 assert.doesNotMatch(code,/auth\.json|getProviderAuth|getApiKey|OLLAMA_API_KEY|access_token/);
});
