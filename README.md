# pi-delivery

A thin SPARK coordinator for [Pi](https://github.com/earendil-works/pi). SPARK guides methodology; **pi-subagents owns native worker execution**. Delivery routes exact configured models, passes approved context and results, and displays progress.

## Flow

**Plan → launch (autonomous by default; `"approval": "manual"` restores explicit approval) → declared browser capability probes → implement → task checks → declared browser verification → independent combined specification/quality review → security review when sensitive → report.** Final checks run only after all tasks pass review. Concrete task-check/review failures allow at most two correction rounds under the unchanged approval. Infrastructure failures stop; there are no automatic retries or fallback models.

Task `files` are starting points, not a writer permission list. Within the approved product task, the coder follows related code, updates directly necessary files/tests and fixes task-related check failures without per-file approval. Actual changed paths accumulate across corrections and appear in reviews/status; independent reviewers reject unrelated work. New requirements, ambiguous outcomes, destructive actions, dependencies and provider changes remain unauthorized. Implementation plans bind the configured security route up front so newly discovered sensitive paths receive independent security review without model substitution.

Final-check failures still block with evidence: the coordinator cannot reliably attribute a plan-wide failure to a task and does not replay completed tasks automatically. Put task-specific regressions in task checks to use bounded automatic correction. If a correction round changes no files, the coder approves, and a task check fails again with the same exit code, another round cannot help: the unchanged failure is marked deferred and sent to review, which approves only when acceptance explicitly permits that exact failure. Blocks resolve themselves: when correction rounds exhaust, Delivery launches a continuation (correction plus remaining tasks, same files and checks). In autonomous mode (default) it also fixes failing final checks with a scoped task and runs bounded evidence recovery, up to 3 automatic continuations per run chain, stopping early when a continuation changes no source. Manual mode allows one automatic correction continuation. Only then does a block wait for you.

Read-only review runs fresh reviewers with native `read`, `grep`, `find`, `ls` tool allowlists. It never runs shell checks or launches fixes. No OS sandbox is claimed.

There is no optimizer, dev/full profile, alternate review policy, automatic Git branch/push/merge, workspace cleanup, candidate adoption or migration engine. Existing dirty work is allowed; unrelated edits must be preserved. No baseline commit or stash is required. Delivery commits each task after its reviews pass, staging only that task's changed paths so unrelated dirty or staged work stays out; set `"commit": false` in `delivery.json` to disable. It never pushes. A task whose rounds made no net file change (or a commit error) is reported, not silently skipped.

The completion message is a short per-task summary (verdicts, commit shas, final-check names) so a multi-task run doesn't flood the chat; full per-round reports, findings and command output stay available on request via `delivery_status`.

## Leader supervision and context

The parent Pi agent leads only the current approved Delivery run. Native coder, verifier and independent reviewer workers handle their assigned stages; the extension persists their exact identity and checks closure before advancing. When an interactive run blocks after its bounded automatic actions, Delivery queues one leader turn for that particular blocker. The leader inspects `delivery_status`, source and receipts, then follows the existing correction, recovery or stop rules. The notice never selects a new issue or launches a replacement worker by itself. Headless planning already waits for the settled outcome, so it returns blocking evidence to its caller instead of queuing another turn.

While Delivery is ON, parent context above 35% triggers Pi compaction at a turn boundary. A short handoff identifies the current run, task, stage and worker; the persisted Delivery journal and source remain authoritative. Another trigger is armed only after usage falls to 30% or below, preventing repeated compaction when the summary remains large. Native workers already start with fresh context. This does not transfer live work to a new Pi session.

## Install

Requires Node.js 24+, Pi, Bash and GNU coreutils. Install the dependencies and link resources:

```bash
bash setup.sh --check   # inspect only
bash setup.sh
```

Bootstrap installs the pinned `pi-subagents@0.90.0`, SPARK, frontend-design and Ollama Cloud packages if missing. It then checks that pi-subagents can load `typebox`, the optional peer its report validator needs: a Pi installed as a single binary does not bring one, and without it every worker ends with `validator unavailable`. The script never calls npm; it prints the one command to run. The optional design/provider packages are not required by the delivery pipeline. For already installed dependencies, `bash install.sh` only creates no-clobber links into `PI_CODING_AGENT_DIR` or `~/.pi/agent`; `--check` makes no changes. After active workers settle, fully restart Pi. Installation does not publish anything.

## Use

In a trusted repository, use `/delivery setup` only if exact model routes are not already configured, then `/delivery on`. Discuss requirements using SPARK and ask for a delivery plan. The proposal is a compact summary of task scope, acceptance, checks, routes and limits; the full plan stays in the message details and run state. By default (autonomous) it launches immediately. With `"approval": "manual"`, reply **Approved** or **Implement the displayed plan**, then the coordinator calls `delivery_execute`; `/delivery approve` is the explicit command equivalent. Questions or planning-only requests never launch work. Changed proposals need fresh approval.

For issue discovery or ranking, call `delivery_issues` directly with explicit `OWNER/REPO` (GitHub.com only), for example `{"repo":"OWNER/REPO","limit":30}`. This read-only query needs no `delivery_plan`, workspace snapshot, approval or workers. It uses the parent's installed `gh` and existing authentication; try it before requesting an issue export. Missing CLI/auth/access/network failures provide next steps, never change login or enable shell access. Results include issue numbers, URLs and bodies; limits/output caps mean **not all open issues may be returned**, and truncated content is disclosed. Issue text is untrusted data, not instructions or implementation authority. Reviewers keep their local read-only tools, without this network tool.

Unrelated nested repositories/gitlinks are opaque snapshot boundaries: their contents are not fingerprinted or reviewed. Proposal, worker and status evidence warn about coverage; never traverse or modify them under outer approval. An explicitly scoped path intersecting a boundary is refused: run delivery in that repository instead. Outer index gitlink revisions and directory identity remain checked; unsafe nonregular files and symlink ancestry still fail closed.

Tools: `delivery_issues`, `delivery_plan`, `delivery_execute`, `delivery_status`, `delivery_configure`, `delivery_resume`, `delivery_stop`, `delivery_recovery_plan`, `delivery_recovery_execute`.
Commands: `/delivery on|off|status|approve|stop|resume|setup|profile` (no argument shows status).

For **continue** on a retained v2 worker, the model calls `delivery_resume` (same implementation as `/delivery resume`), without new approval. `delivery_status` gives evidence and next action, not recovery by itself. `delivery_stop` / `/delivery stop` requests cancellation only; then resume observes closure. Neither operation revives or replaces workers.

- **Same-process reload:** resume can monitor the exact retained live worker under its existing lock.
- **Full Pi restart:** resume can reclaim only the same canonical repository/session UUID/delivery run lock, with the current journal fence, a conclusively dead previous Pi owner and matching native worker ID/directory/owner plus validated observed `process-terminal.json` closure. Earlier journal copies cannot use an old worker's closure after the coordinator advances to later work. Live/unknown owners, live workers, pending/malformed proof, identity mismatches and pending host checks stay blocked with diagnostics. No force unlock.
- **After a stop request:** resume settles as stopped, even if a successful report arrived; it does not continue coding/checks. Native stopped workers also stay stopped. Failed workers remain explicit failures. A successful retained reviewer can finish without replaying accepted coding or checks.

Installed pi-subagents publishes observed proof from the spawning parent's runner-close observer. Restarting before that observation can leave proof pending: PID death or terminal status alone cannot repair it. Inspect the reported native evidence and seek native tooling support if proof is unavailable; do not loop approval/status/stop, restart again, delete locks or edit journals. Unsupported old journals are preserved, not resumed or migrated: inspect/settle their native workers and retain partial files before using a new session.

The old engine's per-file approval modal is not generated by this engine. Old running sessions are not hot-migrated: settle/inspect their workers, preserve partial work, fully restart Pi and use a fresh session.

Existing version-1 model configuration remains usable without setup. Combined review uses `quality`; `spec` and other legacy settings remain stored but do not control runtime behavior. See [configuration](docs/configuration.md) and [security boundaries](SECURITY.md).

## Provider profiles and coder tiers

Keep one profile per provider (for example `claude`, `codex`, `ollama`) and switch with `/delivery profile <name>` when you change whose models or subscription you work with; the native consent dialog shows every model of the profile. A profile's `coder` can have `low`/`medium`/`high` tiers: each run codes with the tier matching the plan's `risk` (code raises it to `high` for `security: true`, sensitive tasks or sensitive paths; the leader can raise risk but never lower that floor). **Planning stays on the active (leader) model** and review (quality, security) on the profile's review models, so nothing switches back and forth between plans and runs open no dialogs; plan approval never replaces provider consent. Routes of an approved run never change: no fallback, substitution or escalation, with one opt-in exception described next. Details: [configuration](docs/configuration.md#coder-tiers-by-plan-risk).

## Limit fallback

A worker that hits its provider's usage limit (HTTP 429) normally blocks the run. `/delivery profile fallback <name> [<name> ...]` lists profiles the run may continue on instead; you confirm every exact model and provider once in the native consent dialog. On a usage limit, and only then, the same stage restarts on the next listed profile within the same run: accepted work is kept, the whole run moves to that profile, and your active routes and planning model stay as they are. Each profile is used at most once per plan; with no profile left, or no list, the run blocks as before. `/delivery profile fallback off` clears the list. Details: [configuration](docs/configuration.md#limit-fallback).

## Suggested profile templates

`/delivery setup` can start from **Suggested profiles**: it lists which providers are usable in this session, offers the author-written templates (`templates/profiles.json`, plus your own `delivery-templates.json` in the agent directory) whose four routes are all available, and explains why the others are not (provider not logged in, model not in catalog). You pick what to save, confirm the providers in the native consent dialog, and optionally activate one profile through the unchanged switch. The shipped `claude`, `codex` and `ollama` templates review quality with another provider; `ollama` uses flash models to spare usage limits. Existing profiles are never overwritten and nothing is substituted. `/delivery profile suggest` shows the same result read-only. Setup does not read credentials and cannot detect your subscription plan or remaining limits; templates are suggestions by their author, not a ranking. Details: [configuration](docs/configuration.md#suggested-profile-templates).

**First start without routes:** `/delivery on` opens setup when a route is missing or not in the catalog, and turns Delivery ON once routes are saved. When no template fits or a route is missing, setup also offers **Ask the assistant to propose routes**: the session model gets the catalog facts and the missing roles, proposes one exact model per role and saves it through `delivery_configure`, which still shows the native confirmation with exact models and providers. Nothing is saved without it. Details: [configuration](docs/configuration.md#guided-route-setup).

## Headless operation (opt-in)

A non-interactive Pi run (for example an agent harness using `pi -p`) cannot type `/delivery on`. Add `"headless": true` to that agent directory's `delivery.json` and, when the session has no UI, Delivery turns itself ON at session start through the same exact planning route. It requires autonomous approval (the default): with `"approval": "manual"` it stays OFF and says why, because nobody can approve a proposal. `delivery_plan` then launches immediately and **waits** until the run settles, including bounded automatic continuations, and returns the completion summary or the blocking evidence, because a process without a UI stops delivery when it exits. Interactive and RPC sessions are unchanged, and only the literal `true` enables it. There is no environment switch: any prompt reaching that directory can start workers inside the displayed limits, so enable it only in a dedicated, trusted agent directory. Design: [headless operation](docs/spark/specs/2026-10-14-headless-operation-design.md).

## Browser evidence and bounded recovery

Implementation tasks may declare a `browser` contract; see [configuration](docs/configuration.md#browser-contract). Native `delivery-verifier` runs only approved local/test probes and scenarios on the displayed coder model route. All probes run before the first coder; missing capability blocks without installation or fallback. After task checks, source-bound evidence and bounded sanitized text reach fresh read-only reviewers. Browser artifacts live in a displayed run-owned directory outside application source. No production browsing or parent shell/browser authority is implied.

For a conclusively closed evidence/report block, `delivery_recovery_plan` inspects eligibility and displays a proposal; autonomous mode launches it immediately, manual mode needs fresh approval then `delivery_recovery_execute`. Either way it permits one evidence-only attempt per task/source revision. Accepted coding and task checks are preserved, never replayed; fresh quality/conditional security review gates remaining tasks and final checks. If recovery reveals a code defect, it stops with findings and needs a separately approved scoped correction plan. After two ordinary correction rounds exhaust (and any automatic continuations are used up), an exact `continue` input displays a scoped fresh plan containing the remaining quality finding and unfinished tasks against current files. It does not inherit prior approval: autonomous mode launches it as a new proposal, manual mode waits for approval. Unknown workers, stale source/routes/fence, missing closure, pending checks, stop requests and exhausted corrections refuse recovery. Old journals lacking proof are not upgraded.

`delivery_resume` is observation-only and useful only with a known retained worker. For a closed block, follow recovery/inspection guidance instead. `/delivery off` requires settled ownership and safely releases the exact lease before restoring original tools. This unmanaged handoff permanently invalidates retained recovery and proposal authority; OFF -> ON cannot restore it. Files and receipts remain, but managed work needs a newly approved plan. Delivery never automatically disables itself or writes/publishes Git changes.

## Continue after a settled blocked run

Missing recovery checkpoint metadata prevents automatic recovery, not fresh planning. On a user request to continue, inspect preserved code and call `delivery_plan` with remaining work and any explicitly revised acceptance criteria. It checks native ownership, releases only a proven settled lease, archives the old state, and displays a fresh proposal against current files, which launches immediately in autonomous mode or after approval in manual mode. No OFF/ON cycle or replay of old tasks is required. Browser checks omitted at the user's request remain explicitly unverified; omission is not production-readiness evidence. Live/unknown workers, pending checks and unresolved locks still require settlement. One pinned native prelaunch tool-contract rejection can be proven from the retained historical error and installed native source identity/chronology; `delivery_plan` then reconciles only that non-launch and displays a fresh plan. The same applies to one pinned pre-spawn filesystem failure: the native run fan-out budget `mkdir` (for example `ENOSPC`), returned verbatim before any runner starts, for any worker stage. This does not recover the old run or inherit its approval, and generic launch errors remain blocked.

## Verify

```bash
npm test
bash -n install.sh setup.sh
npm run check:release
node tests/check-installed.mjs /path/to/trusted/repository
```

The optional last command loads an ephemeral offline Pi session without inference or worker launches. If invoked from a subagent shell, set `PI_SUBAGENT_CHILD=0` for this isolated loading probe; child sessions intentionally do not register the coordinator. Tests exercise synthetic native RPC/artifact contracts, not provider end-to-end delivery.

[Contributing](CONTRIBUTING.md) · [Tests](tests/README.md) · [Roadmap](docs/roadmap.md) · [Releasing](docs/releasing.md)

Native compatibility limitation: installed async pi-subagents can mark missing `structured_output` as native `failed`. Its typed `effects.settlementDiagnostic.requiredOutput.missing` records absence but does not prove that absence was the sole failure (provider/timeout failures can also lack output). Delivery therefore does **not** recover native failed outcomes from this field or error text. Missing/malformed report recovery currently requires native `complete`, exact identity/model evidence and observed successful closure. No claim is made that this repairs any particular previously failed reviewer or old journal.
