(function () {
  "use strict";

  var STORAGE_KEY = "tracebook.case.v1";
  var today = new Date().toISOString().slice(0, 10);
  var demoCase = {
    schemaVersion: 1,
    meta: {
      title: "How notes export works",
      target: "Papertrail Notes (fictional sample)",
      version: "Illustrative demo",
      environment: "Desktop web · Chromium",
      date: today,
      scope: "Illustrative sample only. This product and its observations are fictional; no real application was inspected."
    },
    steps: [
      { id: "S01", action: "Open the export menu", result: "A menu appears with CSV and JSON options.", notes: "Sample UI walkthrough; illustrative only." },
      { id: "S02", action: "Choose “CSV”", result: "A field selection dialog appears before download.", notes: "No network or file behavior is asserted by this sample." },
      { id: "S03", action: "Confirm the export", result: "The demo shows a completion message.", notes: "A real investigation should inspect the downloaded file and capture the relevant source." }
    ],
    evidence: [
      { id: "E01", type: "observed", text: "The export menu displays CSV and JSON options.", source: "Sample screen · export-menu", note: "Fictional screen observation included to demonstrate the format.", stepId: "S01", image: "" },
      { id: "E02", type: "observed", text: "Selecting CSV opens a field selection dialog.", source: "Sample screen · field-dialog", note: "Fictional screen observation included to demonstrate the format.", stepId: "S02", image: "" },
      { id: "E03", type: "inference", text: "The export likely uses a separate serialization step after field selection.", source: "No implementation source attached", note: "This is an example inference, not a verified implementation fact.", stepId: "S02", image: "" },
      { id: "E04", type: "unknown", text: "Does the exported file preserve the same column order as the dialog?", source: "Not checked in this sample", note: "A real case should inspect the output file.", stepId: "S03", image: "" }
    ]
  };

  var state = loadCase();
  var activeFilter = "all";
  var searchQuery = "";
  var saveTimer = null;
  var toastTimer = null;
  var el = function (id) { return document.getElementById(id); };

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function loadCase() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return normalizeCase(JSON.parse(saved));
    } catch (err) { /* A fresh case is safer than partially parsing corrupt local data. */ }
    return clone(demoCase);
  }
  function normalizeCase(value) {
    if (!value || !value.meta || !Array.isArray(value.steps) || !Array.isArray(value.evidence)) throw new Error("Invalid case file");
    return {
      schemaVersion: 1,
      meta: {
        title: String(value.meta.title || "Untitled investigation"),
        target: String(value.meta.target || ""),
        version: String(value.meta.version || ""),
        environment: String(value.meta.environment || ""),
        date: String(value.meta.date || today),
        scope: String(value.meta.scope || "")
      },
      steps: value.steps.map(function (step, index) {
        return { id: String(step.id || ("S" + String(index + 1).padStart(2, "0"))), action: String(step.action || ""), result: String(step.result || ""), notes: String(step.notes || "") };
      }),
      evidence: value.evidence.map(function (item, index) {
        var type = ["observed", "inference", "unknown"].indexOf(item.type) >= 0 ? item.type : "unknown";
        return { id: String(item.id || ("E" + String(index + 1).padStart(2, "0"))), type: type, text: String(item.text || ""), source: String(item.source || ""), note: String(item.note || ""), stepId: String(item.stepId || ""), image: typeof item.image === "string" ? item.image : "" };
      })
    };
  }
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[char];
    });
  }
  function safeLink(value) {
    try {
      var url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
    } catch (err) { return ""; }
  }
  function paragraph(value) { return esc(value).replace(/\n/g, "<br>"); }
  function byId(id) { return state.evidence.find(function (item) { return item.id === id; }); }
  function stepById(id) { return state.steps.find(function (step) { return step.id === id; }); }
  function evidenceForStep(stepId) { return state.evidence.filter(function (item) { return item.stepId === stepId; }); }
  function nextId(prefix, records) {
    var max = records.reduce(function (highest, record) {
      var match = record.id.match(/(\d+)$/);
      return match ? Math.max(highest, Number(match[1])) : highest;
    }, 0);
    return prefix + String(max + 1).padStart(2, "0");
  }
  function showToast(message) {
    var box = el("toast");
    box.textContent = message;
    box.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.classList.remove("show"); }, 2300);
  }
  function scheduleSave() {
    el("saveState").innerHTML = "<i></i> Saving…";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        el("saveState").innerHTML = "<i></i> Saved locally";
      } catch (err) {
        el("saveState").innerHTML = "<i style=\"background:#c87458\"></i> Storage full — export backup";
        showToast("This browser is low on storage. Export a JSON backup.");
      }
    }, 220);
  }
  function updateMetaFromForm() {
    state.meta.title = el("caseTitle").value.trim() || "Untitled investigation";
    state.meta.target = el("caseTarget").value.trim();
    state.meta.version = el("caseVersion").value.trim();
    state.meta.environment = el("caseEnvironment").value.trim();
    state.meta.date = el("caseDateInput").value || today;
    state.meta.scope = el("caseScope").value.trim();
    el("crumbTitle").textContent = state.meta.title;
    scheduleSave();
    renderStats();
    renderReport();
  }
  function fillMeta() {
    el("caseTitle").value = state.meta.title;
    el("caseTarget").value = state.meta.target;
    el("caseVersion").value = state.meta.version;
    el("caseEnvironment").value = state.meta.environment;
    el("caseDateInput").value = state.meta.date;
    el("caseScope").value = state.meta.scope;
    el("crumbTitle").textContent = state.meta.title;
    el("caseDate").textContent = state.meta.date === today ? "TODAY" : state.meta.date.toUpperCase();
  }
  function renderStats() {
    var observed = state.evidence.filter(function (item) { return item.type === "observed"; }).length;
    var inferences = state.evidence.filter(function (item) { return item.type === "inference"; }).length;
    var unknowns = state.evidence.filter(function (item) { return item.type === "unknown"; }).length;
    var cited = state.evidence.filter(function (item) { return item.source.trim() && item.source.toLowerCase() !== "not yet known" && item.source.toLowerCase() !== "not checked in this sample"; }).length;
    var coverage = state.evidence.length ? Math.round((cited / state.evidence.length) * 100) : 0;
    var stats = [
      ["↳", state.steps.length, "Flow steps"],
      ["⌕", observed, "Observed facts"],
      ["◇", inferences, "Inferences"],
      ["?", unknowns, "Open questions"]
    ];
    el("statsGrid").innerHTML = stats.map(function (item) {
      return "<div class=\"stat-card\"><span class=\"stat-icon\">" + item[0] + "</span><span class=\"stat-copy\"><strong>" + item[1] + "</strong><span>" + item[2] + "</span></span></div>";
    }).join("");
    el("stepCount").textContent = String(state.steps.length).padStart(2, "0");
    el("evidenceCount").textContent = String(state.evidence.length).padStart(2, "0");
    el("coverageNumber").textContent = coverage + "%";
    el("coverageLabel").textContent = "findings with a source";
    el("coverageBar").style.width = coverage + "%";
    el("unknownCount").textContent = String(unknowns);
    el("scopeCheck").textContent = state.meta.scope ? "Done" : "Add scope";
    el("filterAll").textContent = String(state.evidence.length);
    el("filterObserved").textContent = String(observed);
    el("filterInference").textContent = String(inferences);
    el("filterUnknown").textContent = String(unknowns);
  }
  function renderStepRow(step, index, full) {
    var linked = evidenceForStep(step.id);
    var chips = linked.map(function (item) { return "<span class=\"evidence-chip\">" + esc(item.id) + " · " + esc(item.type) + "</span>"; }).join("");
    if (full) {
      return "<div class=\"full-flow-row\"><div class=\"flow-card action\"><span class=\"flow-card-label\">USER ACTION · " + esc(step.id) + "</span><h3>" + esc(step.action || "Action not described") + "</h3><p>" + paragraph(step.notes || "No additional conditions recorded.") + "</p></div><div class=\"flow-arrow\" aria-hidden=\"true\">→</div><div class=\"flow-card result\"><span class=\"flow-card-label\">OBSERVED RESULT</span><h3>" + esc(step.result || "Result not recorded") + "</h3><div class=\"evidence-chip-row\">" + (chips || "<span class=\"evidence-chip\">No evidence linked</span>") + "</div></div></div>";
    }
    return "<div class=\"flow-row\"><span class=\"step-index\">" + String(index + 1).padStart(2, "0") + "</span><div class=\"flow-body\"><div class=\"flow-step-title\"><span>" + esc(step.action || "Action not described") + "</span><small>" + esc(step.id) + "</small></div><p class=\"flow-result\">" + paragraph(step.result || "Result not recorded") + "</p>" + (chips ? "<div class=\"evidence-chip-row\">" + chips + "</div>" : "") + "</div></div>";
  }
  function renderFinding(item) {
    var step = item.stepId ? stepById(item.stepId) : null;
    var source = item.source ? "<span>" + esc(item.source) + "</span>" : "";
    return "<div class=\"finding-row\"><span class=\"type-pill " + esc(item.type) + "\">" + esc(item.type) + "</span><div class=\"finding-text\"><strong>" + esc(item.id) + " · " + esc(item.text) + "</strong>" + (item.note ? "<span>" + esc(item.note) + "</span>" : "") + (step ? "<span>Linked to " + esc(step.id) + ": " + esc(step.action) + "</span>" : "") + source + "</div></div>";
  }
  function renderEvidenceCard(item) {
    var sourceLink = safeLink(item.source);
    var source = sourceLink
      ? "<a href=\"" + esc(sourceLink) + "\" target=\"_blank\" rel=\"noopener noreferrer\">" + esc(item.source) + "</a>"
      : "<code>" + esc(item.source || "No source recorded") + "</code>";
    var step = item.stepId ? stepById(item.stepId) : null;
    var haystack = (item.id + " " + item.text + " " + item.source + " " + item.note + " " + (step ? step.action : "")).toLowerCase();
    if (activeFilter !== "all" && item.type !== activeFilter) return "";
    if (searchQuery && haystack.indexOf(searchQuery) < 0) return "";
    return "<article class=\"evidence-card\"><div><span class=\"type-pill " + esc(item.type) + "\">" + esc(item.type) + "</span><div class=\"evidence-id\">" + esc(item.id) + "</div></div><div class=\"evidence-main\"><h3>" + esc(item.text) + "</h3>" + (item.note ? "<p>" + paragraph(item.note) + "</p>" : "") + (step ? "<p>Flow link: " + esc(step.id) + " · " + esc(step.action) + "</p>" : "") + (item.image ? "<img class=\"evidence-image\" src=\"" + item.image + "\" alt=\"Screenshot attached to " + esc(item.id) + "\">" : "") + "</div><div class=\"evidence-source\"><span>Source reference</span>" + source + "</div></article>";
  }
  function renderEvidence() {
    var list = state.evidence.map(renderEvidenceCard).filter(Boolean).join("");
    el("evidenceList").innerHTML = list || "<div class=\"empty-state\">No evidence matches this filter yet.<br>Add a finding or change the search.</div>";
  }
  function renderReport() {
    var evidenceMarkup = state.evidence.map(function (item) {
      var step = item.stepId ? stepById(item.stepId) : null;
      var sourceLink = safeLink(item.source);
      var source = sourceLink ? "<a href=\"" + esc(sourceLink) + "\" rel=\"noopener noreferrer\">" + esc(item.source) + "</a>" : esc(item.source || "No source reference recorded");
      return "<div class=\"report-item\"><span class=\"type-pill " + esc(item.type) + "\">" + esc(item.type) + "</span><h3>" + esc(item.id) + " · " + esc(item.text) + "</h3>" + (item.note ? "<p>" + paragraph(item.note) + "</p>" : "") + "<p><strong>Source:</strong> " + source + (step ? " · <strong>Flow:</strong> " + esc(step.id) : "") + "</p>" + (item.image ? "<img src=\"" + item.image + "\" alt=\"Screenshot attached to " + esc(item.id) + "\">" : "") + "</div>";
    }).join("");
    var stepsMarkup = state.steps.map(function (step, index) {
      return "<div class=\"report-step\"><span>" + String(index + 1).padStart(2, "0") + "</span><div><strong>" + esc(step.action) + "</strong><p>" + paragraph(step.result) + "</p>" + (step.notes ? "<p>" + paragraph(step.notes) + "</p>" : "") + "</div></div>";
    }).join("");
    var unknowns = state.evidence.filter(function (item) { return item.type === "unknown"; });
    var unknownMarkup = unknowns.length
      ? "<ul>" + unknowns.map(function (item) { return "<li>" + esc(item.text) + " (" + esc(item.id) + ")</li>"; }).join("") + "</ul>"
      : "<p>No open questions are recorded. That does not mean the investigation is complete.</p>";
    el("reportPreview").innerHTML =
      "<header class=\"report-header\"><div class=\"report-brand\">TRACEBOOK · INVESTIGATION REPORT</div><h1>" + esc(state.meta.title) + "</h1><div class=\"report-meta\"><span>" + esc(state.meta.target || "Target not recorded") + "</span><span>" + esc(state.meta.version || "Version not recorded") + "</span><span>" + esc(state.meta.environment || "Environment not recorded") + "</span><span>" + esc(state.meta.date) + "</span></div></header>" +
      "<section class=\"report-section\"><h2>Scope and conditions</h2><p>" + paragraph(state.meta.scope || "No authorization or scope statement was recorded.") + "</p></section>" +
      "<section class=\"report-section\"><h2>Feature flow</h2>" + (stepsMarkup || "<p>No flow steps recorded.</p>") + "</section>" +
      "<section class=\"report-section\"><h2>Evidence and findings</h2>" + (evidenceMarkup || "<p>No evidence recorded.</p>") + "</section>" +
      "<section class=\"report-section\"><h2>Open questions</h2>" + unknownMarkup + "</section>" +
      "<p class=\"report-caution\">This report organizes supplied notes; it does not independently verify them. Observations, inferences, and unknowns are labeled separately. Confirm source permissions and remove sensitive data before sharing.</p>";
  }
  function render() {
    fillMeta();
    renderStats();
    el("flowPreview").innerHTML = state.steps.slice(0, 4).map(function (step, index) { return renderStepRow(step, index, false); }).join("") || "<div class=\"empty-state\">No steps yet. Add the first action and its result.</div>";
    el("flowFull").innerHTML = state.steps.map(function (step, index) { return renderStepRow(step, index, true); }).join("") || "<div class=\"empty-state\">No steps yet. Add the first action and its result.</div>";
    el("findingPreview").innerHTML = state.evidence.slice(0, 4).map(renderFinding).join("") || "<div class=\"empty-state\">No findings yet. Add an observation, inference, or unknown.</div>";
    renderEvidence();
    renderReport();
    refreshStepChoices();
  }
  function refreshStepChoices() {
    var select = el("evidenceStep");
    var selected = select.value;
    select.innerHTML = "<option value=\"\">No step linked</option>" + state.steps.map(function (step) {
      return "<option value=\"" + esc(step.id) + "\">" + esc(step.id + " · " + step.action) + "</option>";
    }).join("");
    if (state.steps.some(function (step) { return step.id === selected; })) select.value = selected;
  }
  function switchView(name) {
    document.querySelectorAll("[data-view-panel]").forEach(function (view) { view.classList.toggle("active", view.getAttribute("data-view-panel") === name); });
    document.querySelectorAll(".nav-item").forEach(function (button) { button.classList.toggle("active", button.getAttribute("data-view") === name); });
    if (name === "report") renderReport();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function openDialog(id) { el(id).showModal(); }
  function addStep(action, result, notes) {
    state.steps.push({ id: nextId("S", state.steps), action: action, result: result, notes: notes });
    scheduleSave();
    render();
    showToast("Step added to the flow.");
  }
  function addEvidence(item) {
    item.id = nextId("E", state.evidence);
    state.evidence.push(item);
    scheduleSave();
    render();
    showToast("Evidence saved locally.");
  }
  function downloadFile(name, contents, type) {
    var blob = new Blob([contents], { type: type });
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function slug() {
    return (state.meta.title || "tracebook-case").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tracebook-case";
  }
  function markdownReport() {
    var lines = ["# " + state.meta.title, "", "**Target:** " + (state.meta.target || "Not recorded") + "  ", "**Version:** " + (state.meta.version || "Not recorded") + "  ", "**Environment:** " + (state.meta.environment || "Not recorded") + "  ", "**Date:** " + state.meta.date, "", "## Scope and conditions", "", state.meta.scope || "No scope statement recorded.", "", "## Feature flow", ""];
    if (!state.steps.length) lines.push("No flow steps recorded.", "");
    state.steps.forEach(function (step, index) {
      lines.push((index + 1) + ". **" + step.action + "** — " + step.result);
      if (step.notes) lines.push("   - Notes: " + step.notes);
      lines.push("");
    });
    lines.push("## Evidence and findings", "");
    if (!state.evidence.length) lines.push("No evidence recorded.", "");
    state.evidence.forEach(function (item) {
      lines.push("### " + item.id + " · " + item.type.toUpperCase(), "", item.text, "");
      if (item.note) lines.push(item.note, "");
      lines.push("Source: " + (item.source || "Not recorded") + (item.stepId ? " · Flow step: " + item.stepId : ""));
      if (item.image) lines.push("", "Screenshot attached to the JSON or HTML case export; it is not embedded in this Markdown file.");
      lines.push("");
    });
    lines.push("## Open questions", "");
    var unknowns = state.evidence.filter(function (item) { return item.type === "unknown"; });
    if (!unknowns.length) lines.push("No open questions recorded. This does not prove the investigation is complete.");
    else unknowns.forEach(function (item) { lines.push("- " + item.text + " (" + item.id + ")"); });
    lines.push("", "---", "", "This report organizes supplied notes and does not independently verify them. Remove sensitive material and confirm permissions before sharing.", "");
    return lines.join("\n");
  }
  function exportHtml() {
    renderReport();
    var content = el("reportPreview").innerHTML;
    var styles = "body{font-family:Arial,sans-serif;color:#17231f;background:#f4f3ee;margin:0;padding:32px}.report{max-width:850px;margin:auto;background:#fffefa;border:1px solid #e8e7df;border-radius:12px;padding:48px}.report-header{border-bottom:1px solid #e8e7df;padding-bottom:20px;margin-bottom:20px}.report-brand{color:#6e8d61;font-size:10px;letter-spacing:.14em;font-weight:800}.report h1{font-size:36px;letter-spacing:-.05em;margin:10px 0}.report-meta{display:flex;flex-wrap:wrap;gap:8px 16px;color:#87918a;font-size:12px}.report-section{margin:22px 0}.report-section h2{font-size:16px;padding-bottom:8px;border-bottom:1px solid #eeede7}.report-section p,.report-section li{color:#59675e;font-size:13px;line-height:1.7}.report-step{display:grid;grid-template-columns:28px 1fr;gap:10px;margin:12px 0}.report-step>span{background:#eef4e8;color:#587455;border-radius:7px;padding:6px}.report-step strong{font-size:13px}.report-item{padding:12px 0;border-bottom:1px solid #f0efe9}.report-item img{display:block;max-width:100%;max-height:420px;margin:10px 0;border:1px solid #e8e7df;border-radius:7px}.type-pill{display:inline-block;padding:5px 8px;border-radius:5px;font-size:10px;text-transform:uppercase;font-weight:bold}.observed{background:#eff8e6;color:#48734e}.inference{background:#eef2ff;color:#5c70bb}.unknown{background:#fff5e8;color:#9a6a2e}.report-caution{padding:12px;border-left:3px solid #b0c796;background:#f4f7ee;color:#697869;font-size:12px;line-height:1.6}@media print{body{padding:0;background:#fff}.report{border:0;border-radius:0;padding:0}}";
    var html = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" + esc(state.meta.title) + " — Tracebook report</title><style>" + styles + "</style></head><body><main class=\"report\">" + content + "</main></body></html>";
    downloadFile(slug() + "-report.html", html, "text/html;charset=utf-8");
    showToast("Standalone HTML report exported.");
  }
  function doExport(kind) {
    if (kind === "json") {
      downloadFile(slug() + ".tracebook.json", JSON.stringify(state, null, 2), "application/json;charset=utf-8");
      showToast("Portable case file exported.");
    } else if (kind === "markdown") {
      downloadFile(slug() + ".md", markdownReport(), "text/markdown;charset=utf-8");
      showToast("Markdown report exported.");
    } else if (kind === "html") exportHtml();
  }
  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !file.type.startsWith("image/")) { resolve(""); return; }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("Could not read that image.")); };
      reader.onload = function () {
        var image = new Image();
        image.onerror = function () { reject(new Error("Could not decode that image.")); };
        image.onload = function () {
          var scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
          var canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", .76));
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  function resetNewCase() {
    if (!window.confirm("Start a new blank case? Export the current case first if you want to keep it.")) return;
    state = { schemaVersion: 1, meta: { title: "Untitled feature investigation", target: "", version: "", environment: "", date: today, scope: "" }, steps: [], evidence: [] };
    scheduleSave();
    render();
    switchView("overview");
    showToast("New case started.");
  }

  document.querySelectorAll(".nav-item").forEach(function (button) {
    button.addEventListener("click", function () { switchView(button.getAttribute("data-view")); });
  });
  document.querySelectorAll("[data-open-view]").forEach(function (button) {
    button.addEventListener("click", function () { switchView(button.getAttribute("data-open-view")); });
  });
  document.querySelectorAll("[data-export]").forEach(function (button) {
    button.addEventListener("click", function () { doExport(button.getAttribute("data-export")); });
  });
  ["caseTitle", "caseTarget", "caseVersion", "caseEnvironment", "caseDateInput", "caseScope"].forEach(function (id) {
    el(id).addEventListener("input", updateMetaFromForm);
    el(id).addEventListener("change", updateMetaFromForm);
  });
  el("addEvidenceButton").addEventListener("click", function () { refreshStepChoices(); openDialog("evidenceDialog"); });
  el("addEvidenceButtonPage").addEventListener("click", function () { refreshStepChoices(); openDialog("evidenceDialog"); });
  el("addStepButton").addEventListener("click", function () { openDialog("stepDialog"); });
  el("addStepButtonFlow").addEventListener("click", function () { openDialog("stepDialog"); });
  el("newCaseButton").addEventListener("click", resetNewCase);
  el("aboutButton").addEventListener("click", function () { openDialog("aboutDialog"); });
  el("editScopeButton").addEventListener("click", function () { el("caseScope").focus(); });
  el("exportButton").addEventListener("click", function () { doExport("html"); });
  el("printButton").addEventListener("click", function () { switchView("report"); window.setTimeout(function () { window.print(); }, 180); });
  el("evidenceSearch").addEventListener("input", function (event) { searchQuery = event.target.value.toLowerCase().trim(); renderEvidence(); });
  document.querySelectorAll(".filter-tab").forEach(function (button) {
    button.addEventListener("click", function () {
      activeFilter = button.getAttribute("data-filter");
      document.querySelectorAll(".filter-tab").forEach(function (tab) { tab.classList.toggle("active", tab === button); });
      renderEvidence();
    });
  });
  el("saveStep").addEventListener("click", function (event) {
    event.preventDefault();
    var action = el("stepAction").value.trim();
    var result = el("stepResult").value.trim();
    if (!action || !result) return;
    addStep(action, result, el("stepNotes").value.trim());
    el("stepForm").reset();
    el("stepDialog").close();
  });
  el("saveEvidence").addEventListener("click", async function (event) {
    event.preventDefault();
    var text = el("evidenceText").value.trim();
    if (!text) return;
    var button = el("saveEvidence");
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      var image = await compressImage(el("evidenceImage").files[0]);
      addEvidence({
        type: el("evidenceType").value,
        text: text,
        source: el("evidenceSource").value.trim(),
        note: el("evidenceNote").value.trim(),
        stepId: el("evidenceStep").value,
        image: image
      });
      el("evidenceForm").reset();
      el("evidenceDialog").close();
    } catch (err) {
      showToast(err.message || "Could not attach that image.");
    } finally {
      button.disabled = false;
      button.textContent = "Save evidence";
    }
  });
  el("importButton").addEventListener("click", function () { el("importFile").click(); });
  el("importFile").addEventListener("change", async function () {
    var file = el("importFile").files[0];
    if (!file) return;
    try {
      var imported = normalizeCase(JSON.parse(await file.text()));
      if (!window.confirm("Replace the case currently open in this browser with “" + imported.meta.title + "”? Export the current case first if you need a backup.")) return;
      state = imported;
      scheduleSave();
      render();
      switchView("overview");
      showToast("Case imported.");
    } catch (err) {
      showToast("That file is not a valid Tracebook case.");
    } finally { el("importFile").value = ""; }
  });
  el("workspaceMenu").addEventListener("click", function () {
    if (window.confirm("Load the fictional sample case? Export your current case first if you want to keep it.")) {
      state = clone(demoCase);
      scheduleSave();
      render();
      switchView("overview");
      showToast("Fictional sample loaded.");
    }
  });
  render();
})();
