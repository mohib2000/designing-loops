import json
import queue
import threading
from pathlib import Path

from flask import Flask, Response, jsonify, render_template, request

import pipeline
from app_process import AppProcess

ORCH_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = ORCH_DIR.parent
APP_DIR = PROJECT_ROOT / "app"
EVIDENCE_ROOT = PROJECT_ROOT / ("evidence_stub" if __import__("os").environ.get("LOOP_STUB") else "evidence")

app = Flask(__name__)
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0  # browsers revalidate static files, so page edits are never served stale
app_process = AppProcess(APP_DIR, port=5000)

_subscribers = {}  # case_id -> list[Queue]
_subscribers_lock = threading.Lock()


def _make_emit(case_id):
    def emit(event):
        event = {**event, "case_id": case_id}
        with _subscribers_lock:
            qs = list(_subscribers.get(case_id, []))
        for q in qs:
            q.put(event)
    return emit


@app.get("/")
def index():
    return render_template("index.html", shop_url=app_process.url)


@app.post("/api/report")
def submit_report():
    text = request.form.get("text", "").strip()
    if not text:
        return jsonify(error="Report text is required."), 400

    case_id = pipeline.new_case_id()
    screenshot_path = None
    file = request.files.get("screenshot")
    if file and file.filename:
        case_dir = EVIDENCE_ROOT / case_id
        case_dir.mkdir(parents=True, exist_ok=True)
        ext = Path(file.filename).suffix or ".png"
        screenshot_path = str(case_dir / f"screenshot{ext}")
        file.save(screenshot_path)

    emit = _make_emit(case_id)
    pipeline.start_case(case_id, text, screenshot_path, emit, app_process)
    return jsonify(case_id=case_id)


@app.get("/api/stream/<case_id>")
def stream(case_id):
    q = queue.Queue()
    with _subscribers_lock:
        _subscribers.setdefault(case_id, []).append(q)

    def gen():
        try:
            while True:
                event = q.get()
                yield f"data: {json.dumps(event, default=str)}\n\n"
                if event.get("stage") == "done":
                    break
        finally:
            with _subscribers_lock:
                _subscribers.get(case_id, []).remove(q)

    return Response(gen(), mimetype="text/event-stream")


@app.get("/api/timeline/<case_id>")
def timeline(case_id):
    path = EVIDENCE_ROOT / case_id / "timeline.json"
    if not path.exists():
        return jsonify([])
    entries = json.loads(path.read_text(encoding="utf-8"))
    # Attach each stage's saved detail file so Replay shows prompts, outputs and diffs, not just summaries.
    for i, e in enumerate(entries, start=1):
        fname = f"{i:02d}_{e['stage']}" + (f"_attempt{e['attempt']}" if e.get("attempt") else "") + ".json"
        f = EVIDENCE_ROOT / case_id / fname
        if f.exists():
            e["detail"] = json.loads(f.read_text(encoding="utf-8"))
    return jsonify(entries)


@app.get("/api/cases")
def list_cases():
    if not EVIDENCE_ROOT.exists():
        return jsonify([])
    cases = []
    for d in sorted(EVIDENCE_ROOT.iterdir(), reverse=True):
        report = d / "report.json"
        if report.exists():
            data = json.loads(report.read_text(encoding="utf-8"))
            cases.append({"case_id": d.name, "text": data.get("text", "")[:120]})
    return jsonify(cases)


@app.post("/api/approve/<case_id>")
def approve(case_id):
    ok = pipeline.decide_approval(case_id, "approve")
    return jsonify(ok=ok)


@app.post("/api/reject/<case_id>")
def reject(case_id):
    ok = pipeline.decide_approval(case_id, "reject")
    return jsonify(ok=ok)


if __name__ == "__main__":
    import os
    if os.environ.get("LOOP_STUB"):
        import dev_stub
        dev_stub.install()
        print("*** STUB AGENTS ENABLED (no real Claude calls) ***")
    app_process.start()
    app.run(port=5050, debug=False)
