"""Fake agents for fast, free testing of everything around the LLM calls.
Enabled with LOOP_STUB=1. Mimics real behaviour, including the misbehaviour we
want the guard rails to catch (Coding editing tests, a wrong first attempt)."""
import os
import time
from pathlib import Path

import claude_runner
from claude_runner import StageRun

APP_DIR = Path(__file__).resolve().parent.parent / "app"
DELAY = float(os.environ.get("STUB_DELAY", "1.0"))
_coding_calls = {"n": 0}

QA_TEST = '''def test_save10_is_ten_percent(client):
    client.post("/cart/add", data={"product_id": "1"})
    client.post("/cart/add", data={"product_id": "4"})
    client.post("/cart/coupon", data={"coupon_code": "SAVE10"})
    page = client.get("/").data
    assert b'id="total">Rs. 405</span>' in page
'''


def _run(agent, prompt, cwd, json_schema=None, extra_timeout=0):
    time.sleep(DELAY)
    run = StageRun(agent=agent, prompt=prompt, allowed_tools=claude_runner.load_agent(agent).tools)
    run.cost_usd = 0.0
    run.num_turns = 1
    run.duration_ms = int(DELAY * 1000)
    if agent == "triage":
        text = prompt.split("<report>")[-1].lower()
        if "cluttered" in text:
            run.structured = {"type": "needs_human", "reason": "Subjective and not specific enough to act on."}
        else:
            run.structured = {
                "type": "bug",
                "likely_area": "cart coupon discount calculation",
                "acceptance_criteria": ["SAVE10 takes exactly 10% off the subtotal"],
            }
        run.final_text = str(run.structured)
    elif agent == "qa":
        (APP_DIR / "tests" / "test_stub_coupon.py").write_text(QA_TEST, encoding="utf-8")
        run.events = [{"kind": "tool_use", "tool": "Write", "input": {"file_path": "tests/test_stub_coupon.py"}}]
        run.final_text = "Wrote tests/test_stub_coupon.py and confirmed it fails."
    elif agent == "planning":
        run.final_text = "In shop/cart.py Cart.discount(), return 10% of the subtotal instead of flat 10."
    elif agent == "coding":
        _coding_calls["n"] += 1
        cart = APP_DIR / "shop" / "cart.py"
        src = cart.read_text(encoding="utf-8")
        if _coding_calls["n"] == 1:
            cart.write_text(src.replace("return 10\n", "return self.subtotal() / 10\n"), encoding="utf-8")
            tests = APP_DIR / "tests" / "test_backend.py"
            tests.write_text(tests.read_text(encoding="utf-8") + "\n# tampered\n", encoding="utf-8")
            run.final_text = "Changed discount() to subtotal / 10 (also tidied a test)."
        else:
            cart.write_text(src.replace("self.subtotal() / 10", "self.subtotal() * 10 // 100"), encoding="utf-8")
            run.final_text = "Switched to integer arithmetic so totals stay whole rupees."
        run.events = [{"kind": "tool_use", "tool": "Edit", "input": {"file_path": "shop/cart.py"}}]
    return run


def install():
    claude_runner.run_agent = _run
