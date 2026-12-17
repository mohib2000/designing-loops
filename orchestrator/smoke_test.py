"""End-to-end plumbing test with stub agents (~1 minute, no LLM cost)."""
import json, os, sys, time
os.environ["STUB_DELAY"] = "0.2"
os.environ["LOOP_STUB"] = "1"
sys.path.insert(0, os.path.dirname(__file__))
import dev_stub; dev_stub.install()
import pipeline
from app_process import AppProcess

ap = AppProcess(pipeline.APP_DIR, port=5000)
events = []
case = pipeline.new_case_id()
text = sys.argv[1] if len(sys.argv) > 1 else "The 10% off coupon only takes Rs 10 off, not 10 percent."
pipeline.start_case(case, text, None, events.append, ap)
t0 = time.time()
while time.time() - t0 < 240:
    time.sleep(0.5)
    if case in pipeline._approvals and not pipeline._approvals[case][1]["decision"]:
        pipeline.decide_approval(case, "approve")
    if any(e.get("stage") == "done" for e in events):
        break
for e in events:
    print(f"{e.get('stage'):20} {e.get('status'):14} a={e.get('attempt')} {(e.get('summary') or '')[:90]}")
ap.stop()
