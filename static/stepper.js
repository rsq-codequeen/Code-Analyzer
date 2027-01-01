(() => {
  const showStepsBtn = document.getElementById("show-steps-btn");
  const modalBackdrop = document.getElementById("algo-modal-backdrop");
  const modalCloseBtn = document.getElementById("modal-close-btn");
  const modalStepCounter = document.getElementById("modal-step-counter");
  const modalProgressFill = document.getElementById("modal-progress-fill");
  const modalActiveLineBadge = document.getElementById("modal-active-line-badge");
  const modalCodeLines = document.getElementById("modal-code-lines");
  const modalStageBadge = document.getElementById("modal-stage-badge");
  const modalStepTitle = document.getElementById("modal-step-title");
  const modalStepDetail = document.getElementById("modal-step-detail");
  const modalMathOutput = document.getElementById("modal-math-output");

  const modalDsTitle = document.getElementById("modal-ds-title");
  const modalDsTag = document.getElementById("modal-ds-tag");
  const modalDsStage = document.getElementById("modal-ds-stage");
  const modalForwardPass = document.getElementById("nn-modal-visualizer");

  const modalRestartBtn = document.getElementById("modal-restart-btn");
  const modalPrevBtn = document.getElementById("modal-prev-btn");
  const modalPlayBtn = document.getElementById("modal-play-btn");
  const modalNextBtn = document.getElementById("modal-next-btn");
  const editorEl = document.getElementById("code-editor");

  const PIPE_ORDER = ["ast", "rules", "ml", "astar"];

  const DUMMY_ALGO_TRACE = [
    {
      pipe: "ast",
      stage: "AST Scan",
      stageClass: "ast",
      line: 1,
      title: "1. Parsing Source into Abstract Syntax Tree",
      detail: "Python's ast.parse() tokenizes the script and builds a hierarchical tree of modules, assignments, functions, loops, and branches.",
      formula: "ast.parse(code)\n-> Nodes mapped: FunctionDef, Assign, For, If",
      ds: {
        title: "DATA STRUCTURE: ABSTRACT SYNTAX TREE",
        tag: "N-ary Tree",
        type: "tree",
        nodes: [
          { label: "Module", state: "active", tip: "Root AST Module" },
          { label: "Assign(OrderTotal)", state: "normal", tip: "Line 1: Global variable" },
          { label: "fn: total_scores()", state: "normal", tip: "Line 8: Contains 1 For loop" },
          { label: "fn: process_items()", state: "error", tip: "Line 15: Depth 4 + Mutable default" },
        ],
      },
    },
    {
      pipe: "rules",
      stage: "Auto-Fix",
      stageClass: "fix",
      line: 16,
      title: "2. Symbol Table Lookup & Case Auto-Fix",
      detail: "Compared Load('ordertotal') against Store symbol set using case-insensitive hash lookup. Auto-normalized casing in corrected preview.",
      formula: "Load('ordertotal').lower() == Store('OrderTotal').lower()\n-> Action: Replaced 'ordertotal' with 'OrderTotal'",
      ds: {
        title: "DATA STRUCTURE: SYMBOL HASH SET",
        tag: "O(1) Set Lookup",
        type: "kv",
        items: [
          { key: "Store: OrderTotal", val: "Defined L1", status: "match" },
          { key: "Load: ordertotal", val: "Mismatch L16", status: "warn" },
          { key: "Auto-Rewrite", val: "-> OrderTotal", status: "match" },
        ],
      },
    },
    {
      pipe: "rules",
      stage: "Stdlib Hint",
      stageClass: "fix",
      line: 9,
      title: "3. Loop AST Pattern Match -> Built-in sum()",
      detail: "Matched single-body AugAssign(Add) inside ast.For and transformed the loop subtree into a vectorized sum() call.",
      formula: "for s in scores: running += s\n-> Rewritten: running += sum(scores)",
      ds: {
        title: "DATA STRUCTURE: AST SUBTREE REWRITE",
        tag: "Pattern Match",
        type: "tree",
        nodes: [
          { label: "For(target='s')", state: "active", tip: "Single-statement body" },
          { label: "AugAssign(+=)", state: "error", tip: "Manual addition detected" },
          { label: "Call: sum(scores)", state: "active", tip: "Rewritten O(n) C-builtin" },
        ],
      },
    },
    {
      pipe: "rules",
      stage: "Code Smell",
      stageClass: "issue",
      line: 15,
      title: "4. Block Nesting Stack & Default Arg Check",
      detail: "Control-flow recursion stack reached depth 4 inside process_items(), and ast.arguments.defaults contained a mutable list [].",
      formula: "max_depth = 4 (threshold >= 4)\nmutable_defaults = 1 -> Inserted 'if cache is None: cache = []'",
      ds: {
        title: "DATA STRUCTURE: CONTROL-FLOW CALL STACK",
        tag: "Depth = 4 (LIFO)",
        type: "kv",
        items: [
          { key: "Level 1", val: "if enabled:", status: "normal" },
          { key: "Level 2", val: "if records:", status: "normal" },
          { key: "Level 3", val: "for i in range:", status: "normal" },
          { key: "Level 4 (Smell)", val: "if active:", status: "warn" },
        ],
      },
    },
    {
      pipe: "ml",
      stage: "NumPy ML",
      stageClass: "ml",
      line: 15,
      title: "5. Logistic Regression Bug Probability",
      detail: "Extracted an 8-feature NumPy vector for process_items() and passed it through our from-scratch sigmoid classifier.",
      formula: "X_norm @ w + b = 3.29\nσ(3.29) = 1 / (1 + e^-3.29) = 96.4% Bug Risk",
      ds: {
        title: "DATA STRUCTURE: NUMPY FEATURE VECTOR (1×8)",
        tag: "np.ndarray",
        type: "vector",
        prob: 96.4,
        features: [
          { name: "LOC", val: 12 },
          { name: "Depth", val: 4 },
          { name: "Params", val: 3 },
          { name: "Branch", val: 4 },
          { name: "Loops", val: 1 },
          { name: "MutDef", val: 1 },
          { name: "BareEx", val: 1 },
          { name: "Smells", val: 2 },
        ],
      },
    },
    {
      pipe: "astar",
      stage: "A* Search",
      stageClass: "astar",
      line: 15,
      title: "6. A* Min-Heap Priority Queue Expansion",
      detail: "A* popped the lowest f(n) = g(n) + h(n) state from heapq and scheduled process_items() first to eliminate maximum risk earliest.",
      formula: "Popped state mask=0b11 -> Pick process_items()\ng(n) = 17.2 | h(n) = 0.0 | f(n) = 17.2",
      ds: {
        title: "DATA STRUCTURE: A* MIN-HEAP PRIORITY QUEUE",
        tag: "heapq (f = g + h)",
        type: "pq",
        entries: [
          { rank: "POP #1", label: "process_items() [Risk 96.4%]", f: "f = 17.2", popped: true },
          { rank: "NEXT #2", label: "total_scores() [Risk 18.0%]", f: "f = 21.8", popped: false },
        ],
      },
    },
  ];

  let activeSteps = [];
  let currentIdx = 0;
  let playTimer = null;
  let isPlaying = false;

  function escapeSafe(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function renderCodePane(highlightLine, stageClass) {
    if (!modalCodeLines) return;
    const rawCode = editorEl?.value?.trim()
      ? editorEl.value
      : "# Paste Python code in the editor to inspect live lines";
    const lines = rawCode.split("\n");

    modalCodeLines.innerHTML = lines
      .map((lineText, i) => {
        const lineNo = i + 1;
        let rowClass = "modal-code-row";
        if (lineNo === highlightLine) {
          rowClass +=
            stageClass === "issue"
              ? " highlighted highlighted-issue"
              : stageClass === "fix"
              ? " highlighted highlighted-fix"
              : " highlighted";
        }
        return `<div class="${rowClass}" data-line="${lineNo}"><span class="modal-line-num">${lineNo}</span><span class="modal-line-text">${escapeSafe(lineText || " ")}</span></div>`;
      })
      .join("");

    const activeRow = modalCodeLines.querySelector(`.modal-code-row[data-line="${highlightLine}"]`);
    if (activeRow) {
      activeRow.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }

  function renderDataStructure(ds) {
    if (!modalDsStage) return;
    if (!ds) {
      modalDsStage.innerHTML = "";
      return;
    }

    if (modalDsTitle) modalDsTitle.textContent = ds.title || "LIVE DATA STRUCTURE";
    if (modalDsTag) modalDsTag.textContent = ds.tag || "State";

    if (ds.type === "tree") {
      const nodesHtml = (ds.nodes || [])
        .map((n, idx) => {
          const arrow = idx > 0 ? `<span class="ds-arrow">&rarr;</span>` : "";
          return `${arrow}<div class="ds-tree-node ${escapeSafe(n.state || "")}" title="${escapeSafe(n.tip || "")}">${escapeSafe(n.label)}</div>`;
        })
        .join("");
      modalDsStage.innerHTML = `<div class="ds-tree-row">${nodesHtml}</div>`;
    } else if (ds.type === "kv") {
      const cellsHtml = (ds.items || [])
        .map(
          (item) => `
          <div class="ds-kv-cell ${escapeSafe(item.status || "")}">
            <span>${escapeSafe(item.key)}</span>
            <strong>${escapeSafe(item.val)}</strong>
          </div>`
        )
        .join("");
      modalDsStage.innerHTML = `<div class="ds-kv-grid">${cellsHtml}</div>`;
    } else if (ds.type === "vector") {
      const vecHtml = (ds.features || [])
        .map(
          (f) => `
          <div class="ds-vec-cell">
            <span class="ds-vec-name">${escapeSafe(f.name)}</span>
            <span class="ds-vec-val">${escapeSafe(f.val)}</span>
          </div>`
        )
        .join("");
      const prob = Math.min(100, Math.max(0, Number(ds.prob || 0)));
      modalDsStage.innerHTML = `
        <div class="ds-vec-row">${vecHtml}</div>
        <div class="ds-prob-bar-wrap">
          <div class="ds-prob-label">
            <span>Model-predicted bug risk</span>
            <strong>${prob}%</strong>
          </div>
          <div class="ds-prob-track">
            <div class="ds-prob-fill" style="width: ${prob}%;"></div>
          </div>
        </div>
      `;
    } else if (ds.type === "pq") {
      const pqHtml = (ds.entries || [])
        .map(
          (e) => `
          <div class="ds-pq-item ${e.popped ? "popped" : ""}">
            <span>[${escapeSafe(e.rank)}] ${escapeSafe(e.label)}</span>
            <strong>${escapeSafe(e.f)}</strong>
          </div>`
        )
        .join("");
      modalDsStage.innerHTML = `<div class="ds-pq-list">${pqHtml}</div>`;
    }
  }

  function updatePipelineBar(activePipe) {
    const activeOrder = PIPE_ORDER.indexOf(activePipe);
    document.querySelectorAll(".pipeline-node").forEach((node) => {
      const nodeOrder = PIPE_ORDER.indexOf(node.dataset.pipe);
      node.classList.toggle("active", nodeOrder === activeOrder);
      node.classList.toggle("done", nodeOrder >= 0 && nodeOrder < activeOrder);
    });
  }

  function renderModalStep(idx) {
    if (!activeSteps.length) return;
    currentIdx = Math.max(0, Math.min(idx, activeSteps.length - 1));
    const step = activeSteps[currentIdx];

    if (modalStepCounter) {
      modalStepCounter.textContent = `Step ${currentIdx + 1} of ${activeSteps.length}`;
    }
    if (modalProgressFill) {
      modalProgressFill.style.width = `${((currentIdx + 1) / activeSteps.length) * 100}%`;
    }
    if (modalActiveLineBadge) {
      modalActiveLineBadge.textContent = step.line ? `Line ${step.line}` : "Global";
    }
    if (modalStageBadge) {
      modalStageBadge.textContent = step.stage || "Step";
      modalStageBadge.className = `stage-badge ${step.stageClass || "ast"}`;
    }
    if (modalStepTitle) modalStepTitle.textContent = step.title || "";
    if (modalStepDetail) modalStepDetail.textContent = step.detail || "";
    if (modalMathOutput) modalMathOutput.textContent = step.formula || "";

    updatePipelineBar(step.pipe || "ast");
    renderCodePane(step.line || 1, step.stageClass || "ast");
    renderDataStructure(step.ds);
    if (modalForwardPass) {
      const isMlStage = step.pipe === "ml";
      modalForwardPass.hidden = !isMlStage;
      if (isMlStage && typeof window.renderForwardPassVisualization === "function") {
        const mlTrace = Array.isArray(latestAnalysisData?.trace)
          ? latestAnalysisData.trace.filter((item) => item?.pipe === "ml")
          : [];
        window.renderForwardPassVisualization(
          modalForwardPass,
          mlTrace,
          step.ds?.function || ""
        );
      }
    }
  }

  function stopPlayback() {
    isPlaying = false;
    clearInterval(playTimer);
    playTimer = null;
    if (modalPlayBtn) modalPlayBtn.textContent = "Play";
  }

  function startPlayback() {
    if (!activeSteps.length) return;
    stopPlayback();
    isPlaying = true;
    if (modalPlayBtn) modalPlayBtn.textContent = "Pause";

    playTimer = setInterval(() => {
      if (currentIdx < activeSteps.length - 1) {
        renderModalStep(currentIdx + 1);
      } else {
        stopPlayback();
      }
    }, 2200);
  }

  function openModal() {
     const hasCode = Boolean(codeEditor && codeEditor.value.trim());
  const message =
    "No algorithm steps available yet. Please enter code and run analysis first.";

  if (!hasCode || !latestAnalysisData) {
    if (statusPill) statusPill.textContent = "No steps";
    showEmptyInputPopup(message);
    return;
  }
    if (!modalBackdrop) return;
    const liveTrace =
      typeof latestAnalysisData !== "undefined" && latestAnalysisData?.trace?.length
        ? latestAnalysisData.trace
        : null;

    activeSteps = liveTrace?.length
      ? liveTrace
      : [{
          pipe: "ml",
          stage: "ML Trace",
          stageClass: "ml",
          title: "Forward-pass trace unavailable",
          detail: "No analyzer trace was returned. Run analysis on code containing at least one top-level function.",
          formula: "No ml_trace records available.",
          ds: null,
        }];
    modalBackdrop.hidden = false;
    renderModalStep(0);
    startPlayback();
  }

  function closeModal() {
    stopPlayback();
    if (modalBackdrop) modalBackdrop.hidden = true;
  }

  if (showStepsBtn) showStepsBtn.addEventListener("click", openModal);
  if (modalCloseBtn) modalCloseBtn.addEventListener("click", closeModal);

  if (modalBackdrop) {
    modalBackdrop.addEventListener("click", (e) => {
      if (e.target === modalBackdrop) closeModal();
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modalBackdrop && !modalBackdrop.hidden) closeModal();
  });

  if (modalRestartBtn) {
    modalRestartBtn.addEventListener("click", () => {
      renderModalStep(0);
      startPlayback();
    });
  }

  if (modalPrevBtn) {
    modalPrevBtn.addEventListener("click", () => {
      stopPlayback();
      renderModalStep(currentIdx - 1);
    });
  }

  if (modalNextBtn) {
    modalNextBtn.addEventListener("click", () => {
      stopPlayback();
      renderModalStep(currentIdx + 1);
    });
  }

  if (modalPlayBtn) {
    modalPlayBtn.addEventListener("click", () => {
      if (isPlaying) {
        stopPlayback();
      } else {
        if (currentIdx >= activeSteps.length - 1) currentIdx = 0;
        renderModalStep(currentIdx);
        startPlayback();
      }
    });
  }
})();
