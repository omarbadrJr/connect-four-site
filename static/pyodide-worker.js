/* global importScripts, loadPyodide */

const PYODIDE_INDEX_URL = "https://cdn.jsdelivr.net/pyodide/v0.27.5/full/";
const AI_FILES = ["board.py", "heuristic.py", "minimax.py", "TreeRecorder.py"];

let pyodide = null;
let initPromise = null;

async function ensurePyodideReady() {
  if (pyodide) return pyodide;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    importScripts(`${PYODIDE_INDEX_URL}pyodide.js`);
    const instance = await loadPyodide({ indexURL: PYODIDE_INDEX_URL });

    instance.FS.mkdirTree("/home/pyodide/ai");

    await Promise.all(
      AI_FILES.map(async (filename) => {
        const fileUrl = new URL(`../ai/${filename}`, self.location.href).toString();
        const res = await fetch(fileUrl);
        if (!res.ok) {
          throw new Error(`Failed to fetch ai/${filename} (${res.status})`);
        }
        const source = await res.text();
        instance.FS.writeFile(`/home/pyodide/ai/${filename}`, source, { encoding: "utf8" });
      })
    );

    instance.runPython(`
import json
import math
import sys
import time

if "/home/pyodide/ai" not in sys.path:
    sys.path.insert(0, "/home/pyodide/ai")

from board import AI, Board, EMPTY, HUMAN
from minimax import Minimax
from TreeRecorder import TreeRecorder

DIFFICULTY_CONFIG = {
    "easy": (2, 2.0),
    "medium": (4, 5.0),
    "hard": (5, 8.0),
}
MAX_TREE_LINES = 1500

def find_winning_cells(board):
    g = board.grid
    rows, cols = board.rows, board.cols

    for r in range(rows):
        for c in range(cols - 3):
            v = g[r][c]
            if v != EMPTY and v == g[r][c + 1] == g[r][c + 2] == g[r][c + 3]:
                return [[r, c], [r, c + 1], [r, c + 2], [r, c + 3]]

    for c in range(cols):
        for r in range(rows - 3):
            v = g[r][c]
            if v != EMPTY and v == g[r + 1][c] == g[r + 2][c] == g[r + 3][c]:
                return [[r, c], [r + 1, c], [r + 2, c], [r + 3, c]]

    for r in range(rows - 3):
        for c in range(cols - 3):
            v = g[r][c]
            if v != EMPTY and v == g[r + 1][c + 1] == g[r + 2][c + 2] == g[r + 3][c + 3]:
                return [[r, c], [r + 1, c + 1], [r + 2, c + 2], [r + 3, c + 3]]

    for r in range(3, rows):
        for c in range(cols - 3):
            v = g[r][c]
            if v != EMPTY and v == g[r - 1][c + 1] == g[r - 2][c + 2] == g[r - 3][c + 3]:
                return [[r, c], [r - 1, c + 1], [r - 2, c + 2], [r - 3, c + 3]]

    return []

def sanitize_score(value):
    if value is None:
        return None
    if isinstance(value, float):
        if math.isinf(value):
            return "INF" if value > 0 else "-INF"
        if math.isnan(value):
            return None
        return int(value) if value.is_integer() else value
    return int(value)

def compute_move_json(payload_str):
    req = json.loads(payload_str)
    grid = req.get("grid")
    if not isinstance(grid, list) or len(grid) != 6 or any(not isinstance(r, list) or len(r) != 7 for r in grid):
        raise ValueError("Grid must be 6 rows by 7 columns")

    valid_cells = {EMPTY, HUMAN, AI}
    for row in grid:
        for cell in row:
            if cell not in valid_cells:
                raise ValueError("Grid cells must be 0, 1, or 2")

    difficulty = req.get("difficulty", "medium")
    if difficulty not in DIFFICULTY_CONFIG:
        difficulty = "medium"

    depth = req.get("depth")
    if depth is not None and not (1 <= depth <= 6):
        raise ValueError("Depth must be between 1 and 6")

    board = Board(6, 7, grid)
    if board.check_winner() is not None or board.is_full():
        raise ValueError("Game is already over")

    default_depth, time_limit = DIFFICULTY_CONFIG[difficulty]
    resolved_depth = depth if depth is not None else default_depth
    use_pruning = bool(req.get("use_pruning", True))
    include_tree = bool(req.get("include_tree", False))

    recorder = TreeRecorder()
    engine = Minimax(recorder)

    start = time.perf_counter()
    if use_pruning:
        value, move = engine.find_best_move_with_ab(board, resolved_depth, time_limit)
    else:
        value, move = engine.find_best_move_without_pruning(board, resolved_depth, time_limit)
    elapsed_ms = (time.perf_counter() - start) * 1000.0

    if move is None:
        valid = board.valid_moves()
        if not valid:
            raise ValueError("Game is already over")
        move = valid[0]

    row = board.drop_piece(move, AI)
    if row is None:
        raise ValueError("Selected column is full")

    winner = board.check_winner()
    winning_cells = find_winning_cells(board) if winner is not None else []
    is_draw = winner is None and board.is_full()

    tree_lines = []
    if include_tree:
        tree_lines = [
            f"{'  ' * level}{text}" for level, text in recorder.lines[:MAX_TREE_LINES]
        ]
        if len(recorder.lines) > MAX_TREE_LINES:
            tree_lines.append("... (truncated)")

    return json.dumps({
        "move": move,
        "row": row,
        "grid": board.grid,
        "score": sanitize_score(value),
        "winner": winner,
        "winning_cells": winning_cells,
        "is_draw": is_draw,
        "time_ms": round(elapsed_ms, 2),
        "nodes": len(recorder.lines),
        "depth": resolved_depth,
        "use_pruning": use_pruning,
        "tree_lines": tree_lines,
    })
`);

    pyodide = instance;
    return instance;
  })();

  return initPromise;
}

self.onmessage = async (event) => {
  const { type, id, payload } = event.data || {};

  if (type === "init") {
    try {
      await ensurePyodideReady();
      self.postMessage({ type: "ready" });
    } catch (err) {
      self.postMessage({ type: "init-error", message: err.message || String(err) });
    }
    return;
  }

  if (type === "move") {
    try {
      const instance = await ensurePyodideReady();
      const fn = instance.globals.get("compute_move_json");
      const resultStr = fn(JSON.stringify(payload));
      fn.destroy();
      const data = JSON.parse(resultStr);
      self.postMessage({ type: "result", id, data });
    } catch (err) {
      self.postMessage({ type: "error", id, message: err.message || String(err) });
    }
  }
};
