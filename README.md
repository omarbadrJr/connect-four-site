# Connect Four AI — Web Interface

A tactile web interface for the Python Connect Four AI engine from [`omarbadrJr/connect-four-ai-algorithm`](https://github.com/omarbadrJr/connect-four-ai-algorithm), powered by FastAPI, `uv`, **Lenis**, and **anime.js**.

## Features

- **Unmodified Python AI Engine (`ai/`):** Runs the original `Board`, `heuristic`, `Minimax`, and `TreeRecorder` implementations natively.
- **Difficulty Levels:**
  - **Easy** (`depth = 2`)
  - **Medium** (`depth = 4`)
  - **Hard** (`depth = 5`)
- **Playable Tabletop UI:** Column hover preview, physics-inspired disc drop animations via **anime.js**, smooth scrolling via **Lenis**, winning 4-in-a-row highlights, and **You First / AI First** mode.
- **Under the Hood Inspector (Optional):** Toggleable panel showing last move latency (`ms`), nodes expanded, search depth, evaluation score, Alpha-Beta pruning on/off switch, and the captured Minimax decision tree.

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
