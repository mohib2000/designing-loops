# RUNBOOK — Designing Loops demo

## One-time setup

```powershell
cd "D:\personal\Designing Loops"
python -m pip install -r app\requirements.txt
python -m pip install -r acceptance_tests\requirements.txt
python -m playwright install chromium
```

Playwright's own downloaded Chromium fails to launch on this machine
(`side-by-side configuration is incorrect` — looks like corporate endpoint
protection blocking an unsigned portable binary). Every Playwright use in
this project is configured to use the already-installed, signed Microsoft
Edge instead (`channel="msedge"`), which works fine. If you ever see that
error, you're hitting bundled Chromium somewhere that isn't using the
`browser_type_launch_args` fixture override.

The standalone `claude` CLI needs its own login, separate from the
desktop app:

```powershell
npm install -g @anthropic-ai/claude-code
claude setup-token
```

Put the resulting token in `orchestrator/.env` (never commit this file):

```
CLAUDE_CODE_OAUTH_TOKEN=sk-ant-oat01-...
```

## Starting the demo

```powershell
cd "D:\personal\Designing Loops\orchestrator"
python server.py
```

This starts the live bug-report page at http://127.0.0.1:5050 and the shop
app itself at http://127.0.0.1:5000 (the orchestrator starts and restarts
it).

## Resetting to the buggy starting state

One command. It checks out `main`, deletes every `case/*` branch and restores
`app/` from the `app-baseline` tag (both bugs present, original 9 tests green):

```powershell
cd "D:\personal\Designing Loops"
python reset_demo.py
```

Stop the shop app first if it is running (port 5000). Saved evidence is kept;
add `--wipe-evidence` to clear it.

## Test the plumbing without spending any model calls

`LOOP_STUB=1` swaps the Claude calls for scripted fake agents (one fixes the
bug wrongly first, one tries to edit a test). The whole loop, including the
web page, then runs in about a minute. Stub output goes to `evidence_stub/`
(gitignored), never to `evidence/`.

```powershell
cd "D:\personal\Designing Loops\orchestrator"
python smoke_test.py            # headless, auto-approves
$env:LOOP_STUB=1; python server.py   # same thing through the web page
```

Run `python reset_demo.py` afterwards.

## Running a case headlessly (same pipeline, no browser)

```powershell
cd "D:\personal\Designing Loops\orchestrator"
python run_case.py coupon     # or: remove | urdu | cluttered
```

The exact report text for each case is the `CASES` dictionary in
`orchestrator/run_case.py`. This script auto-approves; in the live demo a
person clicks Approve on the page.

Run order matters for the hidden regression check: coupon, then remove, then
urdu. The Urdu case mentions both the coupon box and Remove, so the hidden
coupon and remove tests gate it and both bugs must already be fixed.

## Case scripts for the live page

Paste the text from `CASES` in `orchestrator/run_case.py` into the report box:
coupon, remove, urdu (with its five acceptance criteria), cluttered.

## If a live run fails during the talk

Every run is saved to `evidence/<case_id>/` as it happens. Use the **Replay**
dropdown on the live page to play back a recorded good run stage by stage,
labeled Replay. Use it if agent calls are slow, rate-limited, or the network
drops. A typical real run takes 2 to 5 minutes, so start the case, then talk
over the flowchart while it runs.

## Building the slides

```powershell
python slides\build_deck.py   # reads evidence/, writes slides/*.pptx
```
