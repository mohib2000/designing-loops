"""Run one demo case headlessly (same pipeline as the web page): python run_case.py coupon|remove|urdu|cluttered
Auto-approves at the human gate only because --auto-approve is the default here;
the live demo uses the web page where a person clicks Approve."""
import json, sys, time
sys.path.insert(0, __import__("os").path.dirname(__file__))
import pipeline
from app_process import AppProcess

CASES = {
 "coupon": "The 10% off coupon only takes Rs 10 off a big cart, it should take off 10% of the subtotal.",
 "remove": "When I remove an item from my cart, sometimes the wrong item disappears. For example I add Notebook, Pen Pack and Water Bottle, remove the first one, then remove the first one again, and I am left with Pen Pack instead of Water Bottle.",
 "urdu": ("Please add an Urdu language option to the shop. Acceptance criteria: (1) a clearly visible language toggle button on both desktop and mobile layouts; "
          "(2) when Urdu is selected every label, button and message in the shop switches to Urdu; (3) the layout flips to right-to-left in Urdu; "
          "(4) the chosen language is remembered after refreshing the page; (5) cart totals, the coupon box and Remove all keep working in both languages."),
 "cluttered": "The page looks cluttered, please make it nicer.",
}
name = sys.argv[1]
ap = AppProcess(pipeline.APP_DIR, port=5000)
events = []
def emit(e):
    events.append(e); print(f"{e.get('stage'):18} {e.get('status'):14} a={e.get('attempt')} {(e.get('summary') or '')[:110]}", flush=True)
case = pipeline.new_case_id()
pipeline.start_case(case, CASES[name], None, emit, ap)
t0 = time.time()
while time.time() - t0 < 1500:
    time.sleep(1)
    if case in pipeline._approvals and pipeline._approvals[case][1]["decision"] is None:
        pipeline.decide_approval(case, "approve")
    if any(e.get("stage") == "done" for e in events):
        break
time.sleep(2)
print("case_id:", case, "elapsed_s:", round(time.time() - t0))
ap.stop()
