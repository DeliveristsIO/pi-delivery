# Direction

The shipped direction is a thin coordinator, not an autonomous delivery engine:

- SPARK methodology and conversational approval.
- Native pi-subagents execution with exact configured model routes.
- Task-local checks and fresh combined review, plus security for sensitive tasks.
- Optional native browser capability probes and source-bound readable verifier evidence.
- Separately approved one-attempt evidence-only recovery; no accepted coder/check replay.
- Bounded corrections, final checks after all tasks, actual evidence in reports.
- Read-only reviews, preserved dirty work, known worker identity and conservative stop/monitoring.

Optimizer passes, dev/full profiles, alternate review policies, automatic branch/push/merge lifecycle, cleanup, candidate adoption and general recovery/migration are intentionally removed, not future modes. Historical plans under `docs/spark` document earlier directions and must not be used as operational prompts.

Suggested profile templates are shipped as availability-filtered author suggestions saved only after review and consent; plan tier and limit detection are not provided and would need a separate specification. Provider profiles with coder tiers are shipped: the user picks the provider profile with native consent, the leader declares risk, code enforces a floor, and only the coder tier follows risk; the leader model and active routes never change between plans. Limit fallback is shipped: after a provider usage limit a run continues on the next profile of a list the user confirmed in the provider consent dialog, within the same run and without changing active routes. Any other automatic selection, escalation, fallback or substitution of models or providers remains intentionally absent. Recommending an alternative profile after a blocked run (Assisted Recovery) and usage or limit monitoring would be separate future specifications and are not promised.

Future changes should improve small contract tests, actionable diagnostics and native compatibility without rebuilding execution machinery. No unimplemented capability is an execution promise.

Shipped evidence recovery requires new typed checkpoints and exact closure/fence proof. Old journals are not promised recoverable. OFF is a settled unmanaged handoff that invalidates recovery, not a reset/retry mechanism. Native/browser/provider live end-to-end verification remains separate from offline contract tests.
