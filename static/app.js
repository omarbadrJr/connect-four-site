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
    isThinking: false,
    isResetting: false,
    gameOver: false,
    pointerInBoard: false,
    activeCol: 3,
    gameId: 0,
    scores: {
      human: 0,
      draw: 0,
      ai: 0,
    },
  };

  const boardFrameEl = document.getElementById("board-frame");
  const boardEl = document.getElementById("board");
  const railTrackEl = document.getElementById("rail-track");
  const railTokenEl = document.getElementById("rail-token");
  const releaseBarEl = document.getElementById("release-bar");
  const winSvgEl = document.getElementById("win-svg");
  const winLineEl = document.getElementById("win-line");

  const statusRowEl = document.getElementById("status-row");
  const statusTokenEl = document.getElementById("status-token");
  const statusTextEl = document.getElementById("status-text");

  const scoreHumanEl = document.getElementById("score-human");
  const scoreDrawEl = document.getElementById("score-draw");
  const scoreAiEl = document.getElementById("score-ai");

  const difficultyBtns = Array.from(document.querySelectorAll("[data-difficulty]"));
  const starterBtns = Array.from(document.querySelectorAll("[data-starter]"));
  const clearBoardBtn = document.getElementById("clear-board-btn");
  const inspectTreeBtn = document.getElementById("inspect-tree-btn");
  const pruningToggleEl = document.getElementById("pruning-toggle");

  const metricTimeEl = document.getElementById("metric-time");
  const metricNodesEl = document.getElementById("metric-nodes");
  const metricDepthEl = document.getElementById("metric-depth");
  const metricScoreEl = document.getElementById("metric-score");

  const treeDeckEl = document.getElementById("tree-deck");
  const deckProgressEl = document.getElementById("deck-progress");
  const deckModeEl = document.getElementById("deck-mode");
  const deckNodesEl = document.getElementById("deck-nodes");
  const deckLatencyEl = document.getElementById("deck-latency");
  const treeLogEl = document.getElementById("tree-log");

  const cellEls = [];
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let lenis = null;
  let scanTimer = null;

  function createEmptyGrid() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(EMPTY));
  }

  function prefersReducedMotion() {
    return reducedMotionQuery.matches;
  }

  function hasAnime() {
    return typeof window.anime === "function";
  }

  function initLenis() {
    if (prefersReducedMotion() || typeof window.Lenis !== "function") return;
    lenis = new window.Lenis({
      duration: 1.05,
      smoothWheel: true,
    });
    lenis.on("scroll", updateDeckScrollProgress);
    function raf(time) {
      lenis.raf(time);
      requestAnimationFrame(raf);
    }
    requestAnimationFrame(raf);
  }

  function updateDeckScrollProgress() {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (maxScroll <= 0) {
      deckProgressEl.style.width = "100%";
      return;
    }
    const pct = Math.max(0, Math.min(100, (window.scrollY / maxScroll) * 100));
    deckProgressEl.style.width = `${pct.toFixed(1)}%`;
  }

  function buildBoardDom() {
    const cells = boardEl.querySelectorAll(".cell");
    for (const c of cells) c.remove();
    cellEls.length = 0;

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

        cell.addEventListener("mouseenter", () => setActiveColumn(c));
        cell.addEventListener("focus", () => setActiveColumn(c));
        cell.addEventListener("click", () => handleColumnClick(c));

        boardEl.appendChild(cell);
        rowCells.push(cell);
      }
      cellEls.push(rowCells);
    }

    boardEl.addEventListener("mouseenter", () => {
      state.pointerInBoard = true;
    });

    boardEl.addEventListener("mouseleave", () => {
      state.pointerInBoard = false;
      if (!state.isThinking && !state.gameOver) {
        hideRailToken();
      }
    });
  }

  function getColumnCenterX(col) {
    const targetCell = cellEls[0]?.[col];
    if (!targetCell) return 0;
    const trackRect = railTrackEl.getBoundingClientRect();
    const cellRect = targetCell.getBoundingClientRect();
    const tokenWidth = railTokenEl.offsetWidth || cellRect.width * 0.78;
    return cellRect.left - trackRect.left + (cellRect.width - tokenWidth) / 2;
  }

  function moveRailToken(col, player = HUMAN, instant = false) {
    const x = getColumnCenterX(col);
    railTokenEl.classList.remove("human", "ai");
    railTokenEl.classList.add(player === AI ? "ai" : "human");

    if (hasAnime()) {
      window.anime.remove(railTokenEl);
    }

    if (prefersReducedMotion() || !hasAnime() || instant) {
      if (hasAnime()) {
        window.anime.set(railTokenEl, { translateX: x, opacity: 1 });
      } else {
        railTokenEl.style.transform = `translateX(${x}px)`;
        railTokenEl.style.opacity = "1";
      }
      return;
    }

    window.anime({
      targets: railTokenEl,
      translateX: x,
      opacity: 1,
      duration: 140,
      easing: "easeOutExpo",
    });
  }

  function hideRailToken() {
    if (prefersReducedMotion() || !hasAnime()) {
      railTokenEl.style.opacity = "0";
      return;
    }
    window.anime.remove(railTokenEl);
    window.anime({
      targets: railTokenEl,
      opacity: 0,
      duration: 110,
      easing: "easeOutQuad",
    });
  }

  function startAiScan() {
    stopAiScan();
    const valid = [];
    for (let c = 0; c < COLS; c += 1) {
      if (state.grid[0][c] === EMPTY) valid.push(c);
    }
    if (valid.length === 0) return;

    let idx = 0;
    moveRailToken(valid[0], AI, prefersReducedMotion());
    if (prefersReducedMotion()) return;

    scanTimer = window.setInterval(() => {
      idx = (idx + 1) % valid.length;
      moveRailToken(valid[idx], AI, false);
    }, 150);
  }

  function stopAiScan() {
    if (scanTimer !== null) {
      window.clearInterval(scanTimer);
      scanTimer = null;
    }
  }

  function setActiveColumn(col) {
    state.activeCol = col;
    if (state.isThinking || state.gameOver || state.isResetting) return;

    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        cellEls[r][c].classList.toggle("is-column-hovered", c === col);
      }
    }

    if (state.grid[0][col] === EMPTY) {
      moveRailToken(col, HUMAN, false);
    } else {
      hideRailToken();
    }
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
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS - 3; c += 1) {
        const v = grid[r][c];
        if (v !== EMPTY && v === grid[r][c + 1] && v === grid[r][c + 2] && v === grid[r][c + 3]) {
          return [[r, c], [r, c + 1], [r, c + 2], [r, c + 3]];
        }
      }
    }
    for (let c = 0; c < COLS; c += 1) {
      for (let r = 0; r < ROWS - 3; r += 1) {
        const v = grid[r][c];
        if (v !== EMPTY && v === grid[r + 1][c] && v === grid[r + 2][c] && v === grid[r + 3][c]) {
          return [[r, c], [r + 1, c], [r + 2, c], [r + 3, c]];
        }
      }
    }
    for (let r = 0; r < ROWS - 3; r += 1) {
      for (let c = 0; c < COLS - 3; c += 1) {
        const v = grid[r][c];
        if (v !== EMPTY && v === grid[r + 1][c + 1] && v === grid[r + 2][c + 2] && v === grid[r + 3][c + 3]) {
          return [[r, c], [r + 1, c + 1], [r + 2, c + 2], [r + 3, c + 3]];
        }
      }
    }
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

  function renderDisc(row, col, player, onLanded = null) {
    const cell = cellEls[row][col];
    cell.innerHTML = "";
    cell.classList.add("is-occupied");

    const disc = document.createElement("div");
    disc.className = `disc ${player === HUMAN ? "human" : "ai"}`;
    cell.appendChild(disc);

    if (prefersReducedMotion() || !hasAnime()) {
      disc.style.opacity = "1";
      if (onLanded) onLanded();
      return;
    }

    const cellRect = cell.getBoundingClientRect();
    const step = cellRect.height > 0 ? cellRect.height + 8 : 68;
    const startY = -(row + 1.4) * step;
    const duration = Math.round(190 + Math.sqrt(row + 1) * 95);

    window.anime
      .timeline({
        targets: disc,
        complete: () => {
          if (onLanded) onLanded();
        },
      })
      .add({
        translateY: [startY, 0],
        scaleY: [1.03, 0.94],
        scaleX: [0.97, 1.05],
        duration,
        easing: "easeInQuad",
      })
      .add({
        translateY: [0, -Math.min(7, 2 + row)],
        scaleY: [0.94, 1.02],
        scaleX: [1.05, 0.99],
        duration: 85,
        easing: "easeOutQuad",
      })
      .add({
        translateY: 0,
        scaleY: 1,
        scaleX: 1,
        duration: 95,
        easing: "easeOutCubic",
      });

    window.anime({
      targets: boardFrameEl,
      translateY: [0, 1.5, 0],
      duration: 150,
      delay: duration - 20,
      easing: "easeOutQuad",
    });
  }

  function resetWinSvg() {
    if (hasAnime()) window.anime.remove(winLineEl);
    winLineEl.style.opacity = "0";
    winLineEl.style.strokeDasharray = "";
    winLineEl.style.strokeDashoffset = "";
  }

  function drawWinningLine(cells) {
    if (cells.length !== 4) return;
    const first = cellEls[cells[0][0]][cells[0][1]];
    const last = cellEls[cells[3][0]][cells[3][1]];

    const x1 = first.offsetLeft + first.offsetWidth / 2;
    const y1 = first.offsetTop + first.offsetHeight / 2;
    const x2 = last.offsetLeft + last.offsetWidth / 2;
    const y2 = last.offsetTop + last.offsetHeight / 2;

    winLineEl.setAttribute("x1", String(x1));
    winLineEl.setAttribute("y1", String(y1));
    winLineEl.setAttribute("x2", String(x2));
    winLineEl.setAttribute("y2", String(y2));

    const length = Math.hypot(x2 - x1, y2 - y1) || 1;
    winLineEl.style.opacity = "1";

    if (prefersReducedMotion() || !hasAnime()) {
      winLineEl.style.strokeDasharray = "";
      winLineEl.style.strokeDashoffset = "0";
      return;
    }

    winLineEl.style.strokeDasharray = String(length);
    winLineEl.style.strokeDashoffset = String(length);

    window.anime({
      targets: winLineEl,
      strokeDashoffset: [length, 0],
      duration: 360,
      easing: "easeOutExpo",
    });
  }

  function highlightWinningCells(cells) {
    const winSet = new Set(cells.map(([r, c]) => `${r},${c}`));
    const winningDiscs = [];

    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const cell = cellEls[r][c];
        if (!cell.classList.contains("is-occupied")) continue;
        if (winSet.has(`${r},${c}`)) {
          cell.classList.add("is-winning");
          const disc = cell.querySelector(".disc");
          if (disc) winningDiscs.push(disc);
        } else {
          cell.classList.add("is-dimmed");
        }
      }
    }

    drawWinningLine(cells);

    if (winningDiscs.length > 0 && !prefersReducedMotion() && hasAnime()) {
      window.anime({
        targets: winningDiscs,
        translateY: 0,
        scale: [1, 1.07],
        duration: 460,
        delay: window.anime.stagger(55),
        direction: "alternate",
        loop: true,
        easing: "easeInOutSine",
      });
    }
  }

  function clearBoardDomImmediately() {
    resetWinSvg();
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const cell = cellEls[r][c];
        const disc = cell.querySelector(".disc");
        if (disc && hasAnime()) window.anime.remove(disc);
        cell.innerHTML = "";
        cell.classList.remove(
          "is-occupied",
          "is-winning",
          "is-dimmed",
          "is-disabled",
          "is-column-hovered"
        );
      }
    }
  }

  function cascadeClearBoard(onFinished) {
    const discs = [];
    for (let r = ROWS - 1; r >= 0; r -= 1) {
      for (let c = 0; c < COLS; c += 1) {
        const disc = cellEls[r][c].querySelector(".disc");
        if (disc) {
          if (hasAnime()) window.anime.remove(disc);
          discs.push(disc);
        }
      }
    }

    if (discs.length === 0 || prefersReducedMotion() || !hasAnime()) {
      clearBoardDomImmediately();
      onFinished();
      return;
    }

    resetWinSvg();
    state.isResetting = true;
    updateBoardInteractivity();

    const tl = window.anime.timeline({
      complete: () => {
        clearBoardDomImmediately();
        state.isResetting = false;
        onFinished();
      },
    });

    tl.add({
      targets: releaseBarEl,
      translateX: [0, 34],
      duration: 140,
      easing: "easeOutQuad",
    })
      .add(
        {
          targets: discs,
          translateY: 220,
          opacity: 0,
          duration: 240,
          delay: window.anime.stagger(14),
          easing: "easeInCubic",
        },
        "-=40"
      )
      .add({
        targets: releaseBarEl,
        translateX: 0,
        duration: 160,
        easing: "easeOutExpo",
      });
  }

  function setStatus(text, tone) {
    statusTextEl.textContent = text;
    statusRowEl.classList.remove("is-win-human", "is-win-ai", "is-draw");
    statusTokenEl.className = `status-token ${tone}`;

    if (tone === "win-human") {
      statusTokenEl.className = "status-token human";
      statusRowEl.classList.add("is-win-human");
    } else if (tone === "win-ai") {
      statusTokenEl.className = "status-token ai";
      statusRowEl.classList.add("is-win-ai");
    } else if (tone === "draw") {
      statusTokenEl.className = "status-token neutral";
      statusRowEl.classList.add("is-draw");
    }
  }

  function updateScoreboard() {
    scoreHumanEl.textContent = String(state.scores.human);
    scoreDrawEl.textContent = String(state.scores.draw);
    scoreAiEl.textContent = String(state.scores.ai);
  }

  function updateBoardInteractivity() {
    const locked = state.isThinking || state.gameOver || state.isResetting;
    boardEl.classList.toggle("is-locked", state.isThinking);

    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const colFull = state.grid[0][c] !== EMPTY;
        cellEls[r][c].classList.toggle("is-disabled", locked || colFull);
      }
    }
  }

  function resetTelemetry() {
    metricTimeEl.textContent = "—";
    metricNodesEl.textContent = "—";
    metricDepthEl.textContent = "—";
    metricScoreEl.textContent = "—";
    deckModeEl.textContent = state.usePruning ? "Alpha-Beta pruning" : "Unpruned Minimax";
    deckNodesEl.textContent = "0 nodes";
    deckLatencyEl.textContent = "—";
    treeLogEl.textContent = "Waiting for the first AI move to record search nodes.";
  }

  function updateTelemetry(data) {
    metricTimeEl.textContent = `${data.time_ms} ms`;
    metricNodesEl.textContent = data.nodes.toLocaleString();
    metricDepthEl.textContent = `K=${data.depth}`;
    metricScoreEl.textContent = String(data.score ?? "—");

    deckModeEl.textContent = data.use_pruning ? "Alpha-Beta pruning" : "Unpruned Minimax";
    deckNodesEl.textContent = `${data.nodes.toLocaleString()} nodes`;
    deckLatencyEl.textContent = `${data.time_ms} ms`;

    if (Array.isArray(data.tree_lines) && data.tree_lines.length > 0) {
      treeLogEl.textContent = data.tree_lines.join("\n");
    } else {
      treeLogEl.textContent = "No search nodes recorded for this move.";
    }
  }

  async function requestAiMove(expectedGameId) {
    state.isThinking = true;
    updateBoardInteractivity();
    setStatus("AI is evaluating moves...", "thinking");
    startAiScan();

    try {
      const res = await fetch("/api/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grid: state.grid,
          difficulty: state.difficulty,
          use_pruning: state.usePruning,
          include_tree: true,
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || `Server error (${res.status})`);
      }

      const data = await res.json();
      if (expectedGameId !== state.gameId) return;

      stopAiScan();
      moveRailToken(data.move, AI, true);
      state.grid = data.grid;
      hideRailToken();
      updateTelemetry(data);

      if (data.winner === AI) {
        state.gameOver = true;
        state.scores.ai += 1;
        updateScoreboard();
        setStatus("AI wins — four in a row.", "win-ai");
        renderDisc(data.row, data.move, AI, () => {
          if (expectedGameId === state.gameId) {
            highlightWinningCells(data.winning_cells);
          }
        });
      } else {
        renderDisc(data.row, data.move, AI);
        if (data.is_draw) {
          state.gameOver = true;
          state.scores.draw += 1;
          updateScoreboard();
          setStatus("Draw game — board full.", "draw");
        } else {
          setStatus("Your turn — select a column.", "human");
        }
      }
    } catch (err) {
      if (expectedGameId !== state.gameId) return;
      stopAiScan();
      hideRailToken();
      setStatus(`Move failed: ${err.message}`, "draw");
    } finally {
      if (expectedGameId === state.gameId) {
        state.isThinking = false;
        updateBoardInteractivity();
        if (!state.gameOver && (state.pointerInBoard || boardEl.matches(":hover"))) {
          setActiveColumn(state.activeCol);
        }
      }
    }
  }

  function handleColumnClick(col) {
    if (state.isThinking || state.gameOver || state.isResetting) return;
    const row = getLandingRow(state.grid, col);
    if (row === -1) return;

    state.activeCol = col;
    state.grid[row][col] = HUMAN;

    const winCells = findWinningCells(state.grid);
    if (winCells.length === 4) {
      const winGameId = state.gameId;
      state.gameOver = true;
      state.scores.human += 1;
      updateScoreboard();
      updateBoardInteractivity();
      setStatus("You win — four in a row.", "win-human");
      renderDisc(row, col, HUMAN, () => {
        if (winGameId === state.gameId) {
          highlightWinningCells(winCells);
        }
      });
      hideRailToken();
      return;
    }

    renderDisc(row, col, HUMAN);
    hideRailToken();

    if (isBoardFull(state.grid)) {
      state.gameOver = true;
      state.scores.draw += 1;
      updateScoreboard();
      updateBoardInteractivity();
      setStatus("Draw game — board full.", "draw");
      return;
    }

    requestAiMove(state.gameId);
  }

  function startNewGame(animateCascade = true) {
    if (state.isResetting) return;
    stopAiScan();
    hideRailToken();

    state.gameId += 1;
    const targetGameId = state.gameId;
    state.grid = createEmptyGrid();
    state.gameOver = false;
    state.isThinking = false;

    const finishStart = () => {
      if (targetGameId !== state.gameId) return;
      resetTelemetry();
      updateBoardInteractivity();
      if (state.starter === "ai") {
        requestAiMove(targetGameId);
      } else {
        setStatus("Your turn — select a column.", "human");
      }
    };

    if (animateCascade) {
      cascadeClearBoard(finishStart);
    } else {
      clearBoardDomImmediately();
      finishStart();
    }
  }

  function handleKeydown(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const tag = event.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setActiveColumn((state.activeCol + COLS - 1) % COLS);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setActiveColumn((state.activeCol + 1) % COLS);
    } else if (event.key === "Enter" || event.key === " ") {
      if (tag === "BUTTON") return;
      event.preventDefault();
      handleColumnClick(state.activeCol);
    } else if (event.key >= "1" && event.key <= "7") {
      event.preventDefault();
      handleColumnClick(Number(event.key) - 1);
    } else if (event.key === "r" || event.key === "R") {
      event.preventDefault();
      startNewGame(true);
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
        startNewGame(true);
      });
    }

    clearBoardBtn.addEventListener("click", () => startNewGame(true));

    inspectTreeBtn.addEventListener("click", () => {
      if (lenis) {
        lenis.scrollTo(treeDeckEl, { offset: -16 });
      } else {
        treeDeckEl.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "start",
        });
      }
    });

    pruningToggleEl.addEventListener("change", () => {
      state.usePruning = pruningToggleEl.checked;
      deckModeEl.textContent = state.usePruning ? "Alpha-Beta pruning" : "Unpruned Minimax";
    });

    window.addEventListener("scroll", updateDeckScrollProgress, { passive: true });
    window.addEventListener("resize", () => {
      if (state.gameOver) {
        const winCells = findWinningCells(state.grid);
        if (winCells.length === 4) drawWinningLine(winCells);
      }
    });
    document.addEventListener("keydown", handleKeydown);
  }

  function init() {
    buildBoardDom();
    bindControls();
    initLenis();
    updateDeckScrollProgress();
    startNewGame(false);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
