const state = {captures: [], selected: null, importedBytes: 0, diffGeneration: 0};
const MAX_CAPTURES = 12;
const MAX_CAPTURE_BYTES = 40_000_000;
const MAX_SESSION_BYTES = 100_000_000;
const $ = selector => document.querySelector(selector);
const listEl = $("#capture-list");
const fileInput = $("#file-input");
const toastEl = $("#toast");
let toastTimer;

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
}

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null) element.textContent = String(text);
  return element;
}

function cleanText(value, limit = 500) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, limit);
}

function safeCount(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}

function markdownInline(value) {
  return cleanText(value, 1000).replace(/[\\`*_{}\[\]()<>#+.!|]/g, "\\$&");
}

function idFor(capture) {
  return `${capture.capturedAt || "capture"}-${Math.random().toString(36).slice(2, 9)}`;
}

function safeScreenshot(value) {
  return typeof value === "string" && value.length < 16000000 && /^data:image\/png;base64,[a-z0-9+/=]+$/i.test(value) ? value : null;
}

function cleanPageUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "(URL not recorded)";
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.href;
  } catch { return "(URL not recorded)"; }
}

function cleanSourcePath(value) {
  if (typeof value !== "string") return "unknown source";
  const trimmed = value.trim();
  try {
    const url = new URL(trimmed);
    if (url.protocol === "https:" || url.protocol === "http:") return cleanPageUrl(trimmed);
  } catch { /* Source paths are plain text, not links. */ }
  return trimmed.split(/[\\/]+/).filter(part => part && part !== "." && part !== "..").join("/").slice(0, 300) || "unknown source";
}

function cleanEvidence(items) {
  if (!Array.isArray(items)) return [];
  return items.filter(item => item && typeof item === "object" && typeof item.value === "string").slice(0, 12000).map((item, index) => ({
    id: typeof item.id === "string" ? item.id.slice(0, 40) : `I${index + 1}`,
    category: cleanText(typeof item.category === "string" ? item.category : "Finding", 120),
    value: cleanText(item.value),
    source: {path: cleanSourcePath(item.source?.path), line: Number.isInteger(item.source?.line) && item.source.line > 0 ? item.source.line : undefined},
    basis: cleanText(typeof item.basis === "string" ? item.basis : "unspecified evidence", 80)
  }));
}

function validateCapture(data, filename) {
  if (!data || typeof data !== "object") throw new Error(`${filename}: unsupported evidence file.`);
  if (data.format === "rea-workbench.report/v1") {
    const name = cleanText(typeof data.target?.name === "string" ? data.target.name : "Local project", 160) || "Local project";
    const kinds = Array.isArray(data.target?.kind) ? data.target.kind.filter(item => typeof item === "string").map(item => cleanText(item, 80)).slice(0, 12) : [];
    const rawSummary = data.summary && typeof data.summary === "object" ? data.summary : {};
    const fileTypes = {};
    if (rawSummary.fileTypes && typeof rawSummary.fileTypes === "object" && !Array.isArray(rawSummary.fileTypes)) {
      for (const [label, count] of Object.entries(rawSummary.fileTypes).slice(0, 20)) fileTypes[cleanText(label, 80)] = safeCount(count);
    }
    return {
      id: idFor(data), fileName: filename, type: "analysis-report", format: data.format,
      capturedAt: typeof data.generatedAt === "string" ? data.generatedAt : "",
      target: {name, kind: kinds}, summary: {
        filesScanned: safeCount(rawSummary.filesScanned), bytesRead: safeCount(rawSummary.bytesRead),
        evidenceCount: safeCount(rawSummary.evidenceCount), fileTypes
      },
      evidence: cleanEvidence(data.evidence), limitations: Array.isArray(data.limitations) ? data.limitations.filter(item => typeof item === "string").map(item => cleanText(item)).slice(0, 100) : [],
      page: {url: `local://${encodeURIComponent(name)}`, title: `${name} · static analysis`, viewport: {}, document: {}},
      headings: [], controls: [], scripts: [], stylesheets: [], resources: [], nodes: [], coverage: {}, viewportScreenshot: null
    };
  }
  if (data.format !== "rea-workbench.web-capture/v1" || typeof data.page !== "object") throw new Error(`${filename}: expected a REA Workbench report or web capture.`);
  const pageUrl = cleanPageUrl(typeof data.page.url === "string" ? data.page.url : "");
  const headings = Array.isArray(data.headings) ? data.headings.filter(item => item && typeof item.text === "string") : [];
  const controls = Array.isArray(data.controls) ? data.controls.filter(item => item && typeof item === "object") : [];
  const scripts = Array.isArray(data.scripts) ? data.scripts.filter(item => typeof item === "string").map(cleanSourcePath) : [];
  const stylesheets = Array.isArray(data.stylesheets) ? data.stylesheets.filter(item => typeof item === "string").map(cleanSourcePath) : [];
  const resources = Array.isArray(data.resources) ? data.resources.filter(item => item && typeof item === "object").slice(0, 1200) : [];
  const nodes = Array.isArray(data.nodes) ? data.nodes.filter(item => item && typeof item === "object").slice(0, 2200) : [];
  const evidence = cleanEvidence([
    ...headings.map(item => ({category: `Heading H${item.level || "?"}`, value: item.text, source: {path: pageUrl}, basis: "rendered page state"})),
    ...controls.map(item => ({category: "Page control", value: `${item.tag || "control"}${item.type ? ` · ${item.type}` : ""}${item.label ? ` · ${item.label}` : ""}`, source: {path: pageUrl}, basis: "rendered page state"})),
    ...nodes.map(item => ({category: "Rendered element", value: `${item.tag || "element"}${item.role ? ` [${item.role}]` : ""}${item.id ? ` #${item.id}` : ""}${item.classes?.length ? ` .${item.classes.join(".")}` : ""}${item.label ? ` · ${item.label}` : ""} · ${item.bounds?.x ?? "?"},${item.bounds?.y ?? "?"} ${item.bounds?.width ?? "?"}×${item.bounds?.height ?? "?"}`, source: {path: pageUrl}, basis: "rendered page state"})),
    ...resources.map(item => ({category: "Resource timing", value: `${item.type || "resource"} · ${cleanSourcePath(item.url || "unknown")}`, source: {path: pageUrl}, basis: "browser performance metadata"})),
    ...scripts.map(path => ({category: "Script path", value: path, source: {path: pageUrl}, basis: "rendered page inventory"})),
    ...stylesheets.map(path => ({category: "Stylesheet path", value: path, source: {path: pageUrl}, basis: "rendered page inventory"}))
  ]);
  const cleaned = {
    format: data.format,
    type: "web-capture",
    id: idFor(data),
    fileName: filename,
    capturedAt: typeof data.capturedAt === "string" ? data.capturedAt : "",
    page: {
      url: pageUrl,
      title: typeof data.page.title === "string" ? data.page.title : "Untitled page",
      description: typeof data.page.description === "string" ? data.page.description : "",
      language: typeof data.page.language === "string" ? data.page.language : "",
      viewport: data.page.viewport && typeof data.page.viewport === "object" ? data.page.viewport : {},
      document: data.page.document && typeof data.page.document === "object" ? data.page.document : {}
    },
    target: null, summary: {}, evidence, headings, controls, scripts, stylesheets, resources, nodes,
    limitations: Array.isArray(data.limitations) ? data.limitations.filter(item => typeof item === "string").map(item => cleanText(item)).slice(0, 100) : [],
    coverage: data.coverage && typeof data.coverage === "object" ? data.coverage : {},
    viewportScreenshot: safeScreenshot(data.viewportScreenshot)
  };
  return cleaned;
}

async function importFiles(files) {
  let imported = 0;
  for (const file of files) {
    if (state.captures.length >= MAX_CAPTURES) {
      toast(`This tab holds up to ${MAX_CAPTURES} evidence files. Remove one before importing more.`);
      break;
    }
    if (file.size > MAX_CAPTURE_BYTES) {
      toast(`${file.name} is too large to import (40 MB maximum).`);
      continue;
    }
    if (state.importedBytes + file.size > MAX_SESSION_BYTES) {
      toast("This tab has reached its 100 MB evidence budget. Remove captures before importing more.");
      break;
    }
    try {
      const parsed = JSON.parse(await file.text());
      const capture = validateCapture(parsed, file.name);
      capture.sizeBytes = file.size;
      state.captures.push(capture);
      state.importedBytes += file.size;
      imported++;
    } catch (error) {
      toast(error.message || `${file.name}: could not read this JSON file.`);
    }
  }
  if (!imported) return;
  if (!state.selected) state.selected = state.captures[state.captures.length - imported].id;
  render();
  toast(`Imported ${imported} evidence file${imported === 1 ? "" : "s"}.`);
}

function captureLabel(capture) {
  if (capture.type === "analysis-report") return capture.target.kind.join(" + ") || "Static analysis";
  try { return new URL(capture.page.url).hostname + new URL(capture.page.url).pathname; }
  catch { return capture.page.url; }
}

function renderList() {
  listEl.replaceChildren();
  $("#capture-count").textContent = state.captures.length;
  if (!state.captures.length) {
    listEl.append(node("div", "empty-state", "Import a REA Workbench analysis report or browser capture to start."));
    return;
  }
  for (const capture of state.captures) {
    const button = node("button", `capture-item${capture.id === state.selected ? " active" : ""}`);
    button.type = "button";
    button.append(node("strong", "", capture.page.title || "Untitled page"));
    button.append(node("small", "", `${captureLabel(capture)} · ${new Date(capture.capturedAt || Date.now()).toLocaleString()}`));
    button.addEventListener("click", () => { state.selected = capture.id; render(); });
    listEl.append(button);
  }
}

function addMetric(label, value) {
  const metric = node("div", "metric");
  metric.append(node("span", "", label), node("strong", "", value));
  return metric;
}

function renderFindings(capture) {
  const categorySelect = $("#finding-category");
  const previousCategory = categorySelect.value;
  const categories = [...new Set(capture.evidence.map(item => item.category))].sort((a, b) => a.localeCompare(b));
  categorySelect.replaceChildren(new Option("All categories", ""));
  for (const category of categories) categorySelect.add(new Option(category, category));
  if (categories.includes(previousCategory)) categorySelect.value = previousCategory;
  const query = $("#finding-search").value.trim().toLowerCase();
  const selectedCategory = categorySelect.value;
  const filtered = capture.evidence.filter(item => {
    const haystack = `${item.category} ${item.value} ${item.source.path} ${item.source.line || ""} ${item.basis}`.toLowerCase();
    return (!selectedCategory || item.category === selectedCategory) && (!query || haystack.includes(query));
  });
  const results = $("#finding-list");
  results.replaceChildren();
  $("#finding-count").textContent = `${filtered.length.toLocaleString()} / ${capture.evidence.length.toLocaleString()}`;
  if (!filtered.length) {
    results.append(node("div", "visual-note", "No evidence matches these filters."));
    return;
  }
  for (const item of filtered.slice(0, 500)) {
    const row = node("article", "finding-row");
    const main = node("div", "finding-main");
    main.append(node("span", "finding-category", item.category), node("p", "", item.value));
    const location = item.source.line ? `${item.source.path}:${item.source.line}` : item.source.path;
    row.append(main, node("div", "finding-source", `${item.id} · ${location} · ${item.basis}`));
    results.append(row);
  }
  if (filtered.length > 500) results.append(node("div", "visual-note", `Showing the first 500 findings. Narrow the search to inspect the rest.`));
}

function renderDetail(capture) {
  $("#detail-title").textContent = capture.page.title || "Untitled page";
  const urlLink = $("#detail-url");
  urlLink.textContent = capture.type === "analysis-report" ? `Target types: ${capture.target.kind.join(", ") || "unknown"}` : capture.page.url;
  if (capture.type === "analysis-report") urlLink.removeAttribute("href");
  else {
    try {
      const url = new URL(capture.page.url);
      if (url.protocol === "https:" || url.protocol === "http:") urlLink.href = url.href;
      else urlLink.removeAttribute("href");
    } catch { urlLink.removeAttribute("href"); }
  }

  const metrics = $("#summary-grid");
  metrics.replaceChildren();
  const viewport = capture.page.viewport || {};
  const documentSize = capture.page.document || {};
  if (capture.type === "analysis-report") {
    metrics.append(
      addMetric("FILES SCANNED", Number(capture.summary.filesScanned || 0).toLocaleString()),
      addMetric("EVIDENCE ITEMS", capture.evidence.length.toLocaleString()),
      addMetric("BYTES READ", Number(capture.summary.bytesRead || 0).toLocaleString()),
      addMetric("TARGET TYPES", capture.target.kind.length.toLocaleString())
    );
  } else {
    metrics.append(
      addMetric("VIEWPORT", viewport.width && viewport.height ? `${viewport.width} × ${viewport.height}` : "Unknown"),
      addMetric("DOCUMENT HEIGHT", documentSize.height ? `${documentSize.height}px` : "Unknown"),
      addMetric("RENDERED ELEMENTS", capture.nodes.length.toLocaleString()),
      addMetric("RESOURCE PATHS", capture.resources.length.toLocaleString())
    );
  }

  const outline = $("#outline-list");
  outline.replaceChildren();
  $("#outline-count").textContent = `${capture.headings.length} headings`;
  if (!capture.headings.length) outline.append(node("div", "visual-note", capture.type === "analysis-report" ? "Static source analysis does not include rendered page headings." : "No visible headings were recorded. Check the label option in REA Capture."));
  for (const heading of capture.headings) {
    const row = node("div", "outline-row");
    row.append(node("span", "outline-level", `H${heading.level || "?"}`), node("strong", "", `heading`), node("span", "", heading.text));
    outline.append(row);
  }

  const controls = $("#control-list");
  controls.replaceChildren();
  $("#control-count").textContent = `${capture.controls.length} observed`;
  if (!capture.controls.length) controls.append(node("div", "visual-note", capture.type === "analysis-report" ? "Static source analysis does not establish which controls appear at runtime." : "No control labels were recorded."));
  for (const control of capture.controls) {
    const token = node("div", "token");
    token.append(node("b", "", `${control.tag || "control"}${control.type ? ` · ${control.type}` : ""}`));
    if (control.label) token.append(document.createTextNode(` ${control.label}`));
    controls.append(token);
  }

  const shotPanel = $("#screenshot-panel");
  shotPanel.replaceChildren();
  const screenshot = safeScreenshot(capture.viewportScreenshot);
  const width = Number(viewport.width) || 0;
  const height = Number(viewport.height) || 0;
  $("#shot-dimensions").textContent = width && height ? `${width} × ${height}` : "Viewport";
  if (screenshot) {
    const img = document.createElement("img");
    img.alt = "Captured visible viewport";
    img.src = screenshot;
    shotPanel.append(img);
  } else shotPanel.append(node("div", "screenshot-placeholder", capture.type === "analysis-report" ? "Source analysis reports do not contain screenshots." : "This capture has no screenshot. Enable screenshot capture in REA Capture to include one."));

  const assets = $("#asset-list");
  assets.replaceChildren();
  const combined = [
    ...capture.scripts.map(path => ({kind: "script", path})),
    ...capture.stylesheets.map(path => ({kind: "style", path}))
  ];
  $("#asset-count").textContent = `${combined.length} paths`;
  if (!combined.length) assets.append(node("div", "visual-note", "No script or stylesheet paths were recorded."));
  for (const item of combined.slice(0, 200)) assets.append(node("div", "path-row", `[${item.kind}] ${item.path}`));
  if (combined.length > 200) assets.append(node("div", "limit-item", `Showing 200 of ${combined.length} script and stylesheet paths.`));

  const limits = $("#limitations");
  limits.replaceChildren();
  const omitted = Number(capture.coverage?.visibleElementsOmitted) || 0;
  const allLimits = [...capture.limitations];
  if (omitted) allLimits.push(`${omitted.toLocaleString()} rendered elements exceeded the per-capture limit and were omitted.`);
  if (capture.coverage?.elementScanLimitReached) allLimits.push("REA Capture stopped walking the DOM at its safety limit; additional rendered elements may be missing.");
  if (!allLimits.length) allLimits.push("This capture does not contain additional limitations.");
  for (const item of allLimits) limits.append(node("div", "limit-item", item));
  renderFindings(capture);
}

function visualCard(title, imageData) {
  const card = node("div", "visual-card");
  card.append(node("h4", "", title));
  if (imageData) {
    const image = document.createElement("img");
    image.alt = `${title} viewport screenshot`;
    image.src = imageData;
    card.append(image);
  } else card.append(node("div", "screenshot-placeholder", "No screenshot in this capture."));
  return card;
}

function multiset(items) {
  const counts = new Map();
  for (const item of items) counts.set(item, (counts.get(item) || 0) + 1);
  return counts;
}

function diffArrays(beforeItems, afterItems) {
  const before = multiset(beforeItems);
  const after = multiset(afterItems);
  const removed = [];
  const added = [];
  for (const [key, count] of before) for (let n = after.get(key) || 0; n < count; n++) removed.push(key);
  for (const [key, count] of after) for (let n = before.get(key) || 0; n < count; n++) added.push(key);
  return {removed, added};
}

function headingKeys(capture) { return capture.headings.map(item => `H${item.level}: ${item.text.trim()}`); }
function controlKeys(capture) { return capture.controls.map(item => `${item.tag || "control"}${item.type ? ` · ${item.type}` : ""}${item.label ? ` · ${item.label.trim()}` : ""}`); }
function resourceKeys(capture) { return capture.resources.map(item => `${item.type || "resource"} · ${item.url || "unknown path"}`); }
function nodeKeys(capture) {
  return capture.nodes.map(item => item.testId ? `[test:${item.testId}] ${item.tag}` : item.id ? `#${item.id} ${item.tag}` : `${item.tag}${item.role ? `[${item.role}]` : ""}.${(item.classes || []).slice(0, 2).join(".")}`);
}
function evidenceKeys(capture) {
  return capture.evidence.map(item => `${item.category} · ${item.value} [${item.source.path}${item.source.line ? `:${item.source.line}` : ""}]`);
}

function renderDiffSection(parent, title, result) {
  const card = node("section", "diff-card");
  card.append(node("h3", "", title));
  const total = result.added.length + result.removed.length;
  if (!total) card.append(node("div", "diff-line", "No difference recorded in this inventory."));
  const maxLines = 12;
  for (const item of result.added.slice(0, maxLines)) {
    const line = node("div", "diff-line");
    line.append(node("span", "added", "+ "), document.createTextNode(item));
    card.append(line);
  }
  for (const item of result.removed.slice(0, maxLines)) {
    const line = node("div", "diff-line");
    line.append(node("span", "removed", "− "), document.createTextNode(item));
    card.append(line);
  }
  if (total > maxLines * 2) card.append(node("div", "diff-line", `Showing a sample of ${total} differences.`));
  parent.append(card);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Screenshot could not be decoded."));
    image.src = src;
  });
}

async function renderPixelDiff(beforeCapture, afterCapture, host, generation) {
  const beforeSrc = safeScreenshot(beforeCapture.viewportScreenshot);
  const afterSrc = safeScreenshot(afterCapture.viewportScreenshot);
  if (!beforeSrc || !afterSrc) {
    host.append(node("div", "visual-note", "Pixel comparison needs screenshots in both captures. You can still compare the recorded page inventories below."));
    return;
  }
  try {
    const [before, after] = await Promise.all([loadImage(beforeSrc), loadImage(afterSrc)]);
    if (generation !== state.diffGeneration) return;
    if (before.naturalWidth !== after.naturalWidth || before.naturalHeight !== after.naturalHeight) {
      host.append(node("div", "visual-note", `The screenshots have different pixel dimensions (${before.naturalWidth} × ${before.naturalHeight} and ${after.naturalWidth} × ${after.naturalHeight}). Compare them side by side; pixel diff is skipped to avoid a misleading result.`));
      return;
    }
    const scale = Math.min(1, Math.sqrt(2400000 / (before.naturalWidth * before.naturalHeight)));
    const width = Math.max(1, Math.round(before.naturalWidth * scale));
    const height = Math.max(1, Math.round(before.naturalHeight * scale));
    const firstCanvas = document.createElement("canvas");
    const secondCanvas = document.createElement("canvas");
    firstCanvas.width = secondCanvas.width = width;
    firstCanvas.height = secondCanvas.height = height;
    const firstContext = firstCanvas.getContext("2d", {willReadFrequently: true});
    const secondContext = secondCanvas.getContext("2d", {willReadFrequently: true});
    firstContext.drawImage(before, 0, 0, width, height);
    secondContext.drawImage(after, 0, 0, width, height);
    const firstPixels = firstContext.getImageData(0, 0, width, height).data;
    const secondPixels = secondContext.getImageData(0, 0, width, height).data;
    const output = document.createElement("canvas");
    output.width = width;
    output.height = height;
    const outputContext = output.getContext("2d");
    const diffPixels = outputContext.createImageData(width, height);
    let changed = 0;
    for (let i = 0; i < firstPixels.length; i += 4) {
      const distance = Math.abs(firstPixels[i] - secondPixels[i]) + Math.abs(firstPixels[i + 1] - secondPixels[i + 1]) + Math.abs(firstPixels[i + 2] - secondPixels[i + 2]);
      if (distance > 72) {
        changed++;
        diffPixels.data[i] = 230;
        diffPixels.data[i + 1] = 52;
        diffPixels.data[i + 2] = 89;
        diffPixels.data[i + 3] = 210;
      } else {
        const gray = Math.round((firstPixels[i] + firstPixels[i + 1] + firstPixels[i + 2]) / 3);
        diffPixels.data[i] = diffPixels.data[i + 1] = diffPixels.data[i + 2] = gray;
        diffPixels.data[i + 3] = 80;
      }
    }
    outputContext.putImageData(diffPixels, 0, 0);
    const card = node("div", "visual-card");
    card.append(node("h4", "", `Pixel overlay · ${((changed / (width * height)) * 100).toFixed(1)}% changed above threshold`), output);
    host.append(card);
    if (scale < 1) host.append(node("div", "visual-note", `Pixel comparison was downsampled to ${width} × ${height} to keep processing local and bounded. This is a visual hint, not a semantic judgment.`));
  } catch (error) {
    if (generation === state.diffGeneration) host.append(node("div", "visual-note", error.message));
  }
}

function renderCompareSelectors() {
  const beforeSelect = $("#before-select");
  const afterSelect = $("#after-select");
  const priorBefore = beforeSelect.value;
  const priorAfter = afterSelect.value;
  beforeSelect.replaceChildren();
  afterSelect.replaceChildren();
  for (const capture of state.captures) {
    const label = `${capture.page.title || "Untitled"} — ${captureLabel(capture)}`;
    const beforeOption = new Option(label, capture.id);
    const afterOption = new Option(label, capture.id);
    beforeSelect.add(beforeOption);
    afterSelect.add(afterOption);
  }
  beforeSelect.value = state.captures.some(capture => capture.id === priorBefore) ? priorBefore : state.captures[0].id;
  afterSelect.value = state.captures.some(capture => capture.id === priorAfter) ? priorAfter : state.captures[1].id;
}

function renderCompare() {
  const generation = ++state.diffGeneration;
  const before = state.captures.find(capture => capture.id === $("#before-select").value) || state.captures[0];
  const after = state.captures.find(capture => capture.id === $("#after-select").value) || state.captures[1];
  if (!before || !after) return;
  const visual = $("#visual-diff");
  visual.replaceChildren();
  visual.append(visualCard(`Before · ${before.page.viewport?.width || "?"} × ${before.page.viewport?.height || "?"}`, safeScreenshot(before.viewportScreenshot)));
  visual.append(visualCard(`After · ${after.page.viewport?.width || "?"} × ${after.page.viewport?.height || "?"}`, safeScreenshot(after.viewportScreenshot)));
  void renderPixelDiff(before, after, visual, generation);

  const diff = $("#diff-results");
  diff.replaceChildren();
  if (before.type === "web-capture" || after.type === "web-capture") {
    renderDiffSection(diff, "Visible headings", diffArrays(headingKeys(before), headingKeys(after)));
    renderDiffSection(diff, "Controls and labels", diffArrays(controlKeys(before), controlKeys(after)));
    renderDiffSection(diff, "Observed resource paths", diffArrays(resourceKeys(before), resourceKeys(after)));
    renderDiffSection(diff, "Captured element signatures", diffArrays(nodeKeys(before), nodeKeys(after)));
  }
  renderDiffSection(diff, "Source-linked evidence", diffArrays(evidenceKeys(before), evidenceKeys(after)));
  const omissions = [before, after].map(capture => Number(capture.coverage?.visibleElementsOmitted) || 0);
  const scanTruncated = [before, after].some(capture => capture.coverage?.elementScanLimitReached);
  const hasLimits = [before, after].some(capture => capture.limitations.length > 0);
  const note = omissions.some(Boolean) || scanTruncated
    ? `Some visible elements exceeded capture limits (${omissions[0]} known omitted before, ${omissions[1]} known omitted after${scanTruncated ? "; at least one DOM scan also stopped at its safety limit" : ""}). Missing entries cannot be treated as proof that an element was removed.`
    : hasLimits
      ? "One or both evidence files report coverage limits. Read their limits before treating a missing finding as proof that behavior or a source pattern is absent."
      : "Inventory differences only describe recorded items. A missing item is not proof of a site-wide or server-side change.";
  diff.append(node("div", "visual-note", note));
  $("#brief-panel").hidden = true;
}

function inferLayout(capture) {
  if (capture.type !== "web-capture") return "No rendered-page style evidence is available in this static source report.";
  const counts = {flex: 0, grid: 0};
  for (const entry of capture.nodes) {
    const layout = entry.style?.layout;
    if (layout === "flex" || layout === "inline-flex") counts.flex++;
    if (layout === "grid" || layout === "inline-grid") counts.grid++;
  }
  return `Recorded computed styles show ${counts.flex} visible flex containers and ${counts.grid} visible grid containers in this capture. This is a page-state observation, not a complete component or framework inventory.`;
}

function buildBrief(before, after) {
  const findings = diffArrays(evidenceKeys(before), evidenceKeys(after));
  const evidenceLines = (capture, label) => [
    `### ${label} · ${capture.type === "analysis-report" ? "static source report" : "rendered browser capture"}`,
    ...(capture.evidence.length ? capture.evidence.slice(0, 80).map(item => `- **${markdownInline(item.category)}** · Evidence ${markdownInline(item.id)}: ${markdownInline(item.value)} — ${markdownInline(item.source.path)}${item.source.line ? `:${item.source.line}` : ""} (${markdownInline(item.basis)})`) : [`- No findings recorded.`]),
    ...(capture.evidence.length > 80 ? [`- ${capture.evidence.length - 80} more findings remain in the imported evidence file.`] : [])
  ];
  const types = capture => capture.type === "analysis-report" ? capture.target.kind.join(", ") || "unknown target" : "web page";
  const sourceCoverage = capture => Object.entries(capture.summary.fileTypes || {}).map(([name, count]) => `${markdownInline(name)} ${count}`).join(", ") || "file type inventory unavailable";
  const limits = [...new Set([...before.limitations, ...after.limitations])];
  const webSection = before.type === "web-capture" || after.type === "web-capture";
  const lines = [
    `# REA evidence-led implementation brief`,
    ``,
    `## Scope`,
    `Use the two supplied REA evidence files to plan a lawful reconstruction or improvement. Treat source-backed observations as evidence, static route strings as candidates, and unobserved behavior as an open question. Use original or licensed assets.`,
    ``,
    `## Evidence inputs`,
    `- Before: **${markdownInline(before.page.title)}** · ${markdownInline(types(before))} · ${markdownInline(before.fileName)} · ${markdownInline(before.capturedAt || "timestamp unavailable")}`,
    `- After: **${markdownInline(after.page.title)}** · ${markdownInline(types(after))} · ${markdownInline(after.fileName)} · ${markdownInline(after.capturedAt || "timestamp unavailable")}`,
    `- ${before.evidence.length} findings before; ${after.evidence.length} after.`,
    ...(before.type === "analysis-report" ? [`- Before scan summary: ${before.summary.filesScanned} files, ${before.summary.bytesRead} bytes read; file types: ${sourceCoverage(before)}.`] : [`- Before viewport: ${before.page.viewport?.width || "?"} × ${before.page.viewport?.height || "?"}; document height ${before.page.document?.height || "?"} px.`]),
    ...(after.type === "analysis-report" ? [`- After scan summary: ${after.summary.filesScanned} files, ${after.summary.bytesRead} bytes read; file types: ${sourceCoverage(after)}.`] : [`- After viewport: ${after.page.viewport?.width || "?"} × ${after.page.viewport?.height || "?"}; document height ${after.page.document?.height || "?"} px.`]),
    ``,
    `## Findings with source references`,
    ...evidenceLines(before, "Before"),
    ...evidenceLines(after, "After"),
    ``,
    `## Recorded differences`,
    ...(findings.added.length ? findings.added.slice(0, 100).map(item => `- Added after: ${markdownInline(item)}`) : []),
    ...(findings.removed.length ? findings.removed.slice(0, 100).map(item => `- Not recorded after: ${markdownInline(item)}`) : []),
    ...(!findings.added.length && !findings.removed.length ? [`- No difference in the recorded evidence inventory.`] : []),
    ``,
    `## Interpretation`,
    `- ${inferLayout(after)}`,
    ``,
    `## Unknowns and limits`,
    ...limits.map(item => `- ${markdownInline(item)}`),
    `- These inputs do not establish hidden server behavior, private prompts, or behavior in pages and states that were not inspected.`,
    ...(webSection ? [`- Browser resource timing is not a full request/response log. Pixel differences mark changed colors; they do not explain why a page changed.`] : []),
    `- Check the coverage fields before interpreting a missing finding as evidence that behavior or a source pattern is absent.`,
    ``,
    `## Next implementation steps`,
    `1. Map each requested feature to the evidence IDs and source locations above.`,
    `2. Implement only behavior supported by the observed evidence; list assumptions separately.`,
    `3. Capture or analyze the updated version and compare a fresh report.`,
    ``,
    `## Evidence files`,
    `- Before: ${markdownInline(before.fileName)}`,
    `- After: ${markdownInline(after.fileName)}`
  ];
  return lines.join("\n");
}

function render() {
  renderList();
  const selected = state.captures.find(capture => capture.id === state.selected);
  $("#welcome-panel").hidden = Boolean(selected);
  $("#detail-panel").hidden = !selected;
  $("#compare-panel").hidden = state.captures.length < 2;
  if (selected) renderDetail(selected);
  if (state.captures.length >= 2) {
    renderCompareSelectors();
    renderCompare();
  }
}

fileInput.addEventListener("change", event => {
  void importFiles(Array.from(event.target.files || []));
  event.target.value = "";
});

$("#dropzone").addEventListener("dragover", event => { event.preventDefault(); event.currentTarget.classList.add("drag"); });
$("#dropzone").addEventListener("dragleave", event => event.currentTarget.classList.remove("drag"));
$("#dropzone").addEventListener("drop", event => {
  event.preventDefault();
  event.currentTarget.classList.remove("drag");
  void importFiles(Array.from(event.dataTransfer.files || []));
});

$("#remove-button").addEventListener("click", () => {
  const removed = state.captures.find(capture => capture.id === state.selected);
  state.importedBytes = Math.max(0, state.importedBytes - (removed?.sizeBytes || 0));
  state.captures = state.captures.filter(capture => capture.id !== state.selected);
  state.diffGeneration++;
  state.selected = state.captures[0]?.id || null;
  render();
});

$("#before-select").addEventListener("change", renderCompare);
$("#after-select").addEventListener("change", renderCompare);
$("#brief-button").addEventListener("click", () => {
  const before = state.captures.find(capture => capture.id === $("#before-select").value);
  const after = state.captures.find(capture => capture.id === $("#after-select").value);
  if (!before || !after) return;
  $("#brief-output").value = buildBrief(before, after);
  $("#brief-panel").hidden = false;
  $("#brief-panel").scrollIntoView({behavior: "smooth", block: "start"});
});

$("#copy-brief").addEventListener("click", async () => {
  const field = $("#brief-output");
  try {
    await navigator.clipboard.writeText(field.value);
  } catch {
    field.focus(); field.select(); document.execCommand("copy");
  }
  toast("Brief copied to clipboard.");
});

$("#download-brief").addEventListener("click", () => {
  const blob = new Blob([$("#brief-output").value], {type: "text/markdown;charset=utf-8"});
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "rea-rebuild-studio-brief.md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
});

$("#sample-button").addEventListener("click", () => {
  if (state.captures.length + 2 > MAX_CAPTURES) {
    toast(`Remove captures to keep this tab within the ${MAX_CAPTURES}-file limit.`);
    return;
  }
  const sample = (title, capturedAt, viewport, buttonLabel, heading, color, url) => ({
    format: "rea-workbench.web-capture/v1", capturedAt, page: {url, title, language: "en", viewport: {width: viewport, height: 900}, document: {width: viewport, height: 1340}},
    headings: [{level: 1, text: heading}, {level: 2, text: "Build a calmer workday"}],
    controls: [{tag: "button", type: "button", label: buttonLabel}, {tag: "a", label: "See how it works"}],
    scripts: ["https://demo.example/app.js"], stylesheets: ["https://demo.example/styles.css"], resources: [{type: "script", url: "https://demo.example/app.js"}],
    nodes: [{tag: "main", role: "main", classes: ["page"], style: {layout: "grid", background: color}}, {tag: "button", role: "button", classes: ["cta"], style: {layout: "flex"}}],
    coverage: {visibleElementsObserved: 2, visibleElementsOmitted: 0},
    limitations: ["Fictional sample data. Replace it with captures from a page you are allowed to inspect."]
  });
  const first = validateCapture(sample("Northstar · Home", "2026-12-06T10:00:00.000Z", 1280, "Start free", "Make room for your best work", "rgb(247, 248, 252)", "https://demo.example/home"), "sample-before.rea-workbench.json");
  const second = validateCapture(sample("Northstar · Home", "2026-12-06T10:10:00.000Z", 1280, "Create your workspace", "Make space for your best work", "rgb(244, 246, 251)", "https://demo.example/home"), "sample-after.rea-workbench.json");
  state.captures.push(first, second);
  state.selected = first.id;
  render();
  toast("Loaded fictional sample evidence.");
});

$("#finding-search").addEventListener("input", () => {
  const capture = state.captures.find(item => item.id === state.selected);
  if (capture) renderFindings(capture);
});
$("#finding-category").addEventListener("change", () => {
  const capture = state.captures.find(item => item.id === state.selected);
  if (capture) renderFindings(capture);
});

render();
