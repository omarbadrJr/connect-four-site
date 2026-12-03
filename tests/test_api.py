from fastapi.testclient import TestClient

from app import app

client = TestClient(app)


def empty_grid() -> list[list[int]]:
    return [[0 for _ in range(7)] for _ in range(6)]


def test_health_and_index() -> None:
    health_res = client.get("/api/health")
    assert health_res.status_code == 200
    assert health_res.json() == {"status": "ok"}

    index_res = client.get("/")
    assert index_res.status_code == 200
    assert "text/html" in index_res.headers["content-type"]


def test_valid_midgame_move() -> None:
    grid = empty_grid()
    grid[5][3] = 1
    grid[4][3] = 2
    grid[5][4] = 1

    res = client.post(
        "/api/move",
        json={"grid": grid, "difficulty": "medium", "include_tree": True},
    )
    assert res.status_code == 200
    data = res.json()

    move = data["move"]
    row = data["row"]
    assert isinstance(move, int)
    assert 0 <= move < 7
    assert data["grid"][row][move] == 2
    assert data["time_ms"] >= 0
    assert data["nodes"] > 0
    assert data["depth"] == 4
    assert data["use_pruning"] is True
    assert len(data["tree_lines"]) > 0


def test_pruning_parity() -> None:
    grid = empty_grid()
    grid[5][3] = 1
    grid[4][3] = 2
    grid[5][4] = 1

    res_ab = client.post(
        "/api/move",
        json={"grid": grid, "depth": 3, "use_pruning": True},
    )
    res_no_ab = client.post(
        "/api/move",
        json={"grid": grid, "depth": 3, "use_pruning": False},
    )
    assert res_ab.status_code == 200
    assert res_no_ab.status_code == 200

    data_ab = res_ab.json()
    data_no_ab = res_no_ab.json()
    assert data_ab["move"] == data_no_ab["move"]
    assert data_ab["nodes"] <= data_no_ab["nodes"]


def test_forced_win_inf_serialization() -> None:
    grid = empty_grid()
    grid[5][0] = 2
    grid[5][1] = 2
    grid[5][2] = 2
    grid[4][0] = 1
    grid[4][1] = 1
    grid[4][2] = 1

    res = client.post("/api/move", json={"grid": grid, "difficulty": "medium"})
    assert res.status_code == 200
    data = res.json()

    assert data["move"] == 3
    assert data["row"] == 5
    assert data["winner"] == 2
    assert len(data["winning_cells"]) == 4
    assert data["score"] == "INF"
    assert data["is_draw"] is False


def test_ai_first_move_empty_board() -> None:
    res = client.post("/api/move", json={"grid": empty_grid(), "difficulty": "easy"})
    assert res.status_code == 200
    data = res.json()

    move = data["move"]
    assert 0 <= move < 7
    assert data["row"] == 5
    assert data["grid"][5][move] == 2
    assert data["winner"] is None
    assert data["is_draw"] is False


def test_invalid_inputs() -> None:
    # Wrong grid shape
    res_shape = client.post("/api/move", json={"grid": [[0, 0]]})
    assert res_shape.status_code == 400

    # Invalid cell value
    bad_val_grid = empty_grid()
    bad_val_grid[5][0] = 9
    res_val = client.post("/api/move", json={"grid": bad_val_grid})
    assert res_val.status_code == 400

    # Out-of-range depth
    res_depth = client.post("/api/move", json={"grid": empty_grid(), "depth": 7})
    assert res_depth.status_code == 400

    # Already-won board
    won_grid = empty_grid()
    won_grid[5][0] = 1
    won_grid[5][1] = 1
    won_grid[5][2] = 1
    won_grid[5][3] = 1
    res_won = client.post("/api/move", json={"grid": won_grid})
    assert res_won.status_code == 400
