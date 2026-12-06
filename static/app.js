// File explorer & Editor DOM elements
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

const sumFunctionsEl = document.getElementById("sum-functions");
const sumVariablesEl = document.getElementById("sum-variables");
const sumLoopsEl = document.getElementById("sum-loops");
const sumNestingEl = document.getElementById("sum-nesting");
const sumIssuesEl = document.getElementById("sum-issues");

// Preloader DOM elements & timing
const analyzerPreloader = document.getElementById("analyzer-preloader");
const preloaderStepText = document.getElementById("preloader-step-text");
const PRELOADER_DURATION_MS = 4500;

const preloaderSteps = [
  "Scanning code structure...",
  "Detecting naming & case issues...",
  "Evaluating code smells...",
  "Computing search refactor plan...",
];

let preloaderStepTimer = null;

function showAnalyzerPreloader() {
  if (!analyzerPreloader) return;
  let stepIdx = 0;
  if (preloaderStepText) {
    preloaderStepText.textContent = preloaderSteps[0];
  }
  analyzerPreloader.hidden = false;

  clearInterval(preloaderStepTimer);
  preloaderStepTimer = setInterval(() => {
    stepIdx = (stepIdx + 1) % preloaderSteps.length;
    if (preloaderStepText) {
      preloaderStepText.textContent = preloaderSteps[stepIdx];
    }
  }, 1050);
}

function hideAnalyzerPreloader() {
  clearInterval(preloaderStepTimer);
  preloaderStepTimer = null;
  if (analyzerPreloader) {
    analyzerPreloader.hidden = true;
  }
}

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
let latestAnalysisData = null;

// Interactive Chart State
let pieChartState = {
  canvas: null,
  segments: [],
  slices: [],
  hoveredIndex: -1,
  tooltipEl: null,
};

let metricChartState = {
  canvas: null,
  bars: [],
  hoveredIndex: -1,
  tooltipEl: null,
};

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

function deleteCustomFile(key, btn) {
  if (!key || !customFiles[key]) return;
  const wasActive = btn?.classList.contains("active");

  delete customFiles[key];
  btn?.remove();

  if (wasActive) {
    const fallbackBtn =
      document.querySelector(".tree-item[data-custom-key]") ||
      document.querySelector(".tree-item[data-sample]") ||
      document.querySelector(".tree-item");

    if (fallbackBtn) {
      fallbackBtn.click();
    } else if (codeEditor) {
      currentFileName = "";
      currentSampleKey = null;
      codeEditor.value = "";
      if (activeTabNameEl) activeTabNameEl.textContent = "";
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
    <button type="button" class="file-delete-btn" aria-label="Delete ${escapeHtml(fileName)}" title="Delete file">&times;</button>
  `;

  btn.addEventListener("click", () => {
    loadFileIntoEditor(customFiles[key].name, customFiles[key].content, btn, null);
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
  const expanded = search?.expanded_nodes ?? 0;
  searchSummary.textContent = `${algo} • Total Cost: ${cost} • Expanded: ${expanded}`;

  if (!steps.length) {
    planList.innerHTML = `<li class="empty-state">No refactoring steps needed or returned.</li>`;
    return;
  }

  planList.innerHTML = steps
    .map((step) => {
      const hasScores =
        step.g_cost !== undefined &&
        step.h_cost !== undefined &&
        step.f_score !== undefined;
      const scoreMeta = hasScores
        ? ` [g=${escapeHtml(step.g_cost)}, h=${escapeHtml(step.h_cost)}, f=${escapeHtml(step.f_score)}]`
        : "";
      return `<li><strong>${escapeHtml(step.target)}</strong>: ${escapeHtml(step.action)} (cost ${escapeHtml(step.cost)})${escapeHtml(scoreMeta)}</li>`;
    })
    .join("");
}

// --- Interactive Pie Chart & Extra Metrics Chart ---

function ensureChartTooltip(container, id) {
  if (!container) return null;
  const computed = getComputedStyle(container);
  if (computed.position === "static") {
    container.style.position = "relative";
  }

  let tip = document.getElementById(id);
  if (!tip) {
    tip = document.createElement("div");
    tip.id = id;
    tip.style.position = "absolute";
    tip.style.pointerEvents = "none";
    tip.style.zIndex = "20";
    tip.style.background = "rgba(13, 17, 23, 0.96)";
    tip.style.border = "1px solid #30363d";
    tip.style.borderRadius = "8px";
    tip.style.padding = "7px 10px";
    tip.style.color = "#e6edf3";
    tip.style.fontSize = "11.5px";
    tip.style.fontFamily = '"JetBrains Mono", monospace';
    tip.style.boxShadow = "0 8px 20px rgba(0, 0, 0, 0.45)";
    tip.style.display = "none";
    container.appendChild(tip);
  }
  return tip;
}

function positionChartTooltip(tip, container, clientX, clientY, htmlContent) {
  if (!tip || !container) return;
  const boxRect = container.getBoundingClientRect();
  tip.innerHTML = htmlContent;
  tip.style.display = "block";

  const relX = clientX - boxRect.left + 12;
  const relY = clientY - boxRect.top - 10;
  const maxLeft = Math.max(8, boxRect.width - tip.offsetWidth - 8);
  const maxTop = Math.max(8, boxRect.height - tip.offsetHeight - 8);

  tip.style.left = `${Math.min(Math.max(8, relX), maxLeft)}px`;
  tip.style.top = `${Math.min(Math.max(8, relY), maxTop)}px`;
}

function ensureCanvasInElement(targetEl, canvasId) {
  if (!targetEl) return null;
  if (targetEl.tagName && targetEl.tagName.toLowerCase() === "canvas") {
    return targetEl;
  }
  targetEl.style.display = "none";
  const parent = targetEl.parentElement;
  if (!parent) return null;

  let canvas = document.getElementById(canvasId);
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.id = canvasId;
    parent.appendChild(canvas);
  }
  canvas.style.display = "block";
  return canvas;
}

function drawAnalysisPieChart(canvas, segments, hoveredIdx = -1) {
  if (!canvas) return [];
  const parent = canvas.parentElement;
  const rect = parent ? parent.getBoundingClientRect() : { width: 340, height: 250 };
  const width = Math.max(rect.width || 340, 260);
  const height = 250;

  const dpr = window.devicePixelRatio || 1;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  const total = segments.reduce((sum, s) => sum + s.count, 0);
  if (!total) {
    ctx.fillStyle = "#8b949e";
    ctx.font = '500 12px "Inter", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Run analysis to view category percentages", width / 2, height / 2);
    return [];
  }

  // Larger radius for a clearer, fuller pie chart
  const radius = Math.min(82, Math.max(58, Math.min(width * 0.24, height * 0.34)));
  const cx = Math.min(112, radius + 24);
  const cy = height / 2;

  let startAngle = -Math.PI / 2;
  const computedSlices = [];

  segments.forEach((seg, idx) => {
    if (seg.count <= 0) {
      computedSlices.push(null);
      return;
    }

    const sliceAngle = (seg.count / total) * Math.PI * 2;
    const endAngle = startAngle + sliceAngle;
    const midAngle = startAngle + sliceAngle / 2;
    const isHovered = idx === hoveredIdx;
    const isFiltered = activeFilter === seg.filterKey;
    const popOffset = isHovered || isFiltered ? 7 : 0;
    const drawCx = cx + Math.cos(midAngle) * popOffset;
    const drawCy = cy + Math.sin(midAngle) * popOffset;

    ctx.beginPath();
    ctx.moveTo(drawCx, drawCy);
    ctx.arc(drawCx, drawCy, radius + (isHovered ? 3 : 0), startAngle, endAngle);
    ctx.closePath();
    ctx.fillStyle = seg.color;
    ctx.fill();

    ctx.lineWidth = isHovered || isFiltered ? 2.5 : 2;
    ctx.strokeStyle = isHovered || isFiltered ? "#ffffff" : "#161b22";
    ctx.stroke();

    const pct = Math.round((seg.count / total) * 100);
    if (pct >= 7) {
      const lx = drawCx + Math.cos(midAngle) * (radius * 0.62);
      const ly = drawCy + Math.sin(midAngle) * (radius * 0.62);
      ctx.fillStyle = "#ffffff";
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${pct}%`, lx, ly);
    }

    computedSlices.push({
      index: idx,
      cx: drawCx,
      cy: drawCy,
      radius: radius + (isHovered ? 3 : 0),
      startAngle,
      endAngle,
      segment: seg,
      pctExact: ((seg.count / total) * 100).toFixed(1),
    });

    startAngle = endAngle;
  });

  // Legend on the right
  const legendX = cx + radius + 24;
  let legendY = Math.max(36, cy - (segments.length * 36) / 2);

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  segments.forEach((seg, idx) => {
    const pct = ((seg.count / total) * 100).toFixed(1);
    const isHovered = idx === hoveredIdx;
    const isFiltered = activeFilter === seg.filterKey;

    if (isHovered || isFiltered) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
      ctx.beginPath();
      ctx.roundRect(legendX - 6, legendY - 14, Math.max(120, width - legendX - 10), 34, 6);
      ctx.fill();
    }

    ctx.fillStyle = seg.color;
    ctx.beginPath();
    ctx.roundRect(legendX, legendY - 6, 13, 13, 3);
    ctx.fill();

    ctx.fillStyle = "#e6edf3";
    ctx.font = '600 12px "Inter", sans-serif';
    ctx.fillText(seg.label, legendX + 20, legendY);

    ctx.fillStyle = "#9da7b3";
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText(`${pct}% (${seg.count})`, legendX + 20, legendY + 14);

    legendY += 44;
  });

  return computedSlices;
}

function bindPieChartInteractions(canvas, container) {
  if (!canvas || canvas.dataset.pieBound === "1") return;
  canvas.dataset.pieBound = "1";

  const tip = ensureChartTooltip(container, "pie-chart-tooltip");

  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    let hit = null;
    for (const s of pieChartState.slices) {
      if (!s) continue;
      const dx = mx - s.cx;
      const dy = my - s.cy;
      const dist = Math.hypot(dx, dy);
      if (dist <= s.radius) {
        let angle = Math.atan2(dy, dx);
        if (angle < -Math.PI / 2) angle += Math.PI * 2;
        let start = s.startAngle;
        let end = s.endAngle;
        if (start < -Math.PI / 2) {
          start += Math.PI * 2;
          end += Math.PI * 2;
        }
        if (angle >= start && angle <= end) {
          hit = s;
          break;
        }
      }
    }

    const nextIndex = hit ? hit.index : -1;
    if (nextIndex !== pieChartState.hoveredIndex) {
      pieChartState.hoveredIndex = nextIndex;
      pieChartState.slices = drawAnalysisPieChart(
        canvas,
        pieChartState.segments,
        pieChartState.hoveredIndex
      );
    }

    if (hit) {
      canvas.style.cursor = "pointer";
      positionChartTooltip(
        tip,
        container,
        e.clientX,
        e.clientY,
        `<div style="color:${hit.segment.color};font-weight:700;">${escapeHtml(hit.segment.label)}</div>
         <div>Share: <strong>${hit.pctExact}%</strong> (${hit.segment.count})</div>
         <div style="color:#8b949e;font-size:10.5px;margin-top:2px;">Click to filter findings</div>`
      );
    } else {
      canvas.style.cursor = "default";
      if (tip) tip.style.display = "none";
    }
  });

  canvas.addEventListener("click", () => {
    if (pieChartState.hoveredIndex < 0) return;
    const clickedSlice = pieChartState.slices[pieChartState.hoveredIndex];
    if (!clickedSlice) return;

    const targetFilter = clickedSlice.segment.filterKey;
    const nextFilter = activeFilter === targetFilter ? "all" : targetFilter;
    syncFilterPillUI(nextFilter);
    pieChartState.slices = drawAnalysisPieChart(
      canvas,
      pieChartState.segments,
      pieChartState.hoveredIndex
    );
  });

  canvas.addEventListener("mouseleave", () => {
    pieChartState.hoveredIndex = -1;
    if (tip) tip.style.display = "none";
    pieChartState.slices = drawAnalysisPieChart(
      canvas,
      pieChartState.segments,
      -1
    );
  });
}

function drawCodeMetricsBarChart(canvas, summary, hoveredIdx = -1) {
  if (!canvas) return [];
  const parent = canvas.parentElement;
  const rect = parent ? parent.getBoundingClientRect() : { width: 340, height: 210 };
  const width = Math.max(rect.width || 340, 260);
  const height = 210;

  const dpr = window.devicePixelRatio || 1;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  const s = summary || {};
  const metrics = [
    { label: "Functions", value: Number(s.functions ?? 0), color: "#388bfd" },
    { label: "Variables", value: Number(s.variables ?? 0), color: "#a371f7" },
    { label: "Loops", value: Number(s.loops ?? 0), color: "#2ea043" },
    { label: "Max Nesting", value: Number(s.max_nesting ?? 0), color: "#d29922" },
    { label: "Total Issues", value: Number(s.total_issues ?? 0), color: "#f85149" },
  ];

  const maxVal = Math.max(1, ...metrics.map((m) => m.value));
  const labelColWidth = 92;
  const rightPad = 42;
  const topPad = 14;
  const rowGap = 36;
  const barHeight = 18;
  const maxBarWidth = Math.max(80, width - labelColWidth - rightPad);

  const bars = [];

  metrics.forEach((m, idx) => {
    const y = topPad + idx * rowGap;
    const isHovered = idx === hoveredIdx;
    const barW = Math.max(4, (m.value / maxVal) * maxBarWidth);

    ctx.fillStyle = isHovered ? "#ffffff" : "#c9d1d9";
    ctx.font = '600 11.5px "Inter", sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(m.label, 8, y + barHeight / 2);

    // Track
    ctx.fillStyle = "rgba(110, 118, 129, 0.16)";
    ctx.beginPath();
    ctx.roundRect(labelColWidth, y, maxBarWidth, barHeight, 5);
    ctx.fill();

    // Fill
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.roundRect(labelColWidth, y, barW, barHeight, 5);
    ctx.fill();

    if (isHovered) {
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }

    ctx.fillStyle = "#e6edf3";
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = "left";
    ctx.fillText(String(m.value), labelColWidth + maxBarWidth + 8, y + barHeight / 2);

    bars.push({
      index: idx,
      x: labelColWidth,
      y,
      w: maxBarWidth,
      h: barHeight,
      metric: m,
    });
  });

  return bars;
}

function bindMetricChartInteractions(canvas, container) {
  if (!canvas || canvas.dataset.metricBound === "1") return;
  canvas.dataset.metricBound = "1";

  const tip = ensureChartTooltip(container, "metric-chart-tooltip");

  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const hit = metricChartState.bars.find(
      (b) => mx >= 0 && mx <= b.x + b.w + 24 && my >= b.y - 3 && my <= b.y + b.h + 3
    );

    const nextIdx = hit ? hit.index : -1;
    if (nextIdx !== metricChartState.hoveredIndex) {
      metricChartState.hoveredIndex = nextIdx;
      metricChartState.bars = drawCodeMetricsBarChart(
        canvas,
        latestAnalysisData?.code_summary,
        metricChartState.hoveredIndex
      );
    }

    if (hit) {
      canvas.style.cursor = "pointer";
      positionChartTooltip(
        tip,
        container,
        e.clientX,
        e.clientY,
        `<div style="color:${hit.metric.color};font-weight:700;">${escapeHtml(hit.metric.label)}</div>
         <div>Count: <strong>${hit.metric.value}</strong></div>`
      );
    } else {
      canvas.style.cursor = "default";
      if (tip) tip.style.display = "none";
    }
  });

  canvas.addEventListener("mouseleave", () => {
    metricChartState.hoveredIndex = -1;
    if (tip) tip.style.display = "none";
    metricChartState.bars = drawCodeMetricsBarChart(
      canvas,
      latestAnalysisData?.code_summary,
      -1
    );
  });
}

function renderCharts(charts) {
  const smellCount = allFindings.filter((f) => f.category === "smell").length;
  const discrepancyCount = allFindings.filter((f) => f.category === "discrepancy").length;
  const stdlibCount = allFindings.filter((f) => f.category === "stdlib").length;

  // Green, Blue, Purple palette
  const segments = [
    { label: "Stdlib Hints", count: stdlibCount, color: "#2ea043", filterKey: "stdlib" },
    { label: "Naming / Case", count: discrepancyCount, color: "#388bfd", filterKey: "discrepancy" },
    { label: "Code Smells", count: smellCount, color: "#a371f7", filterKey: "smell" },
  ];

  const pieCanvas = ensureCanvasInElement(riskChart, "analysis-pie-canvas");
  if (pieCanvas) {
    if (riskPlaceholder) riskPlaceholder.style.display = "none";
    pieChartState.canvas = pieCanvas;
    pieChartState.segments = segments;
    pieChartState.slices = drawAnalysisPieChart(
      pieCanvas,
      segments,
      pieChartState.hoveredIndex
    );
    bindPieChartInteractions(pieCanvas, pieCanvas.parentElement);
  }

  const metricCanvas = ensureCanvasInElement(costChart, "code-metrics-bar-canvas");
  if (metricCanvas) {
    if (costPlaceholder) costPlaceholder.style.display = "none";
    if (metricCanvas.parentElement) {
      metricCanvas.parentElement.style.display = "block";
    }
    metricChartState.canvas = metricCanvas;
    metricChartState.bars = drawCodeMetricsBarChart(
      metricCanvas,
      latestAnalysisData?.code_summary,
      metricChartState.hoveredIndex
    );
    bindMetricChartInteractions(metricCanvas, metricCanvas.parentElement);
  }
}

function renderCodeSummary(summary) {
  const s = summary || {};
  if (sumFunctionsEl) sumFunctionsEl.textContent = s.functions ?? 0;
  if (sumVariablesEl) sumVariablesEl.textContent = s.variables ?? 0;
  if (sumLoopsEl) sumLoopsEl.textContent = s.loops ?? 0;
  if (sumNestingEl) sumNestingEl.textContent = s.max_nesting ?? 0;
  if (sumIssuesEl) sumIssuesEl.textContent = s.total_issues ?? 0;
}

// --- Vertical Tree Layout, Rendering & Big Code Hover Tooltip ---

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

  const maxRowCount = positionedNodes.reduce((max, n) => {
    const countOnDepth = positionedNodes.filter((item) => item.depth === n.depth).length;
    return Math.max(max, countOnDepth);
  }, 1);

  const baseHeight = Math.max(rect.height || 310, 280);
  const height =
    maxRowCount >= 9
      ? Math.max(baseHeight, 400)
      : maxRowCount >= 6
        ? Math.max(baseHeight, 360)
        : baseHeight;

  const dpr = window.devicePixelRatio || 1;
  treeCanvas.width = width * dpr;
  treeCanvas.height = height * dpr;
  treeCanvas.style.width = `${width}px`;
  treeCanvas.style.height = `${height}px`;

  const ctx = treeCanvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  if (!positionedNodes.length) return;

  // 1. Connector lines
  ctx.strokeStyle = "#484f58";
  ctx.lineWidth = 1.4;
  positionedNodes.forEach((parent) => {
    parent.children.forEach((child) => {
      ctx.beginPath();
      ctx.moveTo(parent.x, parent.y);
      ctx.lineTo(child.x, child.y);
      ctx.stroke();
    });
  });

  // 2. Node circles
  positionedNodes.forEach((node) => {
    ctx.beginPath();
    ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
    ctx.fillStyle = node.hasError ? "#f85149" : "#58a6ff";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = node.hasError ? "#ffa198" : "#9ecbff";
    ctx.stroke();
  });

  // 3. Node labels
  const fontSize = maxRowCount >= 9 ? 9 : maxRowCount >= 7 ? 9.5 : 10.5;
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
    ctx.fillRect(
      clampedX - textWidth / 2 - padX,
      labelY - 1,
      textWidth + padX * 2,
      fontSize + 4
    );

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
  const height = Math.max(rect.height || 310, 280);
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
        code: codeEditor ? codeEditor.value : "",
        filename: currentFileName,
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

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
    if (statusPill) statusPill.textContent = "Backend pending";
    if (findingsList) {
      findingsList.innerHTML = `
        <div class="finding-item">
          <div class="finding-top"><span>Analysis error</span><span class="finding-line">Client/API</span></div>
          <div>${escapeHtml(err.message)} (check DevTools Console for details).</div>
        </div>
      `;
    }
  }
}

// --- Event Listeners ---

document.querySelectorAll(".view-tab[data-view]").forEach((tab) => {
  tab.addEventListener("click", () => setEditorTab(tab.dataset.view));
});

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
    syncFilterPillUI(pill.dataset.filter);
    if (pieChartState.canvas && pieChartState.segments.length) {
      pieChartState.slices = drawAnalysisPieChart(
        pieChartState.canvas,
        pieChartState.segments,
        pieChartState.hoveredIndex
      );
    }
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

if (saveFileBtn) {
  saveFileBtn.addEventListener("click", saveCurrentFile);
}

if (exportReportBtn) {
  exportReportBtn.addEventListener("click", () => {
    const s = latestAnalysisData?.code_summary || {};
    const fixes = latestAnalysisData?.applied_fixes || [];
    const steps = latestAnalysisData?.search?.steps || [];

    const jsPDFConstructor = window.jspdf?.jsPDF;
    if (!jsPDFConstructor) {
      alert("PDF library failed to load. Please check your internet connection.");
      return;
    }

    const doc = new jsPDFConstructor({ unit: "pt", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 44;
    const maxWidth = pageWidth - margin * 2;
    let y = 48;

    function ensureSpace(neededHeight = 20) {
      if (y + neededHeight > pageHeight - margin) {
        doc.addPage();
        y = 48;
      }
    }

    function addSectionHeading(title, extraTopGap = 6) {
      ensureSpace(26 + extraTopGap);
      y += extraTopGap;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(30, 41, 59);
      doc.text(title, margin, y);
      y += 5;
      doc.setDrawColor(203, 213, 225);
      doc.line(margin, y, pageWidth - margin, y);
      y += 14;
    }

    function addWrappedLines(lines, fontSize = 10, indent = 0, isBold = false) {
      doc.setFont("helvetica", isBold ? "bold" : "normal");
      doc.setFontSize(fontSize);
      doc.setTextColor(51, 65, 85);

      for (const rawLine of lines) {
        const wrapped = doc.splitTextToSize(String(rawLine), maxWidth - indent);
        for (const wLine of wrapped) {
          ensureSpace(fontSize * 1.4);
          doc.text(wLine, margin + indent, y);
          y += fontSize * 1.4;
        }
      }
    }

    function getCenteredDarkChartDataUrl(canvasEl, shiftLeftRatio = 0.15) {
      if (!canvasEl || canvasEl.width === 0 || canvasEl.height === 0) return null;
      if (canvasEl.style.display === "none") return null;

      const exportCanvas = document.createElement("canvas");
      exportCanvas.width = canvasEl.width;
      exportCanvas.height = canvasEl.height;

      const ectx = exportCanvas.getContext("2d");
      if (!ectx) return canvasEl.toDataURL("image/png", 1.0);

      ectx.fillStyle = "#161b22";
      ectx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

      const offsetX = Math.round(exportCanvas.width * shiftLeftRatio);
      ectx.drawImage(canvasEl, offsetX, 0);

      return exportCanvas.toDataURL("image/png", 1.0);
    }

    function addCanvasChartToPdf(canvasEl, label, shiftLeftRatio = 0, labelGap = 9, bottomGap = 12) {
      const imgData = getCenteredDarkChartDataUrl(canvasEl, shiftLeftRatio);
      if (!imgData || !imgData.startsWith("data:image/png")) return;

      const ratio = canvasEl.height / canvasEl.width;
      const drawWidth = Math.min(maxWidth, 440);
      const drawHeight = Math.min(drawWidth * ratio, 210);

      ensureSpace(drawHeight + labelGap + bottomGap + 8);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(30, 41, 59);
      doc.text(label, margin, y);
      y += labelGap;

      doc.addImage(imgData, "PNG", margin, y, drawWidth, drawHeight);
      y += drawHeight + bottomGap;
    }

    const stdlibCount = allFindings.filter((f) => f.category === "stdlib").length;
    const discrepancyCount = allFindings.filter((f) => f.category === "discrepancy").length;
    const smellCount = allFindings.filter((f) => f.category === "smell").length;
    const totalCategorized = stdlibCount + discrepancyCount + smellCount;

    function pct(count) {
      if (!totalCategorized) return "0.0%";
      return `${((count / totalCategorized) * 100).toFixed(1)}%`;
    }

    const groupedMap = new Map();
    for (const item of allFindings) {
      const cat = item.category || "general";
      const title = item.title || "Issue";
      const detail = item.detail || "";
      const key = `${cat}|||${title}|||${detail}`;

      if (!groupedMap.has(key)) {
        groupedMap.set(key, {
          category: cat,
          title,
          detail,
          lines: [],
        });
      }

      if (item.line !== undefined && item.line !== null && item.line !== "") {
        const lineStr = String(item.line);
        if (!groupedMap.get(key).lines.includes(lineStr)) {
          groupedMap.get(key).lines.push(lineStr);
        }
      }
    }

    const groupedFindings = Array.from(groupedMap.values());

    // Normalize applied auto-fixes text so already-fixed items don't reappear in Refactoring Plan
    const normalizedFixes = fixes.map((f) => String(f).toLowerCase());

    function isAlreadyAutoFixed(rawTarget, rawAction, lowerTarget, lowerAction) {
      if (
        lowerAction.includes("sum(") ||
        lowerAction.includes("built-in") ||
        lowerAction.includes("comprehension")
      ) {
        if (normalizedFixes.some((f) => f.includes("sum(") || f.includes("sum loop"))) {
          return true;
        }
      }

      if (lowerTarget) {
        const targetMatchedInFix = normalizedFixes.some((f) => f.includes(lowerTarget));
        if (
          targetMatchedInFix &&
          (lowerAction.includes("case") ||
            lowerAction.includes("naming") ||
            lowerAction.includes("rename") ||
            lowerAction.includes("sum("))
        ) {
          return true;
        }
      }

      return false;
    }

    function buildActionableRefactoringSteps(rawSteps) {
      const result = [];

      for (const step of rawSteps) {
        const rawTarget = String(step.target || "Code")
          .replace(/^(fn|var|use):\s*/i, "")
          .replace(/\(\)$/, "")
          .trim();
        const rawAction = String(step.action || "Improve code structure").trim();
        const lowerAction = rawAction.toLowerCase();
        const lowerTarget = rawTarget.toLowerCase();
        const costNum = Number(step.cost);

        // Skip items already handled by automatic fixes
        if (isAlreadyAutoFixed(rawTarget, rawAction, lowerTarget, lowerAction)) {
          continue;
        }

        // Check whether this target actually has any remaining issue in allFindings
        const matchingFindings = allFindings.filter((f) => {
          const title = String(f.title || "").toLowerCase();
          const detail = String(f.detail || "").toLowerCase();
          return lowerTarget && (title.includes(lowerTarget) || detail.includes(lowerTarget));
        });

        // Skip targets with no detected issues (e.g., clean functions like `main` or `calculate_total_scores`)
        if (lowerTarget && matchingFindings.length === 0) {
          continue;
        }

        const hasNestingIssue = matchingFindings.some(
          (f) =>
            String(f.title || "").toLowerCase().includes("nest") ||
            String(f.detail || "").toLowerCase().includes("nest")
        );

        const effortLabel = Number.isFinite(costNum)
          ? costNum <= 2
            ? "Low effort"
            : costNum <= 4
              ? "Medium effort"
              : "High effort"
          : "";

        let simpleText = rawAction;

        if (
          lowerAction.includes("nest") ||
          lowerAction.includes("guard") ||
          lowerAction.includes("early return")
        ) {
          if (hasNestingIssue) {
            simpleText = `Reduce deep if/loop nesting in "${rawTarget}" using early returns or helper functions so the code is easier to read.`;
          } else {
            const firstMatch = matchingFindings[0];
            simpleText = firstMatch
              ? `Review "${rawTarget}": ${firstMatch.title}${firstMatch.detail ? ` (${firstMatch.detail})` : ""}.`
              : `Review "${rawTarget}" to keep the code clear and maintainable.`;
          }
        } else if (
          lowerAction.includes("sum(") ||
          lowerAction.includes("built-in") ||
          lowerAction.includes("comprehension")
        ) {
          simpleText = `Replace the manual loop in "${rawTarget}" with a built-in Python feature/function for cleaner and shorter code.`;
        } else if (
          lowerAction.includes("case") ||
          lowerAction.includes("naming") ||
          lowerAction.includes("rename")
        ) {
          simpleText = `Fix variable or function naming/casing in "${rawTarget}" so names match consistently across the file.`;
        } else if (
          lowerAction.includes("extract") ||
          lowerAction.includes("split") ||
          lowerAction.includes("long")
        ) {
          simpleText = `Break "${rawTarget}" into smaller, focused helper functions so each part has one clear job.`;
        } else {
          simpleText = `${rawAction.charAt(0).toUpperCase()}${rawAction.slice(1)} in "${rawTarget}".`;
        }

        const formatted = effortLabel ? `${simpleText} (${effortLabel})` : simpleText;
        result.push(`${result.length + 1}. ${formatted}`);
      }

      return result;
    }

    const actionableSteps = buildActionableRefactoringSteps(steps);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(17);
    doc.setTextColor(15, 23, 42);
    doc.text(`Code Analysis Report — ${currentFileName || "Untitled"}`, margin, y);
    y += 22;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(`Generated: ${new Date().toLocaleString()}`, margin, y);
    y += 18;

    addSectionHeading("Code Metrics & Issue Breakdown");
    addWrappedLines([
      `Functions: ${s.functions ?? 0}  |  Variables: ${s.variables ?? 0}  |  Loops: ${s.loops ?? 0}`,
      `Max Nesting Depth: ${s.max_nesting ?? 0}  |  Total Issues: ${s.total_issues ?? allFindings.length}`,
      `Naming / Case Issues: ${discrepancyCount} (${pct(discrepancyCount)})`,
      `Code Smells: ${smellCount} (${pct(smellCount)})`,
      `Standard Library Hints: ${stdlibCount} (${pct(stdlibCount)})`,
    ]);
    y += 5;

    addSectionHeading("Identified Issues");
    addWrappedLines(
      groupedFindings.length
        ? groupedFindings.map((g) => {
            const countLabel = g.lines.length > 1 ? ` (${g.lines.length} occurrences)` : "";
            const lineLabel = g.lines.length
              ? `Line${g.lines.length > 1 ? "s" : ""} ${g.lines.join(", ")}`
              : "Line ?";
            const detailPart = g.detail ? ` — ${g.detail}` : "";
            return `• [${g.category}] ${g.title}${countLabel} (${lineLabel})${detailPart}`;
          })
        : ["• No issues found."],
      10,
      4
    );
    y += 5;

    addSectionHeading("Applied Auto-Fixes");
    addWrappedLines(fixes.length ? fixes.map((f) => `• ${f}`) : ["• None applied."], 10, 4);
    y += 5;

    addSectionHeading("Refactoring Plan (A* Search)");
    addWrappedLines(
      actionableSteps.length
        ? actionableSteps
        : ["• No further refactoring needed — clean functions and auto-fixed items are already handled."],
      10,
      4
    );
    y += 6;

    const pieCanvasEl = document.getElementById("analysis-pie-canvas");
    const metricCanvasEl = document.getElementById("code-metrics-bar-canvas");
    const hasTwoCharts =
      (pieCanvasEl && pieCanvasEl.style.display !== "none" && pieCanvasEl.width > 0) ||
      (metricCanvasEl && metricCanvasEl.style.display !== "none" && metricCanvasEl.width > 0);

    if (hasTwoCharts) {
      addSectionHeading("Charts & Visual Summary", 8);
      y += 3;
      addCanvasChartToPdf(pieCanvasEl, "Analysis Overview", 0.18, 10, 14);
      addCanvasChartToPdf(metricCanvasEl, "Code Metrics", 0, 10, 14);
    }

    const safeBaseName = (currentFileName || "report").replace(/\.[^.]+$/, "");
    doc.save(`${safeBaseName}_analysis_report.pdf`);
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

    if (clicked) {
      highlightNodeCodeInEditor(clicked);
    }
  });

  treeCanvas.addEventListener("mouseleave", hideBigCodeTooltip);
}

window.addEventListener("resize", () => {
  refreshTreeLayout();
  if (latestAnalysisData) {
    renderCharts(latestAnalysisData.charts);
  }
});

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
