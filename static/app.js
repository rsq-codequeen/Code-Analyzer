const fileListEl = document.getElementById("file-list");
const uploadFileBtn = document.getElementById("upload-file-btn");
const fileUploadInput = document.getElementById("file-upload-input");
const activeTabNameEl = document.querySelector('.view-tab[data-view="original"]');

const saveFileBtn = document.getElementById("save-file-btn");
const fileSaveStatus = document.getElementById("file-save-status");
const exportReportBtn = document.getElementById("export-report-btn");

const codeEditor = document.getElementById("code-editor");
const highlightBackdrop = document.getElementById("code-highlight-backdrop");
const lineNumbers = document.getElementById("line-numbers");
const analyzeBtn = document.getElementById("analyze-btn");
const applyCorrectedBtn = document.getElementById("apply-corrected-btn");
const copyPreviewCodeBtn = document.getElementById("copy-preview-code-btn");
const statusPill = document.getElementById("status-pill");
const findingsList = document.getElementById("findings-list");
const planList = document.getElementById("plan-list");
const searchSummary = document.getElementById("search-summary");
const correctedCodeEl = document.querySelector("#corrected-code code");
const appliedFixesList = document.getElementById("applied-fixes-list");
const autofixCountEl = document.getElementById("autofix-count");
const originalView = document.getElementById("original-view");
const correctedView = document.getElementById("corrected-view");

const riskChart = document.getElementById("risk-chart");
const costChart = document.getElementById("cost-chart");
const riskPlaceholder = document.getElementById("risk-placeholder");
const costPlaceholder = document.getElementById("cost-placeholder");

const sumFunctionsEl = document.getElementById("sum-functions");
const sumVariablesEl = document.getElementById("sum-variables");
const sumLoopsEl = document.getElementById("sum-loops");
const sumNestingEl = document.getElementById("sum-nesting");
const sumIssuesEl = document.getElementById("sum-issues");

const analyzerPreloader = document.getElementById("analyzer-preloader");
const preloaderStepText = document.getElementById("preloader-step-text");
const PRELOADER_DURATION_MS = 1500;

const preloaderSteps = [
  "Scanning code structure...",
  "Detecting naming & case issues...",
  "Evaluating code smells...",
  "Computing A* refactor plan...",
];

const treeCanvas = document.getElementById("code-tree-chart");
const treePlaceholder = document.getElementById("tree-placeholder");
const bigTooltip = document.getElementById("code-hover-tooltip");
const tooltipTitle = document.getElementById("tooltip-node-title");
const tooltipCode = document.querySelector("#tooltip-code-snippet code");

const customFiles = {};
let preloaderStepTimer = null;
let allFindings = [];
let activeFilter = "all";
let latestCorrectedCode = "";
let currentTreeData = null;
let positionedNodes = [];
let currentFileName = "untitled.py";
let activeCustomKey = null;
let latestAnalysisData = null;

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// --- Preloader ---

function showAnalyzerPreloader() {
  if (!analyzerPreloader) return;
  let stepIdx = 0;
  if (preloaderStepText) preloaderStepText.textContent = preloaderSteps[0];
  analyzerPreloader.hidden = false;

  clearInterval(preloaderStepTimer);
  preloaderStepTimer = setInterval(() => {
    stepIdx = (stepIdx + 1) % preloaderSteps.length;
    if (preloaderStepText) preloaderStepText.textContent = preloaderSteps[stepIdx];
  }, 450);
}

function hideAnalyzerPreloader() {
  clearInterval(preloaderStepTimer);
  preloaderStepTimer = null;
  if (analyzerPreloader) analyzerPreloader.hidden = true;
}

// --- File & Editor Management ---

function setSaveState(isSaved) {
  if (!fileSaveStatus) return;
  fileSaveStatus.textContent = isSaved ? "Saved" : "Unsaved";
  fileSaveStatus.classList.toggle("saved", isSaved);
  fileSaveStatus.classList.toggle("unsaved", !isSaved);
}

function saveCurrentFile() {
  if (!codeEditor) return;
  if (activeCustomKey && customFiles[activeCustomKey]) {
    customFiles[activeCustomKey].content = codeEditor.value;
    customFiles[activeCustomKey].name = currentFileName;
  }
  setSaveState(true);
}

function setActiveTreeButton(btn) {
  document.querySelectorAll(".tree-item").forEach((b) => b.classList.remove("active"));
  if (btn) btn.classList.add("active");
}

function setEditorTab(viewName) {
  document.querySelectorAll(".view-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.view === viewName);
  });
  if (originalView) originalView.hidden = viewName !== "original";
  if (correctedView) correctedView.hidden = viewName !== "corrected";
  if (viewName === "original") {
    syncLineNumbers();
    syncScrollAll();
  }
}

function syncLineNumbers() {
  if (!codeEditor || !lineNumbers) return;
  const lines = codeEditor.value.split("\n").length;
  lineNumbers.textContent = Array.from({ length: lines }, (_, i) => i + 1).join("\n");
  lineNumbers.scrollTop = codeEditor.scrollTop;
}

function syncScrollAll() {
  if (!codeEditor) return;
  if (lineNumbers) lineNumbers.scrollTop = codeEditor.scrollTop;
  if (highlightBackdrop) {
    highlightBackdrop.scrollTop = codeEditor.scrollTop;
    highlightBackdrop.scrollLeft = codeEditor.scrollLeft;
  }
}

function clearCodeHighlight() {
  if (highlightBackdrop) highlightBackdrop.innerHTML = "";
}

function loadFileIntoEditor(fileName, content, tabBtn = null, customKey = null) {
  if (!codeEditor) return;
  currentFileName = fileName;
  activeCustomKey = customKey;
  codeEditor.value = content;
  if (activeTabNameEl) activeTabNameEl.textContent = fileName;
  setActiveTreeButton(tabBtn);
  setSaveState(true);
  clearCodeHighlight();
  syncLineNumbers();
  syncScrollAll();
  setEditorTab("original");
}

function deleteCustomFile(key, btn) {
  if (!key || !customFiles[key]) return;
  const wasActive = btn?.classList.contains("active");

  delete customFiles[key];
  btn?.remove();

  if (wasActive) {
    const fallbackBtn = document.querySelector(".tree-item[data-custom-key]");
    if (fallbackBtn) {
      fallbackBtn.click();
    } else if (codeEditor) {
      currentFileName = "untitled.py";
      activeCustomKey = null;
      codeEditor.value = "";
      if (activeTabNameEl) activeTabNameEl.textContent = currentFileName;
      setSaveState(true);
      clearCodeHighlight();
      syncLineNumbers();
      syncScrollAll();
    }
  }
}

function addFileToSidebar(fileName, content) {
  const key = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  customFiles[key] = { name: fileName, content };

  if (!fileListEl) return { key, btn: null };

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tree-item";
  btn.dataset.customKey = key;
  btn.innerHTML = `
    <span class="file-badge amber">PY</span>
    <span>${escapeHtml(fileName)}</span>
    <span role="button" tabindex="0" class="file-delete-btn" aria-label="Delete ${escapeHtml(fileName)}" title="Delete file">&times;</span>
  `;

  btn.addEventListener("click", () => {
    loadFileIntoEditor(customFiles[key].name, customFiles[key].content, btn, key);
  });

  const deleteBtn = btn.querySelector(".file-delete-btn");
  if (deleteBtn) {
    deleteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteCustomFile(key, btn);
    });
  }

  fileListEl.appendChild(btn);
  return { key, btn };
}

function highlightNodeCodeInEditor(node) {
  if (!codeEditor || !highlightBackdrop || !node) return;
  setEditorTab("original");

  const fullText = codeEditor.value;
  const snippet = (node.codeSnippet || "").trim();
  if (!snippet) {
    clearCodeHighlight();
    return;
  }

  let startIdx = fullText.indexOf(snippet);
  let matchLen = snippet.length;

  if (startIdx === -1) {
    const firstLine = snippet.split("\n").map((l) => l.trim()).find(Boolean) || "";
    if (firstLine) {
      startIdx = fullText.indexOf(firstLine);
      matchLen = firstLine.length;
    }
  }

  if (startIdx === -1) {
    clearCodeHighlight();
    return;
  }

  const endIdx = startIdx + matchLen;
  const before = escapeHtml(fullText.slice(0, startIdx));
  const target = escapeHtml(fullText.slice(startIdx, endIdx));
  const after = escapeHtml(fullText.slice(endIdx));

  highlightBackdrop.innerHTML = `${before}<mark class="node-code-highlight">${target}</mark>${after}`;

  const linesBefore = fullText.slice(0, startIdx).split("\n").length - 1;
  const lineHeight = parseFloat(getComputedStyle(codeEditor).lineHeight) || 21;
  codeEditor.focus();
  codeEditor.setSelectionRange(startIdx, endIdx);
  codeEditor.scrollTop = Math.max(0, linesBefore * lineHeight - codeEditor.clientHeight / 3);
  syncScrollAll();
}

// --- Renderers (Summary, Findings, Fixes, A* Plan, Matplotlib Charts) ---

function renderCodeSummary(summary) {
  const s = summary || {};
  if (sumFunctionsEl) sumFunctionsEl.textContent = s.functions ?? 0;
  if (sumVariablesEl) sumVariablesEl.textContent = s.variables ?? 0;
  if (sumLoopsEl) sumLoopsEl.textContent = s.loops ?? 0;
  if (sumNestingEl) sumNestingEl.textContent = s.max_nesting ?? 0;
  if (sumIssuesEl) sumIssuesEl.textContent = s.total_issues ?? 0;
}

function syncFilterPillUI(filterValue) {
  activeFilter = filterValue;
  document.querySelectorAll("#filter-pills .pill").forEach((p) => {
    p.classList.toggle("active", p.dataset.filter === filterValue);
  });
  renderFindings();
}

function renderFindings() {
  if (!findingsList) return;
  const filtered =
    activeFilter === "all"
      ? allFindings
      : allFindings.filter((item) => item.category === activeFilter);

  if (!filtered.length) {
    findingsList.innerHTML = `<div class="empty-state">No suggestions in this category.</div>`;
    return;
  }

  findingsList.innerHTML = filtered
    .map(
      (item) => `
      <div class="finding-item ${escapeHtml(item.category)}">
        <div class="finding-top">
          <span>${escapeHtml(item.title)}</span>
          <span class="finding-line">Line ${escapeHtml(item.line ?? "?")}</span>
        </div>
        <div>${escapeHtml(item.detail)}</div>
      </div>
    `
    )
    .join("");
}

function renderCorrectedOutput(data) {
  const corrected = data.corrected_code ?? codeEditor.value;
  const fixes = data.applied_fixes || [];

  latestCorrectedCode = corrected;
  if (correctedCodeEl) correctedCodeEl.textContent = corrected;
  if (autofixCountEl) {
    autofixCountEl.textContent = `${fixes.length} ${fixes.length === 1 ? "fix" : "fixes"}`;
  }
  if (!appliedFixesList) return;

  appliedFixesList.innerHTML = fixes.length
    ? fixes.map((fix) => `<li>${escapeHtml(fix)}</li>`).join("")
    : `<li>No safe auto-fixes were needed; structural items appear as suggestions.</li>`;
}

function renderPlan(search) {
  if (!planList || !searchSummary) return;
  const steps = search?.steps || [];
  const algo = search?.algorithm || "A* Search";
  const cost = search?.total_cost ?? 0;
  const expanded = search?.expanded_nodes ?? 0;
  searchSummary.textContent = `${algo} • Total Cost: ${cost} • Expanded: ${expanded}`;

  if (!steps.length) {
    planList.innerHTML = `<li class="empty-state">No refactoring steps needed or returned.</li>`;
    return;
  }

  planList.innerHTML = steps
    .map(
      (step) =>
        `<li><strong>${escapeHtml(step.target)}</strong>: ${escapeHtml(step.action)} (cost ${escapeHtml(step.cost)})</li>`
    )
    .join("");
}

function setChartImage(imgEl, placeholderEl, src) {
  if (!imgEl) return;
  if (src) {
    imgEl.src = src.startsWith("data:") ? src : `data:image/png;base64,${src}`;
    imgEl.style.display = "block";
    if (placeholderEl) placeholderEl.style.display = "none";
  } else {
    imgEl.style.display = "none";
    if (placeholderEl) placeholderEl.style.display = "block";
  }
}

function renderCharts(charts) {
  const c = charts || {};
  const riskSrc = c.risk_chart || c.risk || c.chart1 || null;
  const costSrc = c.cost_chart || c.cost || c.chart2 || null;

  setChartImage(riskChart, riskPlaceholder, riskSrc);
  setChartImage(costChart, costPlaceholder, costSrc);
}

// --- Interactive AST Code Tree Canvas ---

function truncateLabel(ctx, text, maxWidth) {
  const str = String(text || "");
  if (ctx.measureText(str).width <= maxWidth) return str;
  let trimmed = str;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function layoutTree(root, width, height) {
  const levels = [];

  function collect(node, depth) {
    if (!levels[depth]) levels[depth] = [];
    const entry = {
      name: node.name || "Node",
      hasError: Boolean(node.hasError),
      issue: node.issue || "",
      codeSnippet: node.codeSnippet || "",
      children: [],
      depth,
      x: 0,
      y: 0,
      r: 7,
      maxLabelWidth: 70,
    };
    levels[depth].push(entry);
    for (const child of node.children || []) {
      entry.children.push(collect(child, depth + 1));
    }
    return entry;
  }

  const rootEntry = collect(root, 0);
  const totalLevels = Math.max(levels.length, 1);
  const topPad = 20;
  const bottomPad = 64;
  const usableHeight = Math.max(height - topPad - bottomPad, 160);

  levels.forEach((group, depth) => {
    const baseY =
      totalLevels === 1
        ? topPad + usableHeight / 2
        : topPad + (depth / (totalLevels - 1)) * usableHeight;

    const slotWidth = width / Math.max(group.length, 1);
    const shouldStagger = group.length >= 5 && slotWidth < 80;
    const staggerDrop = Math.min(44, Math.max(32, usableHeight * 0.22));

    group.forEach((node, idx) => {
      node.x = ((idx + 1) / (group.length + 1)) * width;
      node.y =
        shouldStagger && idx % 2 === 1
          ? Math.min(baseY + staggerDrop, height - 36)
          : baseY;
      node.maxLabelWidth = shouldStagger
        ? Math.max(48, slotWidth * 1.15)
        : Math.max(54, slotWidth - 8);
    });
  });

  const flat = [];
  function flatten(n) {
    flat.push(n);
    n.children.forEach(flatten);
  }
  flatten(rootEntry);
  return flat;
}

function drawTree() {
  if (!treeCanvas) return;
  const rect = treeCanvas.parentElement.getBoundingClientRect();
  const width = Math.max(rect.width || 340, 260);
  const baseHeight = Math.max(rect.height || 250, 240);

  const dpr = window.devicePixelRatio || 1;
  treeCanvas.width = width * dpr;
  treeCanvas.height = baseHeight * dpr;
  treeCanvas.style.width = `${width}px`;
  treeCanvas.style.height = `${baseHeight}px`;

  const ctx = treeCanvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, baseHeight);
  if (!positionedNodes.length) return;

  ctx.strokeStyle = "#BFA8A2";
  ctx.lineWidth = 1.5;
  positionedNodes.forEach((parent) => {
    parent.children.forEach((child) => {
      ctx.beginPath();
      ctx.moveTo(parent.x, parent.y);
      ctx.lineTo(child.x, child.y);
      ctx.stroke();
    });
  });

  positionedNodes.forEach((node) => {
    ctx.beginPath();
    ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
    ctx.fillStyle = node.hasError ? "#B8323A" : "#3B3B5E";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = node.hasError ? "#D5B0B0" : "#1A1D46";
    ctx.stroke();
  });

  const fontSize = 10.5;
  ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  positionedNodes.forEach((node) => {
    const label = truncateLabel(ctx, node.name, node.maxLabelWidth);
    const textWidth = ctx.measureText(label).width;
    const padX = 3;
    const labelY = node.y + node.r + 4;
    const clampedX = Math.min(
      Math.max(node.x, textWidth / 2 + padX + 4),
      width - textWidth / 2 - padX - 4
    );

    ctx.fillStyle = "rgba(22, 27, 34, 0.94)";
    ctx.fillRect(clampedX - textWidth / 2 - padX, labelY - 1, textWidth + padX * 2, fontSize + 4);
    ctx.fillStyle = node.hasError ? "#ff7b72" : "#e6edf3";
    ctx.fillText(label, clampedX, labelY);
  });
}

function refreshTreeLayout() {
  if (!treeCanvas || !currentTreeData) return;
  if (treePlaceholder) treePlaceholder.style.display = "none";
  treeCanvas.style.display = "block";
  const rect = treeCanvas.parentElement.getBoundingClientRect();
  const width = Math.max(rect.width || 340, 260);
  const height = Math.max(rect.height || 250, 240);
  positionedNodes = layoutTree(currentTreeData, width, height);
  drawTree();
}

function showBigCodeTooltip(node, mouseEvent) {
  if (!bigTooltip || !tooltipTitle || !tooltipCode || !treeCanvas) return;
  tooltipTitle.textContent = node.hasError
    ? `ERROR: ${node.name}${node.issue ? " — " + node.issue : ""}`
    : `NODE: ${node.name}`;
  tooltipTitle.className = `tooltip-node-title ${node.hasError ? "is-error" : ""}`;
  tooltipCode.textContent = node.codeSnippet || "// No code snippet available";
  bigTooltip.hidden = false;

  const boxRect = treeCanvas.parentElement.getBoundingClientRect();
  const relX = (mouseEvent?.clientX ?? boxRect.left + 12) - boxRect.left + 14;
  const relY = (mouseEvent?.clientY ?? boxRect.top + 12) - boxRect.top + 14;
  const maxLeft = Math.max(8, boxRect.width - bigTooltip.offsetWidth - 10);
  const maxTop = Math.max(8, boxRect.height - bigTooltip.offsetHeight - 10);

  bigTooltip.style.left = `${Math.min(Math.max(8, relX), maxLeft)}px`;
  bigTooltip.style.top = `${Math.min(Math.max(8, relY), maxTop)}px`;
}

function hideBigCodeTooltip() {
  if (bigTooltip) bigTooltip.hidden = true;
}


const emptyInputModal = document.getElementById("empty-input-modal");
const emptyInputModalMessage = document.getElementById("empty-input-modal-message");
const emptyInputOkBtn = document.getElementById("empty-input-ok-btn");

function closeEmptyInputPopup() {
  if (emptyInputModal) {
    emptyInputModal.hidden = true;
  }
  document.removeEventListener("keydown", handleEmptyInputKeydown);
  if (codeEditor) codeEditor.focus();
}

function handleEmptyInputKeydown(e) {
  if (e.key === "Escape" || e.key === "Enter") {
    e.preventDefault();
    closeEmptyInputPopup();
  }
}

function showEmptyInputPopup(
  message = "No input code detected. Please write or upload code before clicking Run Analysis."
) {
  if (!emptyInputModal) {
    alert(message);
    return;
  }
  if (emptyInputModalMessage) {
    emptyInputModalMessage.textContent = message;
  }
  emptyInputModal.hidden = false;
  document.addEventListener("keydown", handleEmptyInputKeydown);
  if (emptyInputOkBtn) emptyInputOkBtn.focus();
}

if (emptyInputOkBtn) {
  emptyInputOkBtn.addEventListener("click", closeEmptyInputPopup);
}

if (emptyInputModal) {
  emptyInputModal.addEventListener("click", (e) => {
    if (e.target === emptyInputModal) {
      closeEmptyInputPopup();
    }
  });
}

async function runAnalysis() {
  const rawCode = codeEditor ? codeEditor.value : "";
  if (!rawCode.trim()) {
    if (statusPill) statusPill.textContent = "No input";
    showEmptyInputPopup("No input code detected. Please write or upload code before clicking Run Analysis.");
    return;
  }

  const preloaderStartedAt = Date.now();
  showAnalyzerPreloader();
  if (statusPill) statusPill.textContent = "Analyzing...";

  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: rawCode,
        filename: currentFileName,
      }),
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const data = await response.json();
    latestAnalysisData = data;
    renderCodeSummary(data.code_summary);

    allFindings = [
      ...(data.discrepancies || []).map((d) => ({ ...d, category: "discrepancy" })),
      ...(data.code_smells || []).map((s) => ({ ...s, category: "smell" })),
      ...(data.stdlib_hints || []).map((h) => ({ ...h, category: "stdlib" })),
    ];

    if (data.tree) {
      currentTreeData = data.tree;
      requestAnimationFrame(() => refreshTreeLayout());
    }

    clearCodeHighlight();
    renderFindings();
    renderCorrectedOutput(data);
    renderPlan(data.search);
    renderCharts(data.charts);
    if (statusPill) statusPill.textContent = "Updated";
  } catch (err) {
    console.error("Analysis failed:", err);
    if (statusPill) statusPill.textContent = "Backend error";
    if (findingsList) {
      findingsList.innerHTML = `
        <div class="finding-item">
          <div class="finding-top"><span>Analysis error</span><span class="finding-line">Client/API</span></div>
          <div>${escapeHtml(err.message)}</div>
        </div>
      `;
    }
  } finally {
    const remaining = PRELOADER_DURATION_MS - (Date.now() - preloaderStartedAt);
    if (remaining > 0) await new Promise((r) => setTimeout(r, remaining));
    hideAnalyzerPreloader();
  }
}

// --- PDF Export ---

function exportPdfReport() {
  const hasCode = Boolean(codeEditor && codeEditor.value.trim());
  if (!latestAnalysisData || !hasCode) {
    if (statusPill) statusPill.textContent = "No report";
    showEmptyInputPopup(
      "No report available because analysis hasn't been run yet. Please enter or upload code and click Run Analysis first."
    );
    return;
  }

  const jsPDFConstructor = window.jspdf?.jsPDF;
  if (!jsPDFConstructor) {
    alert("PDF library failed to load.");
    return;
  }

  const s = latestAnalysisData?.code_summary || {};
  const fixes = latestAnalysisData?.applied_fixes || [];
  const steps = latestAnalysisData?.search?.steps || [];

  const doc = new jsPDFConstructor({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 48;

  function ensureSpace(h = 20) {
    if (y + h > pageHeight - margin) {
      doc.addPage();
      y = 48;
    }
  }

  function addHeading(title) {
    ensureSpace(30);
    y += 6;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(30, 41, 59);
    doc.text(title, margin, y);
    y += 5;
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
  }

  function addLines(lines, indent = 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85);
    for (const raw of lines) {
      for (const wLine of doc.splitTextToSize(String(raw), maxWidth - indent)) {
        ensureSpace(14);
        doc.text(wLine, margin + indent, y);
        y += 14;
      }
    }
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(`Code Analysis Report — ${currentFileName || "Untitled"}`, margin, y);
  y += 20;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${new Date().toLocaleString()}`, margin, y);
  y += 16;

  addHeading("Code Metrics");
  addLines([
    `Functions: ${s.functions ?? 0}  |  Variables: ${s.variables ?? 0}  |  Loops: ${s.loops ?? 0}`,
    `Max Nesting: ${s.max_nesting ?? 0}  |  Total Issues: ${s.total_issues ?? allFindings.length}`,
  ]);

  addHeading("Identified Issues");
  addLines(
    allFindings.length
      ? allFindings.map((f) => `• [${f.category}] ${f.title} (Line ${f.line ?? "?"}) — ${f.detail}`)
      : ["• No issues found."],
    4
  );

  addHeading("Applied Auto-Fixes");
  addLines(fixes.length ? fixes.map((f) => `• ${f}`) : ["• None applied."], 4);

  addHeading("Refactoring Plan (A* Search)");
  addLines(
    steps.length
      ? steps.map((st, i) => `${i + 1}. ${st.target}: ${st.action} (cost ${st.cost})`)
      : ["• No refactoring steps generated."],
    4
  );

  // Embed Matplotlib chart images if rendered
  [
    { el: riskChart, label: "Analysis Overview (Matplotlib)" },
    { el: costChart, label: "Code Metrics (Matplotlib)" },
  ].forEach(({ el, label }) => {
    if (el && el.style.display !== "none" && el.src.startsWith("data:image/png")) {
      const drawW = Math.min(maxWidth, 420);
      const drawH = 190;
      ensureSpace(drawH + 28);
      addHeading(label);
      doc.addImage(el.src, "PNG", margin, y, drawW, drawH);
      y += drawH + 12;
    }
  });

  const safeBaseName = (currentFileName || "report").replace(/\.[^.]+$/, "");
  doc.save(`${safeBaseName}_analysis_report.pdf`);
}
// --- Event Listeners ---

document.querySelectorAll(".view-tab[data-view]").forEach((tab) => {
  tab.addEventListener("click", () => setEditorTab(tab.dataset.view));
});

if (uploadFileBtn && fileUploadInput) {
  uploadFileBtn.addEventListener("click", () => fileUploadInput.click());
  fileUploadInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const { key, btn } = addFileToSidebar(file.name, text);
    loadFileIntoEditor(file.name, text, btn, key);
    fileUploadInput.value = "";
  });
}

document.querySelectorAll("#filter-pills .pill").forEach((pill) => {
  pill.addEventListener("click", () => syncFilterPillUI(pill.dataset.filter));
});

if (applyCorrectedBtn) {
  applyCorrectedBtn.addEventListener("click", () => {
    if (!codeEditor || !latestCorrectedCode) return;
    codeEditor.value = latestCorrectedCode;
    setSaveState(false);
    clearCodeHighlight();
    syncLineNumbers();
    syncScrollAll();
    setEditorTab("original");
  });
}

if (saveFileBtn) saveFileBtn.addEventListener("click", saveCurrentFile);
if (exportReportBtn) exportReportBtn.addEventListener("click", exportPdfReport);
if (analyzeBtn) analyzeBtn.addEventListener("click", runAnalysis);
if (activeTabNameEl) {
  activeTabNameEl.addEventListener("dblclick", () => {
    const nextName = prompt("Rename script:", currentFileName);
    if (nextName && nextName.trim()) {
      currentFileName = nextName.trim();
      activeTabNameEl.textContent = currentFileName;
      if (activeCustomKey && customFiles[activeCustomKey]) {
        customFiles[activeCustomKey].name = currentFileName;
      }
    }
  });
}

if (copyPreviewCodeBtn) {
  copyPreviewCodeBtn.addEventListener("click", async () => {
    const codeText = latestCorrectedCode || correctedCodeEl?.textContent || "";
    if (!codeText) return;
    try {
      await navigator.clipboard.writeText(codeText);
      copyPreviewCodeBtn.title = "Copied!";
    } catch {
      copyPreviewCodeBtn.title = "Copy failed";
    }
    setTimeout(() => {
      copyPreviewCodeBtn.title = "Copy corrected code";
    }, 1200);
  });
}

if (treeCanvas) {
  treeCanvas.addEventListener("mousemove", (e) => {
    const rect = treeCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hovered = positionedNodes.find(
      (node) => Math.hypot(mx - node.x, my - node.y) <= node.r + 6
    );
    if (hovered) {
      treeCanvas.style.cursor = "pointer";
      showBigCodeTooltip(hovered, e);
    } else {
      treeCanvas.style.cursor = "default";
      hideBigCodeTooltip();
    }
  });

  treeCanvas.addEventListener("click", (e) => {
    const rect = treeCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const clicked = positionedNodes.find(
      (node) => Math.hypot(mx - node.x, my - node.y) <= node.r + 7
    );
    if (clicked) highlightNodeCodeInEditor(clicked);
  });

  treeCanvas.addEventListener("mouseleave", hideBigCodeTooltip);
}

window.addEventListener("resize", refreshTreeLayout);

if (codeEditor) {
  codeEditor.addEventListener("input", () => {
    setSaveState(false);
    clearCodeHighlight();
    syncLineNumbers();
    syncScrollAll();
  });
  codeEditor.addEventListener("scroll", syncScrollAll);
  codeEditor.value = "";
  setSaveState(true);
  syncLineNumbers();
  syncScrollAll();
}
