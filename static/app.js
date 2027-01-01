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
async function loadModelPerformance() {
  try {
    const res = await fetch("/api/model-performance");
    if (!res.ok) return;
    const data = await res.json();

    const label = document.getElementById("best-model-label");
    if (label) {
      label.textContent = `Best: ${data.best_model} (${data.train_size}/${data.test_size} split)`;
    }

    const wrap = document.getElementById("perf-table-wrap");
    if (wrap && Array.isArray(data.models)) {
      const rows = data.models.map((m) => `
        <tr style="${m.name === data.best_model ? "background: rgba(236, 226, 147, 0.16);" : ""}">
          <td style="padding: 6px 8px; border-bottom: 1px solid #e5e7eb;">${m.name}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e5e7eb;">${m.accuracy}%</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e5e7eb;">${m.precision}%</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e5e7eb;">${m.recall}%</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e5e7eb;"><strong>${m.f1_score}%</strong></td>
        </tr>
      `).join("");

      wrap.innerHTML = `
       <table style="width: 100%; border-collapse: collapse; font-size: 0.78rem; text-align: left; color: #1f2937;">
  <thead>
    <tr style="color: #4b5563;">
      <th style="padding: 6px 8px; border-bottom: 1px solid #d1d5db;">Model</th>
      <th style="padding: 6px 8px; border-bottom: 1px solid #d1d5db;">Acc</th>
      <th style="padding: 6px 8px; border-bottom: 1px solid #d1d5db;">Prec</th>
      <th style="padding: 6px 8px; border-bottom: 1px solid #d1d5db;">Rec</th>
      <th style="padding: 6px 8px; border-bottom: 1px solid #d1d5db;">F1</th>
    </tr>
  </thead>
  <tbody>${rows}</tbody>
</table>
      `;
    }

    const cmImg = document.getElementById("cm-chart-img");
    const cmPh = document.getElementById("cm-placeholder");
    if (cmImg && data.charts?.confusion_matrix_chart) {
      cmImg.src = data.charts.confusion_matrix_chart;
      cmImg.style.display = "block";
      if (cmPh) cmPh.style.display = "none";
    }

    const cmpImg = document.getElementById("cmp-chart-img");
    const cmpPh = document.getElementById("cmp-placeholder");
    if (cmpImg && data.charts?.model_comparison_chart) {
      cmpImg.src = data.charts.model_comparison_chart;
      cmpImg.style.display = "block";
      if (cmpPh) cmpPh.style.display = "none";
    }
  } catch (err) {
    console.error("Failed to load model performance:", err);
  }
}

document.addEventListener("DOMContentLoaded", loadModelPerformance);
function initMlVizModal() {
  const openBtn = document.getElementById("open-ml-viz-btn");
  const modal = document.getElementById("ml-viz-modal");
  if (!openBtn || !modal) {
    console.warn("ML Viz Modal missing:", { openBtn, modal });
    return;
  }

  const closeBtn = document.getElementById("ml-viz-close");
  const restartBtn = document.getElementById("ml-viz-restart");
  const prevBtn = document.getElementById("ml-viz-prev");
  const nextBtn = document.getElementById("ml-viz-next");
  const toggleBtn = document.getElementById("ml-viz-toggle");

  const badge = document.getElementById("ml-viz-badge");
  const progress = document.getElementById("ml-viz-progress");
  const stage = document.getElementById("ml-viz-stage");
  const tag = document.getElementById("ml-viz-tag");
  const title = document.getElementById("ml-viz-title");
  const desc = document.getElementById("ml-viz-desc");
  const state = document.getElementById("ml-viz-state");

  let steps = [];
  let idx = 0;
  let timer = null;
  let playing = false;

  function buildSteps(data) {
    const models = Array.isArray(data?.models) ? data.models : [];
    const bestName = data?.best_model || models[0]?.name || "Random Forest";
    const best = models.find((m) => m.name === bestName) || models[0] || {};
    const trainSize = data?.train_size ?? 64;
    const testSize = data?.test_size ?? 16;
    const total = trainSize + testSize;

    const safeBestName = escapeHtml(bestName);
    const safeAcc = escapeHtml(best.accuracy ?? "N/A");
    const safeF1 = escapeHtml(best.f1_score ?? "N/A");
    const tn = Number(best.tn ?? 0);
    const fp = Number(best.fp ?? 0);
    const fn = Number(best.fn ?? 0);
    const tp = Number(best.tp ?? 0);

    return [
      {
        tag: "STEP 1 • DATA SPLIT",
        title: "Splitting Clean & Buggy Code",
        desc: `Your ${total} labeled functions are split 80/20: ${trainSize} for training and ${testSize} held back as an unseen test set.`,
        state: `train_test_split(test_size=0.2)\nTrain: ${trainSize} | Test: ${testSize}`,
        html: `
          <div style="font-size:0.8rem; font-weight:700; margin-bottom:10px; color:#5C4033;">80 / 20 Stratified Split</div>
          <div style="display:flex; height:38px; border-radius:8px; overflow:hidden; border:1px solid #1A1D46;">
            <div style="width:80%; background:#1A1D46; color:#F4F0EB; display:flex; align-items:center; justify-content:center; font-size:0.8rem; font-weight:700;">80% Training (${trainSize})</div>
            <div style="width:20%; background:#B08968; color:#1A1D46; display:flex; align-items:center; justify-content:center; font-size:0.75rem; font-weight:700;">20% (${testSize})</div>
          </div>
          <p style="font-size:0.76rem; color:#5C4033; margin-top:12px;">Stratified split keeps the exact same ratio of Clean and Buggy functions in both sets so the test is fair.</p>`,
      },
      {
        tag: "STEP 2 • TRAINING",
        title: `Training ${models.length || 4} Candidate Models`,
        desc: `All candidate models learn bug patterns from the same ${trainSize} training functions, each using a different strategy.`,
        state: `models.fit(X_train, y_train)\nCandidates: ${models.length}`,
        html: `
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            ${models.map((m) => `
              <div style="border:1px solid #BFA8A2; background:#F4F0EB; border-radius:8px; padding:10px;">
                <div style="font-weight:700; font-size:0.82rem;">${escapeHtml(m.name)}</div>
                <div style="font-size:0.72rem; color:#5C4033; margin-top:4px;">Trained on ${trainSize} rows ✓</div>
              </div>`).join("")}
          </div>`,
      },
      {
        tag: "STEP 3 • EVALUATION RACE",
        title: "Comparing F1-Score on Unseen Code",
        desc: `Every model predicts on the ${testSize} hidden test functions. F1-Score balances Precision (no false alarms) and Recall (catching real bugs).`,
        state: `Scoring on ${testSize} test rows\nMetric: F1-Score (%)`,
        html: `
          <div style="display:flex; flex-direction:column; gap:10px;">
            ${models.map((m) => {
              const score = Math.max(0, Math.min(100, Number(m.f1_score ?? 0)));
              const isBest = m.name === bestName;
              return `
                <div>
                  <div style="display:flex; justify-content:space-between; font-size:0.76rem; margin-bottom:3px;">
                    <strong>${escapeHtml(m.name)}</strong><span>${escapeHtml(m.f1_score ?? "N/A")}% F1</span>
                  </div>
                  <div style="height:18px; background:#E9E2D8; border-radius:6px; overflow:hidden; border:1px solid #BFA8A2;">
                    <div style="width:${score}%; height:100%; background:${isBest ? "#1A1D46" : "#B08968"}; transition:width 0.5s ease;"></div>
                  </div>
                </div>`;
            }).join("")}
          </div>`,
      },
      {
        tag: "STEP 4 • CONFUSION MATRIX",
        title: `Checking ${safeBestName}'s Mistakes`,
        desc: `Out of ${testSize} test functions, ${safeBestName} got ${tn + tp} right with ${fp} false alarms and ${fn} missed bugs.`,
        state: `TN=${tn} | FP=${fp}\nFN=${fn} | TP=${tp}`,
        html: `
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; text-align:center;">
            <div style="background:#1A1D46; color:#F4F0EB; padding:16px; border-radius:8px;"><strong>${tn}</strong><div style="font-size:0.7rem;">True Clean (Correct)</div></div>
            <div style="background:#F4F0EB; color:#1A1D46; padding:16px; border-radius:8px; border:1px solid #BFA8A2;"><strong>${fp}</strong><div style="font-size:0.7rem;">False Alarm</div></div>
            <div style="background:#F4F0EB; color:#1A1D46; padding:16px; border-radius:8px; border:1px solid #BFA8A2;"><strong>${fn}</strong><div style="font-size:0.7rem;">Missed Bug</div></div>
            <div style="background:#B08968; color:#1A1D46; padding:16px; border-radius:8px;"><strong>${tp}</strong><div style="font-size:0.7rem;">True Bug (Caught)</div></div>
          </div>`,
      },
      {
        tag: "STEP 5 • SELECTION BASIS",
        title: `Why ${safeBestName} Was Chosen`,
        desc: "Highest F1-Score wins. If two models tie, Random Forest fits code analysis best: natural 0–100% tree-voting risk, no scaling needed, and rule-based logic.",
        state: `Winner: ${bestName}\nAcc: ${safeAcc}% | F1: ${safeF1}%`,
        html: `
          <ul style="margin:0; padding-left:18px; font-size:0.8rem; line-height:1.7; color:#1A1D46;">
            <li><strong>Top F1-Score:</strong> ${safeF1}%</li>
            <li><strong>Real Risk %:</strong> Votes across decision trees</li>
            <li><strong>No Scaling Needed:</strong> Handles mixed code metrics natively</li>
            <li><strong>IF-THEN Logic:</strong> Matches real bug patterns</li>
          </ul>`,
      },
      {
        tag: "STEP 6 • DEPLOYED",
        title: "Saved & Ready for Live Scans",
        desc: `The winning ${safeBestName} model is retrained on all ${total} rows, saved to best_model.pkl, and used every time you click Run Analysis.`,
        state: `joblib.dump(best_model.pkl)\nStatus: ACTIVE`,
        html: `
          <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; height:170px; text-align:center;">
            <div style="background:#1A1D46; color:#F4F0EB; padding:14px 22px; border-radius:10px; font-weight:700; font-size:0.95rem;">best_model.pkl → ${safeBestName}</div>
            <div style="margin-top:10px; font-size:0.78rem; color:#5C4033;">Now powering live ML Bug Risk Scores in your analyzer.</div>
          </div>`,
      },
    ];
  }

  function render() {
    if (!steps.length) return;
    const s = steps[idx];
    if (badge) badge.textContent = `Step ${idx + 1} of ${steps.length}`;
    if (progress) progress.style.width = `${((idx + 1) / steps.length) * 100}%`;
    if (tag) tag.textContent = s.tag;
    if (title) title.textContent = s.title;
    if (desc) desc.textContent = s.desc;
    if (state) state.innerText = s.state;
    if (stage) stage.innerHTML = s.html;
  }

  function stopAuto() {
    if (timer) clearInterval(timer);
    timer = null;
    playing = false;
    if (toggleBtn) toggleBtn.textContent = "Play";
  }

  function startAuto() {
    stopAuto();
    if (!steps.length) return;
    playing = true;
    if (toggleBtn) toggleBtn.textContent = "Pause";
    timer = setInterval(() => {
      if (idx < steps.length - 1) {
        idx += 1;
        render();
      } else {
        stopAuto();
      }
    }, 3200);
  }

  function closeModal() {
    stopAuto();
    modal.hidden = true;
  }

  openBtn.addEventListener("click", async () => {
    modal.hidden = false;
    if (stage) {
      stage.innerHTML = `<div style="font-size:0.82rem; color:#5C4033;">Loading model metrics...</div>`;
    }
    try {
      const res = await fetch("/api/model-performance");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      steps = buildSteps(data);
      idx = 0;
      render();
      startAuto();
    } catch (err) {
      console.error("Failed to load model performance:", err);
      stopAuto();
      if (stage) {
        stage.innerHTML = `<div style="color:#B8323A; font-size:0.85rem;">Error loading metrics: ${escapeHtml(err.message)}</div>`;
      }
    }
  });

  if (closeBtn) closeBtn.addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });

  if (restartBtn) {
    restartBtn.addEventListener("click", () => {
      idx = 0;
      render();
      startAuto();
    });
  }

  if (prevBtn) {
    prevBtn.addEventListener("click", () => {
      stopAuto();
      idx = Math.max(0, idx - 1);
      render();
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener("click", () => {
      stopAuto();
      idx = Math.min(steps.length - 1, idx + 1);
      render();
    });
  }

  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => (playing ? stopAuto() : startAuto()));
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.hidden) closeModal();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initMlVizModal);
} else {
  initMlVizModal();
}