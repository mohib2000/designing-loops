"""Builds the talk deck (and a backup deck with the coupon walkthrough) from saved evidence.
Run: python slides/build_deck.py
Case numbers, timings, quotes and screenshots all come from evidence/<case>/ files."""
import glob
import json
import re
from pathlib import Path

from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

ROOT = Path(__file__).resolve().parent.parent
EV = ROOT / "evidence"
OUT = ROOT / "slides"
CROPS = OUT / "_crops"
CROPS.mkdir(exist_ok=True)

# ------------------------------------------------------------------ palette (bright, light)
BG, WHITE, NAVY, SLATE, MUTED = "F4F7FF", "FFFFFF", "14213D", "475569", "64748B"
BORDER = "DCE3F2"
INDIGO, VIOLET, PINK, CORAL = "4F46E5", "7C3AED", "EC4899", "FF5A5F"
TEAL, GREEN, AMBER, SKY = "0EA5A4", "16A34A", "F59E0B", "0EA5E9"
RED = "DC2626"
TINT = {INDIGO: "E0E7FF", VIOLET: "EDE9FE", PINK: "FCE7F3", CORAL: "FFE4E6", TEAL: "CCFBF1",
        GREEN: "DCFCE7", AMBER: "FEF3C7", SKY: "E0F2FE", RED: "FEE2E2"}
FONT, MONO = "Calibri", "Consolas"
STAGE_COLOR = {"Report": SKY, "Triage": VIOLET, "QA": TEAL, "Planning": AMBER,
               "Coding": CORAL, "Verify": GREEN, "Approve": PINK, "Deploy": INDIGO}
STAGES = list(STAGE_COLOR)

prs = None


def rgb(h):
    return RGBColor.from_string(h)


def new_deck():
    global prs
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)


def gradient_bg(s, c1=INDIGO, c2=PINK, angle=35):
    f = s.background.fill
    f.gradient()
    f.gradient_angle = angle
    f.gradient_stops[0].color.rgb = rgb(c1)
    f.gradient_stops[1].color.rgb = rgb(c2)


def tb(s, x, y, w, h, text, size=18, bold=False, color=NAVY, align=PP_ALIGN.LEFT, font=FONT,
       anchor=MSO_ANCHOR.TOP, italic=False, space=6):
    box = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = Inches(0.05)
    tf.margin_top = tf.margin_bottom = Inches(0.03)
    for i, ln in enumerate(text if isinstance(text, list) else [text]):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.space_after = Pt(space)
        r = p.add_run()
        r.text = ln
        r.font.size, r.font.bold, r.font.italic = Pt(size), bold, italic
        r.font.name = font
        r.font.color.rgb = rgb(color)
    return box


def shape(s, x, y, w, h, fill=WHITE, line=BORDER, kind=MSO_SHAPE.ROUNDED_RECTANGLE, lw=1.25, radius=0.1):
    r = s.shapes.add_shape(kind, Inches(x), Inches(y), Inches(w), Inches(h))
    r.fill.solid()
    r.fill.fore_color.rgb = rgb(fill)
    if line:
        r.line.color.rgb = rgb(line)
        r.line.width = Pt(lw)
    else:
        r.line.fill.background()
    r.shadow.inherit = False
    if kind == MSO_SHAPE.ROUNDED_RECTANGLE:
        r.adjustments[0] = radius
    return r


def slide(title=None, kicker=None, notes="", kcolor=INDIGO, dark=False):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    if dark:
        gradient_bg(s)
    else:
        s.background.fill.solid()
        s.background.fill.fore_color.rgb = rgb(BG)
    if kicker:
        w = 0.3 + len(kicker) * 0.105
        shape(s, 0.6, 0.42, w, 0.36, TINT[kcolor], None, radius=0.5)
        tb(s, 0.6, 0.42, w, 0.36, kicker.upper(), 12, True, kcolor, PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
    if title:
        tb(s, 0.6, 0.9, 12.1, 0.8, title, 34, True, WHITE if dark else NAVY)
    if notes:
        s.notes_slide.notes_text_frame.text = notes
    return s


def badge(s, x, y, text, color, d=0.55, size=20):
    shape(s, x, y, d, d, color, None, MSO_SHAPE.OVAL)
    tb(s, x, y, d, d, text, size, True, WHITE, PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, space=0)


def card(s, x, y, w, h, heading, body, color=INDIGO, size=16, num=None, hsize=19):
    shape(s, x, y, w, h, WHITE, BORDER)
    off = 0.0
    if num is not None:
        badge(s, x + 0.2, y + 0.2, str(num), color, 0.5, 18)
        off = 0.65
    tb(s, x + 0.2 + off, y + 0.18, w - 0.4 - off, 0.6, heading, hsize, True, color,
       anchor=MSO_ANCHOR.MIDDLE if num else MSO_ANCHOR.TOP)
    if body:
        tb(s, x + 0.2, y + 0.85 if num else y + 0.72, w - 0.4, h - (0.95 if num else 0.8), body, size, False, SLATE)


def code(s, x, y, w, h, text, size=12, color="E2E8F0", tail=False):
    shape(s, x, y, w, h, "0F172A", None, radius=0.04)
    cpl = int((w - 0.3) / (size * 0.56 / 72))
    cap = int((h - 0.2) / (size * 1.2 / 72))
    lines = [(ln[: cpl - 1] + "…") if len(ln) > cpl else ln for ln in text.splitlines()]
    if len(lines) > cap:
        lines = lines[-cap:] if tail else lines[:cap]
    tb(s, x + 0.12, y + 0.08, w - 0.24, h - 0.16, lines, size, False, color, font=MONO, space=0)


def arrow(s, x1, y1, x2, y2, color=SLATE, w=2.5):
    from lxml import etree
    c = s.shapes.add_connector(1, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    c.line.color.rgb = rgb(color)
    c.line.width = Pt(w)
    tail = etree.SubElement(c.line._get_or_add_ln(), "{http://schemas.openxmlformats.org/drawingml/2006/main}tailEnd")
    tail.set("type", "triangle")


def flow(s, y, status=None, retry=None, needs_human=None, w=1.3, gap=0.27, h=0.66, colorful=False):
    """colorful=True: each stage in its own colour (design view).
    status dict: passed green / failed red / running amber / missing grey (case view)."""
    x0 = (13.333 - (8 * w + 7 * gap)) / 2
    palette = {"passed": GREEN, "failed": RED, "running": AMBER}
    for i, st in enumerate(STAGES):
        x = x0 + i * (w + gap)
        if colorful:
            fill, fg = STAGE_COLOR[st], WHITE
        else:
            sv = (status or {}).get(st)
            fill, fg = (palette[sv], WHITE) if sv else ("E2E8F4", MUTED)
        shape(s, x, y, w, h, fill, None, radius=0.25)
        tb(s, x, y, w, h, st, 17, True, fg, PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, space=0)
        if i < 7:
            arrow(s, x + w + 0.03, y + h / 2, x + w + gap - 0.03, y + h / 2, "94A3B8", 2.25)
    if retry:
        xc, xv = x0 + 4 * (w + gap) + w / 2, x0 + 5 * (w + gap) + w / 2
        shape(s, xc - 0.7, y + h + 0.2, xv - xc + 1.4, 0.45, TINT[AMBER], AMBER, radius=0.5, lw=1.5)
        tb(s, xc - 0.7, y + h + 0.2, xv - xc + 1.4, 0.45, retry, 14, True, "92400E", PP_ALIGN.CENTER,
           anchor=MSO_ANCHOR.MIDDLE, space=0)
    if needs_human:
        xt = x0 + 1 * (w + gap) + w / 2
        hit = needs_human == "hit"
        shape(s, xt - 0.9, y + h + 0.2, 1.8, 0.42, TINT[AMBER] if hit else "E2E8F4", AMBER if hit else None,
              radius=0.5, lw=1.5)
        tb(s, xt - 0.9, y + h + 0.2, 1.8, 0.42, "stopped: unclear" if hit else "stops if unclear", 14, True, "92400E" if hit else MUTED,
           PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, space=0)
    if colorful:
        xa = x0 + 6 * (w + gap) + w / 2
        shape(s, xa - 0.85, y + h + 0.2, 1.7, 0.42, TINT[PINK], PINK, radius=0.5, lw=1.5)
        tb(s, xa - 0.85, y + h + 0.2, 1.7, 0.42, "a human decides", 14, True, "9D174D", PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, space=0)


def pill(s, x, y, text, color, w=None):
    w = w or (0.35 + len(text) * 0.11)
    shape(s, x, y, w, 0.36, color, None, radius=0.5)
    tb(s, x, y, w, 0.36, text, 13, True, WHITE, PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, space=0)


def picture(s, path, x, y, w=None, h=None):
    kw = {}
    if w:
        kw["width"] = Inches(w)
    if h:
        kw["height"] = Inches(h)
    p = s.shapes.add_picture(str(path), Inches(x), Inches(y), **kw)
    p.line.color.rgb = rgb(BORDER)
    p.line.width = Pt(1.5)
    return p


def crop(src, box, name):
    dst = CROPS / name
    Image.open(src).crop(box).save(dst)
    return dst


# ------------------------------------------------------------------ evidence
def jload(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def find_cases():
    found = {}
    for d in sorted(EV.glob("2*")):
        if not (d / "report.json").exists():
            continue
        t = jload(d / "report.json")["text"].lower()
        # order matters: the Urdu report also mentions the coupon box and Remove
        key = ("urdu" if "urdu" in t else "cluttered" if "cluttered" in t
               else "remove" if "remove an item" in t else "coupon" if "coupon" in t else None)
        if key:
            found.setdefault(key, []).append(d)
    return found


CASES = find_cases()


def sf(d, pattern):
    f = sorted(glob.glob(str(d / pattern)))
    return jload(f[0]) if f else None


def stats(d):
    tl = jload(d / "timeline.json")
    ms = sum(e.get("duration_ms") or 0 for e in tl if e["status"] in ("passed", "failed"))
    attempts = max([e.get("attempt") or 0 for e in tl if e["stage"] == "coding"] or [0])
    status = {}
    for e in tl:
        if e["stage"] in STAGES and e["status"] in ("passed", "failed", "running"):
            status[e["stage"]] = e["status"]
    return tl, ms, attempts, status


def mins(ms):
    s = round(ms / 1000)
    return f"{s // 60} min {s % 60:02d} s" if s >= 60 else f"{s} s"


def short_paths(items, n=4):
    out = [re.sub(r".*?(app[\\/])", "", str(i)).replace("\\", "/") for i in items[:n]]
    return ", ".join(out) if out else "none"


def with_screens(key):
    return [d for d in CASES[key] if (d / "screens").exists()][-1]


CART_BOX = (775, 120, 1165, 620)

# =================================================================== MAIN DECK


def build_main():
    new_deck()

    s = slide(dark=True, notes="Open with a show of hands: who has typed a long prompt, got a wrong answer, and typed it again? That cycle is today's problem.")
    tb(s, 0.8, 1.9, 11.7, 2.4, ["Stop prompting.", "Start designing loops."], 58, True, WHITE, space=0)
    tb(s, 0.8, 4.5, 11.7, 0.9, "How we built a team of AI agents that fixes a bug, and how you can build your own", 24, False, "FDF2F8")
    tb(s, 0.8, 6.2, 11.7, 0.5, "Mohib Kazmi and Team: Artificial Intelligence", 22, True, WHITE)
    tb(s, 0.8, 6.75, 11.7, 0.4, "Xavor Open House", 16, False, "FDF2F8")

    s = slide("Prompting is a chat. Real work needs a process", "The problem", kcolor=CORAL,
              notes="Prompting depends on the person watching. It does not scale, is not repeatable, and nobody can audit it afterwards.")
    card(s, 0.6, 1.9, 5.95, 4.7, "Prompting", ["You write the instruction", "You read the answer", "You spot the mistake",
                                             "You write another instruction", "", "Quality depends on who is watching"], CORAL, 20, hsize=24)
    card(s, 6.8, 1.9, 5.95, 4.7, "A designed loop", ["Roles with narrow jobs", "Checks that run every time",
                                                    "Rules enforced by code, not manners", "A human decides at chosen points",
                                                    "", "Every step leaves evidence"], GREEN, 20, hsize=24)

    s = slide("The loop we built", "Design", kcolor=VIOLET,
              notes="Walk left to right. The coloured stages are the agents. Verify is a plain script, not an AI. The human decides at Approve. Why QA comes before Planning: the failing test is the proof the bug is real and the definition of fixed. Planning plans against it, Coding must make it pass, and if QA's test passes straight away the loop stops, because it does not reproduce the bug. Triage can also stop early: if a request is unclear or untestable, the loop halts and hands it to a person instead of guessing (that is Case 4).")
    flow(s, 2.2, colorful=True, retry="retry (Verify → Coding)", needs_human="idle")
    for i, (h, b, c) in enumerate([("Understand and prove", "Triage reads the report. QA turns it into a test that must fail, so the bug is proven before anyone fixes it.", VIOLET),
                                   ("Plan and build", "Planning reads that failing test and proposes the smallest change. Coding makes the edit.", CORAL),
                                   ("Check and decide", "Verify runs every test. A person approves the diff.", GREEN)]):
        card(s, 0.6 + i * 4.1, 4.2, 3.95, 2.3, h, b, c, 17)

    s = slide("You already run this loop, by hand", "The analogy", kcolor=VIOLET,
              notes="Every developer using Claude Code does this loop manually: describe, ask, read, run the tests, paste the failure back, review, commit. Designing a loop means writing that routine down once, so it runs the same way every time, with guard rails, and without you sitting there.")
    tb(s, 0.6, 1.7, 5.4, 0.4, "YOU + CLAUDE CODE, BY HAND", 14, True, CORAL)
    tb(s, 7.3, 1.7, 5.4, 0.4, "A DESIGNED LOOP", 14, True, GREEN)
    pairs = [("You describe the problem", "Triage reads the report", VIOLET),
             ("You decide how you will know it is fixed", "QA writes a test that must fail", TEAL),
             ("You ask for an approach first", "Planning proposes a minimal change", AMBER),
             ("Claude edits the code", "Coding edits the code", CORAL),
             ("You run the tests, paste failures back", "Verify runs them and retries for you", GREEN),
             ("You read the diff, then commit", "A human approves, the loop deploys", PINK)]
    for i, (l, r, c) in enumerate(pairs):
        y = 2.15 + i * 0.78
        shape(s, 0.6, y, 5.5, 0.66, WHITE, BORDER)
        tb(s, 0.8, y, 5.2, 0.66, l, 16, False, SLATE, anchor=MSO_ANCHOR.MIDDLE, space=0)
        arrow(s, 6.2, y + 0.33, 7.2, y + 0.33, "94A3B8", 2.5)
        shape(s, 7.3, y, 5.45, 0.66, c, None)
        tb(s, 7.5, y, 5.1, 0.66, r, 16, True, WHITE, anchor=MSO_ANCHOR.MIDDLE, space=0)

    s = slide("Live demo: the coupon bug", "Watch this", kcolor=PINK,
              notes="Switch to the 3D page, open Controls (C), paste the report and send it. Talk over the stages while it runs (two to five minutes). If the live run stalls, use Replay in Controls, or the Classic view link for the full evidence.")
    shape(s, 0.6, 1.9, 6.4, 1.7, TINT[PINK], None)
    tb(s, 0.85, 1.95, 5.95, 1.6, "“The 10% off coupon only takes Rs 10 off a big cart, it should take off 10% of the subtotal.”",
       21, False, NAVY, italic=True, anchor=MSO_ANCHOR.MIDDLE)
    card(s, 0.6, 3.85, 6.4, 2.8, "What to watch", ["The gorilla walks from stage to stage as the agents work", "Each signpost gem turns green when its stage passes",
                                                  "If Verify fails, it walks back to Coding to retry", "Nothing ships until a person clicks Approve"], PINK, 17)
    cd = with_screens("coupon")
    img = crop(cd / "screens/before.png", CART_BOX, "coupon_before.png")
    pill(s, 7.5, 1.85, "BEFORE: what the shopper sees", CORAL)
    picture(s, img, 7.5, 2.35, h=4.3)
    tb(s, 7.5, 6.65, 5.3, 0.7, "Rs 450 cart with SAVE10 shows Rs 440. It should be Rs 405.", 14, False, SLATE)

    s = slide("How it is built: four moving parts", "Build it yourself", kcolor=TEAL,
              notes="This is the whole system. No framework: a Flask page, a Python orchestrator, the Claude Code command line run headless, and a folder of evidence.")
    parts = [("1", "Report page", "Plain English plus an optional screenshot. Shows every stage live.", SKY),
             ("2", "Orchestrator", "A few hundred lines of Python. Runs the stages in order, enforces the rules.", VIOLET),
             ("3", "Claude Code, headless", "One command per stage. Each agent is a separate run.", CORAL),
             ("4", "Evidence folder", "Every prompt, output, test run and diff saved as it happens.", TEAL)]
    for i, (n, h, b, c) in enumerate(parts):
        x = 0.6 + i * 3.1
        card(s, x, 2.1, 2.8, 3.0, h, b, c, 16, num=n, hsize=16)
        if i < 3:
            arrow(s, x + 2.83, 3.6, x + 3.07, 3.6, SLATE, 3)
    shape(s, 0.6, 5.4, 12.2, 1.2, TINT[INDIGO], None)
    tb(s, 0.85, 5.4, 11.7, 1.2, ["Plus the app itself (Flask), its tests, and a hidden test folder that no agent can read.",
                                 "Python, plain HTML and JavaScript, git branches. Nothing exotic."], 17, False, NAVY, anchor=MSO_ANCHOR.MIDDLE)

    tri_md = (ROOT / "orchestrator/.claude/agents/triage.md").read_text(encoding="utf-8").splitlines()
    s = slide("An agent is just a text file", "Build it yourself", kcolor=TEAL,
              notes="This is the real triage definition from the repo. The top block is configuration the orchestrator reads. The rest is the instruction the model sees.")
    code(s, 0.6, 1.9, 7.2, 4.9, "\n".join(tri_md[:26]), 13)
    card(s, 8.1, 1.9, 4.65, 1.5, "Top block = settings", "Which tools, which model, how much it may spend, how long it may run.", INDIGO, 14, hsize=17)
    card(s, 8.1, 3.55, 4.65, 1.5, "Below = the job", "Role in plain words, what is untrusted, what to return.", TEAL, 14, hsize=17)
    card(s, 8.1, 5.2, 4.65, 1.6, "Want a new role?", "Copy a file, change the tools and the instructions. That is all.", CORAL, 15, hsize=18)

    s = slide("We wrote prompts and rules, not an AI", "Build it yourself", kcolor=TEAL,
              notes="This is the key message. The intelligence is Claude Code, unchanged. We did not train anything or write AI code. We wrote four short job descriptions, decided which tools each role gets, and wrote plain Python to run the steps in order and enforce the rules. It is the same thing developers already do with Claude Code, written down once.")
    for i, (big, label, sub, c) in enumerate([
            ("4", "short text files", "One per agent, 31 to 47 lines each: a job description plus settings.", VIOLET),
            ("0", "lines of AI code", "Claude Code is the engine, used as it comes. We did not change or train it.", GREEN),
            ("~930", "lines of Python glue", "Runs the stages in order, checks the rules, saves the evidence.", INDIGO)]):
        x = 0.6 + i * 4.1
        shape(s, x, 1.9, 3.95, 2.5, WHITE, BORDER)
        tb(s, x, 2.0, 3.95, 1.1, big, 60, True, c, PP_ALIGN.CENTER, space=0)
        tb(s, x + 0.2, 3.05, 3.55, 0.45, label, 19, True, NAVY, PP_ALIGN.CENTER, space=0)
        tb(s, x + 0.25, 3.5, 3.45, 0.9, sub, 14, False, SLATE, PP_ALIGN.CENTER)
    tb(s, 0.6, 4.65, 12, 0.4, "What we actually defined", 18, True, NAVY)
    for i, (h, b, c) in enumerate([("A job description", "The prompt: who you are, what to return, what is untrusted.", CORAL),
                                   ("Permissions", "Which tools each role may use. A reviewer cannot edit.", AMBER),
                                   ("Rules and checks", "Order of stages, retry limit, tests, human approval.", GREEN)]):
        card(s, 0.6 + i * 4.1, 5.1, 3.95, 1.9, h, b, c, 15, hsize=17)

    s = slide("One stage, step by step", "Build it yourself", kcolor=TEAL,
              notes="This is the technical heart. The same six steps run for Triage, QA, Planning and Coding. Only the prompt file and the tool list change. If the check fails, the output goes back in and it tries again, up to three times, then a human takes over.")
    steps6 = [("1", "Fill the template", "Report and criteria go in as data", SKY),
              ("2", "Launch Claude Code", "claude -p with tools, budget, folder", VIOLET),
              ("3", "Read the events", "Files read, commands run, answer", TEAL),
              ("4", "Check the rules", "Out-of-scope edits are reverted", AMBER),
              ("5", "Run the check", "Tests, then hidden tests", GREEN),
              ("6", "Save the evidence", "Update the page, move on", PINK)]
    for i, (n, h, b, c) in enumerate(steps6):
        x = 0.6 + i * 2.07
        shape(s, x, 2.2, 1.85, 2.6, WHITE, BORDER)
        badge(s, x + 0.65, 2.35, n, c, 0.55, 20)
        tb(s, x + 0.08, 3.05, 1.7, 0.7, h, 16, True, c, PP_ALIGN.CENTER, space=0)
        tb(s, x + 0.1, 3.75, 1.65, 1.0, b, 13, False, SLATE, PP_ALIGN.CENTER)
        if i < 5:
            arrow(s, x + 1.87, 3.5, x + 2.05, 3.5, "94A3B8", 2.5)
    shape(s, 6.9, 5.05, 5.3, 0.5, TINT[AMBER], AMBER, radius=0.5, lw=1.5)
    tb(s, 6.9, 5.05, 5.3, 0.5, "Check failed? Send the output back to step 1 (max 3)", 14, True, "92400E", PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, space=0)
    arrow(s, 9.55, 4.82, 9.55, 5.03, "F59E0B", 2.5)
    tb(s, 0.6, 5.85, 12.1, 1.0, "The same six steps run for Triage, QA, Planning and Coding. Only the prompt file and the tool list change.", 20, True, NAVY)

    s = slide("How the orchestrator runs one agent", "Build it yourself", kcolor=TEAL,
              notes="Everything important is a flag. The tools list is the real enforcement: an agent without Bash cannot run a command no matter what the prompt says.")
    cmd = ('claude -p  --output-format stream-json\n'
           '  --tools "Read,Glob,Grep"        # hard allowlist\n'
           '  --model sonnet\n'
           '  --max-budget-usd 0.40           # spend cap\n'
           '  --json-schema "{...}"           # forces a structured answer\n'
           '  --add-dir app/                  # only this folder\n'
           '  --strict-mcp-config  --no-session-persistence\n'
           '  < prompt on stdin               # report goes in as data')
    code(s, 0.6, 1.9, 7.4, 4.2, cmd, 14)
    for i, (h, b, c) in enumerate([("Tools", "The model cannot use a tool that is not listed.", INDIGO),
                                   ("Budget and timeout", "Each stage has a cap, and a stuck one is killed.", AMBER),
                                   ("Schema", "Triage must answer in a fixed JSON shape, so code can read it.", TEAL)]):
        card(s, 8.3, 1.9 + i * 1.5, 4.45, 1.4, h, b, c, 14, hsize=16)
    tb(s, 0.6, 6.3, 12, 0.7, "Then the orchestrator reads the event stream: which files it read, which commands it ran, what it answered.", 17, False, SLATE)

    s = slide("Rules live in code, not in the prompt", "Guard rails", kcolor=GREEN,
              notes="We tested the guard rail with a fake agent that tried to edit a test: the orchestrator reverted it and recorded it.")
    items = [("Hard tool allowlist", "Each agent gets only the tools for its job."),
             ("Scope checks", "After each stage, edits outside its allowed files are reverted and logged."),
             ("Work on a branch", "Nothing reaches main without a human click."),
             ("Reports are untrusted", "Report text is data in a tag, never instructions."),
             ("Limits everywhere", "Spend cap and timeout per stage. Three attempts, then a human."),
             ("A hidden second opinion", "Tests no agent can read must also pass.")]
    cols = [INDIGO, VIOLET, TEAL, CORAL, AMBER, GREEN]
    for i, (h, b) in enumerate(items):
        card(s, 0.6 + (i % 3) * 4.1, 1.9 + (i // 3) * 2.55, 3.95, 2.35, h, b, cols[i], 16, num=i + 1, hsize=17)

    s = slide("What designing the loop buys you", "Why bother", kcolor=GREEN,
              notes="Be honest: we did not measure time saved. These are properties of the design, not benchmark results. And the loop does not replace judgment: case 4 shows where it stops.")
    for i, (h, b, c) in enumerate([("Repeatable", "Same steps, same checks, every time, whoever is watching.", INDIGO),
                                   ("Safe by construction", "Rules are enforced by code, so a bad prompt cannot skip them.", GREEN),
                                   ("Auditable", "Every prompt, output and decision is saved and can be replayed.", TEAL),
                                   ("Runs on its own until needed", "Starts from a report. You step in only where you chose to.", VIOLET)]):
        card(s, 0.6 + (i % 2) * 6.15, 1.9 + (i // 2) * 2.1, 5.95, 1.9, h, b, c, 16, hsize=19)
    shape(s, 0.6, 6.15, 12.15, 0.95, TINT[AMBER], None)
    tb(s, 0.85, 6.15, 11.7, 0.95, "It does not replace judgment. Deciding what \u201cdone\u201d means, and taste, still need a person (case 4).", 18, True, "92400E", anchor=MSO_ANCHOR.MIDDLE)

    s = slide("This is a real movement, not our invention", "Where the idea comes from", kcolor=INDIGO,
              notes="Sources are on the slide. The term 'loop engineering' is recent and some experts are sceptical, which is on the limits slide. Say: I am not claiming everyone agrees, only that serious engineers at Anthropic, OpenAI and elsewhere are working this way and writing about it.")
    tl = [("Dec 2024", "Anthropic", "\u201cBuilding effective agents\u201d: patterns like orchestrator-workers and evaluator-optimizer.", VIOLET),
          ("Jul 2025", "Geoffrey Huntley", "The \u201cRalph\u201d loop: run an agent repeatedly, check against tests that cannot lie.", CORAL),
          ("Sep 2025", "Simon Willison", "\u201cDesigning agentic loops\u201d: the skill is designing the tools and the loop.", TEAL),
          ("Mar to May 2026", "Claude Code, Codex", "Both ship built-in loop and goal commands (/loop, /goal, /goals).", AMBER),
          ("Jul and Aug 2026", "Orosz and Osmani", "\u201cLoop engineering\u201d gets its name and its first practical guides.", PINK)]
    for i, (d, who, what, c) in enumerate(tl):
        x = 0.6 + i * 2.47
        shape(s, x, 1.95, 2.3, 3.3, WHITE, BORDER)
        pill(s, x + 0.15, 2.1, d, c, 2.0)
        tb(s, x + 0.12, 2.6, 2.06, 0.5, who, 14, True, c, space=0)
        tb(s, x + 0.12, 3.15, 2.06, 2.1, what, 13, False, SLATE)
    shape(s, 0.6, 5.45, 12.15, 0.8, TINT[INDIGO], None)
    tb(s, 0.85, 5.45, 11.7, 0.8, "Boris Cherny, who created Claude Code, is reported to say that loops now prompt Claude and his job is writing loops (as reported by The Pragmatic Engineer, Jul 2026).", 15, False, NAVY, anchor=MSO_ANCHOR.MIDDLE)
    tb(s, 0.6, 6.4, 12.15, 0.8, ["Sources: anthropic.com/engineering/building-effective-agents   |   thoughtworks.com/radar/techniques/ralph-loop   |   simonwillison.net/2025/Sep/30/designing-agentic-loops",
                                 "newsletter.pragmaticengineer.com/p/what-is-loop-engineering   |   addyosmani.com/blog/practical-loop-engineering"], 11, False, MUTED, space=2)

    s = slide("Build your own loop in six steps", "Your turn", kcolor=INDIGO,
              notes="This is the slide to photograph. Start with step 1: a task whose result a machine can check.")
    steps = [("Pick a checkable task", "If you cannot say what done looks like, a loop cannot either."),
             ("Split it into roles", "Think, build, check. One job each."),
             ("Least tools per role", "Reviewers read. Builders write. Nobody gets more."),
             ("Add a check that is not an AI", "Tests, linters, validators. Plain code that cannot be talked round."),
             ("Choose where humans go", "Approval, feedback or both, wherever the risk is."),
             ("Cap and record everything", "Budgets, timeouts, retries, and a saved trail.")]
    cols = [INDIGO, VIOLET, TEAL, GREEN, PINK, AMBER]
    for i, (h, b) in enumerate(steps):
        card(s, 0.6 + (i % 3) * 4.1, 1.9 + (i // 3) * 2.55, 3.95, 2.35, h, b, cols[i], 15, num=i + 1, hsize=17)

    s = slide("A human can go anywhere in the loop", "Your turn", kcolor=PINK,
              notes="Our demo puts one approval at the end. That was our choice. Put the human where a wrong decision is expensive. Approval means yes or no. Feedback means they add direction and the loop continues.")
    labels = [("Before work starts", "Confirm the task is understood", VIOLET),
              ("After the plan", "Approve the approach", AMBER),
              ("After the tests", "Agree what 'correct' means", TEAL),
              ("When checks fail", "Give a hint, not a rewrite", CORAL),
              ("Before it ships", "Approve the final result", PINK)]
    for i, (h, b, c) in enumerate(labels):
        card(s, 0.6 + i * 2.45, 1.9, 2.3, 2.35, h, b, c, 14, hsize=16)
    tb(s, 0.6, 4.45, 12.2, 0.4, "Two kinds of human involvement", 18, True, NAVY)
    card(s, 0.6, 4.95, 5.95, 1.8, "Approval", "A yes or no gate. Fast, safe, and what our demo uses.", PINK, 16, hsize=18)
    card(s, 6.8, 4.95, 5.95, 1.8, "Feedback", "The person adds direction (“make the cart bigger”) and the loop carries on from there.", VIOLET, 16, hsize=18)

    s = slide("Same loop, different use cases", "Your turn", kcolor=INDIGO,
              notes="Use one or two rows as examples. The loop shape stays; the roles and the human placement change.")
    rows = [("Fix a bug", "Failing test, then fix", "Approve the diff"),
            ("Write a report", "Outline, draft, fact-check script", "Approve the outline, then the final"),
            ("Answer support tickets", "Classify, draft, policy check", "Approve every reply at first"),
            ("Clean data", "Profile, propose rules, validate", "Approve rules before they run")]
    tb(s, 0.8, 1.85, 3.2, 0.4, "Use case", 15, True, MUTED)
    tb(s, 4.2, 1.85, 4.4, 0.4, "Roles and the machine check", 15, True, MUTED)
    tb(s, 8.8, 1.85, 4, 0.4, "Where the human goes", 15, True, MUTED)
    for i, r in enumerate(rows):
        y = 2.3 + i * 1.12
        shape(s, 0.6, y, 12.2, 0.95, WHITE, BORDER)
        tb(s, 0.8, y, 3.3, 0.95, r[0], 19, True, [INDIGO, VIOLET, TEAL, CORAL][i], anchor=MSO_ANCHOR.MIDDLE)
        tb(s, 4.2, y, 4.4, 0.95, r[1], 16, False, SLATE, anchor=MSO_ANCHOR.MIDDLE)
        tb(s, 8.8, y, 3.9, 0.95, r[2], 16, True, NAVY, anchor=MSO_ANCHOR.MIDDLE)

    # ---- case 2: remove (one screenshot per slide, so each state is readable)
    d = with_screens("remove")
    _, ms, att, status = stats(d)
    CART3 = (775, 120, 1165, 680)   # cart panel with three rows
    CART1 = (775, 120, 1165, 560)   # cart panel with one row
    s = slide("Case 2: the wrong item disappears", "Bug fix", kcolor=CORAL,
              notes="Read the steps out. Ask the room which item should be left: Water Bottle. Next slide shows what the buggy shop did.")
    flow(s, 1.85, status, w=1.2, gap=0.25, h=0.58)
    shape(s, 0.6, 2.85, 8.2, 1.15, TINT[CORAL], None)
    tb(s, 0.8, 2.85, 7.8, 1.15, "“When I remove an item from my cart, sometimes the wrong item disappears.”", 19, False, NAVY, italic=True, anchor=MSO_ANCHOR.MIDDLE)
    card(s, 0.6, 4.2, 8.2, 2.75, "The steps from the report", ["1.  Add Notebook, Pen Pack and Water Bottle (this screenshot)",
         "2.  Click Remove on the first row (Notebook)", "3.  Click Remove on the first row again (Pen Pack)",
         "Expected: only Water Bottle is left"], CORAL, 17, hsize=19)
    pill(s, 9.3, 2.85, "START: three items", INDIGO)
    picture(s, crop(d / "screens/start.png", CART3, "remove_start.png"), 9.3, 3.3, h=3.65)

    s = slide("Before the fix: Pen Pack is left", "Case 2 | Before", kcolor=CORAL,
              notes="This is the real buggy shop after the two removes and a page reload. The wrong item survived.")
    pill(s, 0.6, 1.85, "BEFORE: buggy shop, after removing the first row twice", CORAL)
    picture(s, crop(d / "screens/before.png", CART1, "remove_before.png"), 0.6, 2.35, h=4.7)
    card(s, 5.0, 2.35, 7.75, 1.35, "Expected", "Water Bottle", GREEN, 22, hsize=18)
    card(s, 5.0, 3.85, 7.75, 1.35, "Got", "Pen Pack. The second Remove deleted Water Bottle instead.", RED, 16, hsize=18)
    card(s, 5.0, 5.35, 7.75, 1.7, "Why", "After a row was removed, the other rows kept their old position numbers, so the next Remove pointed at the wrong item.", AMBER, 16, hsize=18)

    s = slide("After the fix: Water Bottle is left", "Case 2 | After", kcolor=GREEN,
              notes="Same steps on the shop the loop deployed. The fix renumbers the remaining rows after each remove. Five lines in one file.")
    pill(s, 0.6, 1.85, "AFTER: the loop's fix, same steps", GREEN)
    picture(s, crop(d / "screens/after.png", CART1, "remove_after.png"), 0.6, 2.35, h=4.7)
    card(s, 5.0, 2.35, 7.75, 1.6, "The fix", "Renumber the remaining rows after every remove. Five lines in one JavaScript file.", GREEN, 17, hsize=18)
    card(s, 5.0, 4.1, 3.75, 1.95, "Numbers", [mins(ms), f"{att} coding attempt"], INDIGO, 18, hsize=18)
    card(s, 9.0, 4.1, 3.75, 1.95, "Why tests missed it", "The old tests only ever removed one item.", AMBER, 16, hsize=18)

    # ---- case 3: urdu (one screenshot per slide)
    d = with_screens("urdu")
    _, ms, att, status = stats(d)
    PAGE = (0, 0, 1180, 620)
    s = slide("Case 3: add an Urdu language toggle", "Feature", kcolor=VIOLET,
              notes="A feature, not a bug. The loop wrote its own tests first, then built the toggle. This is the shop before: English only.")
    flow(s, 1.85, status, w=1.2, gap=0.25, h=0.58)
    pill(s, 0.6, 2.8, "BEFORE: English only", CORAL)
    picture(s, crop(d / "screens/before_english.png", PAGE, "urdu_en.png"), 0.6, 3.25, w=7.4)
    card(s, 8.3, 2.8, 4.45, 2.3, "The request", "A language toggle on desktop and mobile, every label in Urdu, right-to-left layout, remembered after refresh.", VIOLET, 15, hsize=18)
    card(s, 8.3, 5.25, 4.45, 1.65, "Numbers", [mins(ms), f"{att} coding attempt"], INDIGO, 17, hsize=18)

    s = slide("After: the same shop in Urdu", "Case 3 | After, desktop", kcolor=VIOLET,
              notes="Same cart, toggle switched to Urdu. Layout flips right-to-left. Prices and totals still work.")
    pill(s, 0.6, 1.85, "AFTER: Urdu, right-to-left", GREEN)
    picture(s, crop(d / "screens/after_urdu_desktop.png", PAGE, "urdu_ur.png"), 0.6, 2.35, w=9.0)
    card(s, 9.85, 2.35, 2.9, 4.6, "What changed", ["Toggle button", "Labels in Urdu", "Right-to-left layout", "Choice remembered"], VIOLET, 16, hsize=18)

    s = slide("After: it works on mobile too", "Case 3 | After, mobile", kcolor=VIOLET,
              notes="Phone-sized screen with the toggle on. We checked this by hand. Product names stayed English, and the Urdu wording needs a native speaker.")
    pill(s, 0.6, 1.85, "AFTER: phone screen", GREEN)
    picture(s, crop(d / "screens/after_urdu_mobile.png", (0, 0, 780, 1100), "urdu_mobile.png"), 0.6, 2.35, h=4.75)
    card(s, 5.0, 2.35, 7.75, 2.0, "Checked by a person", "Toggle visible on desktop and mobile, right-to-left layout, setting kept after reload.", GREEN, 17, hsize=18)
    card(s, 5.0, 4.55, 7.75, 2.0, "Still needs a human", "Product names stayed English. The Urdu wording was machine written and needs a native speaker.", AMBER, 17, hsize=18)

    # ---- case 4
    d = with_screens("cluttered")
    tri = sf(d, "03_triage.json")
    s = slide("Case 4: “make it look nicer”", "Where loops stop", kcolor=AMBER,
              notes="This is a design request, closer to a feature than a bug, and no test can say whether a page looks nicer. Triage said so and the loop stopped. Nothing changed. A person has to turn taste into something checkable.")
    flow(s, 1.85, {"Report": "passed", "Triage": "passed"}, needs_human="hit", w=1.2, gap=0.25, h=0.58)
    shape(s, 0.6, 3.2, 6.3, 0.95, TINT[AMBER], None)
    tb(s, 0.8, 3.2, 5.9, 0.95, "“The page looks cluttered, please make it nicer.”", 20, False, NAVY, italic=True, anchor=MSO_ANCHOR.MIDDLE)
    card(s, 0.6, 4.35, 6.3, 2.55, "Triage said (its own words)", tri["structured"]["reason"][:260], AMBER, 15, hsize=17)
    picture(s, crop(d / "screens/page_as_is.png", (0, 0, 1180, 620), "cluttered.png"), 7.2, 3.2, w=5.55)
    shape(s, 7.2, 6.05, 5.55, 0.85, TINT[GREEN], None)
    tb(s, 7.2, 6.05, 5.55, 0.85, "Nothing was changed. No branch was created.", 17, True, "166534", PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)

    s = slide("What a human adds to unstick it", "Human feedback", kcolor=AMBER,
              notes="This is the feedback style of human involvement. The person turns a feeling into criteria, and then the same loop can run.")
    card(s, 0.6, 1.9, 5.95, 4.6, "“Make it nicer”", ["Cannot be tested", "Nobody can say when it is done", "So the loop stops and asks"], CORAL, 20, hsize=22)
    card(s, 6.8, 1.9, 5.95, 4.6, "A checkable version", ["Cart table text is at least 16 px", "Remove button visible without scrolling on mobile",
                                                      "Product cards sit in a grid of three", "", "Now it is a feature, and the loop can run"], GREEN, 18, hsize=22)

    # ---- example design: a developer's personal loop, from Jira ticket to pull request
    s = slide("Example: from Jira ticket to pull request", "What this could look like at work", kcolor=INDIGO,
              notes="This is a design, not something we built today. It uses the same pieces as the demo. The point: the developer's time goes to hard problems while routine tickets arrive as ready-to-review pull requests.")
    lanes = [("Product manager", VIOLET), ("The developer's loop", TEAL), ("Developer", PINK)]
    for k, (name, col) in enumerate(lanes):
        y = 1.85 + k * 1.72
        shape(s, 0.6, y, 12.15, 1.55, TINT[col], None, radius=0.06)
        tb(s, 0.75, y, 1.9, 1.55, name, 16, True, col, anchor=MSO_ANCHOR.MIDDLE)
    def box(x, lane, w, text, col):
        y = 1.85 + lane * 1.72 + 0.25
        shape(s, x, y, w, 1.05, WHITE, col, lw=1.75)
        tb(s, x + 0.05, y, w - 0.1, 1.05, text, 13, True, NAVY, PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, space=0)
    box(2.75, 0, 2.2, "Writes a short ticket with acceptance criteria", VIOLET)
    box(5.15, 0, 1.6, "Assigns it to a developer", VIOLET)
    xs = [2.75, 4.4, 6.05, 7.7, 9.35, 11.0]
    steps = ["Reads the ticket", "Gathers requirements (asks if unclear)", "Plans the change", "Writes tests, then code", "Runs and verifies the tests", "Opens a PR with evidence"]
    for k, t in enumerate(steps):
        box(xs[k], 1, 1.55, t, TEAL)
    box(2.75, 2, 6.0, "Busy with a hard problem. The loop works in parallel.", SLATE)
    box(9.0, 2, 1.85, "Pulls the PR, tests it locally, reviews", PINK)
    box(11.0, 2, 1.55, "Approves and merges", PINK)
    arrow(s, 5.95, 3.15, 5.95, 3.62, VIOLET, 2.5)

    s = slide("What it takes to build that loop", "Same pieces as our demo", kcolor=INDIGO,
              notes="Everything here maps to something in today's demo: agents as text files, rules in code, a machine check, and a human at the end.")
    J = [("Trigger", "A Jira automation or webhook starts the loop the moment the ticket is assigned.", VIOLET),
         ("Read the ticket", "A Jira connector gives the agent the ticket, comments and linked docs. The ticket text is untrusted input.", INDIGO),
         ("Same stages", "Requirements, plan, tests first, code, verify. The ones from today, with the ticket instead of a bug report.", TEAL),
         ("A PR, never a merge", "Work happens on a branch per ticket. The loop opens a pull request and is not allowed to merge.", CORAL),
         ("The developer decides", "Pulls the branch, tests it locally, then approves or leaves comments. Comments go back into the loop.", PINK),
         ("Guard rails", "Tool limits, a budget per ticket, no secrets in reach, and a stop that asks a person when the ticket is unclear.", AMBER)]
    for k, (h, body, c) in enumerate(J):
        card(s, 0.6 + (k % 3) * 4.1, 1.9 + (k // 3) * 2.55, 3.95, 2.35, h, body, c, 15, num=k + 1, hsize=17)

    # ---- example design: automatic multi-stage review on every pull request
    s = slide("Example: a review loop on every PR", "A loop for our own teams", kcolor=CORAL,
              notes="This is a design, not something we built today. When a developer opens or updates a pull request, a loop starts by itself. Plain tools run first because they are cheap and cannot be talked round. Then several narrow reviewers run side by side, each looking for one kind of problem. A consolidator removes duplicates and ranks what is left, and the findings arrive as comments on the PR before a human reviewer even opens it. The aim: problems are raised before the work goes live and reaches the client. The loop never merges. A person does.")
    def lbox(x, y, w, h, head, body, col, hs=15, bs=12.5):
        shape(s, x, y, w, h, WHITE, col, lw=1.75)
        tb(s, x + 0.12, y + 0.08, w - 0.24, 0.4, head, hs, True, col)
        tb(s, x + 0.12, y + 0.5, w - 0.24, h - 0.55, body, bs, False, SLATE)
    lbox(0.6, 3.25, 1.85, 1.5, "PR opened", "Triggers the loop. Again on every new push.", SKY)
    lbox(2.75, 3.25, 2.2, 1.5, "Plain checks", "Secret scan, dependency audit, linter, types, tests. No AI.", GREEN)
    revs = [("Security", "Injection, secrets, unsafe inputs, risky dependencies", CORAL),
            ("Correctness and quality", "Bugs, missing tests, unclear code", TEAL),
            ("Performance", "Slow queries, wasteful loops, memory use", AMBER),
            ("Optimization", "Duplication, simpler design, dead code", VIOLET)]
    for k, (h, b, c) in enumerate(revs):
        lbox(5.3, 1.9 + k * 1.2, 3.1, 1.05, h, b, c, 14, 12)
    lbox(8.75, 3.25, 1.95, 1.5, "Consolidate", "Remove duplicates, rank by severity, keep it short.", INDIGO)
    lbox(11.0, 3.25, 1.75, 1.5, "Human decides", "Reads the comments, then approves or asks for changes.", PINK, 13)
    for x1, x2 in [(2.45, 2.75), (4.95, 5.3), (8.4, 8.75), (10.7, 11.0)]:
        arrow(s, x1, 4.0, x2, 4.0, SLATE, 2.5)
    tb(s, 5.3, 6.72, 7.4, 0.4, "Reviewers are read-only and run side by side. A new push runs the loop again.", 13, False, MUTED)

    s = slide("What it takes to build that loop", "Same pieces as our demo", kcolor=CORAL,
              notes="Everything maps to today's demo: agents as text files, a hard tool allowlist, a machine check, evidence saved, and a human at the end. The new points are the trigger and the consolidation. Tune the reviewers over time: every comment a developer dismisses is feedback, so track the false-alarm rate and adjust the prompts.")
    R = [("Trigger", "A webhook or CI job starts the loop when a PR is opened or updated, and comments on that PR.", SKY),
         ("Plain checks first", "Scanners, linters, type checks and tests run before any AI. Cheap, repeatable, and the AI reads their output.", GREEN),
         ("Narrow reviewers", "One prompt per concern, each with read-only tools. A reviewer cannot edit the code it judges.", CORAL),
         ("Consolidate and rank", "Merge duplicates, drop weak findings, mark blockers. A developer wants five good comments, not forty.", INDIGO),
         ("Comment, never merge", "Findings go on the PR and a status check. The loop cannot merge. A person still approves.", PINK),
         ("Code is untrusted input", "Comments and strings inside a PR can try to instruct the reviewer. Treat them as data, as we do with bug reports.", AMBER)]
    for k, (h, body, c) in enumerate(R):
        card(s, 0.6 + (k % 3) * 4.1, 1.9 + (k // 3) * 2.55, 3.95, 2.35, h, body, c, 15, num=k + 1, hsize=17)

    s = slide("Where it can run: our own hardware", "Cost and privacy", kcolor=GREEN,
              notes="This is a proposal and has not been tested. We have a DGX Spark and Jetson devices with 32 GB and 64 GB, plus Thor. Idea: run the reviewers on local open-weight models instead of paying per use. The loop design stays the same, and the model behind each role is swappable. What is not built: today's demo agents run on Claude Code with hosted Claude models. A local version would use custom agents, the same prompt files and tool limits, calling models served by Ollama on the DGX Spark. Our orchestrator would need a runner for that. The honest caveat: local models are usually weaker than the best hosted ones, so measure on our own past pull requests before trusting it, and keep a hosted model as a fallback for hard cases.")
    H = [("DGX Spark", "Our biggest local machine. Serves the larger model through Ollama for the reviewers that need depth, such as security and correctness.", GREEN),
         ("Jetson 64 GB and Thor", "Mid-size models for performance and optimization reviews, and for consolidating the findings.", TEAL),
         ("Jetson 32 GB", "Small, fast models for first-pass work: summarise the diff, classify files, filter noise.", SKY)]
    for k, (h, body, c) in enumerate(H):
        card(s, 0.6 + k * 4.1, 1.9, 3.95, 2.2, h, body, c, 15, hsize=18)
    card(s, 0.6, 4.35, 5.95, 2.4, "Why run it ourselves", ["Cost per review is close to zero once the hardware is paid for", "Client code never leaves our network", "No rate limits, always on"], GREEN, 15, hsize=19)
    card(s, 6.8, 4.35, 5.95, 2.4, "How we stay honest", ["Demo agents use Claude Code. Local means custom agents on Ollama: not built yet", "Local models are usually weaker: test on our past PRs first", "Keep a hosted model as a fallback for hard cases"], AMBER, 15, hsize=19)

    s = slide("Limits you should know about", "Honest limits", kcolor=AMBER,
              notes="Tie each limit to what we saw. Test quality is why the coupon bug existed in the first place.")
    L = [("Test quality", "A loop is only as good as its tests. Weak tests let the original bug in."),
         ("Translation", "The Urdu text was machine written. A native speaker must review it."),
         ("Security", "Reports and screenshots are untrusted input. Treat them like a web form."),
         ("Cost", "Small here, but retries and big codebases scale it. Caps are essential."),
         ("Accountability", "Whoever clicks Approve owns the change. Make the diff easy to read."),
         ("Experts disagree", "Some say agents drift and costs climb. Others think loops are a temporary hack. Use it as a tool, not a religion.")]
    for i, (h, b) in enumerate(L):
        card(s, 0.6 + (i % 3) * 4.1, 1.9 + (i // 3) * 2.55, 3.95, 2.35, h, b, [INDIGO, VIOLET, CORAL, TEAL, AMBER, SKY][i], 16, hsize=18)

    s = slide("Proposal: a one-month pilot", "Next step", kcolor=GREEN,
              notes="Keep the ask small: one team, one repo, humans stay in charge.")
    P = [("Week 1", "Pick one internal tool with a good test suite. Set budgets and tool limits.", INDIGO),
         ("Weeks 2 and 3", "Run real small bug reports through the loop. Every change still needs a human approval.", VIOLET),
         ("Week 4", "Measure time saved, retries, wrong fixes caught and cost per case. Decide go or no-go.", GREEN)]
    for i, (h, b, c) in enumerate(P):
        card(s, 0.6 + i * 4.1, 1.9, 3.95, 3.1, h, b, c, 17, hsize=22)
    shape(s, 0.6, 5.3, 12.15, 1.3, TINT[INDIGO], None)
    tb(s, 0.85, 5.3, 11.7, 1.3, "Success looks like: fewer repeat prompts, every change traceable, nobody surprised by what shipped.", 22, True, NAVY, anchor=MSO_ANCHOR.MIDDLE)

    s = slide(dark=True, notes="Questions. The repo is public.")
    tb(s, 0.8, 2.3, 11.7, 1.5, "Questions?", 64, True, WHITE)
    tb(s, 0.8, 4.4, 11.7, 1.4, ["Everything shown today is saved evidence you can replay.", "github.com/mohib2000/designing-loops"], 24, False, "FDF2F8")
    tb(s, 0.8, 6.6, 11.7, 0.5, "Mohib Kazmi and Team: Artificial Intelligence", 20, True, WHITE)

    prs.save(OUT / "Stop_Prompting_Start_Designing_Loops.pptx")
    print("saved main deck:", len(prs.slides), "slides")


# =================================================================== BACKUP DECK (coupon walkthrough)
def build_backup():
    new_deck()
    cd = with_screens("coupon")
    tl, ms, att, status = stats(cd)
    report = jload(cd / "report.json")["text"]
    tri, qa, pl = sf(cd, "03_triage.json"), sf(cd, "06_qa.json"), sf(cd, "08_planning.json")
    c1, c2 = sf(cd, "10_coding_attempt1.json"), sf(cd, "14_coding_attempt2.json")
    v1, v2 = sf(cd, "12_verify_attempt1.json"), sf(cd, "16_verify_attempt2.json")
    acc, appr = sf(cd, "18_acceptance_check.json"), sf(cd, "19_approve.json")
    dur = {}
    for e in tl:
        if e["status"] in ("passed", "failed") and e.get("duration_ms"):
            dur[(e["stage"], e.get("attempt"))] = e["duration_ms"]

    def head(s, role, tools, key):
        tb(s, 0.6, 1.6, 10, 0.5, role, 17, False, SLATE)
        pill(s, 10.5, 0.45, f"took {mins(dur.get(key, 0))}", INDIGO, 2.2)
        tb(s, 0.6, 2.05, 12.1, 0.4, f"Allowed tools: {tools}", 14, True, INDIGO)

    fl = dict(w=1.2, gap=0.25, h=0.58)
    s = slide(dark=True, notes="Backup only. Use if the live run fails and you want to walk through a recorded one.")
    tb(s, 0.8, 2.4, 11.7, 2.0, ["Backup: the coupon fix,", "stage by stage"], 52, True, WHITE, space=0)
    tb(s, 0.8, 4.8, 11.7, 0.8, "A recorded real run. Every screen is read from the saved evidence.", 22, False, "FDF2F8")

    s = slide("The report", "Coupon | Report", kcolor=SKY)
    shape(s, 0.6, 1.9, 12.1, 1.5, TINT[SKY], None)
    tb(s, 0.85, 1.9, 11.6, 1.5, f"“{report}”", 24, False, NAVY, italic=True, anchor=MSO_ANCHOR.MIDDLE)
    picture(s, crop(cd / "screens/before.png", CART_BOX, "coupon_before.png"), 0.6, 3.6, h=3.4)
    picture(s, crop(cd / "screens/after.png", CART_BOX, "coupon_after.png"), 4.6, 3.6, h=3.4)
    tb(s, 8.8, 3.7, 4, 3.0, ["Left: before (Rs 440)", "Right: after (Rs 405)", "", "Why tests missed it: the old test used a Rs 100 cart, where a flat Rs 10 and 10% give the same answer."], 16, False, SLATE)

    s = slide("Triage reads the report", "Coupon | Triage", kcolor=VIOLET)
    head(s, "Reads the report and the code, then classifies it. Cannot change anything.", tri["allowed_tools"], ("triage", None))
    flow(s, 2.6, {"Report": "passed", "Triage": "passed"}, needs_human="idle", **fl)
    st = tri["structured"]
    card(s, 0.6, 4.2, 5.9, 2.7, "Its answer", [f"Type: {st['type']}", f"Area: {st['likely_area']}", f"Read: {short_paths(tri['files_read'])}"], VIOLET, 16)
    card(s, 6.8, 4.2, 5.95, 2.7, f"Acceptance criteria ({len(st.get('acceptance_criteria', []))})", [c[:105] for c in st.get("acceptance_criteria", [])[:4]], INDIGO, 13)

    s = slide("QA writes a test that must fail first", "Coupon | QA", kcolor=TEAL)
    head(s, "Turns the criteria into a test and proves it fails before any fix exists.", qa["allowed_tools"], ("qa", None))
    flow(s, 2.6, {k: "passed" for k in STAGES[:3]}, **fl)
    card(s, 0.6, 4.2, 4.6, 2.7, "What it did", [f"New test: {', '.join(Path(p).name for p in qa['new_test_files'])}", "Existing tests untouched"], TEAL, 15)
    code(s, 5.4, 4.2, 7.35, 2.7, qa["pre_fix_test_output"].strip(), 12, tail=True)

    s = slide("Planning proposes a minimal change", "Coupon | Planning", kcolor=AMBER)
    head(s, "Reads the failing test and the code, writes a minimal plan. Read-only.", pl["allowed_tools"], ("planning", None))
    flow(s, 2.6, {k: "passed" for k in STAGES[:4]}, **fl)
    shape(s, 0.6, 4.1, 12.1, 2.8, WHITE, BORDER)
    tb(s, 0.8, 4.2, 11.7, 2.6, pl["final_text"].strip()[:850], 15, False, SLATE)

    s = slide("Coding, first attempt", "Coupon | Coding 1", kcolor=CORAL)
    head(s, "Edits the app code to follow the plan. No shell, no access to tests.", c1["allowed_tools"], ("coding", 1))
    flow(s, 2.6, {k: "passed" for k in STAGES[:5]}, **fl)
    card(s, 0.6, 4.2, 5.9, 2.7, "What it said", [c1["final_text"].strip()[:320]], CORAL, 14)
    card(s, 6.8, 4.2, 5.95, 2.7, "What it did", [f"Edited: {short_paths(c1['files_written'])}", f"Test edits reverted by guard: {len(c1['test_violations_reverted'])}"], INDIGO, 16)

    s = slide("Verify catches it", "Coupon | Verify 1", kcolor=GREEN)
    head(s, "A plain script runs every test. No judgment, no opinions.", "none (not an agent)", ("verify", 1))
    flow(s, 2.6, {**{k: "passed" for k in STAGES[:5]}, "Verify": "failed"}, retry="retry (attempt 2)", **fl)
    code(s, 0.6, 4.2, 12.15, 2.7, v1["output"].strip(), 12, tail=True)

    s = slide("Coding, second attempt", "Coupon | Coding 2", kcolor=CORAL)
    head(s, "Same agent, now given the failing output from Verify.", c2["allowed_tools"], ("coding", 2))
    flow(s, 2.6, {**{k: "passed" for k in STAGES[:5]}, "Verify": "failed"}, retry="retry (attempt 2)", **fl)
    card(s, 0.6, 4.2, 12.15, 2.7, "What it said", [c2["final_text"].strip()[:650]], GREEN, 15)

    s = slide("Verify passes", "Coupon | Verify 2", kcolor=GREEN)
    head(s, "Same script, same tests.", "none (not an agent)", ("verify", 2))
    flow(s, 2.6, {k: "passed" for k in STAGES[:6]}, **fl)
    code(s, 0.6, 4.2, 12.15, 2.7, v2["output"].strip(), 12, tail=True)

    s = slide("A second opinion the agents never saw", "Coupon | Hidden check", kcolor=TEAL)
    tb(s, 0.6, 1.7, 12, 1.0, "Hidden tests live outside the app folder. They use a Rs 450 cart: the wrong formula gives Rs 440, the right one Rs 405.", 18, False, SLATE)
    code(s, 0.6, 2.9, 12.15, 4.0, acc["output"].strip(), 12, color="86EFAC")

    s = slide("A human approves the diff, then it ships", "Coupon | Approve and deploy", kcolor=PINK)
    flow(s, 1.8, {k: "passed" for k in STAGES}, **fl)
    code(s, 0.6, 3.0, 12.15, 3.0, appr["diff"].strip(), 14)
    tb(s, 0.6, 6.3, 12.1, 0.6, f"{mins(ms)} of stage time, {att} coding attempts.", 22, True, INDIGO)

    prs.save(OUT / "Backup_coupon_walkthrough.pptx")
    print("saved backup deck:", len(prs.slides), "slides")


build_main()
build_backup()
