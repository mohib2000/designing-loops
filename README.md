# Designing Loops

> Companion project for the talk **"Stop Prompting, Start Designing Loops"**.

A live demo of an agentic loop built on Claude Code: a user reports a bug or
requests a feature in plain English (optionally with a screenshot), and a
pipeline of Claude Code agents — triage, QA, planning, coding, verification —
fixes it, with one human approval before it's committed and deployed locally.

## Why

Prompting a model once and hoping for the best doesn't scale to real
engineering work. This project shows what happens when you instead design a
**loop**: narrow, single-purpose agents, each with the fewest tools it needs,
checked by tests a human can read, with every step visible and reversible.

## What's in here

- **`app/`** — a small Flask "mini shop checkout" app (plain HTML/CSS/JS
  frontend, Flask backend). It ships with two realistic bugs that its own
  passing test suite doesn't catch — the targets for the live demo.
- **`orchestrator/`** — the Python controller that runs each agent stage
  headlessly via the `claude` CLI, plus the live bug-report web page that
  shows every stage of the loop as it runs.
- **`acceptance_tests/`** — an independent test suite the agents never see,
  used to confirm a fix is real and not just fitted to the visible tests.
- **`evidence/`** — full recorded transcripts of each live run: inputs,
  agent outputs, diffs, test results, before/after screenshots.

## Status

Work in progress, built live in the days before the talk. See commit history
for how each stage came together.

## The loop

```
Report → Triage → QA → Planning → Coding → Verify → Approve → Deploy
                            ^                  |
                            └────── retry ─────┘
```

Each stage is a Claude Code subagent defined in its own file under
`orchestrator/.claude/agents/`, with its own prompt and the smallest set of
tools it's allowed to use. Agents only ever touch `app/`, on a git branch;
the coding agent is never allowed to edit tests.


## Status

All four demo cases have been run with real agents; the saved evidence is in `evidence/`
(failed and debugging runs are kept, labeled, in `evidence/_debug_runs/`).
See `RUNBOOK.md` for setup, the one-command reset and the fallback plan.
