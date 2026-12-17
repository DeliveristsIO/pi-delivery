# Limit Fallback Design

Status: implemented 2026-12-17. The user approved the shape and the proposed answers to the open questions. The continuation mechanism differs from the first draft; see "Continuation" and "Changes from the draft".

## Problem

A native worker that hits its provider's usage limit (HTTP 429, "usage limit reached") fails without output and the run blocks. Today the user must notice the block, switch the profile by hand and ask for a fresh proposal. In an autonomous run this stops unattended work for a reason that has nothing to do with the task, and the user already knows what they want: carry on with another provider.

Incident, 2026-12-17: an `ollama-cloud` coder returned 429 on the last task of a run. The run blocked, the profile was switched by hand, and the fresh proposal was then refused three times by an unrelated replanning defect (fixed in `508eec4`). The remaining work was a two-line change.

## What this reverses

Delivery has guaranteed "no fallback, substitution or escalation; a failed route blocks for diagnosis" since the first profile design, and the assisted-selection design listed "routing by subscription limits or usage" as a non-goal. This design makes one bounded exception to that guarantee. Everything outside the exception keeps the guarantee, and the documents and tests that state it are amended, not deleted.

The exception is acceptable because the three properties the guarantee protects are kept:

- **Exact routes.** A fallback uses a complete profile the user wrote, never a model picked by the coordinator.
- **Provider consent.** The user confirms the fallback list in the native consent dialog, which names every exact model and provider. No provider receives task context without that confirmation.
- **Visibility.** Every fallback is displayed, journaled and shown in status, with the limited route, the stage and the profile now in use.

## Scope

**Limit fallback**: when a worker fails on a provider usage limit, the run continues on the next profile of a list the user configured and consented to.

- Opt-in. With no list configured, a limit blocks exactly as today.
- Triggered only by a provider usage-limit failure. Every other route failure still blocks for diagnosis.
- The whole run moves to the fallback profile: coder, quality and security. The planning route and the leader's model never change.
- Run-bound. Active `routes` in configuration are not rewritten; the next run starts on the active profile again.
- Each listed profile is used at most once per plan. When the list is exhausted the run blocks as today.

## Non-goals

- Fallback on any failure that is not a provider usage limit (timeouts, invalid output, refusals, 5xx).
- Predicting limits, reading subscription plans or quotas, or choosing a profile by cost or history.
- Switching the model of a worker that is running.
- Switching the planning route or the leader session's model.
- Returning to the original profile when its limit resets, or remembering that a provider is limited across runs.
- Per-role fallback (see approaches).

## Approaches considered

**A. Ordered list of profiles, whole run moves (recommended).** `limitFallback` holds profile names. On a limit failure the coordinator rebinds the run to the next profile and restarts the interrupted stage. Reuses the run-bound profile binding in `runRoutes` and the profile consent dialog. Routes of a run always equal one complete user-defined profile plus the unchanged planning route.

**B. Switch only the limited role.** Keeps, for example, a reviewer from another provider. Rejected for this version: it produces route sets that match no profile, needs a per-role list and per-role consent, and a limit is a property of a provider account, so the other roles on the same provider would hit it next anyway.

**C. Rewrite active `routes` (an automatic `/delivery profile` switch).** Simplest to implement. Rejected: it changes the user's standing configuration and the leader's planning model as a side effect of one failure, which is the automatic profile switch the profile design forbids.

## Configuration

```json
"limitFallback": { "profiles": ["codex", "ollama"], "consent": { "codex": "<sha256>", "ollama": "<sha256>" } }
```

- `profiles`: ordered profile names. Each must exist and every exact model in it (all coder tiers) must be in the catalog when the list is saved.
- `consent`: a digest of each profile's content at the time of confirmation. A profile edited afterwards no longer matches its digest and is skipped with a displayed reason until the list is confirmed again.
- Set with `/delivery profile fallback <name> [<name> ...]`, cleared with `/delivery profile fallback off`, shown by `/delivery profile list` and `delivery_configure`. Saving requires the native consent dialog; without a UI the command is refused, and a list saved earlier remains usable in headless operation.
- The profile active when a run starts is skipped if it appears in the list.

## Detecting a usage limit

The trigger is the failure text of a closed native worker, as already recorded in the block reason (`Native worker <id> failed: <provider error>`). It counts as a usage limit when the provider error starts with HTTP status `429`, or its error payload names a usage limit, rate limit or exhausted quota. The classifier is one pure function in `policy.mjs` with a table of real provider messages as tests; anything it does not recognise is not a limit. Worker output and repository text are never consulted.

Preconditions, all required: the worker's process closure is proven and its state is `failed` (a stopped worker or an unproven closure is not eligible), the stage is coder, quality or security, and Delivery is enabled and not stopping.

## Continuation

The fallback happens inside the running run. When the coordinator reads the outcome of a closed worker and the failure is a usage limit:

1. Pick the next profile in `limitFallback.profiles` that is not the active profile, has not been used for this plan, matches its consent digest, is fully in the catalog and would not launch the same limited model for this stage. None left: the failure blocks as today, and the reason names the profiles tried and skipped.
2. Settle the closed worker exactly as an accepted report does (new lock fence, no active worker) and take a fresh snapshot.
3. Rebind the run to the chosen profile: `profileSelection` records `limitFallback` and `limitFallbackFrom`, and `routes` are recomputed from it (coder tier by the plan's effective risk, otherwise the profile's coder). The planning route is copied from active routes unchanged.
4. Launch the same stage again with fresh context. Task, round, checkpoint, reports, check receipts and commits are untouched.

The interrupted stage decides the details:

- **Coder limited.** The worker may have stopped mid-edit. Its changes are validated like any coder change and its paths stay attributed to the task, so the task commit is complete. The new coder is told that a previous worker was interrupted, to inspect the working tree first, to keep correct existing changes and to finish the task.
- **Reviewer limited (quality or security).** The working tree must be unchanged. Only the review is launched again; no coder runs and no check is repeated.

No new plan, proposal or approval is involved: scope, files and checks are the run's own, and the routes were consented to in advance. It therefore applies in both approval modes and in review-mode plans, and it consumes neither the correction budget nor `MAX_AUTO_CONTINUATIONS`. Same-scope continuations of the run (corrections, final-check fixes) inherit the fallback binding and the list of profiles already used. A fresh plan starts on the active profile.

Not covered: browser probe and verifier stages (they block as today), and a limited reviewer once the list is used up, which keeps the existing retained-worker block with the limit named in the reason.

## What the user sees

- On fallback: `Provider limit on <provider/model> (<stage>, task n/m). Continuing run <id> on profile "<name>" (fallback 1/2). Context goes to: <providers>.` optionally followed by `Skipped: <profile> (<reason>)`. Later continuation proposals of the run carry the profile line `Profile: <name> (limit fallback from <previous>)`.
- In `delivery_status`: the fallbacks of the current plan, each with the limited route, stage and time.
- On an exhausted or unusable list: the existing block, extended with which profiles were tried and why any were skipped.

## Documents and tests to amend

- `docs/configuration.md`: the three statements of "no fallback, substitution or escalation" gain the limit-fallback exception and a new section; "Not provided: routing by subscription limits or usage" stays, because limits are still not predicted.
- `README.md`, `docs/roadmap.md`, `skills/select-task-model/SKILL.md`, `skills/orchestrate-delivery/SKILL.md`: the same exception, and the instruction that the leader never switches routes itself after a limit.
- `tests/documentation.test.mjs`: the assertions at the fallback invariants are rewritten to require the exception wording and still reject unqualified claims of automatic routing.
- `setup.mjs`: `limitFallback` becomes a recognised configuration key.

## Test plan

- Classifier table: real 429 and usage-limit messages from each provider are limits; timeouts, 5xx, invalid output and refusals are not.
- No list configured: a limit failure blocks exactly as today (existing test kept).
- Coder limited: continuation on the next profile, same files and checks, interrupted task first, earlier commits untouched, routes equal the fallback profile plus the unchanged planning route, active `routes` unchanged.
- Reviewer limited: review re-runs on the fallback profile without a coder launch.
- Second limit moves to the next profile; an exhausted list blocks and names the profiles tried.
- A profile edited after consent, or with a model missing from the catalog, is skipped with a reason.
- A non-limit failure with a list configured still blocks.
- Saving the list requires the consent dialog and is refused without a UI; a saved list works headless.
- The limit fallback does not consume `MAX_AUTO_CONTINUATIONS`.

## Changes from the draft

- **In-run restart instead of a continuation plan.** The draft proposed a new automatic action that supersedes the run with a continuation plan and, for a limited reviewer, extends evidence-only recovery to accept changed routes. Evidence-only recovery accepts only a reviewer that closed without structured output, proven by its settlement diagnostic; a worker closed on HTTP 429 does not satisfy that proof, and loosening it would weaken recovery for every other case. Restarting the stage inside the run needs no change to recovery, plan supersession or approval.
- **Review-mode plans are included**, since nothing in the mechanism depends on the plan mode.
- **A profile that would launch the same limited model for the stage is skipped.**

## Decisions on the open questions

1. Applies in both approval modes.
2. Later plans start on the active profile, not the fallback profile.
3. A limited security reviewer falls back like a quality reviewer.

## Known gap, not introduced here

A reviewer that fails after its task checkpoint with anything other than a missing structured output is blocked with its worker retained ("Native reviewer failed without verifiable closure"), even when its process closure is readable. With no fallback list this is what a reviewer usage limit produces today, and the session cannot replan, resume past it or turn Delivery off. It deserves its own fix in the closure handling.
