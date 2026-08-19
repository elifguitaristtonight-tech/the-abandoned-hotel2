import { AREA_ORDER } from "./constants";
import { BASE_STATS } from "./constants";
import { ITEM_MAP, STARTS } from "./items";

// Compute derived stats from base + start bonus + owned item ids.
export function computeStats(itemIds, startId = "default") {
  const s = { ...BASE_STATS };
  const start = STARTS[startId] || STARTS.default;
  start.apply(s);
  for (const id of itemIds) {
    const it = ITEM_MAP[id];
    if (it) it.apply(s);
  }
  s.maxHp = Math.max(30, Math.round(s.maxHp));
  s.critChance = Math.min(1, s.critChance);
  return s;
}

// Generate a run map: an array of stages. Each stage = { options: [nodeOption,...] }
// nodeOption = { type, area, label }
// Guarantees: mostly combat, includes >=1 shop, 1-2 events, 1-2 elites, boss final.
export function generateRun(rng) {
  const TOTAL = 9; // stages before boss
  const stages = [];
  const areaAt = (i) => {
    const idx = Math.min(AREA_ORDER.length - 2, Math.floor((i / TOTAL) * (AREA_ORDER.length - 1)));
    return AREA_ORDER[idx];
  };

  // Guaranteed multiset of PRIMARY node types across the 9 stages.
  // 3 combat, 2 elite, 2 event, 1 treasure, 1 shop  (+ we sprinkle rest as alternates)
  let primary = ["combat", "combat", "combat", "elite", "elite", "event", "event", "treasure", "shop"];
  // shuffle then enforce constraints for readability/balance
  primary = rng.shuffle(primary);
  // stage 0 should be a gentle combat
  const ci = primary.indexOf("combat");
  [primary[0], primary[ci]] = [primary[ci], primary[0]];
  // keep the shop out of the first two and the last stage
  let si = primary.indexOf("shop");
  if (si < 2 || si === TOTAL - 1) {
    const target = 3 + Math.floor(rng() * 3); // 3..5
    [primary[si], primary[target]] = [primary[target], primary[si]];
  }
  // avoid two elites back-to-back
  for (let i = 1; i < TOTAL; i++) {
    if (primary[i] === "elite" && primary[i - 1] === "elite") {
      const swapWith = primary.findIndex((t, k) => k > i && t !== "elite");
      if (swapWith !== -1) [primary[i], primary[swapWith]] = [primary[swapWith], primary[i]];
    }
  }

  const altFor = (t) => {
    // the second option always gives the player a meaningful, safer/different choice
    if (t === "elite") return rng.pick(["combat", "event", "rest"]);
    if (t === "shop") return rng.pick(["combat", "treasure"]);
    if (t === "combat") return rng.pick(["event", "treasure", "rest"]);
    if (t === "event") return rng.pick(["combat", "treasure", "rest"]);
    if (t === "treasure") return rng.pick(["combat", "event"]);
    return rng.pick(["combat", "event"]);
  };

  for (let i = 0; i < TOTAL; i++) {
    const area = areaAt(i);
    const a = primary[i];
    let b = altFor(a);
    if (b === a) b = "combat";
    // stage 0 is a single guided encounter (intro)
    const types = i === 0 ? [a] : (rng.chance(0.5) ? [a, b] : [b, a]);
    const options = types.map((t) => ({ type: t, area, ...decorate(t, rng) }));
    stages.push({ options });
  }
  stages.push({ options: [{ type: "boss", area: "final", label: "The Forbidden Floor", desc: "Something has been waiting for you here." }], boss: true });

  return { stages, index: 0 };
}

function decorate(type, rng) {
  switch (type) {
    case "combat": return { label: "Guest Encounter", desc: "The hotel is not empty. Fight through." };
    case "elite": return { label: "Elite Encounter", desc: "Something larger blocks the way. Greater danger, greater reward." };
    case "event": return { label: "Strange Occurrence", desc: "Something here is not right." };
    case "treasure": return { label: "Abandoned Room", desc: "A quiet room. Choose an item." };
    case "shop": return { label: "Reception Desk", desc: "Spend your tarnished coins." };
    case "rest": return { label: "A Quiet Room", desc: "Rest, or search for coins." };
    default: return { label: type, desc: "" };
  }
}

// enemy roster for a combat/elite node, scaled by stage depth
export function rosterFor(node, stageIndex, rng) {
  const depth = stageIndex;
  const normals = ["guest", "bellhop", "housekeeper", "faceless"];
  if (node.type === "elite") {
    const eliteType = rng.pick(["bellcaptain", "matron"]);
    const adds = [];
    const nAdds = 1 + Math.min(2, Math.floor(depth / 3));
    for (let i = 0; i < nAdds; i++) adds.push(rng.pick(normals.slice(0, 3)));
    return { elite: eliteType, adds };
  }
  // normal combat: count scales with depth
  const count = Math.min(6, 2 + Math.floor(depth / 1.5));
  const pool = depth < 2 ? ["guest", "bellhop"] : normals;
  const list = [];
  for (let i = 0; i < count; i++) list.push(rng.pick(pool));
  return { enemies: list };
}
