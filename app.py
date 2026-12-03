from __future__ import annotations

import math
import sys
import time
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

ROOT_DIR = Path(__file__).resolve().parent
AI_DIR = ROOT_DIR / "ai"
STATIC_DIR = ROOT_DIR / "static"

if str(AI_DIR) not in sys.path:
    sys.path.insert(0, str(AI_DIR))

from board import AI, Board, EMPTY, HUMAN  # noqa: E402
from minimax import Minimax  # noqa: E402
from TreeRecorder import TreeRecorder  # noqa: E402

DIFFICULTY_CONFIG: dict[str, tuple[int, float]] = {
    "easy": (2, 2.0),
    "medium": (4, 5.0),
    "hard": (5, 8.0),
}

MAX_TREE_LINES = 1500


class MoveRequest(BaseModel):
    grid: list[list[int]]
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    depth: int | None = None
    use_pruning: bool = True
    include_tree: bool = False


def find_winning_cells(board: Board) -> list[list[int]]:
    """Return the 4 [row, col] coordinates of a winning line, or [] if none."""
    g = board.grid
    rows, cols = board.rows, board.cols

    # Horizontal
    for r in range(rows):
        for c in range(cols - 3):
            v = g[r][c]
            if v != EMPTY and v == g[r][c + 1] == g[r][c + 2] == g[r][c + 3]:
                return [[r, c], [r, c + 1], [r, c + 2], [r, c + 3]]

    # Vertical
    for c in range(cols):
        for r in range(rows - 3):
            v = g[r][c]
            if v != EMPTY and v == g[r + 1][c] == g[r + 2][c] == g[r + 3][c]:
                return [[r, c], [r + 1, c], [r + 2, c], [r + 3, c]]

    # Diagonal down-right
    for r in range(rows - 3):
        for c in range(cols - 3):
            v = g[r][c]
            if v != EMPTY and v == g[r + 1][c + 1] == g[r + 2][c + 2] == g[r + 3][c + 3]:
                return [[r, c], [r + 1, c + 1], [r + 2, c + 2], [r + 3, c + 3]]

    # Diagonal up-right
    for r in range(3, rows):
        for c in range(cols - 3):
            v = g[r][c]
            if v != EMPTY and v == g[r - 1][c + 1] == g[r - 2][c + 2] == g[r - 3][c + 3]:
                return [[r, c], [r - 1, c + 1], [r - 2, c + 2], [r - 3, c + 3]]

    return []


def sanitize_score(value: float | int | None) -> int | float | str | None:
    """Convert +/-inf to JSON-safe strings and preserve finite numeric scores."""
    if value is None:
        return None
    if isinstance(value, float):
        if math.isinf(value):
            return "INF" if value > 0 else "-INF"
        if math.isnan(value):
            return None
        return int(value) if value.is_integer() else value
    return int(value)


def validate_move_request(req: MoveRequest) -> Board:
    """Validate board geometry, cell values, depth bounds, and active game state."""
    if len(req.grid) != 6 or any(len(row) != 7 for row in req.grid):
        raise HTTPException(status_code=400, detail="Grid must be 6 rows by 7 columns")

    valid_cells = {EMPTY, HUMAN, AI}
    for row in req.grid:
        for cell in row:
            if cell not in valid_cells:
                raise HTTPException(status_code=400, detail="Grid cells must be 0, 1, or 2")

    if req.depth is not None and not (1 <= req.depth <= 6):
        raise HTTPException(status_code=400, detail="Depth must be between 1 and 6")

    board = Board(6, 7, req.grid)
    if board.check_winner() is not None or board.is_full():
        raise HTTPException(status_code=400, detail="Game is already over")

    return board


app = FastAPI(title="Connect Four AI")

STATIC_DIR.mkdir(exist_ok=True)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def index() -> FileResponse:
    index_path = STATIC_DIR / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=404, detail="Frontend not found")
    return FileResponse(index_path)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/move")
def compute_move(req: MoveRequest) -> dict[str, object]:
    board = validate_move_request(req)

    default_depth, time_limit = DIFFICULTY_CONFIG[req.difficulty]
    resolved_depth = req.depth if req.depth is not None else default_depth

    recorder = TreeRecorder()
    engine = Minimax(recorder)

    start = time.perf_counter()
    if req.use_pruning:
        value, move = engine.find_best_move_with_ab(board, resolved_depth, time_limit)
    else:
        value, move = engine.find_best_move_without_pruning(board, resolved_depth, time_limit)
    elapsed_ms = (time.perf_counter() - start) * 1000.0

    if move is None:
        valid = board.valid_moves()
        if not valid:
            raise HTTPException(status_code=400, detail="Game is already over")
        move = valid[0]

    row = board.drop_piece(move, AI)
    if row is None:
        raise HTTPException(status_code=400, detail="Selected column is full")

    winner = board.check_winner()
    winning_cells = find_winning_cells(board) if winner is not None else []
    is_draw = winner is None and board.is_full()

    tree_lines: list[str] = []
    if req.include_tree:
        tree_lines = [
            f"{'  ' * level}{text}" for level, text in recorder.lines[:MAX_TREE_LINES]
        ]
        if len(recorder.lines) > MAX_TREE_LINES:
            tree_lines.append("... (truncated)")

    return {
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
        "use_pruning": req.use_pruning,
        "tree_lines": tree_lines,
    }
