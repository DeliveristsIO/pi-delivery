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
 assert.deepEqual(report.active,{routes:{planning:'p/plan'},profiles:[],activeProfile:null,rememberedProfiles:[],approval:'autonomous',commit:true,timeouts:{commandMs:120000}});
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
const selConfig=(selection,profiles={economy:selRoutes,daily:selRoutes,premium:selRoutes})=>({version:1,routes:selRoutes,profiles,profileSelection:selection});
test('profile selection is off unless the mode is exactly "assisted" and never required to be configured',async()=>{
 const {profileSelection}=await import('../extensions/delivery/setup.mjs');
 for(const mode of [undefined,'manual','Assisted',true,'auto'])assert.equal(profileSelection(selConfig({mode,riskProfiles:{low:'x'}})).mode,'manual');
 assert.equal(profileSelection({version:1,routes:{}}).mode,'manual');
 assert.equal(profileSelection(selConfig('assisted')).mode,'manual');
});
test('assisted mapping resolves levels to profile names and fails closed without fallback',async()=>{
 const {profileSelection,recommendedProfile,validateProfileSelection}=await import('../extensions/delivery/setup.mjs');
 const map={low:'economy',medium:'daily',high:'premium'};
 const config=selConfig({mode:'assisted',riskProfiles:map});
 assert.deepEqual(profileSelection(config).riskProfiles,map);
 assert.equal(recommendedProfile(config,'low'),'economy');assert.equal(recommendedProfile(config,'high'),'premium');
 assert.equal(validateProfileSelection(config).mode,'assisted');
 assert.throws(()=>profileSelection(selConfig({mode:'assisted'})),/riskProfiles/);
 assert.throws(()=>profileSelection(selConfig({mode:'assisted',riskProfiles:{low:'economy',medium:'daily'}})),/riskProfiles\.high/);
 assert.throws(()=>profileSelection(selConfig({mode:'assisted',riskProfiles:{...map,medium:7}})),/riskProfiles\.medium/);
 const missing=selConfig({mode:'assisted',riskProfiles:{...map,high:'ghost'}});
 assert.throws(()=>recommendedProfile(missing,'high'),/"ghost".*high|high.*"ghost"/);
 assert.equal(recommendedProfile(missing,'low'),'economy');
 assert.throws(()=>validateProfileSelection(missing),/ghost/);
 const incomplete=selConfig({mode:'assisted',riskProfiles:map},{economy:selRoutes,daily:selRoutes,premium:{planning:'a/p'}});
 assert.throws(()=>recommendedProfile(incomplete,'high'),/premium/);
 assert.throws(()=>recommendedProfile(config,'extreme'),/risk level/);
});
test('selection report exposes mode and mapping, lists unknown keys and stays absent without configuration',async()=>{
 const {configurationReport}=await import('../extensions/delivery/setup.mjs');
 const map={low:'economy',medium:'daily',high:'premium'};
 const report=configurationReport(selConfig({mode:'assisted',riskProfiles:{...map,extreme:'x'},classifier:'p/m'}));
 assert.deepEqual(report.active.profileSelection,{mode:'assisted',riskProfiles:{...map}});
 assert.deepEqual(report.inactiveSettings.map(s=>s.path),['profileSelection.classifier','profileSelection.riskProfiles.extreme']);
 const broken=configurationReport(selConfig({mode:'assisted'}));assert.match(broken.active.profileSelection.error,/riskProfiles/);
 assert.equal(Object.hasOwn(configurationReport({routes:{}}).active,'profileSelection'),false);
});
test('reserved subcommand words cannot become new profile names',async()=>{
 const {saveProfile,RESERVED_PROFILE_NAMES,profileMatchesRoutes,routeProviders}=await import('../extensions/delivery/setup.mjs');
 for(const name of ['assisted','manual','keep','list','save','delete']){assert.ok(RESERVED_PROFILE_NAMES.includes(name));assert.throws(()=>saveProfile({version:1,routes:selRoutes},name,selRoutes),/reserved/);}
 assert.equal(saveProfile({version:1,routes:selRoutes},'daily',selRoutes).profiles.daily.coder,'a/c');
 assert.equal(profileMatchesRoutes(selConfig({mode:'assisted'}),'daily'),true);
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
