import React, { useState, useEffect, useRef, useCallback } from "react";
import "./game.css";
import { AudioManager } from "../../game/audio";
import { useProfile } from "../../game/useProfile";
import { generateRun, rosterFor, computeStats } from "../../game/rungen";
import { makeRng, randomSeed } from "../../game/rng";
import { ITEMS } from "../../game/items";
import { EVENTS } from "../../game/events";
import ArenaCanvas from "./ArenaCanvas";
import {
  MainMenu, TutorialScreen, MapScreen, RewardScreen, ShopScreen,
  EventScreen, RestScreen, PauseMenu, ResultsScreen, EndingScreen, SettingsPanel,
} from "./screens";

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const LOCKED = ["broken_mirror", "black_guestbook", "dead_guest_ring", "music_box"];
const DEV = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("dev") === "1";

export default function GameShell() {
  const { profile, settings, updateSettings, submitRun } = useProfile();
  const [phase, setPhase] = useState("menu");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [, force] = useState(0);
  const rerender = useCallback(() => force((n) => n + 1), []);

  const audioRef = useRef(null);
  const settingsRef = useRef(settings);
  const runRef = useRef(null);
  const arenaCfgRef = useRef(null);
  const arenaKeyRef = useRef(0);
  const rewardRef = useRef(null);
  const eventRef = useRef(null);
  const shopRef = useRef(null);
  const restRef = useRef(null);
  const resultsRef = useRef(null);
  const endingTimers = useRef([]);
  const [endingPhase, setEndingPhase] = useState(0);

  // init audio once
  if (!audioRef.current) audioRef.current = new AudioManager();

  // keep settings mirror + apply to audio
  useEffect(() => {
    settingsRef.current = settings;
    audioRef.current.applySettings(settings);
  }, [settings]);

  // unlock audio on first interaction
  useEffect(() => {
    const unlock = () => { audioRef.current.unlock(); audioRef.current.applySettings(settingsRef.current); };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => { window.removeEventListener("pointerdown", unlock); window.removeEventListener("keydown", unlock); };
  }, []);

  // music director
  useEffect(() => {
    const a = audioRef.current;
    if (paused) return; // keep current track while paused
    let track = "ending";
    if (phase === "menu" || phase === "howto" || phase === "tutorial" || phase === "results" || phase === "ending") track = "ending";
    else if (phase === "arena") track = arenaCfgRef.current?.encounterType === "boss" ? "boss" : "combat";
    else if (phase === "event" || phase === "shop") track = "tension";
    else if (phase === "map") track = runRef.current?.gen?.stages[runRef.current.gen.index]?.boss ? "tension" : "exploration";
    else track = "exploration"; // reward, rest, treasure
    a.play(track, { fade: phase === "ending" ? 1.3 : 0.6 });
  }, [phase, paused]);

  // ESC pause during arena
  useEffect(() => {
    if (phase !== "arena") return;
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); setPaused((p) => !p); setSettingsOpen(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  useEffect(() => () => { endingTimers.current.forEach(clearTimeout); }, []);

  const sfx = (t) => audioRef.current.sfx(t);

  // ---------------- run lifecycle ----------------
  const availableItems = useCallback(() => {
    const unlocked = profile?.progression?.unlockedItems || [];
    return ITEMS.filter((i) => !LOCKED.includes(i.id) || unlocked.includes(i.id));
  }, [profile]);

  const recompute = () => {
    const run = runRef.current;
    const oldMax = run.maxHp;
    run.stats = computeStats(run.items, run.startId);
    run.maxHp = run.stats.maxHp;
    run.hp = clamp(run.hp + Math.max(0, run.maxHp - oldMax), 1, run.maxHp);
  };

  const addItem = (id) => {
    const run = runRef.current;
    run.items.push(id);
    run.itemsAcquired.push(id);
    recompute();
    sfx("pickup");
  };

  const startRun = useCallback(() => {
    const seed = randomSeed();
    const rng = makeRng(seed);
    const startId = "default";
    const run = {
      seed, rng, gen: generateRun(rng), items: [], startId,
      currency: 0, enemiesDefeated: 0, roomsVisited: 0, itemsAcquired: [],
      startTime: Date.now(), bossKilled: false, area: "lobby",
    };
    run.stats = computeStats([], startId);
    run.maxHp = run.stats.maxHp;
    run.hp = run.maxHp;
    runRef.current = run;
    setEndingPhase(0);
    setPaused(false);
    setPhase("map");
    rerender();
  }, [rerender]);

  const onNewRun = () => {
    if (!localStorage.getItem("tah_tut")) setPhase("tutorial");
    else startRun();
  };

  const genOffers = (count) => {
    const run = runRef.current;
    const pool = availableItems().filter((i) => !run.items.includes(i.id));
    let picks = run.rng.shuffle(pool).slice(0, count);
    if (picks.length < count) {
      const extra = run.rng.shuffle(availableItems()).slice(0, count - picks.length);
      picks = picks.concat(extra);
    }
    return picks;
  };

  const chooseNode = (opt) => {
    const run = runRef.current;
    run.roomsVisited += 1;
    run.area = opt.area;
    run.currentNode = opt;
    sfx("door");
    if (opt.type === "combat" || opt.type === "elite" || opt.type === "boss") {
      launchCombat(opt.type, opt.area, opt.rewardTier);
    } else if (opt.type === "treasure") {
      rewardRef.current = { offers: genOffers(3), picks: 1, title: "An Abandoned Room", subtitle: "Left behind long ago. Take one.", canSkip: true, after: "advance" };
      setPhase("reward");
    } else if (opt.type === "event") {
      const ev = run.rng.pick(EVENTS);
      eventRef.current = { def: ev, result: null, combat: null };
      setPhase("event");
    } else if (opt.type === "shop") {
      shopRef.current = genShop();
      setPhase("shop");
    } else if (opt.type === "rest") {
      restRef.current = { done: false, msg: "" };
      setPhase("rest");
    }
    rerender();
  };

  const launchCombat = (type, area, rewardTier, afterOverride) => {
    const run = runRef.current;
    const roster = rosterFor({ type, area }, run.gen.index, run.rng);
    arenaCfgRef.current = {
      area, encounterType: type, roster, stats: run.stats, hp: run.hp,
      stageIndex: run.gen.index, rng: run.rng, rewardTier, after: afterOverride, dev: DEV,
    };
    arenaKeyRef.current += 1;
    setPaused(false);
    setPhase("arena");
  };

  const onArenaComplete = ({ won, hp, enemiesDefeated, coins, boss }) => {
    const run = runRef.current;
    run.hp = hp;
    run.enemiesDefeated += enemiesDefeated;
    run.currency += coins;
    if (boss) { triggerEnding(); return; }
    const cfg = arenaCfgRef.current;
    const isElite = cfg.encounterType === "elite";
    const picks = isElite ? 1 + (run.stats.eliteRewardBonus || 0) : 1;
    rewardRef.current = {
      offers: genOffers(3),
      picks,
      title: isElite ? "The Elite Falls" : "The Room Falls Silent",
      subtitle: isElite ? "It guarded something worth taking." : "Something remains among the dust. Choose one.",
      canSkip: !isElite,
      after: cfg.after || "advance",
    };
    setPhase("reward");
    rerender();
  };

  const onArenaDeath = ({ enemiesDefeated, coins }) => {
    const run = runRef.current;
    run.enemiesDefeated += enemiesDefeated;
    run.currency += coins;
    run.hp = 0;
    finishRun(false);
  };

  const advanceStage = () => {
    const run = runRef.current;
    run.gen.index += 1;
    setPhase("map");
    rerender();
  };

  // reward handlers
  const onRewardPick = (item) => {
    addItem(item.id);
    const r = rewardRef.current;
    r.picks -= 1;
    if (r.picks > 0) {
      r.offers = genOffers(3);
      rerender();
    } else {
      closeReward();
    }
  };
  const onRewardSkip = () => { runRef.current.currency += 15; sfx("coin"); closeReward(); };
  const closeReward = () => {
    const after = rewardRef.current?.after;
    if (after === "advance") advanceStage();
    else advanceStage();
  };

  // event handlers
  const onEventChoose = (i) => {
    const run = runRef.current;
    const ev = eventRef.current.def;
    const choice = ev.choices[i];
    const res = choice.effect(run);
    if (res.grantRandomItem) {
      const pool = availableItems().filter((it) => !run.items.includes(it.id));
      const pick = run.rng.pick(pool.length ? pool : availableItems());
      if (pick) addItem(pick.id);
    }
    run.hp = clamp(run.hp, 1, run.maxHp);
    eventRef.current.result = res.msg;
    eventRef.current.combat = res.combat || null;
    sfx(res.combat ? "boss" : "pickup");
    rerender();
  };
  const onEventContinue = () => {
    const combat = eventRef.current.combat;
    if (combat) {
      launchCombat(combat.type, combat.area, combat.rewardTier);
    } else {
      advanceStage();
    }
  };

  // shop
  const genShop = () => {
    const run = runRef.current;
    const forSale = genOffers(2);
    const priceFor = (it) => it.rarity === "rare" ? 90 : it.rarity === "uncommon" ? 65 : 40;
    const offers = [
      { key: "heal", tag: "Service", name: "Room Service", desc: "Restore 45 health.", price: 25, action: "heal" },
      { key: "fullheal", tag: "Service", name: "A Made Bed", desc: "Restore all health.", price: 60, action: "fullheal" },
      { key: "maxhp", tag: "Service", name: "Bellman's Tonic", desc: "+15 max health for this run.", price: 45, action: "maxhp" },
      { key: "random", tag: "Mystery", name: "Lost & Found Box", desc: "A random item you do not yet own.", price: 55, action: "random" },
    ];
    forSale.forEach((it, idx) => offers.push({ key: "item" + idx, tag: it.rarity + " item", name: it.name, desc: it.desc, price: priceFor(it), action: "item", item: it }));
    return { offers };
  };
  const onShopBuy = (o) => {
    const run = runRef.current;
    if (run.currency < o.price || o.sold) return;
    run.currency -= o.price;
    sfx("coin");
    if (o.action === "heal") run.hp = clamp(run.hp + 45, 1, run.maxHp);
    else if (o.action === "fullheal") run.hp = run.maxHp;
    else if (o.action === "maxhp") { run.stats.maxHp += 15; run.maxHp += 15; run.hp += 15; }
    else if (o.action === "random") {
      const pool = availableItems().filter((it) => !run.items.includes(it.id));
      const pick = run.rng.pick(pool.length ? pool : availableItems());
      if (pick) addItem(pick.id);
      o.sold = true;
    } else if (o.action === "item") { addItem(o.item.id); o.sold = true; }
    rerender();
  };
  const onShopLeave = () => advanceStage();

  // rest
  const onRest = () => {
    const run = runRef.current;
    run.hp = clamp(run.hp + Math.round(run.maxHp * 0.4), 1, run.maxHp);
    restRef.current = { done: true, msg: `You close your eyes. When you open them, you feel steadier. (+${Math.round(run.maxHp * 0.4)} HP)` };
    sfx("pickup");
    rerender();
  };
  const onSearch = () => {
    const run = runRef.current;
    if (run.rng.chance(0.6)) {
      const c = run.rng.int(30, 60); run.currency += c;
      restRef.current = { done: true, msg: `Beneath the mattress: ${c} tarnished coins.` };
      sfx("coin");
    } else {
      run.hp = clamp(run.hp - 8, 1, run.maxHp); run.currency += 10;
      restRef.current = { done: true, msg: `Something bit your hand in the dark. (+10 coins, -8 HP)` };
      sfx("hurt");
    }
    rerender();
  };
  const onRestLeave = () => advanceStage();

  // ---------------- endings / finish ----------------
  const triggerEnding = () => {
    const run = runRef.current;
    run.bossKilled = true;
    setEndingPhase(0);
    setPhase("ending");
    audioRef.current.play("ending", { fade: 1.3 });
    finishRun(true);
    endingTimers.current.forEach(clearTimeout);
    endingTimers.current = [
      setTimeout(() => setEndingPhase(1), 4500),
      setTimeout(() => { setEndingPhase(2); sfx("door"); }, 9500),
    ];
  };

  const finishRun = async (won) => {
    const run = runRef.current;
    const duration = (Date.now() - run.startTime) / 1000;
    const stats = {
      won,
      roomsVisited: run.roomsVisited,
      enemiesDefeated: run.enemiesDefeated,
      durationSeconds: duration,
      itemsAcquired: run.itemsAcquired.slice(),
      bossKilled: run.bossKilled,
      newlyUnlocked: [],
    };
    resultsRef.current = stats;
    if (!won) { sfx("death"); setPhase("results"); }
    rerender();
    const data = await submitRun({
      won, enemiesDefeated: run.enemiesDefeated, roomsVisited: run.roomsVisited,
      bossKilled: run.bossKilled, durationSeconds: duration, itemsAcquired: run.itemsAcquired,
    });
    if (data && data.newlyUnlocked) { stats.newlyUnlocked = data.newlyUnlocked; rerender(); }
  };

  const toMenu = () => {
    endingTimers.current.forEach(clearTimeout);
    setPaused(false); setSettingsOpen(false);
    setPhase("menu");
  };
  const abandonRun = () => { setPaused(false); finishRun(false); };

  // fullscreen
  const onFullscreen = (v) => {
    try {
      if (v && !document.fullscreenElement) document.documentElement.requestFullscreen?.();
      else if (!v && document.fullscreenElement) document.exitFullscreen?.();
    } catch (e) {}
  };

  const run = runRef.current;

  return (
    <div className={`tah-root ${settings.pixelPerfect ? "pp-true" : "pp-false"}`} data-testid="game-root">
      <div className="tah-stage">
        {phase === "menu" && (
          <MainMenu
            progression={profile?.progression}
            onNewRun={onNewRun}
            onHowTo={() => setPhase("howto")}
            onSettings={() => setSettingsOpen(true)}
          />
        )}

        {phase === "howto" && <TutorialScreen mode="howto" onBegin={() => setPhase("menu")} />}

        {phase === "tutorial" && (
          <TutorialScreen mode="run" onBegin={() => { localStorage.setItem("tah_tut", "1"); startRun(); }} onBack={() => setPhase("menu")} />
        )}

        {phase === "map" && run && (
          <MapScreen
            stage={run.gen.stages[run.gen.index]}
            stageIndex={run.gen.index}
            totalStages={run.gen.stages.length}
            area={run.area}
            hp={run.hp} maxHp={run.maxHp} currency={run.currency} items={run.items}
            onChoose={chooseNode}
            onPause={() => setPaused(true)}
            dev={DEV}
            onDevSkipBoss={() => { runRef.current.gen.index = runRef.current.gen.stages.length - 1; audioRef.current.play("tension", { fade: 0.5 }); setPhase("map"); rerender(); }}
          />
        )}

        {phase === "arena" && run && (
          <ArenaCanvas
            key={arenaKeyRef.current}
            config={arenaCfgRef.current}
            audio={audioRef.current}
            settingsRef={settingsRef}
            paused={paused || settingsOpen}
            onComplete={onArenaComplete}
            onDeath={onArenaDeath}
            onHpChange={() => {}}
          />
        )}

        {phase === "reward" && run && (
          <RewardScreen
            offers={rewardRef.current.offers}
            title={rewardRef.current.title}
            subtitle={rewardRef.current.subtitle}
            picksRemaining={rewardRef.current.picks}
            canSkip={rewardRef.current.canSkip}
            onPick={onRewardPick}
            onSkip={onRewardSkip}
          />
        )}

        {phase === "shop" && run && (
          <ShopScreen currency={run.currency} offers={shopRef.current.offers} onBuy={onShopBuy} onLeave={onShopLeave} />
        )}

        {phase === "event" && run && (
          <EventScreen event={eventRef.current.def} result={eventRef.current.result} onChoose={onEventChoose} onContinue={onEventContinue} />
        )}

        {phase === "rest" && run && (
          <RestScreen hp={run.hp} maxHp={run.maxHp} done={restRef.current.done} msg={restRef.current.msg}
            onRest={onRest} onSearch={onSearch} onLeave={onRestLeave} />
        )}

        {phase === "results" && (
          <ResultsScreen stats={resultsRef.current} won={false} onRetry={startRun} onMenu={toMenu} />
        )}

        {phase === "ending" && (
          <EndingScreen stats={resultsRef.current} phase={endingPhase} onMenu={toMenu} onNewRun={startRun} />
        )}

        {/* Pause overlay (works from arena AND meta screens via the map MENU button) */}
        {paused && !settingsOpen && phase !== "menu" && phase !== "ending" && phase !== "results" && (
          <PauseMenu
            onResume={() => setPaused(false)}
            onSettings={() => setSettingsOpen(true)}
            onMenu={toMenu}
            onQuit={abandonRun}
          />
        )}

        {/* Settings overlay */}
        {settingsOpen && (
          <SettingsPanel settings={settings} onChange={updateSettings} onFullscreen={onFullscreen} onClose={() => setSettingsOpen(false)} />
        )}
      </div>
    </div>
  );
}
