"""Backend tests for The Abandoned Hotel — profile, settings, run-result."""
import os
import uuid

import pytest
import requests
from dotenv import dotenv_values

frontend_env = dotenv_values("/app/frontend/.env")
base_url = os.environ.get("REACT_APP_BACKEND_URL") or frontend_env.get("REACT_APP_BACKEND_URL")
if not base_url:
    raise RuntimeError("REACT_APP_BACKEND_URL missing")
BASE_URL = base_url.rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture
def cid():
    return "TEST_" + uuid.uuid4().hex[:12]


# ---------------- root / health ----------------
class TestHealth:
    def test_root(self, client):
        r = client.get(f"{API}/", timeout=30)
        assert r.status_code == 200
        assert "message" in r.json()


# ---------------- GET /api/profile/{client_id} ----------------
class TestProfileGet:
    def test_autocreate_defaults(self, client, cid):
        r = client.get(f"{API}/profile/{cid}", timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "_id" not in d
        assert d["client_id"] == cid
        s = d["settings"]
        assert s["masterVolume"] == 0.9 and s["musicVolume"] == 0.7 and s["sfxVolume"] == 0.8
        assert s["muteMusic"] is False and s["pixelPerfect"] is True
        assert s["screenShake"] is True and s["damageFlash"] is True and s["fullscreen"] is False
        p = d["progression"]
        assert p["totalRuns"] == 0 and p["wins"] == 0 and p["deaths"] == 0
        assert p["enemiesDefeated"] == 0 and p["roomsVisited"] == 0 and p["bossKills"] == 0
        assert p["bestTimeSeconds"] is None
        assert p["unlockedItems"] == [] and p["unlockedStarts"] == ["default"]
        assert isinstance(d["createdAt"], str)

    def test_idempotent_get(self, client, cid):
        a = client.get(f"{API}/profile/{cid}", timeout=30).json()
        b = client.get(f"{API}/profile/{cid}", timeout=30).json()
        assert a["createdAt"] == b["createdAt"]

    def test_weird_client_id(self, client):
        weird = "TEST_" + uuid.uuid4().hex[:6] + "-x.y_z"
        r = client.get(f"{API}/profile/{weird}", timeout=30)
        assert r.status_code == 200
        assert r.json()["client_id"] == weird


# ---------------- PUT /api/profile/{client_id}/settings ----------------
class TestSettings:
    def test_update_and_persist(self, client, cid):
        payload = {
            "masterVolume": 0.25, "musicVolume": 0.1, "sfxVolume": 0.55,
            "muteMusic": True, "screenShake": False, "damageFlash": False,
            "fullscreen": True, "pixelPerfect": False,
        }
        r = client.put(f"{API}/profile/{cid}/settings", json=payload, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "_id" not in d
        for k, v in payload.items():
            assert d["settings"][k] == v, k
        # GET verifies persistence
        g = client.get(f"{API}/profile/{cid}", timeout=30).json()
        for k, v in payload.items():
            assert g["settings"][k] == v, k

    def test_partial_payload_fills_defaults(self, client, cid):
        r = client.put(f"{API}/profile/{cid}/settings", json={"muteMusic": True}, timeout=30)
        assert r.status_code == 200
        s = r.json()["settings"]
        assert s["muteMusic"] is True
        assert s["masterVolume"] == 0.9  # default applied

    def test_extra_fields_ignored(self, client, cid):
        r = client.put(f"{API}/profile/{cid}/settings", json={"masterVolume": 0.5, "hax": 1}, timeout=30)
        assert r.status_code == 200
        assert "hax" not in r.json()["settings"]

    def test_invalid_type_rejected(self, client, cid):
        r = client.put(f"{API}/profile/{cid}/settings", json={"masterVolume": "loud"}, timeout=30)
        assert r.status_code == 422, r.text

    def test_out_of_range_volume(self, client, cid):
        """Volumes should be constrained to 0..1 (documented expectation)."""
        r = client.put(f"{API}/profile/{cid}/settings", json={"masterVolume": 50}, timeout=30)
        assert r.status_code == 422, f"expected validation error, got {r.status_code}: {r.text}"

    def test_settings_does_not_reset_progression(self, client, cid):
        client.post(f"{API}/profile/{cid}/run-result", json={"won": False, "enemiesDefeated": 3}, timeout=30)
        client.put(f"{API}/profile/{cid}/settings", json={"muteMusic": True}, timeout=30)
        p = client.get(f"{API}/profile/{cid}", timeout=30).json()["progression"]
        assert p["totalRuns"] == 1 and p["enemiesDefeated"] == 3


# ---------------- POST /api/profile/{client_id}/run-result ----------------
class TestRunResult:
    def test_loss_increments(self, client, cid):
        r = client.post(f"{API}/profile/{cid}/run-result",
                        json={"won": False, "enemiesDefeated": 7, "roomsVisited": 4,
                              "bossKilled": False, "durationSeconds": 120.5, "itemsAcquired": ["a"]},
                        timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "_id" not in d
        p = d["progression"]
        assert p["totalRuns"] == 1 and p["deaths"] == 1 and p["wins"] == 0
        assert p["enemiesDefeated"] == 7 and p["roomsVisited"] == 4
        assert p["bossKills"] == 0
        assert p["bestTimeSeconds"] is None  # loss should not set best time
        assert d["newlyUnlocked"] == []
        # persisted
        g = client.get(f"{API}/profile/{cid}", timeout=30).json()["progression"]
        assert g["totalRuns"] == 1 and g["enemiesDefeated"] == 7

    def test_win_boss_and_unlocks(self, client, cid):
        r = client.post(f"{API}/profile/{cid}/run-result",
                        json={"won": True, "enemiesDefeated": 30, "roomsVisited": 10,
                              "bossKilled": True, "durationSeconds": 600.0},
                        timeout=30)
        assert r.status_code == 200
        d = r.json()
        p = d["progression"]
        assert p["wins"] == 1 and p["deaths"] == 0 and p["bossKills"] == 1
        assert p["bestTimeSeconds"] == 600.0
        ids = {u["id"] for u in d["newlyUnlocked"]}
        assert "cracked_bell" in ids  # enemiesDefeated >= 25
        assert "black_guestbook" in ids  # wins >= 1
        assert "vigor" in ids  # start unlock
        assert "cracked_bell" in p["unlockedItems"]
        assert "vigor" in p["unlockedStarts"]
        # no duplicate unlocks on second win
        d2 = client.post(f"{API}/profile/{cid}/run-result",
                         json={"won": True, "enemiesDefeated": 1, "durationSeconds": 900.0},
                         timeout=30).json()
        ids2 = {u["id"] for u in d2["newlyUnlocked"]}
        assert "cracked_bell" not in ids2 and "black_guestbook" not in ids2
        assert d2["progression"]["bestTimeSeconds"] == 600.0  # better time kept
        assert len(d2["progression"]["unlockedItems"]) == len(set(d2["progression"]["unlockedItems"]))

    def test_boss_kills_threshold_start_unlock(self, client, cid):
        for _ in range(2):
            d = client.post(f"{API}/profile/{cid}/run-result",
                            json={"won": True, "bossKilled": True, "durationSeconds": 300.0},
                            timeout=30).json()
        assert d["progression"]["bossKills"] == 2
        assert "swiftness" in d["progression"]["unlockedStarts"]

    def test_total_runs_unlocks(self, client, cid):
        for _ in range(5):
            d = client.post(f"{API}/profile/{cid}/run-result", json={"won": False}, timeout=30).json()
        assert d["progression"]["totalRuns"] == 5
        assert "rusted_master_key" in d["progression"]["unlockedItems"]

    def test_negative_values_not_subtracted(self, client, cid):
        d = client.post(f"{API}/profile/{cid}/run-result",
                        json={"won": False, "enemiesDefeated": -50, "roomsVisited": -5},
                        timeout=30).json()
        assert d["progression"]["enemiesDefeated"] == 0
        assert d["progression"]["roomsVisited"] == 0

    def test_empty_body_defaults(self, client, cid):
        r = client.post(f"{API}/profile/{cid}/run-result", json={}, timeout=30)
        assert r.status_code == 200
        assert r.json()["progression"]["totalRuns"] == 1

    def test_invalid_body_type(self, client, cid):
        r = client.post(f"{API}/profile/{cid}/run-result", json={"won": "yes please"}, timeout=30)
        assert r.status_code == 422, r.text


# ---------------- cleanup ----------------
def test_zz_cleanup():
    """Remove TEST_ profiles created by this module."""
    import asyncio
    from motor.motor_asyncio import AsyncIOMotorClient
    from dotenv import dotenv_values as dv
    env = dv("/app/backend/.env")
    mongo = env.get("MONGO_URL") or os.environ.get("MONGO_URL")
    dbname = env.get("DB_NAME") or os.environ.get("DB_NAME")
    if not mongo or not dbname:
        pytest.skip("no mongo config")

    async def run():
        c = AsyncIOMotorClient(mongo)
        res = await c[dbname].profiles.delete_many({"client_id": {"$regex": "^TEST_"}})
        c.close()
        return res.deleted_count

    deleted = asyncio.get_event_loop().run_until_complete(run()) if False else asyncio.run(run())
    assert deleted >= 0
