---
name: select-task-model
description: Use when selecting explicit provider/model routes for planning, coding, combined review or security review.
---
# Exact model routes

Inspect the installed model catalog and preserve existing user-selected routes. Availability is not successful inference, quality proof, price proof or task qualification. Never select a model silently or infer speed, quality, reasoning strength, input support, context size or price from its name. Explain only observed catalog facts: provider/model ID, context/output limits, input support, reasoning setting and known catalog price; unknown price stays unknown. Remote providers receive task context; Ollama Cloud is not local execution.

Delivery uses planning, coder, quality (combined specification/quality), and security. The legacy spec route and other old settings are retained but do not control execution. Every native launch carries the exact approved provider/model ID with fresh context. A separate reviewer session supplies independence; a different model is optional, not inferred.

`/delivery setup` can offer author-written profile templates filtered by catalog availability; they are suggestions, not rankings, and detect neither subscription plans nor limits. Use `/delivery setup` or confirmed `delivery_configure` for user-requested changes. For a `delivery-route-request` from setup, propose one exact catalog ID per requested role, justify it only with the catalog facts shown, name the providers that receive task context, then call `delivery_configure` once; the user confirms or declines in the native dialog. After a decline, do not retry with other models unless the user asks. Route changes require a new displayed approval before implementation. There is no fallback, escalation, optimizer or automatic profile selection. Opt-in assisted selection only recommends a profile from the plan's risk; the user activates it through native provider consent, and the leader never switches profiles. A failed route stops for diagnosis; do not substitute another model, claim provider end-to-end success from catalog availability, or treat synthetic tests as proof of delivery quality.
