(() => {
  const ROWS = 6;
  const COLS = 7;
  const EMPTY = 0;
  const HUMAN = 1;
  const AI = 2;

  const state = {
    grid: createEmptyGrid(),
    difficulty: "medium",
    starter: "human",
    usePruning: true,
    inspectorOpen: false,
    isThinking: false,
    gameOver: false,
    hoveredCol: null,
    gameId: 0,
    winningCells: [],
  };

  const boardEl = document.getElementById("board");
  const hoverRowEl = document.getElementById("hover-row");
  const statusBannerEl = document.getElementById("status-banner");
  const statusDotEl = document.getElementById("status-dot");
  const statusTextEl = document.getElementById("status-text");

  const difficultyBtns = Array.from(document.querySelectorAll("[data-difficulty]"));
  const starterBtns = Array.from(document.querySelectorAll("[data-starter]"));
  const newGameBtn = document.getElementById("new-game-btn");
  const inspectorToggleBtn = document.getElementById("inspector-toggle-btn");
  const inspectorPanelEl = document.getElementById("inspector-panel");
  const pruningToggleEl = document.getElementById("pruning-toggle");
  const pruningLabelEl = document.getElementById("pruning-label");

  const metricTimeEl = document.getElementById("metric-time");
  const metricNodesEl = document.getElementById("metric-nodes");
  const metricDepthEl = document.getElementById("metric-depth");
  const metricScoreEl = document.getElementById("metric-score");
  const treeMetaEl = document.getElementById("tree-meta");
  const treeLogEl = document.getElementById("tree-log");

  const cellEls = [];
  const hoverSlotEls = [];
  let lenis = null;

  function createEmptyGrid() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(EMPTY));
  }

  function hasAnime() {
    return typeof window.anime === "function";
  }

  function initLenis() {
    if (typeof window.Lenis !== "function") return;
    lenis = new window.Lenis({
      duration: 1.05,
      smoothWheel: true,
    });
    function raf(time) {
      lenis.raf(time);
      requestAnimationFrame(raf);
    }
    requestAnimationFrame(raf);
  }

  function buildBoardDom() {
    hoverRowEl.innerHTML = "";
    boardEl.innerHTML = "";
    hoverSlotEls.length = 0;
    cellEls.length = 0;

    for (let c = 0; c < COLS; c += 1) {
      const slot = document.createElement("div");
      slot.className = "hover-slot";
      hoverRowEl.appendChild(slot);
      hoverSlotEls.push(slot);
    }

    for (let r = 0; r < ROWS; r += 1) {
      const rowCells = [];
      for (let c = 0; c < COLS; c += 1) {
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "cell";
        cell.dataset.row = String(r);
        cell.dataset.col = String(c);
        cell.setAttribute("role", "gridcell");
        cell.setAttribute("aria-label", `Row ${r + 1}, Column ${c + 1}`);

        cell.addEventListener("mouseenter", () => setHoveredCol(c));
        cell.addEventListener("focus", () => setHoveredCol(c));
        cell.addEventListener("click", () => handleColumnClick(c));

        boardEl.appendChild(cell);
        rowCells.push(cell);
      }
      cellEls.push(rowCells);
    }

    boardEl.addEventListener("mouseleave", () => setHoveredCol(null));
  }

  function animateInitialEntrance() {
    if (!hasAnime()) return;
    window.anime({
      targets: ".anim-enter",
      opacity: [0, 1],
      translateY: [18, 0],
      duration: 560,
      delay: window.anime.stagger(75),
      easing: "easeOutCubic",
    });
  }

  function getLandingRow(grid, col) {
    for (let r = ROWS - 1; r >= 0; r -= 1) {
      if (grid[r][col] === EMPTY) return r;
    }
    return -1;
  }

  function isBoardFull(grid) {
    for (let c = 0; c < COLS; c += 1) {
      if (grid[0][c] === EMPTY) return false;
    }
    return true;
  }

  function findWinningCells(grid) {
    // Horizontal
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS - 3; c += 1) {
        const v = grid[r][c];
        if (v !== EMPTY && v === grid[r][c + 1] && v === grid[r][c + 2] && v === grid[r][c + 3]) {
          return [[r, c], [r, c + 1], [r, c + 2], [r, c + 3]];
        }
      }
    }
    // Vertical
    for (let c = 0; c < COLS; c += 1) {
      for (let r = 0; r < ROWS - 3; r += 1) {
        const v = grid[r][c];
        if (v !== EMPTY && v === grid[r + 1][c] && v === grid[r + 2][c] && v === grid[r + 3][c]) {
          return [[r, c], [r + 1, c], [r + 2, c], [r + 3, c]];
        }
      }
    }
    // Diagonal down-right
    for (let r = 0; r < ROWS - 3; r += 1) {
      for (let c = 0; c < COLS - 3; c += 1) {
        const v = grid[r][c];
        if (v !== EMPTY && v === grid[r + 1][c + 1] && v === grid[r + 2][c + 2] && v === grid[r + 3][c + 3]) {
          return [[r, c], [r + 1, c + 1], [r + 2, c + 2], [r + 3, c + 3]];
        }
      }
    }
    // Diagonal up-right
    for (let r = 3; r < ROWS; r += 1) {
      for (let c = 0; c < COLS - 3; c += 1) {
        const v = grid[r][c];
        if (v !== EMPTY && v === grid[r - 1][c + 1] && v === grid[r - 2][c + 2] && v === grid[r - 3][c + 3]) {
          return [[r, c], [r - 1, c + 1], [r - 2, c + 2], [r - 3, c + 3]];
        }
      }
    }
    return [];
  }

  function renderDisc(row, col, player, animateDrop = true) {
    const cell = cellEls[row][col];
    cell.innerHTML = "";
    cell.classList.add("is-occupied");

    const disc = document.createElement("div");
    disc.className = `disc ${player === HUMAN ? "human" : "ai"}`;
    cell.appendChild(disc);

    if (animateDrop && hasAnime()) {
      const cellRect = cell.getBoundingClientRect();
      const step = cellRect.height > 0 ? cellRect.height + 10 : 72;
      const startY = -(row + 1.35) * step;

      window.anime({
        targets: disc,
        translateY: [startY, 0],
        duration: 280 + row * 48,
        easing: "easeOutBounce",
      });
    }
  }

  function clearBoardVisuals() {
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const cell = cellEls[r][c];
        const disc = cell.querySelector(".disc");
        if (disc && hasAnime()) {
          window.anime.remove(disc);
        }
        cell.innerHTML = "";
        cell.classList.remove("is-occupied", "is-winning", "is-disabled", "is-column-hovered");
      }
    }
  }

  function highlightWinningCells(cells) {
    state.winningCells = cells;
    const winningDiscs = [];
    for (const [r, c] of cells) {
      const cell = cellEls[r][c];
      cell.classList.add("is-winning");
      const disc = cell.querySelector(".disc");
      if (disc) winningDiscs.push(disc);
    }

    if (winningDiscs.length > 0 && hasAnime()) {
      window.anime({
        targets: winningDiscs,
        scale: [1, 1.09],
        duration: 520,
        delay: window.anime.stagger(70),
        direction: "alternate",
        loop: true,
        easing: "easeInOutSine",
      });
    }
  }

  function setStatus(text, tone) {
    statusTextEl.textContent = text;
    statusDotEl.className = `status-dot ${tone}`;
    statusBannerEl.classList.remove("is-win-human", "is-win-ai", "is-draw");
    if (tone === "win-human") {
      statusDotEl.className = "status-dot human";
      statusBannerEl.classList.add("is-win-human");
    } else if (tone === "win-ai") {
      statusDotEl.className = "status-dot ai";
      statusBannerEl.classList.add("is-win-ai");
    } else if (tone === "draw") {
      statusDotEl.className = "status-dot neutral";
      statusBannerEl.classList.add("is-draw");
    }
  }

  function updateBoardInteractivity() {
    const locked = state.isThinking || state.gameOver;
    boardEl.classList.toggle("is-locked", state.isThinking);

    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const cell = cellEls[r][c];
        const colFull = state.grid[0][c] !== EMPTY;
        cell.classList.toggle("is-disabled", locked || colFull);
      }
    }
    updateHoverPreview();
  }

  function setHoveredCol(col) {
    state.hoveredCol = col;
    updateHoverPreview();
  }

  function updateHoverPreview() {
    const canDrop = !state.isThinking && !state.gameOver;
    const activeCol =
      canDrop && state.hoveredCol !== null && state.grid[0][state.hoveredCol] === EMPTY
        ? state.hoveredCol
        : null;

    for (let c = 0; c < COLS; c += 1) {
      const slot = hoverSlotEls[c];
      const isHovered = c === activeCol;

      for (let r = 0; r < ROWS; r += 1) {
        cellEls[r][c].classList.toggle("is-column-hovered", isHovered);
      }

      if (hasAnime()) {
        window.anime.remove(slot);
        window.anime({
          targets: slot,
          opacity: isHovered ? 0.92 : 0,
          translateY: isHovered ? [6, 0] : 6,
          scale: isHovered ? 1 : 0.85,
          duration: 150,
          easing: "easeOutQuad",
        });
      } else {
        slot.style.opacity = isHovered ? "0.92" : "0";
      }
    }
  }

  function resetTelemetry() {
    metricTimeEl.textContent = "—";
    metricNodesEl.textContent = "—";
    metricDepthEl.textContent = "—";
    metricScoreEl.textContent = "—";
    treeMetaEl.textContent = "Waiting for AI move";
    treeLogEl.textContent = "No search recorded yet. Make a move to inspect the tree.";
  }

  function updateTelemetry(data) {
    metricTimeEl.textContent = `${data.time_ms} ms`;
    metricNodesEl.textContent = data.nodes.toLocaleString();
    metricDepthEl.textContent = `K = ${data.depth}`;
    metricScoreEl.textContent = String(data.score ?? "—");
    treeMetaEl.textContent = data.use_pruning ? "Alpha-Beta Pruning" : "Unpruned Minimax";

    if (Array.isArray(data.tree_lines) && data.tree_lines.length > 0) {
      treeLogEl.textContent = data.tree_lines.join("\n");
    } else if (!state.inspectorOpen) {
      treeLogEl.textContent = "Open Under the Hood before a move to capture the decision tree.";
    } else {
      treeLogEl.textContent = "No tree lines recorded for this move.";
    }
  }

  async function requestAiMove(expectedGameId) {
    state.isThinking = true;
    updateBoardInteractivity();
    setStatus("AI is thinking…", "thinking");

    try {
      const res = await fetch("/api/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grid: state.grid,
          difficulty: state.difficulty,
          use_pruning: state.usePruning,
          include_tree: state.inspectorOpen,
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || `Request failed (${res.status})`);
      }

      const data = await res.json();
      if (expectedGameId !== state.gameId) return;

      state.grid = data.grid;
      renderDisc(data.row, data.move, AI, true);
      updateTelemetry(data);

      if (data.winner === AI) {
        state.gameOver = true;
        highlightWinningCells(data.winning_cells);
        setStatus("AI wins! Better luck next round.", "win-ai");
      } else if (data.is_draw) {
        state.gameOver = true;
        setStatus("Draw game — the board is full.", "draw");
      } else {
        setStatus("Your turn — pick a column to drop a disc.", "human");
      }
    } catch (err) {
      if (expectedGameId !== state.gameId) return;
      setStatus(`Error: ${err.message}`, "draw");
    } finally {
      if (expectedGameId === state.gameId) {
        state.isThinking = false;
        updateBoardInteractivity();
      }
    }
  }

  function handleColumnClick(col) {
    if (state.isThinking || state.gameOver) return;
    const row = getLandingRow(state.grid, col);
    if (row === -1) return;

    state.grid[row][col] = HUMAN;
    renderDisc(row, col, HUMAN, true);

    const winCells = findWinningCells(state.grid);
    if (winCells.length === 4) {
      state.gameOver = true;
      highlightWinningCells(winCells);
      updateBoardInteractivity();
      setStatus("You win! Four in a row.", "win-human");
      return;
    }

    if (isBoardFull(state.grid)) {
      state.gameOver = true;
      updateBoardInteractivity();
      setStatus("Draw game — the board is full.", "draw");
      return;
    }

    requestAiMove(state.gameId);
  }

  function startNewGame() {
    state.gameId += 1;
    state.grid = createEmptyGrid();
    state.gameOver = false;
    state.isThinking = false;
    state.winningCells = [];

    clearBoardVisuals();
    resetTelemetry();
    updateBoardInteractivity();

    if (state.starter === "ai") {
      requestAiMove(state.gameId);
    } else {
      setStatus("Your turn — pick a column to drop a disc.", "human");
    }
  }

  function toggleInspector() {
    state.inspectorOpen = !state.inspectorOpen;
    inspectorToggleBtn.setAttribute("aria-expanded", String(state.inspectorOpen));

    if (state.inspectorOpen) {
      inspectorPanelEl.hidden = false;
      if (hasAnime()) {
        window.anime.remove(inspectorPanelEl);
        window.anime({
          targets: inspectorPanelEl,
          opacity: [0, 1],
          translateY: [-10, 0],
          duration: 280,
          easing: "easeOutCubic",
        });
      }
      if (lenis) {
        setTimeout(() => lenis.scrollTo(inspectorPanelEl, { offset: -16 }), 60);
      }
    } else if (hasAnime()) {
      window.anime.remove(inspectorPanelEl);
      window.anime({
        targets: inspectorPanelEl,
        opacity: [1, 0],
        translateY: [0, -8],
        duration: 180,
        easing: "easeInQuad",
        complete: () => {
          if (!state.inspectorOpen) inspectorPanelEl.hidden = true;
        },
      });
    } else {
      inspectorPanelEl.hidden = true;
    }
  }

  function bindControls() {
    for (const btn of difficultyBtns) {
      btn.addEventListener("click", () => {
        state.difficulty = btn.dataset.difficulty;
        for (const b of difficultyBtns) {
          b.classList.toggle("is-active", b === btn);
        }
      });
    }

    for (const btn of starterBtns) {
      btn.addEventListener("click", () => {
        const nextStarter = btn.dataset.starter;
        if (state.starter === nextStarter) return;
        state.starter = nextStarter;
        for (const b of starterBtns) {
          b.classList.toggle("is-active", b === btn);
        }
        startNewGame();
      });
    }

    newGameBtn.addEventListener("click", startNewGame);
    inspectorToggleBtn.addEventListener("click", toggleInspector);

    pruningToggleEl.addEventListener("change", () => {
      state.usePruning = pruningToggleEl.checked;
      pruningLabelEl.textContent = state.usePruning
        ? "Alpha-Beta Pruning: On"
        : "Alpha-Beta Pruning: Off";
    });
  }

  function init() {
    buildBoardDom();
    bindControls();
    initLenis();
    animateInitialEntrance();
    startNewGame();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
