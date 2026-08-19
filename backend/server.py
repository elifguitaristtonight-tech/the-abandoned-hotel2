from fastapi import FastAPI, APIRouter
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import copy
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List
from datetime import datetime, timezone


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

app = FastAPI()
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# ----------------------- Defaults -----------------------

DEFAULT_SETTINGS = {
    "masterVolume": 0.9,
    "musicVolume": 0.7,
    "sfxVolume": 0.8,
    "muteMusic": False,
    "screenShake": True,
    "damageFlash": True,
    "fullscreen": False,
    "pixelPerfect": True,
}

DEFAULT_PROGRESSION = {
    "totalRuns": 0,
    "wins": 0,
    "deaths": 0,
    "enemiesDefeated": 0,
    "roomsVisited": 0,
    "bossKills": 0,
    "bestTimeSeconds": None,
    "unlockedItems": [],
    "unlockedStarts": ["default"],
}

# Milestone unlocks: (progression_field, threshold, unlock_id, kind)
UNLOCK_RULES = [
    ("enemiesDefeated", 25, "cracked_bell", "item"),
    ("enemiesDefeated", 60, "concierge_pen", "item"),
    ("enemiesDefeated", 120, "broken_mirror", "item"),
    ("wins", 1, "black_guestbook", "item"),
    ("wins", 1, "vigor", "start"),
    ("bossKills", 2, "swiftness", "start"),
    ("totalRuns", 5, "rusted_master_key", "item"),
    ("totalRuns", 10, "minibar_bottle", "item"),
]


# ----------------------- Models -----------------------

class SettingsModel(BaseModel):
    model_config = ConfigDict(extra="ignore")
    masterVolume: float = Field(0.9, ge=0, le=1)
    musicVolume: float = Field(0.7, ge=0, le=1)
    sfxVolume: float = Field(0.8, ge=0, le=1)
    muteMusic: bool = False
    screenShake: bool = True
    damageFlash: bool = True
    fullscreen: bool = False
    pixelPerfect: bool = True


class RunResult(BaseModel):
    model_config = ConfigDict(extra="ignore")
    won: bool = False
    enemiesDefeated: int = 0
    roomsVisited: int = 0
    bossKilled: bool = False
    durationSeconds: float = 0.0
    itemsAcquired: List[str] = Field(default_factory=list)


def _clean(doc: dict) -> dict:
    doc.pop("_id", None)
    return doc


async def _get_or_create(client_id: str) -> dict:
    doc = await db.profiles.find_one({"client_id": client_id})
    if doc is None:
        doc = {
            "client_id": client_id,
            "settings": copy.deepcopy(DEFAULT_SETTINGS),
            "progression": copy.deepcopy(DEFAULT_PROGRESSION),
            "createdAt": datetime.now(timezone.utc).isoformat(),
            "updatedAt": datetime.now(timezone.utc).isoformat(),
        }
        await db.profiles.insert_one(copy.deepcopy(doc))
    else:
        doc["settings"] = {**copy.deepcopy(DEFAULT_SETTINGS), **(doc.get("settings") or {})}
        doc["progression"] = {**copy.deepcopy(DEFAULT_PROGRESSION), **(doc.get("progression") or {})}
    return _clean(doc)


def _apply_unlocks(prog: dict) -> List[dict]:
    newly = []
    for field, threshold, uid, kind in UNLOCK_RULES:
        if prog.get(field, 0) >= threshold:
            if kind == "item" and uid not in prog["unlockedItems"]:
                prog["unlockedItems"].append(uid)
                newly.append({"id": uid, "kind": "item"})
            elif kind == "start" and uid not in prog["unlockedStarts"]:
                prog["unlockedStarts"].append(uid)
                newly.append({"id": uid, "kind": "start"})
    return newly


# ----------------------- Routes -----------------------

@api_router.get("/")
async def root():
    return {"message": "The Abandoned Hotel API"}


@api_router.get("/profile/{client_id}")
async def get_profile(client_id: str):
    return await _get_or_create(client_id)


@api_router.put("/profile/{client_id}/settings")
async def update_settings(client_id: str, settings: SettingsModel):
    await _get_or_create(client_id)
    await db.profiles.update_one(
        {"client_id": client_id},
        {"$set": {"settings": settings.model_dump(),
                  "updatedAt": datetime.now(timezone.utc).isoformat()}},
    )
    return await _get_or_create(client_id)


@api_router.post("/profile/{client_id}/run-result")
async def submit_run_result(client_id: str, result: RunResult):
    doc = await _get_or_create(client_id)
    prog = doc["progression"]
    prog["totalRuns"] = prog.get("totalRuns", 0) + 1
    prog["enemiesDefeated"] = prog.get("enemiesDefeated", 0) + max(0, result.enemiesDefeated)
    prog["roomsVisited"] = prog.get("roomsVisited", 0) + max(0, result.roomsVisited)
    if result.won:
        prog["wins"] = prog.get("wins", 0) + 1
    else:
        prog["deaths"] = prog.get("deaths", 0) + 1
    if result.bossKilled:
        prog["bossKills"] = prog.get("bossKills", 0) + 1
    if result.won and result.durationSeconds > 0:
        bt = prog.get("bestTimeSeconds")
        if bt is None or result.durationSeconds < bt:
            prog["bestTimeSeconds"] = result.durationSeconds

    newly = _apply_unlocks(prog)

    await db.profiles.update_one(
        {"client_id": client_id},
        {"$set": {"progression": prog, "updatedAt": datetime.now(timezone.utc).isoformat()}},
    )
    out = await _get_or_create(client_id)
    out["newlyUnlocked"] = newly
    return out


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
