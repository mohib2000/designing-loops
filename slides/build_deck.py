"""Builds the talk deck from saved evidence: python slides/build_deck.py
Every number and quote on the case slides is read from evidence/<case>/ files."""
import glob
import json
import re
from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parent.parent
EV = ROOT / "evidence"
OUT = ROOT / "slides" / "Stop_Prompting_Start_Designing_Loops.pptx"

BG, PANEL, PANEL2 = "0B1220", "17233A", "22304A"
TXT, MUTED = "F8FAFC", "A5B4CB"
GREEN, RED, AMBER, BLUE, GREY = "34D399", "F87171", "FBBF24", "38BDF8", "64748B"
HEAD, BODY, MONO = "Cambria", "Calibri", "Consolas"


def rgb(h):
    return RGBColor.from_string(h)


prs = Presentation()
prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
BLANK = prs.slide_layouts[6]


def slide(title=None, notes="", kicker=None):
    s = prs.slides.add_slide(BLANK)
    s.background.fill.solid()
    s.background.fill.fore_color.rgb = rgb(BG)
    if kicker:
        tb(s, 0.6, 0.3, 12, 0.4, kicker.upper(), 14, True, BLUE)
    if title:
        tb(s, 0.6, 0.6, 12.1, 0.8, title, 32, True, TXT, font=HEAD)
    if notes:
        s.notes_slide.notes_text_frame.text = notes
    return s


def tb(s, x, y, w, h, text, size=18, bold=False, color=TXT, align=PP_ALIGN.LEFT,
       font=BODY, anchor=MSO_ANCHOR.TOP, italic=False, space=6):
    box = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = Inches(0.05)
    tf.margin_top = tf.margin_bottom = Inches(0.03)
    lines = text if isinstance(text, list) else [text]
    for i, ln in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.space_after = Pt(space)
        r = p.add_run()
        r.text = ln
        r.font.size, r.font.bold, r.font.italic = Pt(size), bold, italic
        r.font.name = font
        r.font.color.rgb = rgb(color)
    return box


def rect(s, x, y, w, h, fill=PANEL, line=None, shape=MSO_SHAPE.ROUNDED_RECTANGLE, lw=1.5):
    r = s.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    r.fill.solid()
    r.fill.fore_color.rgb = rgb(fill)
    if line:
        r.line.color.rgb = rgb(line)
        r.line.width = Pt(lw)
    else:
        r.line.fill.background()
    r.shadow.inherit = False
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        r.adjustments[0] = 0.08
    return r


def card(s, x, y, w, h, heading, body, hcolor=BLUE, size=16, fill=PANEL):
    rect(s, x, y, w, h, fill)
    tb(s, x + 0.2, y + 0.12, w - 0.4, 0.45, heading, 18, True, hcolor)
    tb(s, x + 0.2, y + 0.6, w - 0.4, h - 0.7, body, size, False, TXT)


def code(s, x, y, w, h, text, size=12, maxlines=None, color="E2E8F0", tail=False):
    rect(s, x, y, w, h, "060B16", "26334D", lw=1)
    cpl = int((w - 0.3) / (size * 0.56 / 72))
    cap = int((h - 0.2) / (size * 1.2 / 72))
    lines = [(ln[: cpl - 1] + "\u2026") if len(ln) > cpl else ln for ln in text.splitlines()]
    if maxlines:
        cap = min(cap, maxlines)
    if len(lines) > cap:
        lines = lines[-cap:] if tail else lines[:cap]
    tb(s, x + 0.12, y + 0.08, w - 0.24, h - 0.16, lines, size, False, color, font=MONO, space=0)


def arrow(s, x1, y1, x2, y2, color=GREY, w=2.5):
    c = s.shapes.add_connector(1, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    c.line.color.rgb = rgb(color)
    c.line.width = Pt(w)
    ln = c.line._get_or_add_ln()
    from lxml import etree
    tail = etree.SubElement(ln, "{http://schemas.openxmlformats.org/drawingml/2006/main}tailEnd")
    tail.set("type", "triangle")
    return c


STAGES = ["Report", "Triage", "QA", "Planning", "Coding", "Verify", "Approve", "Deploy"]


def flow(s, y, status, retry=None, needs_human=False, scale=1.0):
    """Same flowchart as the live page. status: {stage: passed|failed|running|waiting}"""
    col = {"passed": GREEN, "failed": RED, "running": AMBER, "waiting": GREY}
    w, gap, h = 1.28, 0.28, 0.62
    x0 = (13.333 - (8 * w + 7 * gap)) / 2
    for i, st in enumerate(STAGES):
        c = col[status.get(st, "waiting")]
        x = x0 + i * (w + gap)
        rect(s, x, y, w, h, PANEL, c, lw=3)
        tb(s, x, y, w, h, st, 17, True, c if status.get(st) else MUTED, PP_ALIGN.CENTER,
           anchor=MSO_ANCHOR.MIDDLE)
        if i < 7:
            nxt = STAGES[i + 1]
            lit = status.get(st) == "passed" and status.get(nxt) in ("passed", "failed", "running")
            arrow(s, x + w + 0.02, y + h / 2, x + w + gap - 0.02, y + h / 2, GREEN if lit else GREY)
    if retry:
        xv = x0 + 5 * (w + gap) + w / 2
        xc = x0 + 4 * (w + gap) + w / 2
        rect(s, xc - 0.3, y + h + 0.22, xv - xc + 0.6, 0.45, BG, AMBER, lw=2)
        tb(s, xc - 0.3, y + h + 0.22, xv - xc + 0.6, 0.45, f"retry (attempt {retry})", 14, True,
           AMBER, PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
    if needs_human:
        xt = x0 + 1 * (w + gap) + w / 2
        rect(s, xt - 0.9, y + h + 0.22, 1.8, 0.42, BG, AMBER if needs_human == "hit" else GREY, lw=2)
        tb(s, xt - 0.9, y + h + 0.22, 1.8, 0.42, "needs human", 14, True,
           AMBER if needs_human == "hit" else MUTED, PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)


# ---------------------------------------------------------------- evidence loading
def jload(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def find_cases():
    found = {}
    for d in sorted(EV.glob("2*")):
        if not (d / "report.json").exists():
            continue
        text = jload(d / "report.json")["text"].lower()
        key = ("coupon" if "coupon" in text else "remove" if "remove an item" in text
               else "urdu" if "urdu" in text else "cluttered" if "cluttered" in text else None)
        if key:
            found.setdefault(key, []).append(d)
    return found


CASES = find_cases()


def stage_file(d, pattern):
    f = sorted(glob.glob(str(d / pattern)))
    return jload(f[0]) if f else None


def timeline(d):
    return jload(d / "timeline.json")


def secs(ms):
    return f"{round(ms / 1000)}s" if ms else "-"


def short_paths(items, n=4):
    out = []
    for it in items[:n]:
        out.append(re.sub(r".*?(app[\\/])", "", str(it)).replace("\\", "/"))
    return ", ".join(out) if out else "none"


def total_cost(d):
    t = 0.0
    for f in glob.glob(str(d / "*.json")):
        try:
            j = jload(f)
            if isinstance(j, dict) and j.get("cost_usd"):
                t += j["cost_usd"]
        except Exception:
            pass
    return t


def case_stats(d):
    tl = timeline(d)
    dur = sum(e.get("duration_ms") or 0 for e in tl if e["status"] in ("passed", "failed"))
    attempts = max([e.get("attempt") or 0 for e in tl if e["stage"] == "coding"] or [0])
    last = tl[-1]
    return tl, dur, attempts, last


# ================================================================= SLIDES
# 1 title
s = slide(notes="Open: hands up who has typed a long prompt, got a wrong answer, and typed it again? That cycle is the problem this talk is about.")
tb(s, 0.8, 1.6, 11.7, 2.4, ["Stop prompting.", "Start designing loops."], 54, True, TXT, font=HEAD)
tb(s, 0.8, 4.5, 11.7, 1.0, "A live demo: one bug report, a team of AI agents, one human approval.", 24, False, MUTED)
tb(s, 0.8, 6.3, 11, 0.5, "Syed Mohib Ali Kazmi  |  Xavor Open House", 18, False, BLUE)

# 2 problem
s = slide("Prompting is a chat. Real work needs a process", kicker="The problem",
          notes="Prompting depends on the person watching. It does not scale, it is not repeatable, and nobody can audit it afterwards.")
card(s, 0.6, 1.8, 5.9, 4.6, "Prompting",
     ["You write the instruction", "You read the answer", "You spot the mistake", "You write another instruction",
      "", "Quality depends on whoever is watching"], RED, 20)
card(s, 6.85, 1.8, 5.9, 4.6, "A designed loop",
     ["Roles with narrow jobs", "Checks that run on every attempt", "Rules enforced by code, not by asking nicely",
      "A human decides at one gate", "", "Every step leaves evidence"], GREEN, 20)

# 3 loop diagram
s = slide("The loop we built", kicker="Design",
          notes="Walk left to right. Agents do the thinking stages. Verify is a plain script, not an AI. The human only appears at Approve.")
flow(s, 2.0, {k: "passed" for k in STAGES[:5]}, retry=2, needs_human="idle")
tb(s, 0.9, 3.7, 11.5, 1.6, ["Triage reads the report. QA writes a test that must fail. Planning proposes the smallest change.",
                            "Coding edits the app. Verify is a plain script that runs every test. A person approves the diff."], 20, False, TXT)
tb(s, 0.9, 5.6, 11.5, 0.9, "Verify fails? The output goes back to Coding. Three attempts, then a human takes over.", 22, True, AMBER)

# 4 roles
s = slide("One job per agent, only the tools it needs", kicker="Roles",
          notes="The tool lists are enforced by the launcher flags, not requested in the prompt. Coding has no shell at all.")
rows = [("Triage", "Reads the report, classifies it", "Read, Glob, Grep", "Nothing"),
        ("QA", "Writes a test that fails today", "Read, Glob, Grep, Write, Bash", "New test files only"),
        ("Planning", "Proposes the smallest change", "Read, Glob, Grep", "Nothing"),
        ("Coding", "Implements the plan", "Read, Glob, Grep, Edit, Write", "App code, never tests"),
        ("Verify", "Runs every test (a script)", "no AI", "Nothing")]
y = 1.8
tb(s, 0.7, y, 2, 0.4, "Stage", 16, True, MUTED); tb(s, 2.7, y, 4.1, 0.4, "Job", 16, True, MUTED)
tb(s, 6.9, y, 3.2, 0.4, "Allowed tools", 16, True, MUTED); tb(s, 10.2, y, 2.6, 0.4, "May change", 16, True, MUTED)
for i, r in enumerate(rows):
    yy = 2.25 + i * 0.85
    rect(s, 0.6, yy, 12.2, 0.72, PANEL if i % 2 == 0 else PANEL2)
    tb(s, 0.7, yy, 2, 0.72, r[0], 20, True, BLUE, anchor=MSO_ANCHOR.MIDDLE)
    tb(s, 2.7, yy, 4.1, 0.72, r[1], 17, anchor=MSO_ANCHOR.MIDDLE)
    tb(s, 6.9, yy, 3.2, 0.72, r[2], 15, False, MUTED, anchor=MSO_ANCHOR.MIDDLE)
    tb(s, 10.2, yy, 2.6, 0.72, r[3], 16, True, GREEN if r[3] == "Nothing" else AMBER, anchor=MSO_ANCHOR.MIDDLE)

# 5 guard rails
s = slide("Rules live in code, not in the prompt", kicker="Guard rails",
          notes="We even tested the guard rail with a fake agent that tried to edit a test: the orchestrator reverted it and recorded it.")
items = [("Hard tool allowlist", "The launcher gives each agent only its listed tools."),
         ("Scope checks every stage", "Test files edited by Coding are reverted and logged."),
         ("Work on a branch", "Nothing reaches main without a human click."),
         ("Reports are untrusted", "Report text is data inside a tag, never instructions."),
         ("Limits everywhere", "Cost cap and timeout per stage, three attempts max."),
         ("Independent check", "Hidden tests no agent can read must also pass.")]
for i, (h, b) in enumerate(items):
    card(s, 0.6 + (i % 3) * 4.1, 1.8 + (i // 3) * 2.6, 3.9, 2.4, h, b, GREEN, 17)

# ---- case 1 coupon, one slide per stage
cd = CASES["coupon"][0]
tl, dur, attempts, last = case_stats(cd)
report = jload(cd / "report.json")["text"]
tri, qa, pl = stage_file(cd, "03_triage.json"), stage_file(cd, "06_qa.json"), stage_file(cd, "08_planning.json")
cod1, cod2 = stage_file(cd, "10_coding_attempt1.json"), stage_file(cd, "14_coding_attempt2.json")
ver1, ver2 = stage_file(cd, "12_verify_attempt1.json"), stage_file(cd, "16_verify_attempt2.json")
acc, appr = stage_file(cd, "18_acceptance_check.json"), stage_file(cd, "19_approve.json")
dur_by = {}
for e in tl:
    if e["status"] in ("passed", "failed") and e.get("duration_ms"):
        dur_by[(e["stage"], e.get("attempt"))] = e["duration_ms"]


def stage_header(s, role, tools, d_ms, extra=""):
    tb(s, 0.6, 1.3, 12.1, 0.8, role, 17, False, MUTED)
    tb(s, 10.2, 0.3, 2.6, 0.4, f"took {secs(d_ms)}" + extra, 16, True, AMBER, PP_ALIGN.RIGHT)
    tb(s, 0.6, 2.0, 12.1, 0.4, f"Allowed tools: {tools}", 14, False, BLUE)


s = slide("Case 1: the coupon bug", kicker="Live case 1 of 4",
          notes="This is the real report text we typed into the page. Note it says nothing about code.")
rect(s, 0.6, 1.8, 12.1, 1.7, PANEL, BLUE, lw=2)
tb(s, 0.9, 1.95, 11.5, 1.4, [f"“{report}”"], 26, False, TXT, font=HEAD, italic=True, anchor=MSO_ANCHOR.MIDDLE)
card(s, 0.6, 3.8, 5.9, 2.6, "What the shopper saw", ["Cart of Rs 450, coupon SAVE10", "Shop showed Rs 440", "Expected Rs 405 (10% off)"], RED, 20)
card(s, 6.85, 3.8, 5.9, 2.6, "Why it slipped through", ["The original tests used a Rs 100 cart", "Flat Rs 10 and 10% give the same answer there", "All tests were green"], AMBER, 20)

flowfull = {}
s = slide("Stage 1: Triage reads the report", kicker="Case 1 | Triage",
          notes="Triage can only read. It has to decide: bug, feature, or needs a human. Here it correctly called a bug and pointed at the cart code.")
stage_header(s, "Role: reads the report and the code, then classifies it. It cannot change anything.", tri["allowed_tools"], dur_by.get(("triage", None)))
flow(s, 2.5, {"Report": "passed", "Triage": "passed"}, needs_human="idle")
st = tri["structured"]
card(s, 0.6, 3.9, 5.9, 2.9, "Its answer", [f"Type: {st['type']}", f"Area: {st['likely_area']}",
                                          f"Files it read: {short_paths(tri['files_read'])}"], GREEN, 17)
crit = st.get("acceptance_criteria", [])
card(s, 6.85, 3.9, 5.9, 2.9, f"Acceptance criteria it wrote ({len(crit)})", [c[:110] for c in crit[:4]], BLUE, 14)

s = slide("Stage 2: QA writes a test that must fail", kicker="Case 1 | QA",
          notes="If the new test passed immediately, the pipeline stops: the test would prove nothing. Here it failed for the right reason.")
stage_header(s, "Role: turns the criteria into a test and proves it fails before any fix exists.", qa["allowed_tools"], dur_by.get(("qa", None)))
flow(s, 2.5, {"Report": "passed", "Triage": "passed", "QA": "passed"})
tf = ", ".join(Path(p).name for p in qa["new_test_files"])
card(s, 0.6, 3.9, 4.6, 2.9, "What it did", [f"New test file: {tf}", f"Commands run: {len(qa['commands_run'])}", "Existing tests untouched"], GREEN, 17)
pre = qa["pre_fix_test_output"].strip().splitlines()
code(s, 5.4, 3.9, 7.3, 2.9, "\n".join(pre), 12, tail=True)
tb(s, 5.4, 3.5, 7, 0.4, "Test output before the fix (real, unedited tail)", 14, True, RED)

s = slide("Stage 3: Planning proposes a minimal change", kicker="Case 1 | Planning",
          notes="Planning is read-only. Its output is a plan in words; a different agent does the editing.")
stage_header(s, "Role: reads the failing test and the code, then writes a minimal plan. Read-only.", pl["allowed_tools"], dur_by.get(("planning", None)))
flow(s, 2.5, {"Report": "passed", "Triage": "passed", "QA": "passed", "Planning": "passed"})
rect(s, 0.6, 3.7, 12.1, 3.2, PANEL)
tb(s, 0.8, 3.8, 11.7, 3.0, pl["final_text"].strip()[:900], 15, False, TXT)


def diff_of(coding):
    return None


s = slide("Stage 4: Coding, first attempt", kicker="Case 1 | Coding (attempt 1)",
          notes="Be upfront: the first attempt was wrong. That is exactly why Verify exists.")
stage_header(s, "Role: edits the app code to follow the plan. No shell, no access to tests.", cod1["allowed_tools"], dur_by.get(("coding", 1)))
flow(s, 2.5, {**{k: "passed" for k in STAGES[:4]}, "Coding": "passed"})
card(s, 0.6, 3.9, 5.9, 2.9, "What it said", [cod1["final_text"].strip()[:330]], AMBER, 15)
card(s, 6.85, 3.9, 5.9, 2.9, "What it did", [f"Files edited: {short_paths(cod1['files_written'])}",
                                            f"Test edits reverted by guard: {len(cod1['test_violations_reverted'])}",
                                            f"Cost: ${cod1['cost_usd']:.3f}, turns: {cod1['num_turns']}"], BLUE, 17)

s = slide("Stage 5: Verify catches it", kicker="Case 1 | Verify (attempt 1)",
          notes="Verify is not an AI. It is a script that runs every test. This is the moment the loop earns its keep.")
stage_header(s, "Role: a plain script runs all tests, old and new. No judgment, no opinions.", "none (not an agent)", dur_by.get(("verify", 1)))
flow(s, 2.5, {**{k: "passed" for k in STAGES[:5]}, "Verify": "failed"}, retry=2)
vt = ver1["output"].strip().splitlines()
code(s, 0.6, 3.9, 12.1, 2.9, "\n".join(vt), 12, tail=True)
tb(s, 0.6, 3.5, 12, 0.4, "Real test output (tail). The fix broke an existing test, so Coding is sent back with this.", 14, True, RED)

s = slide("Stage 4 again: Coding, second attempt", kicker="Case 1 | Coding (attempt 2)",
          notes="Coding received the failure output and corrected itself. This retry is recorded, never hidden.")
stage_header(s, "Role: same agent, now given the failing output from Verify.", cod2["allowed_tools"], dur_by.get(("coding", 2)))
flow(s, 2.5, {**{k: "passed" for k in STAGES[:5]}, "Verify": "failed"}, retry=2)
card(s, 0.6, 3.9, 12.1, 2.9, "What it said", [cod2["final_text"].strip()[:700]], GREEN, 15)

s = slide("Stage 5 again: Verify passes", kicker="Case 1 | Verify (attempt 2)")
stage_header(s, "Role: the same script, same tests.", "none (not an agent)", dur_by.get(("verify", 2)))
flow(s, 2.5, {**{k: "passed" for k in STAGES[:6]}})
vt2 = ver2["output"].strip().splitlines()
code(s, 0.6, 3.7, 12.1, 3.1, "\n".join(vt2), 12, tail=True)

s = slide("A second opinion the agents never saw", kicker="Case 1 | Independent check",
          notes="These tests live outside the app folder and are never given to any agent. They use numbers the visible tests did not, so a fix fitted to the visible tests would fail here.")
rect(s, 0.6, 1.5, 12.1, 1.6, PANEL)
tb(s, 0.8, 1.6, 11.7, 1.4, ["Hidden tests sit outside the app folder. No agent can read them.",
                            "They use a Rs 450 cart (Rs 150 + Rs 300). The wrong formula gives Rs 440, the right one Rs 405."], 20)
code(s, 0.6, 3.4, 12.1, 3.4, "\n".join(acc["output"].strip().splitlines()[:14]), 12, color=GREEN)

s = slide("A human approves the diff, then it ships", kicker="Case 1 | Approve and deploy",
          notes="This is the only place a person is required. Nothing merges to main without this click.")
flow(s, 1.7, {k: "passed" for k in STAGES})
code(s, 0.6, 3.1, 12.1, 3.0, "\n".join(appr["diff"].strip().splitlines()[:16]), 14)
tb(s, 0.6, 6.3, 12.1, 0.8, f"Total: {secs(dur)} of stage time, {attempts} coding attempts, ${total_cost(cd):.2f} in model cost.", 22, True, AMBER)

# ---- other cases: summary slides
def summary_slide(key, title, takeaway, notes=""):
    ds = CASES.get(key)
    s = slide(title, kicker=f"Case summary", notes=notes)
    if not ds:
        tb(s, 0.6, 2, 12, 1, "Not run yet.", 24, False, MUTED)
        return
    d = ds[-1]
    tl, dur, attempts, last = case_stats(d)
    report = jload(d / "report.json")["text"]
    status = {}
    for e in tl:
        if e["stage"] in STAGES and e["status"] in ("passed", "failed", "running"):
            status[e["stage"]] = e["status"]
    outcome = last["summary"]
    flow(s, 1.6, status, needs_human="hit" if last["status"] in ("needs_human", "waiting_human") and last["stage"] in ("done", "needs_human") and "Triage" in status and "QA" not in status else "idle")
    rect(s, 0.6, 3.3, 12.1, 1.3, PANEL)
    tb(s, 0.8, 3.35, 11.7, 1.2, f"“{report[:330]}”", 17, False, TXT, font=HEAD, italic=True, anchor=MSO_ANCHOR.MIDDLE)
    card(s, 0.6, 4.8, 4.0, 2.2, "Outcome", [outcome[:140]], GREEN if last["status"] in ("fixed", "passed") else AMBER, 15)
    card(s, 4.75, 4.8, 3.9, 2.2, "Numbers", [f"{secs(dur)} stage time", f"{attempts} coding attempt(s)", f"${total_cost(d):.2f} model cost"], BLUE, 16)
    card(s, 8.8, 4.8, 3.9, 2.2, "Takeaway", [takeaway], AMBER, 15)


summary_slide("remove", "Case 2: the wrong item disappears", "Bug lives in the browser code, not the server. Only the hidden test clicks twice and reloads.")
summary_slide("urdu", "Case 3: add an Urdu language toggle", "Features take longer than bugs. Product names stayed English and the Urdu wording needs a native speaker.")
summary_slide("cluttered", "Case 4: “the page looks cluttered”", "The right answer was to stop. Nothing was changed, no branch was created.")

# ---- honest slides
s = slide("What went wrong while building this", kicker="Honesty slide",
          notes="Say these out loud. They are the most useful part of the talk for anyone who wants to try this.")
w = [("Same task, different result", "We ran the coupon case twice. Run one needed a retry (a decimal where tests wanted whole rupees). Run two passed first time."),
     ("My own shortcut broke the rule", "I ran a careless git command that put a fix on main without approval. The guard rails only protect what goes through them."),
     ("Hidden tests can be wrong too", "My coupon check matched exact page markup, so it rejected a correct Urdu change. I rewrote it to read only the total's value."),
     ("Plumbing ate most of the time", "Windows path, quoting and environment bugs, not the AI. A fake-agent mode now tests the plumbing in a minute.")]
for i, (h, b) in enumerate(w):
    card(s, 0.6 + (i % 2) * 6.15, 1.8 + (i // 2) * 2.6, 5.95, 2.4, h, b, RED if i < 2 else AMBER, 16)

s = slide("Limits you should know about", kicker="Honest limits",
          notes="Tie each limit to what we saw: test quality is why the coupon bug existed in the first place.")
L = [("Test quality", "A loop is only as good as its tests. Weak tests let the original bug in."),
     ("Translation", "Urdu text was machine written. A native speaker must review it."),
     ("Security", "Reports and screenshots are untrusted input. Treat them like user input to a web form."),
     ("Cost", "Cheap per case here, but retries and big codebases scale it. Caps are essential."),
     ("Accountability", "The human who clicks Approve owns the change. Make the diff easy to read.")]
for i, (h, b) in enumerate(L):
    card(s, 0.6 + (i % 3) * 4.1, 1.8 + (i // 3) * 2.6, 3.9, 2.4, h, b, AMBER, 16)

s = slide("Proposal: a one-month pilot", kicker="Next step",
          notes="Keep the ask small: one team, one repo, humans stay in charge.")
P = [("Week 1", "Pick one internal tool with a good test suite. Set budgets and tool limits."),
     ("Weeks 2-3", "Run real small bug reports through the loop. Every change still needs a human approval."),
     ("Week 4", "Measure: time saved, retries, wrong fixes caught, cost per case. Decide go or no-go.")]
for i, (h, b) in enumerate(P):
    card(s, 0.6 + i * 4.1, 1.9, 3.9, 3.0, h, b, GREEN, 17)
tb(s, 0.6, 5.3, 12, 1.2, "Success means: fewer repeat prompts, every change traceable, nobody surprised by what shipped.", 22, True, TXT)

s = slide(notes="Questions. Repo and slides are public.")
tb(s, 0.8, 2.4, 11.7, 1.4, "Questions?", 60, True, TXT, font=HEAD)
tb(s, 0.8, 4.4, 11.7, 1.2, ["Everything shown today is saved evidence you can replay.", "github.com/mohib2000/designing-loops"], 24, False, BLUE)

prs.save(OUT)
print("saved", OUT, "slides:", len(prs.slides))
