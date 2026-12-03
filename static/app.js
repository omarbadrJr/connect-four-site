(() => {
  const ROWS = 6;
  const COLS = 7;
  const EMPTY = 0;
  const HUMAN = 1;
  const AI = 2;
  const SVG_NS = "http://www.w3.org/2000/svg";

  const state = {
    grid: createEmptyGrid(),
    difficulty: "medium",
    starter: "human",
    usePruning: true,
    soundEnabled: true,
    engineMode: "detecting",
    engineReady: false,
    isThinking: false,
    isResetting: false,
    gameOver: false,
    pointerInBoard: false,
    activeCol: 3,
    gameId: 0,
    lastMove: null,
    lastEvalScore: null,
    lastTreeLines: [],
    lastTelemetry: null,
    lastAiSnapshot: null,
    lastOutcome: null,
    treeView: "visual",
    treeFilter: "all",
    parsedTree: null,
    history: [],
    scores: {
      human: 0,
      draw: 0,
      ai: 0,
    },
  };

  const boardFrameEl = document.getElementById("board-frame");
  const discLayerEl = document.getElementById("disc-layer");
  const faceplateEl = document.getElementById("board-faceplate");
  const boardEl = document.getElementById("board");
  const railTrackEl = document.getElementById("rail-track");
  const railTokenEl = document.getElementById("rail-token");
  const releaseBarEl = document.getElementById("release-bar");
  const winSvgEl = document.getElementById("win-svg");
  const winLineEl = document.getElementById("win-line");

  const evalBarEl = document.getElementById("eval-bar");
  const evalAiFillEl = document.getElementById("eval-ai-fill");
  const evalLabelEl = document.getElementById("eval-label");

  const statusRowEl = document.getElementById("status-row");
  const statusTokenEl = document.getElementById("status-token");
  const statusTextEl = document.getElementById("status-text");

  const scoreHumanEl = document.getElementById("score-human");
  const scoreDrawEl = document.getElementById("score-draw");
  const scoreAiEl = document.getElementById("score-ai");

  const difficultyBtns = Array.from(document.querySelectorAll("[data-difficulty]"));
  const starterBtns = Array.from(document.querySelectorAll("[data-starter]"));
  const undoBtn = document.getElementById("undo-btn");
  const clearBoardBtn = document.getElementById("clear-board-btn");
  const inspectTreeBtn = document.getElementById("inspect-tree-btn");
  const soundToggleBtn = document.getElementById("sound-toggle-btn");
  const soundIconOnEl = document.getElementById("sound-icon-on");
  const soundIconOffEl = document.getElementById("sound-icon-off");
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
  const treeVisualShellEl = document.getElementById("tree-visual-shell");
  const treeEmptyEl = document.getElementById("tree-empty");
  const treeCanvasEl = document.getElementById("tree-canvas");
  const treeEdgesEl = document.getElementById("tree-edges");
  const treeNodesEl = document.getElementById("tree-nodes");
  const treeLogShellEl = document.getElementById("tree-log-shell");
  const treeLogEl = document.getElementById("tree-log");

  const treeViewBtns = Array.from(document.querySelectorAll("[data-tree-view]"));
  const treeExpandControlsEl = document.getElementById("tree-expand-controls");
  const treeExpandBtn = document.getElementById("tree-expand-btn");
  const treeCollapseBtn = document.getElementById("tree-collapse-btn");
  const filterBtns = Array.from(document.querySelectorAll("[data-tree-filter]"));
  const countAllEl = document.getElementById("count-all");
  const countPrunedEl = document.getElementById("count-pruned");
  const countTerminalEl = document.getElementById("count-terminal");
  const countTtEl = document.getElementById("count-tt");

  const compareBtn = document.getElementById("compare-btn");
  const compareStripEl = document.getElementById("compare-strip");
  const cmpAbEl = document.getElementById("cmp-ab");
  const cmpNoAbEl = document.getElementById("cmp-noab");
  const cmpReductionEl = document.getElementById("cmp-reduction");
  const cmpSpeedupEl = document.getElementById("cmp-speedup");

  const cellEls = [];
  const discSlotEls = [];
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let lenis = null;
  let scanTimer = null;
  let audioCtx = null;
  let pyodideWorker = null;
  let workerMsgId = 0;
  const pendingWorkerMoves = new Map();

  function createEmptyGrid() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(EMPTY));
  }

  function cloneGrid(grid) {
    return grid.map((row) => row.slice());
  }

  function prefersReducedMotion() {
    return reducedMotionQuery.matches;
  }

  function hasAnime() {
    return typeof window.anime === "function";
  }

  function getAudioContext() {
    if (!state.soundEnabled) return null;
    try {
      if (!audioCtx) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        audioCtx = new Ctor();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    } catch {
      return null;
    }
  }

  function playTone(freqStart, freqEnd, durationSec, gainPeak, type = "triangle", delaySec = 0) {
    const ctx = getAudioContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Audio playback is optional enhancement
    }
  }

  function playDropSound(row, delayMs = 0) {
    const delaySec = Math.max(0, delayMs / 1000);
    const pitchBase = 175 + (ROWS - row) * 14;
    playTone(pitchBase, 78, 0.075, 0.14, "triangle", delaySec);
    playTone(pitchBase * 1.45, 110, 0.045, 0.06, "sine", delaySec + 0.075);
  }

  function playReleaseSound() {
    playTone(240, 95, 0.16, 0.11, "triangle", 0);
    playTone(180, 72, 0.14, 0.08, "sine", 0.07);
  }

  function playWinSound(isHuman) {
    const notes = isHuman ? [440, 554.37, 659.25] : [392, 493.88, 587.33];
    notes.forEach((freq, idx) => {
      playTone(freq, freq * 1.01, 0.22, 0.09, "sine", idx * 0.085);
    });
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

  function refreshScrollBounds() {
    if (lenis && typeof lenis.resize === "function") {
      lenis.resize();
    }
    updateDeckScrollProgress();
  }

  function buildBoardDom() {
    const oldCells = boardEl.querySelectorAll(".cell");
    for (const c of oldCells) c.remove();
    discLayerEl.innerHTML = "";
    cellEls.length = 0;
    discSlotEls.length = 0;

    for (let r = 0; r < ROWS; r += 1) {
      const rowCells = [];
      const rowSlots = [];
      for (let c = 0; c < COLS; c += 1) {
        const slot = document.createElement("div");
        slot.className = "disc-slot";
        discLayerEl.appendChild(slot);
        rowSlots.push(slot);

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
      discSlotEls.push(rowSlots);
    }

    boardEl.addEventListener("mouseenter", () => {
      state.pointerInBoard = true;
    });

    boardEl.addEventListener("mouseleave", () => {
      state.pointerInBoard = false;
      clearTargetSlotHighlight();
      if (!state.isThinking && !state.gameOver) {
        hideRailToken();
      }
    });
  }

  function syncBoardFaceplate() {
    const width = boardEl.offsetWidth;
    const height = boardEl.offsetHeight;
    if (!width || !height) return;

    faceplateEl.setAttribute("viewBox", `0 0 ${width} ${height}`);
    faceplateEl.innerHTML = "";

    const defs = document.createElementNS(SVG_NS, "defs");

    const grad = document.createElementNS(SVG_NS, "linearGradient");
    grad.setAttribute("id", "board-cobalt-grad");
    grad.setAttribute("x1", "0");
    grad.setAttribute("y1", "0");
    grad.setAttribute("x2", "0");
    grad.setAttribute("y2", "1");

    const stops = [
      ["0%", "#1c4b7a"],
      ["14%", "#123458"],
      ["100%", "#123458"],
    ];
    for (const [offset, color] of stops) {
      const stop = document.createElementNS(SVG_NS, "stop");
      stop.setAttribute("offset", offset);
      stop.setAttribute("stop-color", color);
      grad.appendChild(stop);
    }
    defs.appendChild(grad);

    const mask = document.createElementNS(SVG_NS, "mask");
    mask.setAttribute("id", "board-cutouts");

    const maskBg = document.createElementNS(SVG_NS, "rect");
    maskBg.setAttribute("width", String(width));
    maskBg.setAttribute("height", String(height));
    maskBg.setAttribute("fill", "white");
    mask.appendChild(maskBg);

    const rimGroup = document.createElementNS(SVG_NS, "g");

    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const cell = cellEls[r]?.[c];
        if (!cell) continue;
        const cx = cell.offsetLeft + cell.offsetWidth / 2;
        const cy = cell.offsetTop + cell.offsetHeight / 2;
        const radius = Math.max(4, cell.offsetWidth / 2 - 0.5);

        const hole = document.createElementNS(SVG_NS, "circle");
        hole.setAttribute("cx", String(cx));
        hole.setAttribute("cy", String(cy));
        hole.setAttribute("r", String(radius));
        hole.setAttribute("fill", "black");
        mask.appendChild(hole);

        const rim = document.createElementNS(SVG_NS, "circle");
        rim.setAttribute("cx", String(cx));
        rim.setAttribute("cy", String(cy));
        rim.setAttribute("r", String(radius));
        rim.setAttribute("fill", "none");
        rim.setAttribute("stroke", "rgba(11, 31, 54, 0.45)");
        rim.setAttribute("stroke-width", "1.5");
        rimGroup.appendChild(rim);
      }
    }

    defs.appendChild(mask);
    faceplateEl.appendChild(defs);

    const plate = document.createElementNS(SVG_NS, "rect");
    plate.setAttribute("width", String(width));
    plate.setAttribute("height", String(height));
    plate.setAttribute("rx", "12");
    plate.setAttribute("fill", "url(#board-cobalt-grad)");
    plate.setAttribute("mask", "url(#board-cutouts)");
    faceplateEl.appendChild(plate);
    faceplateEl.appendChild(rimGroup);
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

  function clearTargetSlotHighlight() {
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        cellEls[r][c].classList.remove("is-target-slot", "is-column-hovered");
      }
    }
  }

  function setActiveColumn(col) {
    state.activeCol = col;
    if (state.isThinking || state.gameOver || state.isResetting) return;

    const landingRow = getLandingRow(state.grid, col);
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const cell = cellEls[r][c];
        cell.classList.toggle("is-column-hovered", c === col);
        cell.classList.toggle("is-target-slot", c === col && r === landingRow);
      }
    }

    if (landingRow >= 0) {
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

  function applyLastMoveMarker(lastMove) {
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const disc = discSlotEls[r][c].querySelector(".disc");
        if (disc) {
          disc.classList.toggle(
            "is-last-move",
            Boolean(lastMove && lastMove.row === r && lastMove.col === c)
          );
        }
      }
    }
  }

  function renderDisc(row, col, player, onLanded = null, animateDrop = true) {
    const cell = cellEls[row][col];
    const slot = discSlotEls[row][col];
    cell.classList.add("is-occupied");
    cell.classList.remove("is-target-slot");

    slot.innerHTML = "";
    const disc = document.createElement("div");
    disc.className = `disc ${player === HUMAN ? "human" : "ai"}`;
    slot.appendChild(disc);

    if (player === AI) {
      state.lastMove = { row, col };
      applyLastMoveMarker(state.lastMove);
    }

    if (!animateDrop || prefersReducedMotion() || !hasAnime()) {
      disc.style.opacity = "1";
      if (onLanded) onLanded();
      return;
    }

    const cellRect = cell.getBoundingClientRect();
    const step = cellRect.height > 0 ? cellRect.height + 8 : 68;
    const startY = -(row + 1.4) * step;
    const duration = Math.round(190 + Math.sqrt(row + 1) * 95);

    playDropSound(row, duration - 12);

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

  function renderGridInstant(grid, lastMove) {
    clearBoardDomImmediately();
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const val = grid[r][c];
        if (val !== EMPTY) {
          renderDisc(r, c, val, null, false);
        }
      }
    }
    state.lastMove = lastMove ? { ...lastMove } : null;
    applyLastMoveMarker(state.lastMove);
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

  function highlightWinningCells(cells, isHumanWin) {
    const winSet = new Set(cells.map(([r, c]) => `${r},${c}`));
    const winningDiscs = [];

    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const cell = cellEls[r][c];
        const slot = discSlotEls[r][c];
        if (!cell.classList.contains("is-occupied")) continue;
        if (winSet.has(`${r},${c}`)) {
          slot.classList.add("is-winning");
          const disc = slot.querySelector(".disc");
          if (disc) winningDiscs.push(disc);
        } else {
          slot.classList.add("is-dimmed");
        }
      }
    }

    drawWinningLine(cells);
    playWinSound(isHumanWin);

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
        const slot = discSlotEls[r][c];
        const disc = slot.querySelector(".disc");
        if (disc && hasAnime()) window.anime.remove(disc);
        slot.innerHTML = "";
        slot.classList.remove("is-winning", "is-dimmed");
        cell.classList.remove(
          "is-occupied",
          "is-disabled",
          "is-column-hovered",
          "is-target-slot"
        );
      }
    }
  }

  function cascadeClearBoard(onFinished) {
    const discs = [];
    for (let r = ROWS - 1; r >= 0; r -= 1) {
      for (let c = 0; c < COLS; c += 1) {
        const disc = discSlotEls[r][c].querySelector(".disc");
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
    playReleaseSound();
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

  function updateEvalBar(score) {
    state.lastEvalScore = score;
    let aiPercent = 50;
    let label = "0";

    if (score === "INF") {
      aiPercent = 100;
      label = "AI";
    } else if (score === "-INF") {
      aiPercent = 0;
      label = "YOU";
    } else if (typeof score === "number" && Number.isFinite(score)) {
      aiPercent = Math.round((50 + 46 * Math.tanh(score / 180)) * 10) / 10;
      label = score > 0 ? `+${score}` : String(score);
    }

    evalLabelEl.textContent = label;
    evalBarEl.setAttribute("aria-valuenow", String(Math.round(aiPercent)));

    if (prefersReducedMotion() || !hasAnime()) {
      evalAiFillEl.style.height = `${aiPercent}%`;
      return;
    }

    window.anime.remove(evalAiFillEl);
    window.anime({
      targets: evalAiFillEl,
      height: `${aiPercent}%`,
      duration: 380,
      easing: "easeOutExpo",
    });
  }

  function updateBoardInteractivity() {
    const locked = !state.engineReady || state.isThinking || state.gameOver || state.isResetting;
    boardEl.classList.toggle("is-locked", !state.engineReady || state.isThinking);

    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const colFull = state.grid[0][c] !== EMPTY;
        cellEls[r][c].classList.toggle("is-disabled", locked || colFull);
      }
    }

    undoBtn.disabled =
      !state.engineReady || state.isThinking || state.isResetting || state.history.length === 0;
    compareBtn.disabled =
      !state.engineReady ||
      state.isThinking ||
      state.isResetting ||
      !state.lastAiSnapshot ||
      !state.lastAiSnapshot.usedPruning;
  }

  function classifyTreeLine(line) {
    if (line.includes("PRUNED")) return "pruned";
    if (line.includes("IMMEDIATE") || line.includes("TERMINAL")) return "terminal";
    if (line.includes("TT-HIT")) return "tt";
    if (line.includes("LEAF")) return "leaf";
    return "default";
  }

  function parseTreeLines(lines, bestCol) {
    if (!Array.isArray(lines) || lines.length === 0) return null;

    let root = null;
    const stack = [];
    let nextId = 1;

    const lineRegex = /^(ENTER|EXIT|LEAF|TERMINAL|IMMEDIATE|TT-HIT)\s*\|\s*col=([^\s|]+)\s*\|\s*val=([^\s(]+)(?:\s*\(a=([^,]+),\s*b=([^)]+)\))?/;
    const prunedRegex = /^PRUNED\s*\|\s*a=([^\s|]+)\s*\|\s*b=(.+)$/;

    for (const raw of lines) {
      const leadingSpaces = raw.match(/^ */)[0].length;
      const level = Math.floor(leadingSpaces / 2);
      const trimmed = raw.trim();

      if (!trimmed || trimmed.startsWith("child |") || trimmed.startsWith("...")) {
        continue;
      }

      const prunedMatch = trimmed.match(prunedRegex);
      if (prunedMatch) {
        const node = {
          id: nextId += 1,
          level,
          label: "PRUNED",
          kind: "pruned",
          col: null,
          val: "Cutoff",
          alpha: prunedMatch[1].trim(),
          beta: prunedMatch[2].trim(),
          children: [],
          expanded: false,
          isBestPath: false,
        };
        const parent = stack[level - 1];
        if (parent) parent.children.push(node);
        continue;
      }

      const match = trimmed.match(lineRegex);
      if (!match) continue;

      const [, label, colStr, valStr, alphaStr, betaStr] = match;
      const col = colStr === "None" ? null : Number(colStr);

      if (label === "EXIT") {
        const target = stack[level];
        if (target) {
          target.val = valStr;
          if (alphaStr !== undefined) target.alpha = alphaStr.trim();
          if (betaStr !== undefined) target.beta = betaStr.trim();
          stack[level] = null;
        }
        continue;
      }

      let kind = "leaf";
      if (label === "ENTER") {
        kind = valStr === "MIN" ? "min" : "max";
      } else if (label === "TERMINAL" || label === "IMMEDIATE") {
        kind = "terminal";
      } else if (label === "TT-HIT") {
        kind = "tt";
      }

      const node = {
        id: nextId += 1,
        level,
        label,
        kind,
        col,
        val: valStr,
        alpha: alphaStr ? alphaStr.trim() : null,
        beta: betaStr ? betaStr.trim() : null,
        children: [],
        expanded: level < 1,
        isBestPath: false,
      };

      if (level === 0 && !root) {
        root = node;
      } else {
        const parent = stack[level - 1];
        if (parent) parent.children.push(node);
      }

      if (label === "ENTER") {
        stack[level] = node;
      }
    }

    if (root) {
      root.isBestPath = true;
      if (bestCol !== null && bestCol !== undefined && root.children.length > 0) {
        let current = root.children.find(
          (ch) => ch.col !== null && ch.col === Number(bestCol)
        );
        while (current) {
          current.isBestPath = true;
          if (!current.children || current.children.length === 0) break;
          const next = current.children.find(
            (ch) => ch.kind !== "pruned" && ch.val === current.val
          );
          current = next || null;
        }
      }
    }

    return root;
  }

  function nodeMatchesFilter(node, filter) {
    if (filter === "all") return true;
    if (filter === "pruned") return node.kind === "pruned";
    if (filter === "terminal") return node.kind === "terminal";
    if (filter === "tt") return node.kind === "tt";
    return true;
  }

  function computeFilterReach(node, filter) {
    const selfMatch = nodeMatchesFilter(node, filter);
    let childMatch = false;
    for (const ch of node.children) {
      if (computeFilterReach(ch, filter)) {
        childMatch = true;
      }
    }
    node._selfMatch = selfMatch;
    node._hasMatch = selfMatch || childMatch;
    return node._hasMatch;
  }

  function createTreeNodeElement(node, isExpanded, animateEntry) {
    const branch = document.createElement("div");
    branch.className = "tbranch";
    branch.dataset.nodeId = String(node.id);

    const card = document.createElement("button");
    card.type = "button";
    const expandable = node.children.length > 0;
    const dimmed = state.treeFilter !== "all" && !node._selfMatch;

    card.className = [
      "tnode",
      `is-${node.kind}`,
      expandable ? "is-expandable" : "",
      node.isBestPath ? "is-best-path" : "",
      dimmed ? "is-dimmed" : "",
    ]
      .filter(Boolean)
      .join(" ");

    if (expandable) {
      card.setAttribute("aria-expanded", String(isExpanded));
    } else {
      card.tabIndex = -1;
    }

    const top = document.createElement("div");
    top.className = "tnode-top";

    const role = document.createElement("span");
    role.className = "tnode-role";
    if (node.kind === "max") role.textContent = "MAX";
    else if (node.kind === "min") role.textContent = "MIN";
    else if (node.kind === "pruned") role.textContent = "PRUNED";
    else if (node.kind === "tt") role.textContent = "TT-HIT";
    else if (node.label === "IMMEDIATE") role.textContent = "WIN MOVE";
    else if (node.label === "TERMINAL") role.textContent = "TERMINAL";
    else role.textContent = "LEAF";

    const colSpan = document.createElement("span");
    colSpan.className = "tnode-col";
    colSpan.textContent = node.col === null ? "Root" : `Col ${node.col + 1}`;

    top.appendChild(role);
    top.appendChild(colSpan);
    card.appendChild(top);

    const val = document.createElement("div");
    val.className = "tnode-val";
    if (node.val === "MAX" || node.val === "MIN") {
      val.textContent = "…";
    } else if (node.kind === "pruned") {
      val.textContent = "Cutoff";
    } else {
      val.textContent = `val ${node.val}`;
    }
    card.appendChild(val);

    const foot = document.createElement("div");
    foot.className = "tnode-foot";

    const bounds = document.createElement("span");
    bounds.className = "tnode-bounds";
    if (node.alpha !== null && node.beta !== null && node.alpha !== "N/A") {
      bounds.textContent = `a=${node.alpha} b=${node.beta}`;
    } else {
      bounds.textContent = "unpruned";
    }
    foot.appendChild(bounds);

    if (expandable) {
      const toggle = document.createElement("span");
      toggle.className = "tnode-toggle";
      toggle.textContent = isExpanded ? "−" : `+${node.children.length}`;
      foot.appendChild(toggle);

      card.addEventListener("click", () => {
        node.expanded = !node.expanded;
        renderVisualTree(node.expanded ? node.id : null);
      });
    }

    card.appendChild(foot);
    branch.appendChild(card);

    if (expandable && isExpanded) {
      const childrenRow = document.createElement("div");
      childrenRow.className = "tchildren";
      for (const child of node.children) {
        const childWillExpand =
          state.treeFilter !== "all"
            ? child.expanded || child.children.some((g) => g._hasMatch)
            : child.expanded;
        childrenRow.appendChild(
          createTreeNodeElement(child, childWillExpand, animateEntry === node.id)
        );
      }
      branch.appendChild(childrenRow);

      if (animateEntry === node.id && !prefersReducedMotion() && hasAnime()) {
        window.anime({
          targets: Array.from(childrenRow.children),
          opacity: [0, 1],
          translateY: [-8, 0],
          duration: 220,
          delay: window.anime.stagger(25),
          easing: "easeOutCubic",
        });
      }
    }

    return branch;
  }

  function drawTreeEdges() {
    if (state.treeView !== "visual" || treeCanvasEl.hidden) return;
    const canvasRect = treeCanvasEl.getBoundingClientRect();
    if (!canvasRect.width || !canvasRect.height) return;

    treeEdgesEl.setAttribute("viewBox", `0 0 ${canvasRect.width} ${canvasRect.height}`);
    treeEdgesEl.innerHTML = "";

    const branches = treeNodesEl.querySelectorAll(".tbranch");
    for (const branch of branches) {
      const childrenRow = branch.querySelector(":scope > .tchildren");
      if (!childrenRow) continue;

      const parentCard = branch.querySelector(":scope > .tnode");
      if (!parentCard) continue;
      const pRect = parentCard.getBoundingClientRect();
      const px = pRect.left - canvasRect.left + pRect.width / 2;
      const py = pRect.bottom - canvasRect.top;

      const childBranches = childrenRow.querySelectorAll(":scope > .tbranch");
      for (const childBranch of childBranches) {
        const childCard = childBranch.querySelector(":scope > .tnode");
        if (!childCard) continue;
        const cRect = childCard.getBoundingClientRect();
        const cx = cRect.left - canvasRect.left + cRect.width / 2;
        const cy = cRect.top - canvasRect.top;
        const midY = (py + cy) / 2;

        const path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("d", `M ${px} ${py} C ${px} ${midY}, ${cx} ${midY}, ${cx} ${cy}`);

        const isBest =
          parentCard.classList.contains("is-best-path") &&
          childCard.classList.contains("is-best-path");
        const isPruned = childCard.classList.contains("is-pruned");
        const isDimmed = childCard.classList.contains("is-dimmed");

        path.setAttribute(
          "class",
          [
            "tedge",
            isBest ? "is-best" : "",
            isPruned ? "is-pruned" : "",
            isDimmed ? "is-dimmed" : "",
          ]
            .filter(Boolean)
            .join(" ")
        );
        treeEdgesEl.appendChild(path);
      }
    }
  }

  function renderVisualTree(animateNodeId = null) {
    treeNodesEl.innerHTML = "";
    treeEdgesEl.innerHTML = "";

    if (!state.parsedTree) {
      treeEmptyEl.hidden = false;
      treeCanvasEl.hidden = true;
      refreshScrollBounds();
      return;
    }

    treeEmptyEl.hidden = true;
    treeCanvasEl.hidden = false;

    if (state.treeFilter !== "all") {
      computeFilterReach(state.parsedTree, state.treeFilter);
    }

    const rootExpanded =
      state.treeFilter !== "all"
        ? state.parsedTree.expanded || state.parsedTree.children.some((c) => c._hasMatch)
        : state.parsedTree.expanded;

    treeNodesEl.appendChild(
      createTreeNodeElement(state.parsedTree, rootExpanded, animateNodeId)
    );

    refreshScrollBounds();
    requestAnimationFrame(() => {
      drawTreeEdges();
    });
  }

  function setTreeExpandedDepth(maxExpandedLevel) {
    if (!state.parsedTree) return;
    function walk(node) {
      if (node.children.length > 0) {
        node.expanded = node.level < maxExpandedLevel;
        for (const ch of node.children) walk(ch);
      }
    }
    walk(state.parsedTree);
    renderVisualTree();
  }

  function setTreeView(view) {
    state.treeView = view;
    for (const b of treeViewBtns) {
      b.classList.toggle("is-active", b.dataset.treeView === view);
    }
    const isVisual = view === "visual";
    treeVisualShellEl.hidden = !isVisual;
    treeLogShellEl.hidden = isVisual;
    treeExpandControlsEl.hidden = !isVisual;

    refreshScrollBounds();
    if (isVisual) {
      requestAnimationFrame(() => drawTreeEdges());
    }
  }

  function renderTreeLog() {
    const lines = state.lastTreeLines || [];
    let prunedCount = 0;
    let terminalCount = 0;
    let ttCount = 0;

    for (const line of lines) {
      const kind = classifyTreeLine(line);
      if (kind === "pruned") prunedCount += 1;
      else if (kind === "terminal") terminalCount += 1;
      else if (kind === "tt") ttCount += 1;
    }

    countAllEl.textContent = String(lines.length);
    countPrunedEl.textContent = String(prunedCount);
    countTerminalEl.textContent = String(terminalCount);
    countTtEl.textContent = String(ttCount);

    treeLogEl.innerHTML = "";
    if (lines.length === 0) {
      treeLogEl.textContent = "Waiting for the first AI move to record search nodes.";
      refreshScrollBounds();
      return;
    }

    const filtered = lines.filter((line) => {
      if (state.treeFilter === "all") return true;
      return classifyTreeLine(line) === state.treeFilter;
    });

    if (filtered.length === 0) {
      treeLogEl.textContent = `No ${state.treeFilter} nodes recorded in this search.`;
      refreshScrollBounds();
      return;
    }

    const frag = document.createDocumentFragment();
    for (const line of filtered) {
      const kind = classifyTreeLine(line);
      const span = document.createElement("span");
      span.className = `tree-line is-${kind === "tt" ? "tt-hit" : kind}`;
      span.textContent = line;
      frag.appendChild(span);
    }
    treeLogEl.appendChild(frag);
    refreshScrollBounds();
  }

  function hideCompareStrip() {
    compareStripEl.hidden = true;
    cmpAbEl.textContent = "—";
    cmpNoAbEl.textContent = "—";
    cmpReductionEl.textContent = "—";
    cmpSpeedupEl.textContent = "—";
    refreshScrollBounds();
  }

  function resetTelemetry() {
    state.lastTelemetry = null;
    state.lastTreeLines = [];
    state.lastAiSnapshot = null;
    state.parsedTree = null;

    metricTimeEl.textContent = "—";
    metricNodesEl.textContent = "—";
    metricDepthEl.textContent = "—";
    metricScoreEl.textContent = "—";

    deckModeEl.textContent = state.usePruning ? "Alpha-Beta pruning" : "Unpruned Minimax";
    deckNodesEl.textContent = "0 nodes";
    deckLatencyEl.textContent = "—";

    hideCompareStrip();
    renderTreeLog();
    renderVisualTree();
    updateEvalBar(null);
  }

  function applyTelemetry(data) {
    state.lastTelemetry = data;
    state.lastTreeLines = Array.isArray(data.tree_lines) ? data.tree_lines.slice() : [];
    state.parsedTree = parseTreeLines(state.lastTreeLines, data.move);

    if (state.treeFilter !== "all") {
      const hasMatch = state.lastTreeLines.some(
        (line) => classifyTreeLine(line) === state.treeFilter
      );
      if (!hasMatch) {
        state.treeFilter = "all";
        for (const b of filterBtns) {
          b.classList.toggle("is-active", b.dataset.treeFilter === "all");
        }
      }
    }

    metricTimeEl.textContent = `${data.time_ms} ms`;
    metricNodesEl.textContent = data.nodes.toLocaleString();
    metricDepthEl.textContent = `K=${data.depth}`;
    metricScoreEl.textContent = String(data.score ?? "—");

    deckModeEl.textContent = data.use_pruning ? "Alpha-Beta pruning" : "Unpruned Minimax";
    deckNodesEl.textContent = `${data.nodes.toLocaleString()} nodes`;
    deckLatencyEl.textContent = `${data.time_ms} ms`;

    renderTreeLog();
    renderVisualTree();
    updateEvalBar(data.score);
  }

  async function computeMove(payload) {
    if (state.engineMode === "pyodide") {
      if (!pyodideWorker) {
        throw new Error("Python Web Worker is not initialized");
      }
      const id = ++workerMsgId;
      return new Promise((resolve, reject) => {
        pendingWorkerMoves.set(id, { resolve, reject });
        pyodideWorker.postMessage({ type: "move", id, payload });
      });
    }

    const res = await fetch("api/move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.detail || `Server error (${res.status})`);
    }

    return res.json();
  }

  async function detectEngineMode() {
    state.engineReady = false;
    updateBoardInteractivity();

    if (!window.location.hostname.endsWith(".github.io")) {
      try {
        const res = await fetch("api/health", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          if (data.status === "ok") {
            state.engineMode = "api";
            state.engineReady = true;
            startNewGame(false);
            return;
          }
        }
      } catch {
        // Static hosting without FastAPI falls back to Pyodide
      }
    }

    state.engineMode = "pyodide";
    setStatus("Loading Python AI engine...", "thinking");

    pyodideWorker = new Worker("static/pyodide-worker.js");
    pyodideWorker.onmessage = (event) => {
      const msg = event.data || {};
      if (msg.type === "ready") {
        state.engineReady = true;
        startNewGame(false);
      } else if (msg.type === "init-error") {
        setStatus(`Failed to load Python engine: ${msg.message}`, "draw");
      } else if (msg.type === "result") {
        const pending = pendingWorkerMoves.get(msg.id);
        if (pending) {
          pendingWorkerMoves.delete(msg.id);
          pending.resolve(msg.data);
        }
      } else if (msg.type === "error") {
        const pending = pendingWorkerMoves.get(msg.id);
        if (pending) {
          pendingWorkerMoves.delete(msg.id);
          pending.reject(new Error(msg.message || "Pyodide computation failed"));
        }
      }
    };
    pyodideWorker.onerror = (err) => {
      setStatus(`Python worker error: ${err.message || "failed to start"}`, "draw");
    };
    pyodideWorker.postMessage({ type: "init" });
  }

  async function runUnprunedComparison() {
    const snap = state.lastAiSnapshot;
    if (!state.engineReady || !snap || !snap.usedPruning || state.isThinking || state.isResetting) return;

    compareBtn.disabled = true;
    compareBtn.textContent = "Comparing...";

    try {
      const unpruned = await computeMove({
        grid: snap.gridBeforeAi,
        depth: snap.depth,
        use_pruning: false,
        include_tree: false,
      });
      const abNodes = snap.abNodes;
      const noAbNodes = unpruned.nodes;
      const reductionPct =
        noAbNodes > 0 ? Math.max(0, ((noAbNodes - abNodes) / noAbNodes) * 100) : 0;
      const speedup =
        snap.abTimeMs > 0 ? unpruned.time_ms / snap.abTimeMs : 1.0;

      cmpAbEl.textContent = `${abNodes.toLocaleString()} nodes (${snap.abTimeMs} ms)`;
      cmpNoAbEl.textContent = `${noAbNodes.toLocaleString()} nodes (${unpruned.time_ms} ms)`;
      cmpReductionEl.textContent = `${reductionPct.toFixed(1)}% fewer nodes`;
      cmpSpeedupEl.textContent = `${speedup.toFixed(2)}x`;
      compareStripEl.hidden = false;
      refreshScrollBounds();
    } catch (err) {
      cmpAbEl.textContent = "Error";
      cmpNoAbEl.textContent = err.message;
      cmpReductionEl.textContent = "—";
      cmpSpeedupEl.textContent = "—";
      compareStripEl.hidden = false;
      refreshScrollBounds();
    } finally {
      compareBtn.textContent = "Compare vs. Unpruned";
      updateBoardInteractivity();
    }
  }

  async function requestAiMove(expectedGameId) {
    state.isThinking = true;
    updateBoardInteractivity();
    setStatus("AI is evaluating moves...", "thinking");
    startAiScan();

    const gridBeforeAi = cloneGrid(state.grid);

    try {
      const data = await computeMove({
        grid: gridBeforeAi,
        difficulty: state.difficulty,
        use_pruning: state.usePruning,
        include_tree: true,
      });
      if (expectedGameId !== state.gameId) return;

      stopAiScan();
      moveRailToken(data.move, AI, true);
      state.grid = data.grid;
      hideRailToken();
      hideCompareStrip();

      state.lastAiSnapshot = {
        gridBeforeAi,
        depth: data.depth,
        abNodes: data.nodes,
        abTimeMs: data.time_ms,
        usedPruning: data.use_pruning,
      };
      applyTelemetry(data);

      if (data.winner === AI) {
        state.gameOver = true;
        state.lastOutcome = "ai";
        state.scores.ai += 1;
        updateScoreboard();
        setStatus("AI wins — four in a row.", "win-ai");
        renderDisc(data.row, data.move, AI, () => {
          if (expectedGameId === state.gameId) {
            highlightWinningCells(data.winning_cells, false);
          }
        });
      } else {
        renderDisc(data.row, data.move, AI);
        if (data.is_draw) {
          state.gameOver = true;
          state.lastOutcome = "draw";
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
    if (!state.engineReady || state.isThinking || state.gameOver || state.isResetting) return;
    const row = getLandingRow(state.grid, col);
    if (row === -1) return;

    state.history.push({
      grid: cloneGrid(state.grid),
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      evalScore: state.lastEvalScore,
      treeLines: state.lastTreeLines.slice(),
      telemetry: state.lastTelemetry ? { ...state.lastTelemetry } : null,
      aiSnapshot: state.lastAiSnapshot
        ? {
            ...state.lastAiSnapshot,
            gridBeforeAi: cloneGrid(state.lastAiSnapshot.gridBeforeAi),
          }
        : null,
    });

    state.activeCol = col;
    state.grid[row][col] = HUMAN;
    clearTargetSlotHighlight();
    hideRailToken();

    const winCells = findWinningCells(state.grid);
    if (winCells.length === 4) {
      const winGameId = state.gameId;
      state.gameOver = true;
      state.lastOutcome = "human";
      state.scores.human += 1;
      updateScoreboard();
      updateEvalBar("-INF");
      updateBoardInteractivity();
      setStatus("You win — four in a row.", "win-human");
      renderDisc(row, col, HUMAN, () => {
        if (winGameId === state.gameId) {
          highlightWinningCells(winCells, true);
        }
      });
      return;
    }

    renderDisc(row, col, HUMAN);

    if (isBoardFull(state.grid)) {
      state.gameOver = true;
      state.lastOutcome = "draw";
      state.scores.draw += 1;
      updateScoreboard();
      updateBoardInteractivity();
      setStatus("Draw game — board full.", "draw");
      return;
    }

    requestAiMove(state.gameId);
  }

  function undoLastTurn() {
    if (state.isThinking || state.isResetting || state.history.length === 0) return;

    stopAiScan();
    hideRailToken();
    state.gameId += 1;

    if (state.gameOver && state.lastOutcome) {
      if (state.lastOutcome === "human" && state.scores.human > 0) state.scores.human -= 1;
      else if (state.lastOutcome === "ai" && state.scores.ai > 0) state.scores.ai -= 1;
      else if (state.lastOutcome === "draw" && state.scores.draw > 0) state.scores.draw -= 1;
      updateScoreboard();
    }

    const prev = state.history.pop();
    state.grid = cloneGrid(prev.grid);
    state.gameOver = false;
    state.lastOutcome = null;

    renderGridInstant(state.grid, prev.lastMove);
    hideCompareStrip();

    state.lastAiSnapshot = prev.aiSnapshot;
    if (prev.telemetry) {
      applyTelemetry(prev.telemetry);
    } else {
      resetTelemetry();
      updateEvalBar(prev.evalScore);
    }

    setStatus("Your turn — select a column.", "human");
    updateBoardInteractivity();
    if (state.pointerInBoard || boardEl.matches(":hover")) {
      setActiveColumn(state.activeCol);
    }
  }

  function startNewGame(animateCascade = true) {
    if (state.isResetting) return;
    stopAiScan();
    hideRailToken();
    clearTargetSlotHighlight();

    state.gameId += 1;
    const targetGameId = state.gameId;
    state.grid = createEmptyGrid();
    state.history = [];
    state.lastMove = null;
    state.lastOutcome = null;
    state.gameOver = false;
    state.isThinking = false;

    const finishStart = () => {
      if (targetGameId !== state.gameId) return;
      resetTelemetry();
      updateBoardInteractivity();
      if (!state.engineReady) return;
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
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undoLastTurn();
      return;
    }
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
    } else if (event.key === "u" || event.key === "U") {
      event.preventDefault();
      undoLastTurn();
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

    undoBtn.addEventListener("click", undoLastTurn);
    clearBoardBtn.addEventListener("click", () => startNewGame(true));
    compareBtn.addEventListener("click", runUnprunedComparison);

    soundToggleBtn.addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      soundToggleBtn.setAttribute("aria-pressed", String(state.soundEnabled));
      soundToggleBtn.title = state.soundEnabled ? "Sound effects on" : "Sound effects muted";
      soundIconOnEl.hidden = !state.soundEnabled;
      soundIconOffEl.hidden = state.soundEnabled;
      if (state.soundEnabled) playTone(520, 620, 0.06, 0.08, "sine", 0);
    });

    inspectTreeBtn.addEventListener("click", () => {
      refreshScrollBounds();
      treeDeckEl.classList.add("is-focused");
      window.setTimeout(() => treeDeckEl.classList.remove("is-focused"), 750);

      if (lenis) {
        lenis.scrollTo(treeDeckEl, { offset: -16, force: true });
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

    for (const btn of treeViewBtns) {
      btn.addEventListener("click", () => {
        setTreeView(btn.dataset.treeView);
      });
    }

    treeExpandBtn.addEventListener("click", () => {
      if (!state.parsedTree) return;
      const anyLevel1Collapsed = state.parsedTree.children.some(
        (ch) => ch.children.length > 0 && !ch.expanded
      );
      setTreeExpandedDepth(anyLevel1Collapsed ? 2 : 3);
    });

    treeCollapseBtn.addEventListener("click", () => {
      setTreeExpandedDepth(1);
    });

    for (const btn of filterBtns) {
      btn.addEventListener("click", () => {
        state.treeFilter = btn.dataset.treeFilter;
        for (const b of filterBtns) {
          b.classList.toggle("is-active", b === btn);
        }
        renderTreeLog();
        renderVisualTree();
      });
    }

    window.addEventListener("scroll", updateDeckScrollProgress, { passive: true });
    window.addEventListener("resize", () => {
      syncBoardFaceplate();
      drawTreeEdges();
      if (state.gameOver) {
        const winCells = findWinningCells(state.grid);
        if (winCells.length === 4) drawWinningLine(winCells);
      }
    });
    document.addEventListener("keydown", handleKeydown);
  }

  function init() {
    buildBoardDom();
    syncBoardFaceplate();
    bindControls();
    initLenis();
    updateDeckScrollProgress();
    detectEngineMode();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
