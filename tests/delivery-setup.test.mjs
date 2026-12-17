import test from 'node:test';
import assert from 'node:assert/strict';
import {modelLabel,ROLE_HELP,routeGap,routeRequestText,ROUTE_REQUEST_CATALOG_LIMIT} from '../extensions/delivery/setup.mjs';

test('unknown and zero catalog prices never imply free usage or capability',()=>{
 const label=modelLabel({provider:'custom',id:'model',cost:{input:0,output:0}});
 assert.match(label,/ctx \? \/ out \?/);
 assert.match(label,/reasoning \?/);
 assert.match(label,/unknown\/unpriced/);
 assert.doesNotMatch(label,/free|\$0/);
});
test('versioned IDs stay intact and labels expose registry data without rankings',()=>{
 const label=modelLabel({provider:'ollama-cloud',id:'deepseek-v4-flash:0731',contextWindow:128000,maxTokens:16000,reasoning:false,input:['text'],cost:{input:0.2,output:0.4}});
 assert.match(label,/^ollama-cloud\/deepseek-v4-flash:0731/);
 assert.match(label,/128k.*16k.*no reasoning.*text.*\$0.2\/\$0.4/);
 assert.doesNotMatch(label,/best|cheapest|qualified/);
 assert.equal(Object.keys(ROLE_HELP).length,5);
});

test('configuration inspection separates effective defaults from ignored fields without exposing their values',async()=>{
 const {configurationReport}=await import('../extensions/delivery/setup.mjs');
 const report=configurationReport({version:1,routes:{planning:'p/plan',spec:'p/old'},repos:['/private'],profiles:{secret:'private'},extra:1,timeouts:{coder:42}});
 assert.deepEqual(report.active,{routes:{planning:'p/plan'},profiles:[],activeProfile:null,coderTiers:null,limitFallback:null,approval:'autonomous',commit:true,timeouts:{commandMs:120000}});
 assert.deepEqual(report.inactiveSettings.map(s=>s.path),['routes.spec','repos','extra','timeouts.coder']);
 assert.doesNotMatch(JSON.stringify(report),/private|p\/old/);
});
test('configuration inspection reflects active settings and rejects invalid command timeouts',async()=>{
 const {configurationReport}=await import('../extensions/delivery/setup.mjs');
 const report=configurationReport({routes:{quality:'p/review'},approval:'manual',commit:false,timeouts:{commandMs:900000}});
 assert.equal(report.active.approval,'manual');assert.equal(report.active.commit,false);assert.equal(report.active.timeouts.commandMs,900000);
 for(const value of [0,999,3600001,'900000'])assert.throws(()=>configurationReport({routes:{},timeouts:{commandMs:value}}),/commandMs/);
 assert.equal(configurationReport({routes:{},approval:'other',commit:'false'}).active.approval,'autonomous');
 assert.equal(configurationReport({routes:{},commit:'false'}).active.commit,true);
});
test('profiles save, list, switch and delete exact route sets',async()=>{
 const {saveProfile,deleteProfile,profileRoutes,profileNames}=await import('../extensions/delivery/setup.mjs');
 const routes={planning:'a/p',coder:'a/c',quality:'a/q',security:'a/s',spec:'a/old'};
 let config=saveProfile({version:1,routes},'alpha',routes);
 assert.deepEqual(profileNames(config),['alpha']);
 assert.deepEqual(profileRoutes(config,'alpha'),{planning:'a/p',coder:'a/c',quality:'a/q',security:'a/s'});
 assert.throws(()=>saveProfile(config,'bad name',routes),/Profile name/);
 assert.throws(()=>saveProfile(config,'x',{planning:'a/p'}),/not configured/);
 assert.throws(()=>profileRoutes(config,'nope'),/Unknown profile/);
 assert.deepEqual(profileNames(deleteProfile(config,'alpha')),[]);
});
test('legacy-shaped profiles are ignored and the active profile is detected',async()=>{
 const {profileNames,activeProfile}=await import('../extensions/delivery/setup.mjs');
 const r={planning:'a/p',coder:'a/c',quality:'a/q',security:'a/s'};
 const config={routes:r,profiles:{junk:'x',good:r,other:{...r,coder:'b/c'}}};
 assert.deepEqual(profileNames(config),['good','other']);
 assert.equal(activeProfile(config),'good');
});

const selRoutes={planning:'a/p',coder:'a/c',quality:'a/q',security:'a/s'};
test('provider profiles carry coder tiers: active routes hold the high tier, every model is listed',async()=>{
 const {saveProfile,profileNames,profileRoutes,profileTiers,profileModelIds,activeProfile,configurationReport}=await import('../extensions/delivery/setup.mjs');
 const tiers={low:'a/l',medium:'a/m',high:'a/h'},profile={planning:'a/p',coder:tiers,quality:'b/q',security:'a/s'};
 const config={version:1,routes:{planning:'a/p',coder:'a/h',quality:'b/q',security:'a/s'},profiles:{claude:profile,flat:selRoutes}};
 assert.deepEqual(profileNames(config),['claude','flat']);assert.equal(activeProfile(config),'claude');
 assert.deepEqual(profileRoutes(config,'claude'),{planning:'a/p',coder:'a/h',quality:'b/q',security:'a/s'});
 assert.deepEqual(profileTiers(config,'claude'),tiers);assert.equal(profileTiers(config,'flat'),null);assert.equal(profileTiers(config,'nope'),null);
 assert.deepEqual(profileModelIds(profile),['a/p','a/l','a/m','a/h','b/q','a/s']);
 assert.deepEqual(configurationReport(config).active.coderTiers,tiers);
 assert.deepEqual(saveProfile(config,'copy',profile).profiles.copy.coder,tiers);
 for(const bad of [{low:'a/l',medium:'a/m'},{low:'a/l',medium:'a/m',high:''},{low:'a/l',medium:'a/m',high:'a/h',extra:'a/x'}])assert.deepEqual(profileNames({profiles:{x:{...profile,coder:bad}}}),[]);
 assert.deepEqual(profileNames({profiles:{x:{...profile,planning:tiers}}}),[]);
 assert.equal(activeProfile({routes:config.routes,profiles:{premium:{...profile,coder:'a/h'},claude:profile}}),'claude');
});
test('retired risk-mapping settings are reported as inactive, not applied',async()=>{
 const {configurationReport}=await import('../extensions/delivery/setup.mjs');
 const report=configurationReport({version:1,routes:selRoutes,profileSelection:{mode:'assisted',riskProfiles:{low:'x'}},profileConsents:{x:selRoutes}});
 assert.deepEqual(report.inactiveSettings.map(s=>s.path),['profileSelection','profileConsents']);assert.equal(Object.hasOwn(report.active,'profileSelection'),false);
});
test('reserved subcommand words cannot become new profile names',async()=>{
 const {saveProfile,RESERVED_PROFILE_NAMES,profileMatchesRoutes,routeProviders}=await import('../extensions/delivery/setup.mjs');
 for(const name of ['assisted','manual','keep','list','save','delete','forget']){assert.ok(RESERVED_PROFILE_NAMES.includes(name));assert.throws(()=>saveProfile({version:1,routes:selRoutes},name,selRoutes),/reserved/);}
 assert.equal(saveProfile({version:1,routes:selRoutes},'daily',selRoutes).profiles.daily.coder,'a/c');
 assert.equal(profileMatchesRoutes({routes:selRoutes,profiles:{daily:selRoutes}},'daily'),true);
 assert.deepEqual(routeProviders({...selRoutes,coder:'b/x',quality:'b/y'}),['a','b']);
});

test('routeGap lists missing and non-catalog roles in role order',()=>{
  assert.deepEqual(routeGap({planning:'p/a',coder:'p/gone'},['p/a','p/b']),['coder','quality','security']);
  assert.deepEqual(routeGap({planning:'p/a',coder:'p/a',quality:'p/b',security:'p/b'},['p/a','p/b']),[]);
  assert.deepEqual(routeGap(undefined,[]),['planning','coder','quality','security']);
});
test('route request text carries roles, current routes, bounded catalog facts and consent rules',()=>{
  const text=routeRequestText({routes:{planning:'p/a'},roles:['coder','security'],labels:['p/a · ctx 200k','p/b · ctx 100k'],offered:0});
  assert.match(text,/Propose exact routes for: coder, security/);assert.match(text,/planning=p\/a coder=\(none\)/);
  assert.match(text,new RegExp(ROLE_HELP.coder.slice(0,30)));assert.match(text,/2 of 2 models/);assert.match(text,/p\/b · ctx 100k/);
  assert.match(text,/never infer quality, speed or price from a name/);assert.match(text,/native dialog/);assert.match(text,/delivery_configure/);
  const many=Array.from({length:2000},(_,i)=>`prov/model-${i} · ctx 128k / out 8k · reasoning · text · price unknown/unpriced`);
  const big=routeRequestText({roles:['planning'],labels:many});
  assert.ok(big.length<ROUTE_REQUEST_CATALOG_LIMIT+3000);assert.match(big,/of 2000 models; call delivery_configure without arguments for the full list/);
});

// Limit fallback list: ordered profile names plus a consent digest of each profile's content.
test('limit fallback list is saved with a consent digest per profile and can be cleared',async()=>{
 const {saveLimitFallback,limitFallbackCandidates,profileDigest,configurationReport,saveProfile,RESERVED_PROFILE_NAMES}=await import('../extensions/delivery/setup.mjs');
 const other={...selRoutes,coder:'test/other-coder'},tiered={...selRoutes,coder:{low:'test/a',medium:'test/b',high:'test/c'}};
 const base={version:1,routes:selRoutes,profiles:{main:selRoutes,other,tiered}};
 const saved=saveLimitFallback(base,['other','tiered']);
 assert.deepEqual(saved.limitFallback.profiles,['other','tiered']);
 assert.deepEqual(saved.limitFallback.consent,{other:profileDigest(other),tiered:profileDigest(tiered)});
 assert.match(saved.limitFallback.consent.other,/^[0-9a-f]{64}$/);assert.notEqual(profileDigest(other),profileDigest(tiered));
 assert.deepEqual(base.limitFallback,undefined,'input configuration is not mutated');
 for(const [names,pattern] of [[['ghost'],/Unknown profile "ghost"/],[['other','other'],/listed more than once/],[[],/at least one profile/],['other',/at least one profile/]])assert.throws(()=>saveLimitFallback(base,names),pattern);
 assert.equal(Object.hasOwn(saveLimitFallback(saved,null),'limitFallback'),false);
 assert.ok(RESERVED_PROFILE_NAMES.includes('fallback'));assert.throws(()=>saveProfile(base,'fallback',selRoutes),/reserved/);
 const report=configurationReport(saved);
 assert.deepEqual(report.active.limitFallback,['other','tiered']);assert.ok(!report.inactiveSettings.some(s=>s.path==='limitFallback'));
 assert.equal(configurationReport(base).active.limitFallback,null);
 const catalog=['a/p','a/c','a/q','a/s','test/other-coder','test/a','test/b','test/c'];
 assert.deepEqual(limitFallbackCandidates(saved,catalog),[{name:'other',usable:true},{name:'tiered',usable:true}]);
 assert.deepEqual(limitFallbackCandidates(base,catalog),[]);
});
test('limit fallback candidates are skipped with a reason when edited after consent, missing or not in the catalog',async()=>{
 const {saveLimitFallback,limitFallbackCandidates}=await import('../extensions/delivery/setup.mjs');
 const other={...selRoutes,coder:'test/other-coder'},third={...selRoutes,quality:'test/third-quality'};
 const saved=saveLimitFallback({version:1,routes:selRoutes,profiles:{main:selRoutes,other,third,gone:{...selRoutes,security:'test/gone-security'}}},['other','third','gone']);
 const edited={...saved,profiles:{main:selRoutes,other:{...other,coder:'test/swapped'},third}};
 const catalog=['a/p','a/c','a/q','a/s','test/other-coder','test/swapped'];
 assert.deepEqual(limitFallbackCandidates(edited,catalog),[
  {name:'other',usable:false,reason:'edited after consent; confirm the list again with /delivery profile fallback'},
  {name:'third',usable:false,reason:'model not in catalog: test/third-quality'},
  {name:'gone',usable:false,reason:'profile no longer exists'}]);
 for(const broken of [{profiles:'other'},{profiles:['other']},{profiles:['other'],consent:[]},'other',null])assert.deepEqual(limitFallbackCandidates({...saved,limitFallback:broken},catalog).filter(c=>c.usable),[]);
});
