# Connect Four AI — Web Interface

A tactile web interface for the Python Connect Four AI engine from [`omarbadrJr/connect-four-ai-algorithm`](https://github.com/omarbadrJr/connect-four-ai-algorithm), powered by FastAPI, `uv`, **Lenis**, and **anime.js** (with automatic **Pyodide** Web Worker fallback for static GitHub Pages hosting).

**Live Demo (GitHub Pages):** [https://omarbadrjr.github.io/connect-four-site/](https://omarbadrjr.github.io/connect-four-site/)

## Features

- **Unmodified Python AI Engine (`ai/`):** Runs the original `Board`, `heuristic`, `Minimax`, and `TreeRecorder` implementations natively.
- **Difficulty Levels:**
  - **Easy** (`depth = 2`)
  - **Medium** (`depth = 4`)
  - **Hard** (`depth = 5`)
- **Physical Tabletop UI:** SVG cutout faceplate so discs drop inside the column slots, sliding magnetic preview rail, target landing-cell highlight, Web Audio synth effects, 2-ply Undo (`U` / `Ctrl+Z`), live vertical evaluation bar, and **You / AI** first-move selection, animated with **anime.js** and **Lenis**.
- **Interactive Search Tree Deck:** Collapsible **Visual Tree** diagram with SVG Bézier edges (plus **Raw Log** toggle), node filters (`All`, `Pruned`, `Terminal`, `TT Hits`), live telemetry, and one-click **Compare vs. Unpruned** benchmarking.

## Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser UI (static/)"]
        UI["Board Faceplate & Command Rail"]
        Anim["anime.js & Lenis Motion"]
        Deck["Visual Search Tree Deck & Eval Bar"]
    end

    subgraph Server["FastAPI Server (app.py)"]
        API["POST /api/move"]
        Helper["Validation, Score Sanitizer & Win Cells"]
    end

    subgraph Engine["Python AI Engine (ai/)"]
        Board["Board (6x7 State)"]
        Search["Minimax (Alpha-Beta / Unpruned)"]
        Heuristic["Heuristic Evaluator"]
        Recorder["TreeRecorder (Search Log)"]
    end

    UI -->|"Drop human disc & POST grid"| API
    API --> Helper
    Helper --> Board
    Board --> Search
    Search --> Heuristic
    Search --> Recorder
    Search -->|"Chosen col, score, timing & tree_lines"| API
    API -->|"JSON response"| Anim
    Anim --> UI
    API -->|"Telemetry & tree_lines"| Deck
```

## Getting Started

### Prerequisites

- Python 3.11+
- [`uv`](https://docs.astral.sh/uv/)

### Install & Run

```bash
uv sync
uv run uvicorn app:app --reload
```

Then open [http://127.0.0.1:8000](http://127.0.0.1:8000) in your browser.

### Run Tests

```bash
uv run pytest -v
```

## Project Structure

```text
├── ai/                  # Original Python AI engine (Board, heuristic, Minimax, TreeRecorder)
├── app.py               # FastAPI backend & POST /api/move endpoint
├── static/
│   ├── index.html       # UI layout, Lenis & anime.js integration
│   ├── styles.css       # Responsive tabletop styling
│   └── app.js           # Game state, API integration & animations
├── tests/
│   └── test_api.py      # FastAPI TestClient test suite
└── pyproject.toml       # uv project & dependencies
```
