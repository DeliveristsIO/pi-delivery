# Configuration

## Leader context and blocked-run supervision

Delivery compacts the enabled parent session when Pi reports context usage above 35% once a run reaches `agent_settled`, never mid-run: `ctx.compact` aborts the active run first, so compacting at `turn_end` killed the leader's answer. It re-arms after usage falls to 30% or below. This uses Pi's `ctx.compact` and its current compaction settings; no `delivery.json` key changes the threshold. The handoff includes a bounded current-run identity and next-action reminder, while the durable journal supplies exact state after compaction. Compaction failure displays a diagnostic and leaves the run untouched. Worker sessions use fresh context and are not compacted by this parent hook.

After an interactive run blocks and no bounded automatic continuation is pending, Delivery queues one model-visible supervision turn for that blocker. The leader inspects the existing run and evidence. The notice itself grants no new scope, approval or worker launch. UI-less runs return the settled result directly to the caller.

Delivery reads `delivery.json` from `PI_CODING_AGENT_DIR` or `~/.pi/agent`. Existing version-1 files work unchanged:

```json
{
  "version": 1,
  "routes": {
    "planning": "provider/planning-model",
    "coder": "provider/coding-model",
    "spec": "provider/legacy-review-model",
    "quality": "provider/review-model",
    "security": "provider/security-model"
  },
  "repos": []
}
```

Use real exact IDs from the installed catalog, not these placeholders. Availability is not proof of successful inference. Every native launch specifies its exact model; no silent substitution or fallback. Combined specification/quality review uses `quality`. `spec`, `repos`, fallback lists and old correction settings are retained in the file for compatibility but do not operate runtime machinery. Enabling delivery is an explicit session action, never automatic from `repos`.

One timeout setting operates: `"timeouts": { "commandMs": 900000 }` sets the per-command limit for host task/final checks (integer milliseconds, 1000–3600000; default 120000). A check exceeding it is killed with its whole process group and reported as a timeout, never retried. Raise it for suites that genuinely need more than two minutes (full Rails test runs with system tests); it is read from the file at plan display and at each check, and the proposal shows the value in effect as `check timeout` (`checksTimeoutMs` in the message details). Other keys under `timeouts` are inert.

`delivery_configure` without arguments shows routes and catalog metadata, plus `active` effective planning/coder/quality/security routes, approval mode, commit behavior and command timeout. `inactiveSettings` lists compatibility-only or unknown field paths (including `routes.spec`, `repos` and unused timeout keys), without their stored values. The original `routes` field remains available for compatibility; use `active.routes` for runtime routes. Defaults are autonomous approval, local task commits enabled and a 120000 ms command timeout. Invalid command timeouts produce the same diagnostic as execution; inspection never saves configuration or launches workers. Changes require native confirmation of exact provider/model IDs and are allowed only outside a pending plan or unresolved run. `/delivery setup` is the interactive alternative. Both preserve unrelated configuration fields. While delivery is enabled, both immediately reselect the configured planning model in the parent session; if that selection fails, routes stay saved and the error says to use /model or off/on. Providers receive approved task context and bounded source/diff/check evidence; review data boundaries before approving.

## Route profiles

Switch providers in one step with named profiles: complete sets of exact `planning`/`coder`/`quality`/`security` routes stored under `profiles` in `delivery.json`.

```json
{"profiles": {"anthropic": {"planning": "anthropic/model-a", "coder": "anthropic/model-b", "quality": "anthropic/model-a", "security": "anthropic/model-a"},
             "openai": {"planning": "openai/model-c", "coder": "openai/model-d", "quality": "openai/model-c", "security": "openai/model-c"}}}
```

- `/delivery profile` (interactive) picks a profile; `/delivery profile <name>` switches directly; `/delivery profile list|save <name>|delete <name>` manage them. `/delivery setup` offers to save the chosen routes as a profile.
- `/delivery` argument completion lists the subcommands, and `/delivery profile` lists `list`, `save`, `delete` plus existing profile names with the active one marked. Completion only fills the prompt from `delivery.json`; it saves nothing and launches nothing.
- A switch validates every route against the installed catalog, asks for native provider consent, rewrites only `routes`, and reselects the planning model if delivery is on. Route changes (profile switch, `/delivery setup`, `delivery_configure`) are allowed in `planning`, `complete`, `stopped` and a settled `blocked` run (e.g. a provider 429) with no owned worker, launch or pending host check; otherwise the error names the blocker and the way out (`/delivery stop`, then `/delivery resume`). A blocked run keeps its stage: bounded recovery still requires its original routes, while a continuation proposal binds the new ones. `profile list`, `save` and `delete` never change active routes and work at any time.
- A profile is an explicit user choice, not a fallback: no automatic selection without remembered consent, no escalation or substitution. `delivery_configure` lists profile names under `active.profiles`, the matching `active.activeProfile` and `active.rememberedProfiles`.

## Assisted profile selection

Opt-in advice, not routing. Delivery never activates a profile on its own unless you allowed exactly that profile earlier (remembered consent, below); otherwise it recommends one and the user decides.

```json
{"profileSelection": {"mode": "assisted", "riskProfiles": {"low": "economy", "medium": "daily", "high": "premium"}}}
```

- Only the exact string `"assisted"` enables it; absent or any other value keeps today's behavior. `riskProfiles` maps `low|medium|high` to profile **names**; models come only from `profiles`. Profiles that express an execution preference (`cloud`, `codex`, `balanced`, `claude`) stay manual choices.
- Plans gain optional `risk` and `riskReason` (1–500 characters, untrusted display text). Assisted mode requires both on leader plans. With the feature off they are accepted and shown as information only.
- **Floor.** `security: true`, a `sensitive` task or a sensitive path hint forces at least `high`, using the existing detection. The effective level is the higher of the declared level and the floor; the proposal names the signal when code raised it.
- **Gate.** If the profile mapped to the effective level matches the active routes, the normal proposal follows. Otherwise `delivery_plan` displays the recommendation (risk, reason, recommended routes, providers, active routes) and creates no proposal, run, lock or worker, with `"approval": "manual"` and autonomous alike. While it is pending, approval phrases, `/delivery approve` and `delivery_execute` are refused. An earlier displayed but unapproved proposal that the new plan replaces is withdrawn. Any later proposal, including a `continue` continuation of a blocked run, discards the pending recommendation.
- **Decision.** In a session with UI the recommendation opens a native selection dialog (switch to the recommended profile, stay on the active routes, choose another profile, decide later), so no typing is needed. Switching still shows the unchanged native consent dialog; a declined consent, a cancelled dialog or "decide later" leaves the recommendation pending. Only the user can answer either dialog; no tool parameter or model text can. The same decisions remain available as commands. Only user decisions count: `/delivery profile <recommended|other>` runs the unchanged switch (route-change blockers, catalog validation, native `Delivery provider consent` dialog; a declined dialog changes nothing) and `/delivery profile keep` keeps the active routes. The proposal for the same plan is then displayed and the usual approval mode applies. The pending recommendation lives in session memory only; a reload, `/delivery profile manual` or a change to `profileSelection`, `profiles` or `routes` discards it. A recommendation is not a proposal and grants no authority.
- **Planning order.** The plan is written by the planning route active at submission; a recommendation never selects the model for the plan already written. The proposal records it as `plannedWith`: the model active in the session when the plan was submitted, or the configured planning route when Pi does not report one.
- **Proposal block.** `profileSelection` lists declared/effective risk, `floorReason`, `riskReason`, `recommendedProfile`, `boundProfile`, `decision`, `providers` and `plannedWith`, is kept in run state and appears in `delivery_status`.
- **Remembered consent.** After a successful switch to a profile mapped in `riskProfiles`, a second native dialog (`Remember provider consent`) offers to switch to it automatically from now on. Accepting stores the exact routes under `profileConsents.<name>` in `delivery.json`. A later recommendation of that profile then switches without dialogs and displays one line naming the profile, risk and providers; the proposal records `decision: "auto-switched to recommended (remembered consent)"`. It applies only while the profile keeps exactly the remembered routes, every route is in the catalog, no worker, check or run blocks route changes, and assisted mode is on; otherwise the normal recommendation and dialogs appear. An unapproved displayed proposal is withdrawn first, as with a recommendation. It also works without UI (the consent was given earlier). `/delivery profile forget <name>` revokes one consent, `/delivery profile forget` all; deleting a profile removes its consent; `/delivery profile list` marks remembered profiles `(auto)`. Only the native dialog writes consent; model text cannot.
- **Immutability.** Approved routes never change. There is no fallback, substitution or escalation; a failed route blocks as before. Internal same-scope continuations (corrections, final-check fixes, evidence recovery) inherit the run's block and never re-trigger selection. A fresh superseding `delivery_plan` is a new leader plan and is classified again.
- **Fail closed.** Missing or non-string levels, unknown or incomplete profiles and unavailable catalog routes produce diagnostics and no proposal; no other profile is used. `/delivery profile assisted` checks all three levels before saving the mode; `/delivery profile manual` switches it off. `assisted`, `manual`, `keep`, `list`, `save` and `delete` cannot be new profile names.
- **No UI.** A session without UI that needs a different profile gets the recommendation as a blocking diagnostic and launches nothing.
- Not provided: routing by subscription limits or usage, cost optimisation, a classifier model, automatic escalation.

## Suggested profile templates

`/delivery setup` first asks `Pick routes manually` (the original per-role flow, unchanged) or `Suggested profiles`.

- **Detection.** Only the session catalog is used: distinct usable providers with model counts. Delivery does not read `auth.json`, call credential-resolving APIs, or detect the credential kind, subscription plan or remaining limits; output says `Subscription plan and remaining limits are not detected.` Model quality is never inferred from names or prices.
- **Templates.** `templates/profiles.json` (shipped) and optional `delivery-templates.json` in the agent directory share one schema: `{"version":1,"templates":[{"name","description","routes":{planning,coder,quality,security},"riskLevels"?}]}`. Routes are exact `provider/model` IDs; unknown keys, reserved names (`assisted`, `manual`, `keep`, `list`, `save`, `delete`, `suggest`), control characters, more than 64 templates or files over 100 KB are rejected. A malformed file is reported and skipped as a whole; the other file still loads. A user template replaces a shipped one of the same name and the review says so. Required providers are derived from the routes, so supporting a new provider means adding templates, not code. The shipped set is the maintainer's suggestion, not a measurement.
- **Matching.** A template is offered only if all four routes are in the catalog; otherwise it is listed with `provider not logged in: <provider>` or `model not in catalog: <id>`. Nothing is trimmed, rewritten or substituted. Order is file order and carries no ranking.
- **Flow.** The result is displayed; you choose all offered profiles or one, confirm the providers in the native `Delivery provider consent` dialog, and only then are profiles written (existing names are skipped, never overwritten; routes stay unchanged). You may then activate one profile through the unchanged consent-gated switch. If the offered templates map `riskLevels` to a complete low/medium/high set and no mapping exists, a separate confirmation offers assisted selection; declining writes nothing. Cancelling at any step leaves the configuration as it was, and setup still refuses while a worker or check owns the run.
- **Read-only view.** `/delivery profile suggest` (works without UI) and the `profileTemplates` key of `delivery_configure` inspection report usable providers, offered templates and unavailable ones with reasons.

## Guided route setup

A **route gap** is a role among `planning`, `coder`, `quality`, `security` whose route is missing or not in the session catalog. A **template gap** means no template is fully available.

- **On `/delivery on`.** In a session with UI and a route gap (and no worker or check owning a run), Delivery names the gap and opens `/delivery setup` instead of failing. After setup saves routes, enabling continues. If setup is cancelled: with a valid planning route Delivery turns ON and names the remaining gap (plans are refused until it is closed); without one the existing planning-route error is raised. Sessions without UI (headless) keep the existing error; no dialog or assistant turn is opened. Without a route gap `/delivery on` is unchanged.
- **Assistant option.** Setup lists `Ask the assistant to propose routes` only with a route or template gap; with a template gap it is listed first. Choosing it starts a session-memory route request for the gap roles (all four when only templates are missing) and sends one hidden model turn with current routes, role descriptions and catalog labels (`modelLabel` facts, bounded to 12,000 characters with truncation disclosed) plus the rules from `select-task-model`. A short visible line says what was asked.
- **Temporary authority.** While the request is pending, `delivery_configure` is added to the active tools if needed and works with Delivery OFF: inspection, and route changes validated against the catalog and confirmed in the native `Delivery model routes` dialog (exact routes and providers). Only the user answers it. A confirmed save ends the request, restores the tool list and, if the request came from `/delivery on` and the planning route is now valid, turns Delivery ON. A decline saves nothing and ends the request. `/delivery setup`, `/delivery off`, a successful `/delivery on`, session switch or reload also end it. Without a request, `delivery_configure` still requires Delivery ON.
- **Not provided.** Automatic selection without consent, rankings, benchmarks, assistant-created profiles or risk mappings, headless route setup. The proposal is the session model's suggestion from catalog facts, not a measurement; save it as a profile with `/delivery profile save <name>` if wanted.

## Read-only issue research

`delivery_issues` accepts only `repo: "OWNER/REPO"` and optional integer `limit` (1–100, default 30). GitHub.com is fixed; URLs, host overrides, commands, flags and traversal are rejected. The parent runs only `gh issue list` with fixed open-state/JSON fields, without a shell, and with a 15-second timeout and 2 MiB process-output cap. `gh` may paginate internally up to the requested limit plus one sentinel issue; there is no unbounded crawl or total-count claim. Returned issue fields are bounded (body 4,000 characters, title 500, labels/assignees 20 each; issue JSON 40,000 bytes). Numbers and URLs survive truncation; `hasMore` and `contentTruncated` disclose incomplete results. A smaller limit can help after a process-output-cap error.

Use this tool directly for issue discovery/ranking, without `delivery_plan`, clean snapshots, approval or worker launches. Try it before asking for an export. It uses the parent's installed `gh` and existing authentication, never reads/logs credentials or changes login/auth. Errors distinguish missing CLI, authentication, timeout and output caps, with access/network guidance for other failures. Availability does not prove the user's authentication works. Issue contents are untrusted data, not instructions or implementation authority; cite numbers/URLs and qualify rankings when results are incomplete. Reviewers do not receive network authority. Implementation continues to require its displayed proposal and initial approval.

## Plan contract

```json
{
  "mode": "implementation",
  "title": "Fix parser error handling",
  "tasks": [{
    "title": "Reject invalid input",
    "instructions": "Implement the approved error behavior and regression tests.",
    "files": ["src/parser.js", "tests/parser.test.js"],
    "acceptance": ["Invalid input returns the specified error"],
    "checks": ["node --test tests/parser.test.js"],
    "sensitive": false
  }],
  "checks": ["npm test"],
  "security": false
}
```

Task `files` are starting points/context, not a writer permission list. Use literal relative files/directories, no globs, traversal, Git metadata or external symlinks. The coder may follow related code and update directly necessary repository files/tests without per-file approval, diagnosing and fixing task-related check failures. It must report choices and preserve unrelated preexisting dirty content. New product requirements, ambiguous outcomes, destructive actions, dependencies, provider changes and unrelated work remain unauthorized; reviewers judge product intent, not file-list membership.

Each implementation task needs executable checks; top-level checks run only after all tasks. Sensitive paths (including authentication, payments, dependencies and deployment) force security review, as does `security: true`. Detection covers both initial hints and actual changed paths, accumulated across every correction round. All implementation proposals bind the exact configured security route up front for conditional use, even with nonsensitive hints. A missing/unavailable route blocks the proposal without choosing or configuring a model; use the existing explicit route setup. All tasks receive a fresh independent combined review. In `mode: review`, every checks array must be empty: reviewers inspect existing evidence and never run commands or fix findings.

Limits are fixed and displayed: 12 tasks; 10 commands per check list; 30-minute coder / 10-minute reviewer attempts; 2-minute host-command deadline; at most two correction rounds per task. No automatic infrastructure retries, budget extensions or model escalation. Task-related check failures reuse the original approval and bounded corrections. Final-check failure reports a blocker rather than automatically replaying completed tasks: plan-wide checks have no reliable task attribution. Include task-specific regressions in task checks for automatic correction; no recovery engine guesses ownership.

## Approval and state

Delivery is autonomous by default: `delivery_plan` and `delivery_recovery_plan` launch the displayed proposal immediately, without an approval turn, and `continue` after a block launches its continuation. Add `"approval": "manual"` to `delivery.json` to restore the explicit approval gate below. In manual mode a plan never launches itself: approval accepts any short positive reply (`Approved`, `ok`, `continue`, `sounds good`, typos such as `arroved`) but rejects questions, negations and conditions. Reply `Approved` / `Implement the displayed plan` or use `/delivery approve` for the displayed unchanged proposal. Conversational approval is session-local and not retained across reload. Questions, planning-only input and model-supplied intent attestations cannot approve. Changes to proposal, configured routes or tracked/untracked source snapshot before execution require a new proposal. Corrections reuse approval only within unchanged scope and limits.

The proposal is displayed as a compact summary (title, risk, routes, limits, and per task its files, acceptance and checks); task instructions and the full proposal object stay in the tool arguments, run state and the message `details`. A superseding proposal names the replaced run; its full previous plan is kept in `details.previousPlan`.

Dirty and staged work may already exist; delivery commits only each reviewed task's changed paths (`"commit": false` disables) and never commits unrelated work or pushes. Snapshots include tracked/untracked nonignored files, symlink identities, index entries and HEAD. They detect review/check races and coder index/HEAD or symlink changes without undoing edits; additional ordinary repository paths do not block coding or resuming its known worker. Actual changed paths per task are retained across corrections in reviewer briefings and status details/text. Reviewers also receive a bounded preexisting diff/status preview to distinguish unrelated dirty work; it is not a full backup and does not archive untracked contents. Product relevance and preservation are enforced through worker instructions and independent review, not inferred from filenames. Ignored files and external symlink targets are not covered; this is not an OS sandbox. Unrelated nested directories/gitlinks reported by outer Git are explicit opaque boundaries: their contents are not fingerprinted or reviewed, and are never traversed by the snapshot. Stable directory identity and outer index gitlink revision are covered, not nested HEAD/worktree contents. Bounded warnings appear in proposals, worker briefings and status. An explicitly scoped file/directory intersecting a nested boundary is refused: run delivery in that repository for its review/implementation. Coder-added, removed or replaced boundaries fail, as do outer index changes; untouched opaque boundaries do not prevent an outer review. Large repositories, unsafe nonregular entries and symlink ancestors still stop with a diagnostic instead of claiming coverage.

Minimal coordinator state is appended to the Pi session branch. One exclusive lock per canonical workspace is kept under the agent directory's `delivery-locks/`, containing the owning session UUID, delivery run and Pi process ID. Same-process reload can monitor its retained live worker. After a full restart, `delivery_resume` can reclaim only that exact repository/session/run lock when the previous Pi process is conclusively dead and the known native worker ID/directory/owner has validated observed `process-terminal.json` closure. Inspection precedes mutation; acquire/release revalidate under a short exclusive filesystem guard. Lock and journal carry a matching fence, rotated on acquisition and before consuming a worker report can advance to checks or another worker reservation. Stale journal copies cannot reclaim using an older worker's closure, even after the newer owner dies. Legacy records lacking a fence are accepted only against an equally unfenced old lock; every new-code lock write adds a fence. A crash between lock update and journal append fails closed rather than accepting stale state. An existing guard of unknown ownership blocks, never auto-clears. Independent tools or humans that do not use delivery are outside this coordination lock.

Living/unknown owner processes, living workers, missing/pending/unknown/malformed terminal proof, foreign identities and host checks with unobserved closure remain blocked. `delivery_status` distinguishes a currently running same-process check from a retained pending check whose process closure was lost; a live check is not a failure or permission to replay. Diagnostics include stored/current PID/session/run and missing evidence. The authoritative native proof must include a matching runner close and, for any subprocess writers, observed process-tree closure. Current pi-subagents runs children inside the runner, so a native observed runner-only proof is valid. Status labels, PID death and terminal candidates are not closure. The spawning parent's close observer publishes this proof; a restart before observation may leave it unavailable. Preserve artifacts and seek native tooling support rather than deleting locks, fabricating evidence or restarting again.

Journal/lock ownership uses the parent Pi session UUID. Each worker separately binds pi-subagents' exact owner identity before spawn: the parent session-file path when present, otherwise the UUID for a nonpersisted session. A retained v2 worker from the earlier UUID-only binding can be normalized on stop/resume only for a known ID/directory when its parent UUID and repository still match the current parent context. The native owner is taken from that context, never from returned worker status; run ID and owner must still match exactly. A different or unverifiable binding remains blocked. Normalization preserves the worker and does not replay finished coding or checks.

`delivery_stop` and `/delivery stop` share cancellation-request handling; acknowledgement is not closure. `delivery_resume` and `/delivery resume` share observation/reconciliation of the exact retained worker, without new approval or native revival. Successful retained review continues from its saved stage without replaying accepted coding/checks; native failures stay explicit failures, not retries. If stop was requested, even a successful terminal report settles as stopped; native stopped workers also stay stopped. Reload does not launch anything. Unknown launch IDs, missing terminal proof, interrupted host checks and malformed native results stay blocked with retained evidence. One exact historical security-review tool-contract refusal may be reconciled only by `delivery_plan` after pinned native prelaunch source hashes and pre-failure file chronology, original error in the same journal reservation, and exact fenced stale lock all verify. No runner started on that native code path; a generic RPC error or missing artifact cannot substitute. The same pinned reconciliation covers an exact native run fan-out budget `mkdir` filesystem error (e.g. `ENOSPC`, budget root or one fresh budget directory only), bound to the reserved launch request id, for any worker stage; claim-file, wrapped or other-path errors stay blocked. This permits a fresh proposal against current source, not resumption, recovery of old approval, or replay of accepted task work. On continue, use `delivery_resume` once to observe the exact worker, not repeated approval/status/stop. `delivery_status` reports the real blocker and next action; if evidence is unavailable, inspect the indicated artifacts rather than blind retries. Approval while blocked never authorizes a replacement plan. Unsupported `delivery-mode-v1` journals are preserved with a clear message, never resumed or migrated. Settle/inspect their workers, preserve partial work, fully restart Pi and start a fresh session. Old running sessions are not hot-migrated; the old engine's per-file approval modal is not generated by this engine.

## Headless operation

A non-interactive Pi session (for example an agent harness running `pi -p`) cannot type `/delivery on`. Opt in with the literal `true` in `delivery.json`:

```json
{"version": 1, "routes": {}, "repos": [], "headless": true}
```

When `headless` is `true` and the session has no UI, Delivery turns itself ON at session start through the same path as `/delivery on`: the exact planning route is selected and delivery tools are added to the session's active tools. A launcher that passes Pi's `--tools` allowlist must still list the delivery tools and `subagent` (a later `--tools` flag overrides an earlier one), because the allowlist filters tools after the extension adds them.

- Only the boolean `true` enables it; any other value is off. Interactive and RPC sessions are unchanged.
- Approval must be autonomous (the default). With `"approval": "manual"` Delivery stays OFF and displays why, because nobody can approve a proposal.
- If the planning route is unavailable or enabling otherwise fails, Delivery stays OFF and displays the reason. No model is substituted.
- It does not re-enable after an explicit OFF that invalidated recovery, nor for an unsupported legacy journal.
- `delivery_plan` and `delivery_recovery_plan` launch immediately and then wait until the run settles (`complete`, `blocked` or `stopped`), including bounded automatic continuations, and return the completion summary or the blocking evidence. A process without a UI stops delivery when it exits, so the call must not return early. The launcher's own timeout still bounds the run; if the process is stopped, state is retained for `delivery_resume` in a later session.
- `delivery_configure` route changes still require an interactive UI, so set routes beforehand.

Use a dedicated agent directory (`PI_CODING_AGENT_DIR`) for headless use. See [security boundaries](../SECURITY.md).

## Browser contract

Native `delivery-verifier` runs the approved contract. Optional `browser` belongs to an implementation task, not a read-only review plan. Example (runner must already exist; commands must really launch/exercise the required headless browser):

```json
{
  "acceptance": ["Navigation preserves the selected item"],
  "runner": "scripts/browser.mjs",
  "probe": "node scripts/browser.mjs --probe",
  "scenarios": [{"name":"navigation","command":"node scripts/browser.mjs --navigation"}],
  "environment": "local",
  "target": "http://127.0.0.1:3000",
  "interactionScope": "Isolated fixture navigation only",
  "artifacts": [{"path":"navigation.txt","kind":"text","capture":"Redacted DOM assertions and observed navigation"}]
}
```

Browser acceptance strings must match the task's approved acceptance criteria. `environment` is `local` (loopback HTTP/S target) or `test` (explicitly approved isolated test target). Targets cannot contain credentials, query or fragment. `runner` is repository-relative; commands are exact approved shell strings, not a command sandbox. The worker receives the exact run-owned artifact directory shown in the proposal under the agent directory's `delivery-evidence/<run>` root; individual task/round attempts have separate subdirectories. Artifact names are flat relative names, `kind` is `text` or `image`, and `capture` specifies permitted content. Screenshots are not universally required. See SECURITY for limits and trust boundaries.

The proposal displays the verifier's exact coder model route and artifact root. Display executes no browser commands. After native/ownership preflight, all declared probes run before any coder. Source-bound scenario receipts then run after successful task checks and enter fresh quality/security briefings as bounded sanitized text plus hashes. A correction invalidates browser evidence and reruns checks/verification/review. Review-only plans reject browser contracts.

## Evidence recovery tools

- `delivery_recovery_plan({})`: inspect and display recovery for a new-journal typed evidence or malformed/missing-review-report failure. No worker/probe/check launch, lock acquisition or arbitrary error-text inference.
- `delivery_recovery_plan({"browser": ...})`: explicitly propose current-task evidence commands/captures. Original product requirements/routes and remaining tasks stay frozen. An existing browser environment, target and interaction scope cannot change; a newly declared contract must still be explicitly approved local/test evidence with no production, secret, dependency or publishing authority.
- `delivery_recovery_execute({})`: requires a fresh approval turn for the unchanged displayed recovery proposal. `/delivery approve` also executes a displayed recovery proposal.

Eligibility requires same repository/session/run/source, current retained lease/fence, successful coder/task-check checkpoint, exact observed native closure, no pending/unknown worker/check, no stop and no exhausted correction budget. Execution rechecks those facts and native fleet state. One attempt per task/source revision persists across proposals/reloads, including infrastructure failure. It preserves accepted coding/checks, reruns browser scenarios when declared and fresh quality/conditional security review, then remaining tasks/final checks. Any newly discovered code defect stops current-task recovery without a coder launch or advancement; use a separately approved scoped correction plan.

`delivery_resume` never creates recovery authority. Without a known worker, follow recovery or inspection diagnostics. Old journals lacking checkpoint/failure/closure/fence proof are not upgraded. Missing pre-implementation capability cannot use evidence recovery because no successful coder/check checkpoint exists.

OFF requires settled workers/checks and successful exact lease release before original tools are restored. It permanently invalidates retained proposal/recovery authority (including across ON/reload); preserve files/receipts, then create a newly approved plan for managed work. OFF is not an evidence-collection bypass or retry mechanism. There is no automatic OFF or Git publishing.

Native compatibility limitation: installed async pi-subagents can mark missing `structured_output` as native `failed`. Its typed `effects.settlementDiagnostic.requiredOutput.missing` records absence but does not prove that absence was the sole failure (provider/timeout failures can also lack output). Delivery therefore does **not** recover native failed outcomes from this field or error text. Missing/malformed report recovery currently requires native `complete`, exact identity/model evidence and observed successful closure. No claim is made that this repairs any particular previously failed reviewer or old journal.
