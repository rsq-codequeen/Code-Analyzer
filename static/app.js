// File explorer & Editor DOM elements
const fileListEl = document.getElementById("file-list");
const createFileBtn = document.getElementById("create-file-btn");
const uploadFileBtn = document.getElementById("upload-file-btn");
const fileUploadInput = document.getElementById("file-upload-input");
const activeTabNameEl = document.querySelector('.view-tab[data-view="original"]');
const saveFileBtn = document.getElementById("save-file-btn");
const fileSaveStatus = document.getElementById("file-save-status");

const codeEditor = document.getElementById("code-editor");
const highlightBackdrop = document.getElementById("code-highlight-backdrop");
const lineNumbers = document.getElementById("line-numbers");
const analyzeBtn = document.getElementById("analyze-btn");
const copyCorrectedBtn = document.getElementById("copy-corrected-btn");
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

// Tree & Big Code Tooltip DOM elements
const treeCanvas = document.getElementById("code-tree-chart");
const treePlaceholder = document.getElementById("tree-placeholder");
const bigTooltip = document.getElementById("code-hover-tooltip");
const tooltipTitle = document.getElementById("tooltip-node-title");
const tooltipCode = document.querySelector("#tooltip-code-snippet code");

const customFiles = {};
let allFindings = [];
let activeFilter = "all";
let latestCorrectedCode = "";
let currentTreeData = null;
let positionedNodes = [];
let currentFileName = "untitled.py";
let activeCustomKey = null;

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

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
  originalView.hidden = viewName !== "original";
  correctedView.hidden = viewName !== "corrected";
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
  if (highlightBackdrop) {
    highlightBackdrop.innerHTML = "";
  }
}

function loadFileIntoEditor(fileName, content, tabBtn = null, customKey = null) {
  if (!codeEditor) return;
  currentFileName = fileName;
  activeCustomKey = customKey;
  codeEditor.value = content;
  if (activeTabNameEl) {
    activeTabNameEl.textContent = fileName;
  }
  setActiveTreeButton(tabBtn);
  setSaveState(true);
  clearCodeHighlight();
  syncLineNumbers();
  syncScrollAll();
  setEditorTab("original");
}

function addFileToSidebar(fileName, content) {
  const key = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  customFiles[key] = { name: fileName, content };

  if (!fileListEl) {
    return { key, btn: null };
  }

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tree-item";
  btn.dataset.customKey = key;
  btn.innerHTML = `
    <span class="file-badge amber">PY</span>
    <span>${escapeHtml(fileName)}</span>
  `;

  btn.addEventListener("click", () => {
    loadFileIntoEditor(customFiles[key].name, customFiles[key].content, btn, key);
  });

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
    const firstLine =
      snippet
        .split("\n")
        .map((line) => line.trim())
        .find(Boolean) || "";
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
  codeEditor.scrollTop = Math.max(
    0,
    linesBefore * lineHeight - codeEditor.clientHeight / 3
  );
  syncScrollAll();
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
  const corrected = data.corrected_code || codeEditor.value;
  const fixes = data.applied_fixes || [];

  latestCorrectedCode = corrected;
  if (correctedCodeEl) {
    correctedCodeEl.textContent = corrected;
  }
  if (autofixCountEl) {
    autofixCountEl.textContent = `${fixes.length} ${fixes.length === 1 ? "fix" : "fixes"}`;
  }
  if (!appliedFixesList) return;

  if (!fixes.length) {
    appliedFixesList.innerHTML = `<li>No safe auto-fixes were needed; structural items appear as suggestions.</li>`;
    return;
  }

  appliedFixesList.innerHTML = fixes.map((fix) => `<li>${escapeHtml(fix)}</li>`).join("");
}

function renderPlan(search) {
  if (!planList || !searchSummary) return;

  const steps = search?.steps || [];
  const algo = search?.algorithm || "Planner";
  const cost = search?.total_cost ?? 0;
  searchSummary.textContent = `${algo} • Total Cost: ${cost}`;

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

function renderCharts(charts) {
  if (charts?.risk_chart && riskChart) {
    riskChart.src = charts.risk_chart;
    riskChart.style.display = "block";
    if (riskPlaceholder) riskPlaceholder.style.display = "none";
  }
  if (charts?.cost_chart && costChart) {
    costChart.src = charts.cost_chart;
    costChart.style.display = "block";
    if (costPlaceholder) costPlaceholder.style.display = "none";
  }
}

// --- Vertical Tree Layout, Rendering & Big Code Hover Tooltip ---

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
      r: 8,
    };
    levels[depth].push(entry);
    for (const child of node.children || []) {
      entry.children.push(collect(child, depth + 1));
    }
    return entry;
  }

  const rootEntry = collect(root, 0);
  const totalLevels = Math.max(levels.length, 1);
  const topPad = 24;
  const bottomPad = 34;
  const usableHeight = Math.max(height - topPad - bottomPad, 110);

  levels.forEach((group, depth) => {
    const y =
      totalLevels === 1
        ? topPad + usableHeight / 2
        : topPad + (depth / (totalLevels - 1)) * usableHeight;

    group.forEach((node, idx) => {
      node.x = ((idx + 1) / (group.length + 1)) * width;
      node.y = y;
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
  const width = Math.max(rect.width || 340, 240);
  const height = Math.max(rect.height || 260, 220);

  const dpr = window.devicePixelRatio || 1;
  treeCanvas.width = width * dpr;
  treeCanvas.height = height * dpr;
  treeCanvas.style.width = `${width}px`;
  treeCanvas.style.height = `${height}px`;

  const ctx = treeCanvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  if (!positionedNodes.length) return;

  ctx.strokeStyle = "#484f58";
  ctx.lineWidth = 1.6;
  positionedNodes.forEach((parent) => {
    parent.children.forEach((child) => {
      ctx.beginPath();
      ctx.moveTo(parent.x, parent.y);
      ctx.lineTo(child.x, child.y);
      ctx.stroke();
    });
  });

  ctx.font = '600 10.5px "JetBrains Mono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  positionedNodes.forEach((node) => {
    ctx.beginPath();
    ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
    ctx.fillStyle = node.hasError ? "#f85149" : "#58a6ff";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = node.hasError ? "#ffa198" : "#9ecbff";
    ctx.stroke();

    ctx.fillStyle = node.hasError ? "#ff7b72" : "#e6edf3";
    const clampedX = Math.min(Math.max(node.x, 45), width - 45);
    ctx.fillText(node.name, clampedX, node.y + node.r + 4);
  });
}

function refreshTreeLayout() {
  if (!treeCanvas || !currentTreeData) return;
  if (treePlaceholder) treePlaceholder.style.display = "none";
  treeCanvas.style.display = "block";
  const rect = treeCanvas.parentElement.getBoundingClientRect();
  positionedNodes = layoutTree(
    currentTreeData,
    rect.width || 340,
    rect.height || 260
  );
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
  if (bigTooltip) {
    bigTooltip.hidden = true;
  }
}

// --- Backend Analysis ---

async function runAnalysis() {
  if (statusPill) statusPill.textContent = "Analyzing...";
  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: codeEditor.value,
        filename: currentFileName,
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    allFindings = [
      ...(data.discrepancies || []).map((d) => ({ ...d, category: "discrepancy" })),
      ...(data.code_smells || []).map((s) => ({ ...s, category: "smell" })),
      ...(data.stdlib_hints || []).map((h) => ({ ...h, category: "stdlib" })),
    ];

    if (data.tree) {
      currentTreeData = data.tree;
      refreshTreeLayout();
    }

    clearCodeHighlight();
    renderFindings();
    renderCorrectedOutput(data);
    renderPlan(data.search);
    renderCharts(data.charts);
    if (statusPill) statusPill.textContent = "Updated";
  } catch (err) {
    if (statusPill) statusPill.textContent = "Backend pending";
    if (findingsList) {
      findingsList.innerHTML = `
        <div class="finding-item">
          <div class="finding-top"><span>Waiting for /api/analyze</span><span class="finding-line">Flask</span></div>
          <div>Connect Flask POST /api/analyze to return <code>corrected_code</code>, <code>applied_fixes</code>, suggestions, and charts (${escapeHtml(err.message)}).</div>
        </div>
      `;
    }
  }
}

// --- Event Listeners ---

document.querySelectorAll(".view-tab[data-view]").forEach((tab) => {
  tab.addEventListener("click", () => setEditorTab(tab.dataset.view));
});

if (createFileBtn) {
  createFileBtn.addEventListener("click", () => {
    let fileName = prompt("Enter new file name:", "new_script.py");
    if (!fileName) return;
    fileName = fileName.trim();
    if (!fileName) return;
    if (!fileName.includes(".")) {
      fileName += ".py";
    }

    const starterContent = "";
    const { key, btn } = addFileToSidebar(fileName, starterContent);
    loadFileIntoEditor(fileName, starterContent, btn, key);
    codeEditor?.focus();
  });
}

if (uploadFileBtn && fileUploadInput) {
  uploadFileBtn.addEventListener("click", () => {
    fileUploadInput.click();
  });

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
  pill.addEventListener("click", () => {
    document.querySelectorAll("#filter-pills .pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    activeFilter = pill.dataset.filter;
    renderFindings();
  });
});

if (copyCorrectedBtn) {
  copyCorrectedBtn.addEventListener("click", async () => {
    if (!latestCorrectedCode) return;
    try {
      await navigator.clipboard.writeText(latestCorrectedCode);
      copyCorrectedBtn.textContent = "Copied!";
    } catch {
      copyCorrectedBtn.textContent = "Copy failed";
    }
    setTimeout(() => {
      copyCorrectedBtn.textContent = "Copy Corrected";
    }, 1200);
  });
}

if (saveFileBtn) {
  saveFileBtn.addEventListener("click", saveCurrentFile);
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

    if (clicked) {
      highlightNodeCodeInEditor(clicked);
    }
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

if (analyzeBtn) {
  analyzeBtn.addEventListener("click", runAnalysis);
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

if (window.lucide) {
  lucide.createIcons();
}