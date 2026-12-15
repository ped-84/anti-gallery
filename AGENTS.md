# Agent instructions

This file is for every coding agent (Codex, Gemini, Claude and others). The full rules for this repo are in `CLAUDE.md`: read it first and follow it; it applies to you too.

## Design first (product-design-coverage, mandatory since 23 Azar 1405)
- Follow the product-design-coverage skill. Master copy: ped-84/project-hub `docs/design-coverage` (read it if your copy is older).
- Tier M and L changes that touch what people see or do: design first. Map the flows, run every scenario lens, design every state, run the probe (`docs/design-coverage/scripts/ui_probe.py` in project-hub), then show Pedram the coverage table and the decisions with your recommendation. No code before he approves the design.
- Tier S (copy, colour, spacing): visual QA and the probe only.
- After the build and before merge or release: compare the build with the approved design (step 11 of the skill), then meet the qa-gate tier.
- Every design defect that reaches Pedram or users becomes a line in project-hub `docs/design-coverage/references/lessons.md`, and a probe check where a machine can see it.
