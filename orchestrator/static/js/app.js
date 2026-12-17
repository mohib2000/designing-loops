const MAIN_STAGES = ["report", "triage", "qa", "planning", "coding", "verify", "approve", "deploy"];

const STAGE_INFO = {
    report: { role: "The bug/feature report a user submitted." },
    triage: { role: "Reads the report (read-only) and classifies it as a bug, a feature, or needs-human." },
    acceptance_criteria: { role: "What Triage proposes must be true once this is fixed. Shown, then passed on automatically." },
    qa: { role: "Writes a new, currently-failing test for the reported behavior. May only create files under tests/." },
    planning: { role: "Reads the failing test and the code (read-only) and proposes the smallest fix." },
    coding: { role: "Implements the planned fix in app code. Never touches tests." },
    verify: { role: "Runs the full test suite. A plain script, not an agent." },
    acceptance_check: { role: "Runs a hidden acceptance suite the agents never saw, to prove the fix is real." },
    approve: { role: "A human reviews the diff before anything is committed." },
    deploy: { role: "Commits, merges into main, and restarts the app." },
    needs_human: { role: "Triage judged this unsafe or too vague to handle automatically." },
    error: { role: "Something in the orchestrator itself went wrong." },
};

let currentCaseId = null;
let eventSource = null;
let isReplayMode = false;
let cardIndex = {};

const nowLine = document.getElementById("now-line");
const stageCards = document.getElementById("stage-cards");
const flowRow = document.getElementById("flow-row");
const attemptBadge = document.getElementById("attempt-badge");
const approvalCard = document.getElementById("approval-card");
const approvalDiff = document.getElementById("approval-diff");

function resetFlow() {
    document.querySelectorAll(".node").forEach((n) => (n.className = "node"));
    document.querySelectorAll(".arrow").forEach((a) => (a.className = "arrow"));
    document.querySelectorAll(".branch").forEach((b) => (b.className = "branch"));
    attemptBadge.textContent = "";
    stageCards.innerHTML = "";
    cardIndex = {};
    approvalCard.style.display = "none";
}

function setNodeStatus(stage, status) {
    const node = document.querySelector(`.node[data-stage="${stage}"]`);
    if (!node) return;
    node.className = "node " + status;
    if (status === "passed") {
        const idx = MAIN_STAGES.indexOf(stage);
        const arrows = document.querySelectorAll(".arrow");
        if (idx >= 0 && arrows[idx]) arrows[idx].classList.add("lit");
    }
}

function lightBranch(stage) {
    const b = document.querySelector(`.branch[data-stage="${stage}"]`);
    if (b) b.classList.add("lit");
}

function renderDetail(detail) {
    if (!detail) return "";
    let html = "";
    if (detail.prompt) {
        html += `<div><strong>Exact prompt given:</strong><pre>${escapeHtml(detail.prompt)}</pre></div>`;
    }
    if (detail.allowed_tools !== undefined) {
        html += `<div><strong>Allowed tools:</strong> ${escapeHtml(detail.allowed_tools || "(none)")}</div>`;
    }
    if (Array.isArray(detail.events) && detail.events.length) {
        html += `<div><strong>What it did:</strong>`;
        detail.events.forEach((e) => {
            if (e.kind === "tool_use") {
                const inputPreview = JSON.stringify(e.input || {}).slice(0, 300);
                html += `<div class="tool-event"><span class="tool-name">${escapeHtml(e.tool)}</span> ${escapeHtml(inputPreview)}</div>`;
            } else if (e.kind === "tool_result") {
                const content = typeof e.content === "string" ? e.content : JSON.stringify(e.content);
                html += `<div class="tool-event">${e.is_error ? "⚠️ " : ""}${escapeHtml((content || "").slice(0, 300))}</div>`;
            } else if (e.kind === "text" && e.text) {
                html += `<div class="tool-event">💬 ${escapeHtml(e.text.slice(0, 300))}</div>`;
            }
        });
        html += `</div>`;
    }
    if (detail.new_test_files) {
        html += `<div><strong>New test file(s):</strong> ${escapeHtml(detail.new_test_files.join(", ") || "none")}</div>`;
    }
    if (detail.violations_reverted && detail.violations_reverted.length) {
        html += `<div><strong>Reverted (outside allowed scope):</strong> ${escapeHtml(detail.violations_reverted.join(", "))}</div>`;
    }
    if (detail.test_violations_reverted && detail.test_violations_reverted.length) {
        html += `<div><strong>Reverted (tried to touch tests/):</strong> ${escapeHtml(detail.test_violations_reverted.join(", "))}</div>`;
    }
    if (detail.pre_fix_test_output) {
        html += `<div><strong>Test output (before fix — expected to fail):</strong><pre>${escapeHtml(detail.pre_fix_test_output.slice(-2000))}</pre></div>`;
    }
    if (detail.output) {
        html += `<div><strong>Output:</strong><pre>${escapeHtml(detail.output.slice(-3000))}</pre></div>`;
    }
    if (detail.final_text) {
        html += `<div><strong>Final message:</strong><pre>${escapeHtml(detail.final_text)}</pre></div>`;
    }
    if (detail.diff) {
        html += `<div><strong>Diff:</strong><pre>${escapeHtml(detail.diff.slice(0, 4000))}</pre></div>`;
    }
    if (detail.acceptance_criteria) {
        html += `<div><strong>Acceptance criteria:</strong><ul>${detail.acceptance_criteria.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul></div>`;
    }
    const metaBits = [];
    if (detail.cost_usd != null) metaBits.push(`$${detail.cost_usd.toFixed(4)}`);
    if (detail.num_turns != null) metaBits.push(`${detail.num_turns} turns`);
    if (detail.timed_out) metaBits.push("TIMED OUT");
    if (metaBits.length) html += `<div class="meta">${metaBits.join(" · ")}</div>`;
    return html;
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function renderCard(event) {
    const key = event.stage + (event.attempt ? `-attempt${event.attempt}` : "");
    let card = cardIndex[key];
    if (!card) {
        card = document.createElement("div");
        card.className = "stage-card";
        card.innerHTML = `
            <div class="head">
                <span class="stage-name"></span>
                <span class="meta"></span>
            </div>
            <div class="summary"></div>
            <div class="role-sentence" style="color:#8b90b8; font-size:0.85rem; margin-top:0.2rem;"></div>
            <div class="details"></div>
        `;
        card.querySelector(".head").addEventListener("click", () => card.classList.toggle("expanded"));
        stageCards.appendChild(card);
        cardIndex[key] = card;
    }
    const wasExpanded = card.classList.contains("expanded");
    card.className = "stage-card " + (event.status || "") + (wasExpanded ? " expanded" : "");
    const label = event.stage.replace(/_/g, " ") + (event.attempt ? ` (attempt ${event.attempt})` : "");
    card.querySelector(".stage-name").textContent = label;
    card.querySelector(".meta").textContent = event.duration_ms ? `${(event.duration_ms / 1000).toFixed(1)}s` : "";
    card.querySelector(".summary").textContent = event.summary || "";
    const info = STAGE_INFO[event.stage];
    card.querySelector(".role-sentence").textContent = info ? info.role : "";
    card.querySelector(".details").innerHTML = renderDetail(event.detail);
}

function handleEvent(event) {
    if (MAIN_STAGES.includes(event.stage)) {
        setNodeStatus(event.stage, event.status === "running" ? "running" : event.status);
    }
    if (event.stage === "needs_human") {
        lightBranch("needs_human");
    }
    if ((event.stage === "coding" || event.stage === "verify") && event.attempt && event.attempt > 1) {
        lightBranch("retry");
        attemptBadge.textContent = `(attempt ${event.attempt})`;
    }
    if (event.summary) {
        nowLine.textContent = event.summary;
    }
    if (event.stage === "approve" && event.status === "waiting_human" && !isReplayMode) {
        approvalCard.style.display = "block";
        approvalDiff.textContent = (event.detail && event.detail.diff) || "(no diff)";
        document.getElementById("approve-btn").onclick = () => decide(event.case_id, "approve");
        document.getElementById("reject-btn").onclick = () => decide(event.case_id, "reject");
    }
    if (event.stage === "done") {
        approvalCard.style.display = "none";
        document.getElementById("submit-btn").disabled = false;
        nowLine.textContent = `Finished: ${event.summary || event.status}`;
    } else {
        renderCard(event);
    }
}

function decide(caseId, decision) {
    fetch(`/api/${decision}/${caseId}`, { method: "POST" }).then(() => {
        approvalCard.style.display = "none";
    });
}

document.getElementById("report-form").addEventListener("submit", (e) => {
    e.preventDefault();
    isReplayMode = false;
    resetFlow();
    document.getElementById("submit-btn").disabled = true;

    const formData = new FormData();
    formData.append("text", document.getElementById("report-text").value);
    const fileInput = document.getElementById("report-screenshot");
    if (fileInput.files[0]) formData.append("screenshot", fileInput.files[0]);

    fetch("/api/report", { method: "POST", body: formData })
        .then((r) => r.json())
        .then((data) => {
            if (data.error) {
                nowLine.textContent = data.error;
                document.getElementById("submit-btn").disabled = false;
                return;
            }
            currentCaseId = data.case_id;
            if (eventSource) eventSource.close();
            eventSource = new EventSource(`/api/stream/${currentCaseId}`);
            eventSource.onmessage = (msg) => handleEvent(JSON.parse(msg.data));
        });
});

function loadCases() {
    fetch("/api/cases")
        .then((r) => r.json())
        .then((cases) => {
            const select = document.getElementById("replay-select");
            select.innerHTML = '<option value="">— pick a case —</option>';
            cases.forEach((c) => {
                const opt = document.createElement("option");
                opt.value = c.case_id;
                opt.textContent = `${c.case_id} — ${c.text}`;
                select.appendChild(opt);
            });
        });
}

document.getElementById("replay-btn").addEventListener("click", () => {
    const caseId = document.getElementById("replay-select").value;
    if (!caseId) return;
    if (eventSource) eventSource.close();
    isReplayMode = true;
    resetFlow();
    nowLine.textContent = "REPLAY — " + caseId;

    fetch(`/api/timeline/${caseId}`)
        .then((r) => r.json())
        .then((events) => {
            let i = 0;
            function step() {
                if (i >= events.length) return;
                handleEvent(events[i]);
                i += 1;
                setTimeout(step, 500);
            }
            step();
        });
});

loadCases();


// Click a stage in the flowchart: open (and scroll to) every card for that stage, retries included.
document.querySelectorAll(".node").forEach((node) => {
    node.style.cursor = "pointer";
    node.addEventListener("click", () => {
        const stage = node.dataset.stage;
        const keys = Object.keys(cardIndex).filter((k) => k === stage || k.startsWith(stage + "-attempt"));
        if (!keys.length) return;
        Object.values(cardIndex).forEach((c) => c.classList.remove("expanded", "pulse-highlight"));
        keys.forEach((k) => cardIndex[k].classList.add("expanded", "pulse-highlight"));
        cardIndex[keys[0]].scrollIntoView({ behavior: "smooth", block: "start" });
        setTimeout(() => keys.forEach((k) => cardIndex[k].classList.remove("pulse-highlight")), 1500);
    });
});
