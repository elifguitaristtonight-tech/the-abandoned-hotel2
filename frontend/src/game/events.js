// Random events. Each returns choices; choices produce effects applied to run state.
// effect(run) mutates run; returns a short result string shown to the player.
export const EVENTS = [
  {
    id: "elevator",
    title: "The Thirteenth Floor",
    body: "The elevator doors open on their own. The panel shows a floor number that this hotel does not have. Cold air drifts out.",
    choices: [
      { label: "Step inside (fight for a rare reward)", tag: "risk",
        effect: (run) => ({ combat: { type: "elite", area: "elevator", rewardTier: "rare" }, msg: "You step into the dark." }) },
      { label: "Reach in and grab what you can (-18 HP, gain coins)", tag: "cost",
        effect: (run) => { run.hp = Math.max(1, run.hp - 18); run.currency += 45; return { msg: "Something bites, but your hand comes back full of tarnished coins." }; } },
      { label: "Let the doors close", tag: "safe",
        effect: () => ({ msg: "You step back. The doors close on an empty car." }) },
    ],
  },
  {
    id: "guestbook",
    title: "The Guestbook",
    body: "A leather guestbook lies open at the desk. The names are written in your handwriting. The last entry is today's date.",
    choices: [
      { label: "Sign your name (gain a random item, -12 max HP)", tag: "risk",
        effect: (run) => { run.maxHp = Math.max(40, run.maxHp - 12); run.hp = Math.min(run.hp, run.maxHp); return { grantRandomItem: true, msg: "The pen moves easily. Something settles into your pockets." }; } },
      { label: "Tear out the last page (+30 coins)", tag: "cost",
        effect: (run) => { run.currency += 30; return { msg: "The page comes free. You feel watched." }; } },
      { label: "Close the book", tag: "safe",
        effect: () => ({ msg: "You close it gently. Best not to know." }) },
    ],
  },
  {
    id: "fountain",
    title: "The Dry Fountain",
    body: "A cracked marble fountain sits in the corridor, long dry. Coins glitter at the bottom under a film of dust.",
    choices: [
      { label: "Make a wish (restore HP to full)", tag: "safe",
        effect: (run) => { run.hp = run.maxHp; return { msg: "The water was never there, yet you feel whole again." }; } },
      { label: "Take the coins (+55 coins, -10 HP)", tag: "cost",
        effect: (run) => { run.currency += 55; run.hp = Math.max(1, run.hp - 10); return { msg: "Sharp edges. Worth it." }; } },
      { label: "Walk past", tag: "safe",
        effect: () => ({ msg: "You leave the fountain to its silence." }) },
    ],
  },
  {
    id: "mirror",
    title: "The Long Mirror",
    body: "A tall mirror runs the length of the hall. Your reflection is a half-second late in everything it does.",
    choices: [
      { label: "Reach through (gain a random item)", tag: "risk",
        effect: (run) => ({ grantRandomItem: true, msg: "Your reflection hands you something before you can." }) },
      { label: "Shatter it (+40 coins, take 8 HP)", tag: "cost",
        effect: (run) => { run.currency += 40; run.hp = Math.max(1, run.hp - 8); return { msg: "Seven years, they say. You don't plan to stay that long." }; } },
      { label: "Look away", tag: "safe",
        effect: () => ({ msg: "You keep your eyes on the floor and move on." }) },
    ],
  },
  {
    id: "clock",
    title: "The Stopped Clock",
    body: "Every clock in this wing reads 3:00. One of them is ticking backwards. A small brass key hangs from its pendulum.",
    choices: [
      { label: "Take the key and wind it (full heal + upgrade, fight next)", tag: "risk",
        effect: (run) => { run.hp = run.maxHp; return { combat: { type: "combat", area: run.area, rewardTier: "uncommon" }, msg: "Time lurches. Something wakes up nearby." }; } },
      { label: "Pocket the coins around it (+35 coins)", tag: "cost",
        effect: (run) => { run.currency += 35; return { msg: "You leave the clocks to their argument." }; } },
      { label: "Leave the room", tag: "safe",
        effect: () => ({ msg: "You step out. The ticking follows you a little way." }) },
    ],
  },
];

export const EVENT_MAP = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
