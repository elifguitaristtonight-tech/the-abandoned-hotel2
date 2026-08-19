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

  // area progression across the run
  const areaAt = (i) => {
    const idx = Math.min(AREA_ORDER.length - 2, Math.floor((i / TOTAL) * (AREA_ORDER.length - 1)));
    return AREA_ORDER[idx];
  };

  // Build a template list of node types ensuring variety & balance.
  // Stage 0 = tutorial-ish first combat (single option, easy)
  const template = [];
  template.push(["combat"]);                 // 0 intro combat
  template.push(["combat", "event"]);        // 1
  template.push(["treasure", "combat"]);     // 2
  template.push(["event", "combat"]);        // 3
  template.push(["elite", "combat"]);        // 4
  template.push(["shop"]);                   // 5 forced shop (mid)
  template.push(["combat", "event"]);        // 6
  template.push(["elite", "rest"]);          // 7
  template.push(["rest", "treasure"]);       // 8 pre-boss

  for (let i = 0; i < TOTAL; i++) {
    const types = template[i];
    const area = areaAt(i);
    const options = types.map((t) => ({ type: t, area, ...decorate(t, rng) }));
    stages.push({ options });
  }
  // boss stage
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
