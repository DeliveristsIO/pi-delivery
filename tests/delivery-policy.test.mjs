import test from 'node:test';
import assert from 'node:assert/strict';
import {PLAN_SCHEMA,SCHEMAS,validate,validatePlan,validateReport,validateRoutes,isApproval,assertUnchanged,assertCoderChanges,effectiveRisk,isProviderLimit} from '../extensions/delivery/policy.mjs';
const task={title:'One',instructions:'Implement',files:['a'],acceptance:['Works'],checks:['node --test']};
const plan=()=>({mode:'implementation',title:'Change',tasks:[structuredClone(task)],checks:['node --test'],security:false});
test('schema/runtime agree and removed engine fields are rejected, not silently ignored',()=>{
 assert.equal(SCHEMAS.plan,PLAN_SCHEMA);assert.deepEqual(validatePlan(plan()),plan());
 for(const key of ['reviewPolicy','executionProfile','optimizer','correctionAdoption','mergeAdoption','changeType','scopePolicy','executionIntent','start','commits'])assert.throws(()=>validatePlan({...plan(),[key]:true}),/unsupported/);
 assert.throws(()=>validatePlan({...plan(),tasks:[{...task,checks:[]}]}),/checks/);
 assert.throws(()=>validatePlan({...plan(),mode:'review'}),/read-only/i);
 assert.throws(()=>validate(SCHEMAS.configure,{routes:{spec:'legacy/model'}}),/unsupported/);
});
test('bounded relative literal scopes reject traversal, magic, nulls and Git metadata',()=>{
 for(const path of ['/absolute','../outside','dir/../file',':(exclude)a','.git/config','dir\\file','*','a\0b','.'])assert.throws(()=>validatePlan({...plan(),tasks:[{...task,files:[path]}]}));
 for(const value of ['', ' '.repeat(4),'x'.repeat(201)])assert.throws(()=>validatePlan({...plan(),title:value}));
});
test('sensitive paths force security; explicit false does not suppress the trigger',()=>{
 for(const file of ['auth/login.js','banking.js','package.json','deploy.yml'])assert.equal(validatePlan({...plan(),tasks:[{...task,files:[file],sensitive:false}]}).tasks[0].sensitive,true);
});
test('exact routes never require the legacy spec model and never inherit or substitute',()=>{
 const routes={planning:'test/plan',coder:'test/code',quality:'test/review',security:'test/sec',spec:'removed/unavailable'};
 assert.deepEqual(validateRoutes(routes,Object.values(routes).slice(0,4)),{planning:'test/plan',coder:'test/code',quality:'test/review',security:'test/sec'});
 assert.throws(()=>validateRoutes({...routes,coder:'code'},Object.values(routes)),/exact/);
});
test('approval is anchored to clear conversational intent, not model attestations or questions',()=>{
 for(const text of ['Approved','approval',' Approval! ','I approve','yes','Yes, please.','OK','okay','proceed','Implement the displayed plan','Please implement this plan.','Execute the unchanged plan','Go ahead',
  'arroved','aproved','approvd','Approoved!','yep','sure','lgtm','ship it','do it','yes go ahead','ok approved','Looks good, proceed','👍','approved, thanks','continue','Continue.','good','great','perfect','fine','cool','nice','alright','correct','sounds good','works for me','go on','carry on','👌','🚀','k','agree','ready','sure thing','green light','all good','lets go','ok go approve do it'])assert.equal(isApproval(text),true,text);
 for(const text of ['unapproved','stop','do not continue','hold on','incorrect','not good','cancel','later','disapproved','not approved','nope','reject','wait','no','Approved but only task one'])assert.equal(isApproval(text),false,text);
 for(const text of ['Can you implement this plan?','Do not implement the plan','Plan only','Approved, but change task two','Explain why I should approve the plan','The document says Approved','Should we go ahead?','approval?','no approval','approval pending','yes, but change task two','okay?','proceed only after review'])assert.equal(isApproval(text),false,text);
});
test('malformed or contradictory native reports never approve work',()=>{
 for(const report of [null,{}, {status:'approved',summary:'ok',findings:['bug']},{status:'changes_requested',summary:'bug',findings:[]},{status:'approved',summary:'ok',findings:[],extra:true}])assert.throws(()=>validateReport(report));
 assert.equal(validateReport({status:'approved',summary:'source inspected; tests not run',findings:[]}).status,'approved');
});
test('snapshot checks preserve dirty unrelated files and detect review races and index changes',()=>{
 const before={a:'dirty','unrelated':'keep','.git/index':'staged'};
 assert.deepEqual(assertCoderChanges(before,{...before,a:'implemented',related:'new'}),['a','related']);
 for(const after of [{...before,unrelated:'lost'},{...before,'.git/index':'changed'},{...before,a:'race'}])assert.throws(()=>assertUnchanged(before,after));
 assert.throws(()=>assertUnchanged(before,{...before,ab:'outside'}));
});

test('coder edits allow repository paths but never Git metadata or changed symlinks',()=>{
 const before={a:'old','.git/index':'index','.git/HEAD':'head',link:'symlink:opaque'};
 assert.deepEqual(assertCoderChanges(before,{...before,a:'new',related:'added'}),['a','related']);
 for(const path of ['.git/index','.git/HEAD','link'])assert.throws(()=>assertCoderChanges(before,{...before,[path]:'changed'}));
 assert.throws(()=>assertCoderChanges(before,{...before,related:'symlink:escape'}),/symlink/);
 const removed={...before};delete removed.a;assert.deepEqual(assertCoderChanges(before,removed),['a']);
});

test('opaque boundaries reject intersecting scopes and coder additions/removal/replacement, not unrelated edits',()=>{
 const before={outer:'old','vendor/nested':'opaque-directory:identity','.git/index':'gitlink-revision'};
 assert.deepEqual(assertCoderChanges(before,{...before,outer:'new'}),['outer']);
 for(const after of [{...before,'vendor/nested':'opaque-directory:replacement'},{outer:'old','.git/index':'gitlink-revision'},{...before,added:'opaque-directory:new'},{...before,'vendor/nested/source':'new'}])assert.throws(()=>assertCoderChanges(before,after),/opaque.*run delivery in that repository/i);
 assert.throws(()=>assertCoderChanges(before,{...before,'.git/index':'new-revision'}),/Git metadata/);
});

test('plans accept optional risk and riskReason; invalid values are rejected',()=>{
 assert.deepEqual(validatePlan({...plan(),risk:'medium',riskReason:'Standard change'}).risk,'medium');
 assert.equal(validatePlan(plan()).risk,undefined);
 assert.throws(()=>validatePlan({...plan(),risk:'critical',riskReason:'x'}),/risk/);
 assert.throws(()=>validatePlan({...plan(),risk:'low',riskReason:''}),/riskReason/);
 assert.throws(()=>validatePlan({...plan(),risk:'low',riskReason:'x'.repeat(501)}),/riskReason/);
});
test('effective risk is the declared level raised, never lowered, by the code floor',()=>{
 const base=plan();
 assert.deepEqual(effectiveRisk({...base,risk:'low'}),{declared:'low',effective:'low',floorReason:null});
 assert.deepEqual(effectiveRisk({...base,risk:'medium'}),{declared:'medium',effective:'medium',floorReason:null});
 assert.deepEqual(effectiveRisk(base),{declared:null,effective:'low',floorReason:null});
 const security={...base,risk:'low',security:true};
 assert.deepEqual(effectiveRisk(security),{declared:'low',effective:'high',floorReason:'plan marked security: true'});
 const hinted={...base,risk:'medium',tasks:[{...task,files:['src/auth/session.js']}]};
 assert.deepEqual(effectiveRisk(hinted),{declared:'medium',effective:'high',floorReason:'sensitive path hint: src/auth/session.js'});
 const sensitive={...base,risk:'low',tasks:[{...task,sensitive:true}]};
 assert.equal(effectiveRisk(sensitive).effective,'high');assert.match(effectiveRisk(sensitive).floorReason,/task marked sensitive: One/);
 assert.deepEqual(effectiveRisk({...security,risk:'high'}),{declared:'high',effective:'high',floorReason:null});
 assert.equal(effectiveRisk({...base,security:true}).effective,'high');
});

// Limit fallback: only a provider usage-limit failure of a closed worker counts.
const worker=text=>`Native worker 1f612d4b-c5e1 failed: ${text}. Inspect native evidence; no retry launched.`;
test('provider usage limits are recognised from the closed worker failure text',()=>{
 // Observed 2026-12-17 (ollama-cloud, session usage limit).
 assert.equal(isProviderLimit(worker('429: {"message":"you (kind_hopper_774) have reached your session usage limit, upgrade for higher limits: https://ollama.com/upgrade or add usage credits","type":"api_error","param":null,"code":null}\nRequired structured output was not produced: /tmp/x/output.json')),true);
 // Representative provider API error shapes (not captured from live runs).
 for(const text of ['429 {"type":"error","error":{"type":"rate_limit_error","message":"This request would exceed your organization rate limit"}}',
  'Error: 429 Too Many Requests','429 You exceeded your current quota, please check your plan and billing details. {"code":"insufficient_quota"}',
  '{"error":{"code":429,"message":"Resource has been exhausted (e.g. check quota).","status":"RESOURCE_EXHAUSTED"}}',
  "You've hit your usage limit. Upgrade to Pro or try again in 3 hours."])assert.equal(isProviderLimit(worker(text)),true,text);
});
test('other worker failures are never treated as a usage limit',()=>{
 for(const text of ['Missing structured_output call; this step has outputSchema and must finish by calling structured_output.',
  'runner did not close successfully','500 Internal Server Error','503 {"type":"overloaded_error","message":"Overloaded"}','Request timed out after 600000 ms',
  '401 {"error":{"message":"invalid x-api-key"}}','400 {"error":{"message":"prompt is too long: 1429 tokens over the limit"}}',
  'Model refused the request','Tool bash failed: exit 1'])assert.equal(isProviderLimit(worker(text)),false,text);
 // Text after the provider error line (worker output, paths) is never consulted.
 assert.equal(isProviderLimit(worker('500 Internal Server Error\nlog: test rate limit throttle returned 429 for the usage limit spec')),false);
 for(const value of [undefined,null,'',42,'429 without the worker prefix'])assert.equal(isProviderLimit(value),false);
});
