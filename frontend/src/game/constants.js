// The Abandoned Hotel - shared constants & gothic palette

export const PALETTE = {
  black: "#08080d",
  bg: "#0b0b12",
  charcoal: "#15151f",
  panel: "#1a1a26",
  wall: "#20202e",
  wallHi: "#2c2c40",
  blue: "#1c2740",
  blueHi: "#33456b",
  burgundy: "#3a1420",
  burgundyHi: "#5e2233",
  purple: "#281f38",
  purpleHi: "#463658",
  gray: "#4a4a55",
  grayLt: "#6b6b78",
  cream: "#d8cbb0",
  creamDim: "#a89c82",
  green: "#16261c",
  greenHi: "#284a34",
  hp: "#b23a3a",
  hpDim: "#5a2020",
  energy: "#4a86b8",
  gold: "#c8a34a",
  skin: "#c9a98c",
  hair: "#0d0d12",
  cloth: "#242432",
  clothHi: "#34344a",
  danger: "#c85a3a",
  shadow: "#2a1f3f",
  faceless: "#3a2f52",
  bell: "#7a2230",
  keeper: "#2f5147",
};

// Area theming: floor/wall tints and display name
export const AREAS = {
  lobby: { name: "Hotel Lobby", floor: "#241b16", floor2: "#2c211a", wall: "#3a2a20", accent: PALETTE.burgundyHi },
  corridor: { name: "Guest Corridor", floor: "#1e1a24", floor2: "#241f2e", wall: "#332a3e", accent: PALETTE.purpleHi },
  dining: { name: "Dining Hall", floor: "#231a14", floor2: "#2b2018", wall: "#3d2c1e", accent: PALETTE.gold },
  kitchen: { name: "Service Kitchen", floor: "#16211c", floor2: "#1b2a22", wall: "#28402f", accent: PALETTE.greenHi },
  library: { name: "The Library", floor: "#201a16", floor2: "#28211b", wall: "#3a2c22", accent: "#7a5a34" },
  basement: { name: "Maintenance Basement", floor: "#141820", floor2: "#181d28", wall: "#222b3a", accent: PALETTE.blueHi },
  elevator: { name: "The Stairwell", floor: "#181820", floor2: "#1e1e28", wall: "#2c2c3c", accent: PALETTE.grayLt },
  final: { name: "The Forbidden Floor", floor: "#160f1c", floor2: "#1c1424", wall: "#2c2038", accent: PALETTE.burgundyHi },
};

export const AREA_ORDER = ["lobby", "corridor", "dining", "kitchen", "library", "basement", "elevator", "final"];

export const ARENA = { w: 960, h: 600, wall: 34 };

export const BASE_STATS = {
  maxHp: 100,
  damageMult: 1.0,
  baseDamage: 20,
  attackSpeed: 1.0,       // multiplier
  attackRange: 74,
  attackArc: 1.5,         // radians
  moveSpeed: 178,
  critChance: 0.05,
  critDamage: 1.5,
  dodgeCooldown: 1.05,
  dodgeIframes: 0.34,
  dodgeDistance: 168,
  energyMax: 100,
  energyRegen: 14,
  specialCost: 34,
  specialDamage: 34,
  specialSpeed: 460,
  // procs / synergy flags
  lifestealOnKill: 0,
  healPerRoom: 0,
  lowHpBonus: 0,
  reflectProjectile: 0,
  shieldOnDodge: 0,
  shieldMax: 0,
  dodgeDamageBuff: 0,
  dodgeAfterimage: 0,
  curseOnHit: false,
  curseDamageMult: 0,
  dotOnHit: 0,
  specialShadowClone: false,
  eliteRewardBonus: 0,
  specialRoomChance: 0,
  coinBonus: 0,
};

export const CONTROLS_HELP = [
  ["Move", "W A S D / Arrows"],
  ["Aim", "Mouse"],
  ["Attack", "Left Click"],
  ["Special", "Right Click / Space"],
  ["Dodge", "Shift"],
  ["Interact", "E"],
  ["Pause", "Esc"],
];
