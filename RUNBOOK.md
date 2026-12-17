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

Each case runs on its own git branch (`case/<id>`) and only touches
`app/`. To wipe all demo progress and get back to the two-bugs starting
point:

```powershell
cd "D:\personal\Designing Loops"
git checkout main
git branch | findstr case/
# delete any case/* branches it lists:
git branch -D case/<id>
```

(The initial commit `Initial mini shop checkout app with passing test
suite` is the ground truth state with both bugs present and the original
test suite passing.)

## Case scripts — exact text to paste into the report box

1. **Coupon bug (run live):**
   > The 10% off coupon only takes Rs 10 off a big cart, not 10% of the
   > total. I added a Notebook and a Water Bottle (subtotal Rs 450),
   > applied SAVE10, and the total only dropped to Rs 440 instead of Rs
   > 405.

2. **Remove-item bug (live if time allows):**
   > I added three items to my cart, removed the first one, then removed
   > what looked like the next item — but when I reloaded the page, the
   > wrong item was still in my cart.

3. **Feature — Urdu language:**
   > I want the website in Urdu, I don't see any button to switch
   > language.

4. **Needs-human case:**
   > The page looks cluttered.

## If a live run fails during the talk

Every run is saved to `evidence/<case_id>/` as it happens. Use the
**Replay** dropdown on the live page to play back a previously-recorded
good run stage by stage, clearly labeled "REPLAY" — this is the fallback
if live agent calls are slow, rate-limited, or the network drops.

Before the talk, run each of the four cases once successfully so a good
recording exists in `evidence/` for every one of them.
