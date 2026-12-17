import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
test('current prompts describe only the thin pipeline and common structured report contract',()=>{
 const text=readFileSync(resolve(root,'skills/orchestrate-delivery/SKILL.md'),'utf8');
 for(const name of ['delivery_plan','delivery_execute','delivery_status','delivery_resume','delivery_stop'])assert.ok(text.includes(name));
 assert.match(text,/two correction rounds/);assert.match(text,/Unsupported old journals/);assert.match(text,/read-only review/i);
 assert.doesNotMatch(text,/delivery_(cleanup|scope|steer|diff|inspect)|correctionAdoption|reviewPolicy|executionProfile/);
 const security=readFileSync(resolve(root,'skills/security-review/SKILL.md'),'utf8');assert.match(security,/Findings are strings/);
});
test('completed review guidance avoids permission-to-plan questions without granting implementation authority',()=>{
 const text=readFileSync(resolve(root,'skills/orchestrate-delivery/SKILL.md'),'utf8');
 assert.match(text,/completed review/i);assert.match(text,/do not ask.*want.*plan/i);
 assert.match(text,/implementation still requires.*approval/i);
});

test('approval mismatch guidance refreshes proposals instead of looping on approval',()=>{
 const text=readFileSync(resolve(root,'skills/orchestrate-delivery/SKILL.md'),'utf8');
 assert.match(text,/\.git\/HEAD.*moving after approval/i);
 assert.match(text,/do not loop on repeated approval/i);
 assert.match(text,/re-display the same scoped plan against the current workspace/i);
 assert.match(text,/treat that as intent to refresh\/re-display, not execution authority/i);
});

test('agent prompts preserve quality gates and evidence discipline',()=>{
 const coder=readFileSync(resolve(root,'agents/delivery-coder.md'),'utf8');
 assert.match(coder,/TDD\/debugging\/verification/);assert.match(coder,/changed files, acceptance coverage, exact checks\/results/i);
 assert.match(coder,/Validate command syntax/i);assert.match(coder,/rather than asking the user to inspect DOM/i);
 assert.match(coder,/blocked verdict only for genuinely ambiguous outcomes/i);
 const reviewer=readFileSync(resolve(root,'agents/delivery-reviewer.md'),'utf8');
 assert.match(reviewer,/Do not trust coder claims/i);assert.match(reviewer,/malformed command output is not product evidence/i);
 assert.match(reviewer,/Missing browser\/live-surface evidence/i);assert.match(reviewer,/even when blocked by inaccessible evidence/i);
 assert.match(reviewer,/Return changes_requested with concrete findings/i);
 assert.match(reviewer,/Return blocked only when required capability\/access is unavailable/i);
 assert.match(reviewer,/Existing headless system-test receipts can supply browser evidence/i);
 assert.match(coder,/Never include child-login tokens, cookies or credentials/i);
 assert.match(reviewer,/bounded skeptic/i);assert.match(reviewer,/Reject shallow approvals/i);
 const security=readFileSync(resolve(root,'agents/delivery-security.md'),'utf8');
 assert.match(security,/Threat-model the change/i);assert.match(security,/attacker-controlled input/i);
 assert.match(security,/exploit preconditions, attack path, impact, and remediation/i);
});

test('skills preserve high-quality planning, security and exact route guidance',()=>{
 const orchestration=readFileSync(resolve(root,'skills/orchestrate-delivery/SKILL.md'),'utf8');
 assert.match(orchestration,/durable Markdown before implementation/i);
 assert.match(orchestration,/docs\/spark\/specs\/YYYY-MM-DD-<topic>-design\.md/i);
 assert.match(orchestration,/literal small ask.*inferred larger system/i);
 assert.match(orchestration,/failable done-check/i);assert.match(orchestration,/Derive tasks and checks backward/i);
 assert.match(orchestration,/Validate executable check syntax/i);assert.match(orchestration,/browser verification/i);
 assert.match(orchestration,/delivery-verifier/);
 assert.match(orchestration,/capture durable evidence such as redacted DOM assertions/i);
 assert.match(orchestration,/Do not require native reviewers to open browsers/i);
 assert.match(orchestration,/Headless does not mean browserless/i);
 assert.match(orchestration,/skill being installed does not grant its tools/i);
 assert.match(orchestration,/not a complete authenticated interaction test runner/i);
 assert.match(orchestration,/delivery_recovery_execute/);
 assert.match(orchestration,/malformed or missing structured output is an infrastructure failure/i);
 assert.match(orchestration,/failed automation become a conversation loop/i);
 assert.match(orchestration,/Pre-bind tripwires/i);
 assert.match(orchestration,/clear instructions.*concrete acceptance.*task-specific executable checks/i);
 assert.match(orchestration,/shallow approvals, fabricated evidence, behavior drift/i);
 assert.match(orchestration,/explicit user instruction to commit\/push is parent-session work/i);
 assert.match(orchestration,/commits each task after its reviews pass/i);
 assert.match(orchestration,/never require `\/delivery off` first/i);
 assert.match(orchestration,/durable-spec requirement/);
 const security=readFileSync(resolve(root,'skills/security-review/SKILL.md'),'utf8');
 assert.match(security,/Threat-model before approving/i);assert.match(security,/exploit preconditions, impact and remediation/i);
 const models=readFileSync(resolve(root,'skills/select-task-model/SKILL.md'),'utf8');
 assert.match(models,/Availability is not successful inference, quality proof, price proof or task qualification/i);
 assert.match(models,/Route changes require a new displayed approval/i);
});

test('public documentation relative links resolve',()=>{
 for(const name of ['README.md','CONTRIBUTING.md','SECURITY.md','tests/README.md','docs/configuration.md','docs/roadmap.md','docs/releasing.md']) {
  const path=resolve(root,name),text=readFileSync(path,'utf8');
  for(const [,target] of text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
   if(target.startsWith('#')||/^https?:/.test(target))continue;
   assert.ok(existsSync(resolve(dirname(path),target.split('#')[0])),`${name}: broken link ${target}`);
  }
 }
});
test('all runtime modules are explicitly packaged; removed modules are not referenced',()=>{
 const pkg=JSON.parse(readFileSync(resolve(root,'package.json'),'utf8'));
 for(const file of readdirSync(resolve(root,'extensions/delivery')))assert.ok(pkg.files.includes(`extensions/delivery/${file}`),file);
 assert.ok(!pkg.files.some(file=>/cleanup|merge\.mjs/.test(file)));
 for(const file of pkg.files)assert.ok(existsSync(resolve(root,file)),file);
});
test('public autonomy contract explains file hints, security binding and old-session restart',()=>{
 for(const file of ['README.md','SECURITY.md','docs/configuration.md','skills/orchestrate-delivery/SKILL.md']) {
  const text=readFileSync(resolve(root,file),'utf8');assert.match(text,/starting points/i);assert.match(text,/changed paths/i);
  assert.match(text,/security route/i);assert.match(text,/fresh session/i);
 }
});

test('current recovery guidance distinguishes observation, cancellation and restart evidence',()=>{
 for(const file of ['README.md','docs/configuration.md','SECURITY.md','skills/orchestrate-delivery/SKILL.md']) {
  const text=readFileSync(resolve(root,file),'utf8');
  assert.match(text,/delivery_resume/);assert.match(text,/delivery_stop/);assert.match(text,/same-process/i);assert.match(text,/process-terminal\.json/);
  assert.match(text,/pending|unknown/i);assert.match(text,/no new approval|without new approval/i);
  assert.doesNotMatch(text,/different Pi process cannot reclaim/i);
 }
});

test('current docs separate issue research from approval and describe opaque nested coverage',()=>{
 for(const file of ['README.md','docs/configuration.md','skills/orchestrate-delivery/SKILL.md']) {
  const text=readFileSync(resolve(root,file),'utf8');assert.match(text,/delivery_issues/);assert.match(text,/OWNER\/REPO/);assert.match(text,/untrusted/i);assert.match(text,/not all.*issues|incomplete/i);
  assert.match(text,/opaque/i);assert.match(text,/contents.*not fingerprinted/i);assert.match(text,/run delivery in that repository/i);
 }
});

test('browser recovery docs match runtime authority and never promise old journal repair',()=>{
 for(const file of ['README.md','SECURITY.md','docs/configuration.md','skills/orchestrate-delivery/SKILL.md']) {
  const text=readFileSync(resolve(root,file),'utf8');assert.match(text,/delivery-verifier/);assert.match(text,/recovery/i);assert.match(text,/one (?:evidence-only )?attempt|one-attempt/i);assert.match(text,/old journals/i);assert.match(text,/OFF/);assert.match(text,/invalidat/i);
 }
 const verifier=readFileSync(resolve(root,'agents/delivery-verifier.md'),'utf8');assert.match(verifier,/tools: read, grep, find, ls, bash/);assert.match(verifier,/completionGuard: false/);assert.match(verifier,/Do not install dependencies or download browsers/);
});

test('AGENTS.md stays a bounded map whose referenced sources exist',()=>{
 const text=readFileSync(resolve(root,'AGENTS.md'),'utf8');
 assert.ok(text.split('\n').length<=60,'AGENTS.md must stay a short table of contents, not a manual');
 assert.match(text,/Map, not manual/i);
 const referenced=[...text.matchAll(/`([^`\s]+)`/g)].map(m=>m[1]).filter(p=>p.includes('/'));
 assert.ok(referenced.length>=8,'map must point at concrete sources');
 for(const ref of referenced) {
  const target=resolve(root,ref);
  assert.ok(existsSync(target),`AGENTS.md points at missing source: ${ref}`);
 }
});

test('headless operation is documented as opt-in, autonomous-only and waiting for the outcome',()=>{
 const readme=readFileSync(resolve(root,'README.md'),'utf8');
 assert.match(readme,/"headless": true/);assert.match(readme,/no UI/i);assert.match(readme,/\*\*waits\*\*/);assert.match(readme,/"approval": "manual"/);
 assert.match(readme,/only the literal `true` enables/i);assert.match(readme,/dedicated, trusted agent directory/i);
 const config=readFileSync(resolve(root,'docs/configuration.md'),'utf8');
 assert.match(config,/## Headless operation/);assert.match(config,/literal `true`/);assert.match(config,/Interactive and RPC sessions are unchanged/);
 assert.match(config,/stays OFF and displays why/i);assert.match(config,/No model is substituted/i);assert.match(config,/`delivery_configure` route changes still require an interactive UI/);assert.match(config,/must still list the delivery tools and `subagent`/);
 const security=readFileSync(resolve(root,'SECURITY.md'),'utf8');
 assert.match(security,/Headless mode/);assert.match(security,/removes the approval turn/i);assert.match(security,/not an OS sandbox/i);
 const skill=readFileSync(resolve(root,'skills/orchestrate-delivery/SKILL.md'),'utf8');
 assert.match(skill,/## Headless sessions/);assert.match(skill,/do not call `delivery_execute`/i);assert.match(skill,/instead of working around it/i);
 assert.ok(existsSync(resolve(root,'docs/spark/specs/2026-10-14-headless-operation-design.md')));
});

test('provider profiles with coder tiers are documented: the user picks the provider, risk only picks the coder tier',()=>{
 const read=file=>readFileSync(resolve(root,file),'utf8');
 const config=read('docs/configuration.md'),readme=read('README.md'),security=read('SECURITY.md'),roadmap=read('docs/roadmap.md');
 const skill=read('skills/orchestrate-delivery/SKILL.md'),models=read('skills/select-task-model/SKILL.md');
 assert.match(config,/## Coder tiers by plan risk/);assert.match(config,/`planning`, `quality` and `security` always stay the active routes/);
 assert.match(config,/higher of the declared level and the floor/);assert.match(config,/including all coder tiers/);assert.match(config,/runs open no dialog/);
 assert.match(config,/no fallback, substitution or escalation/i);assert.match(config,/Not provided: routing by subscription limits or usage/);
 assert.match(config,/`plannedWith`/);assert.match(config,/Configured routes changed/);assert.match(config,/`profileSelection`\) and remembered per-profile consent \(`profileConsents`\) are inactive/);
 assert.match(readme,/## Provider profiles and coder tiers/);assert.match(readme,/plan approval never replaces provider consent/);assert.match(readme,/Planning stays on the active \(leader\) model/);
 assert.match(security,/not a proposal, not approval and not provider consent/);assert.match(security,/never interpreted/);assert.match(security,/never changes the active routes, the leader model or profiles/);
 assert.match(roadmap,/Provider profiles with coder tiers are shipped/);assert.match(roadmap,/Assisted Recovery.*not promised/s);
 assert.match(skill,/Never switch profiles, edit routes or approve on the user's behalf/);assert.match(skill,/`risk`.*`riskReason`/s);
 assert.match(models,/automatic profile selection/);assert.match(models,/leader never switches profiles/);
 for(const text of [config,readme,roadmap,skill,models])assert.doesNotMatch(text,/automatic (model )?routing is (supported|available|shipped)|escalates automatically|falls back to another (profile|provider)/i);
 // Removed: risk-to-profile mapping, recommendation gate, per-run profile binding and remembered consent.
 for(const text of [readme,security,roadmap,skill,models])assert.doesNotMatch(text,/"mode": "assisted"|riskProfiles|delivery profile keep|native selection dialog|pending recommendation|Remember provider consent|reviewProfile|runProfile/i);
});

test('suggested profile templates are documented as availability-filtered suggestions without credential access',()=>{
 const read=file=>readFileSync(resolve(root,file),'utf8');
 const config=read('docs/configuration.md'),readme=read('README.md'),security=read('SECURITY.md'),roadmap=read('docs/roadmap.md'),models=read('skills/select-task-model/SKILL.md');
 assert.match(config,/## Suggested profile templates/);assert.match(config,/does not read `auth\.json`/);
 assert.match(config,/Subscription plan and remaining limits are not detected\./);assert.match(config,/offered only if every route \(all coder tiers included\) is in the catalog/);
 assert.match(config,/Nothing is trimmed, rewritten or substituted/);assert.match(config,/never overwritten/);assert.match(config,/`delivery-templates\.json`/);
 assert.match(readme,/Suggested profile templates/);assert.match(readme,/not a ranking/);assert.match(readme,/does not read credentials/);
 assert.match(security,/never read credentials/);assert.match(security,/is not provider consent/);
 assert.match(roadmap,/plan tier and limit detection are not provided/);assert.match(models,/suggestions, not rankings/);
 for(const text of [config,readme,models])assert.doesNotMatch(text,/optimal (profile|template|configuration)s? for your|(?<!not |cannot |never |n't )detects? your (subscription|plan|limits)/i);
 const pkg=JSON.parse(read('package.json'));assert.ok(pkg.files.includes('templates/profiles.json'));assert.ok(pkg.files.includes('extensions/delivery/templates.mjs'));
});

test('limit fallback is documented as the one consented exception to exact, unchanging routes',()=>{
 const read=file=>readFileSync(resolve(root,file),'utf8');
 const config=read('docs/configuration.md'),readme=read('README.md'),security=read('SECURITY.md'),roadmap=read('docs/roadmap.md');
 const skill=read('skills/orchestrate-delivery/SKILL.md'),models=read('skills/select-task-model/SKILL.md');
 assert.match(config,/## Limit fallback/);assert.match(config,/`\/delivery profile fallback <name> \[<name> \.\.\.\]`/);assert.match(config,/`\/delivery profile fallback off`/);
 assert.match(config,/Opt-in\. Without a list a usage limit blocks the run/);assert.match(config,/only a provider usage limit/i);
 assert.match(config,/native consent dialog names every exact model/);assert.match(config,/edited after that consent is skipped/);
 assert.match(config,/Active `routes` and the planning model never change/);assert.match(config,/at most once per plan/);
 assert.match(config,/same run, same stage/i);assert.match(config,/Limits are not predicted/);
 // The standing guarantee stays stated, now with its exception named next to it.
 assert.match(config,/no fallback, substitution or escalation[^.]*\. The one exception is \[limit fallback\]/i);
 assert.match(readme,/## Limit fallback/);assert.match(readme,/one opt-in exception/);assert.match(readme,/\/delivery profile fallback/);
 assert.match(security,/limit fallback/i);assert.match(security,/consent dialog/);
 assert.match(roadmap,/Limit fallback is shipped/);assert.match(roadmap,/Any other automatic selection, escalation, fallback or substitution/);
 assert.match(skill,/provider usage limit/);assert.match(skill,/never switch routes yourself/i);
 assert.match(models,/limit fallback/i);assert.match(models,/any other failed route stops for diagnosis/i);
 for(const text of [config,readme,security,roadmap,skill,models])assert.doesNotMatch(text,/falls back automatically on (any|every) (failure|error)|picks (a|the) (best|cheapest) (model|profile)/i);
});
