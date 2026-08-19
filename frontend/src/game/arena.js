import { PALETTE, AREAS, ARENA } from "./constants";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function dst(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
function angTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }
function angDiff(a, b) { let d = ((b - a + Math.PI) % TAU) - Math.PI; if (d < -Math.PI) d += TAU; return d; }

// Enemy archetype definitions (base, before depth scaling)
const ENEMY_DEFS = {
  guest: { hp: 40, r: 14, speed: 62, contact: 11, color: "#9aa0a8", accent: PALETTE.burgundyHi, coins: 6 },
  bellhop: { hp: 34, r: 12, speed: 100, contact: 15, color: PALETTE.bell, accent: "#c25", coins: 7 },
  housekeeper: { hp: 30, r: 13, speed: 70, contact: 8, color: PALETTE.keeper, accent: "#6ec8a8", coins: 8 },
  faceless: { hp: 44, r: 13, speed: 82, contact: 14, color: PALETTE.faceless, accent: "#8a7ab0", coins: 9 },
  bellcaptain: { hp: 220, r: 20, speed: 118, contact: 20, color: "#8a2438", accent: PALETTE.gold, coins: 40, elite: true },
  matron: { hp: 200, r: 20, speed: 66, contact: 14, color: "#2f6b58", accent: "#9ee8c8", coins: 40, elite: true },
  proprietor: { hp: 900, r: 40, speed: 90, contact: 24, color: PALETTE.shadow, accent: PALETTE.burgundyHi, coins: 120, boss: true },
};

export class Arena {
  constructor(canvas, config, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.cfg = config; // { area, encounterType, roster, stats, hp, stageIndex, rng }
    this.cb = callbacks; // { onComplete, onDeath, onHpChange, onEnergyChange, onCoins, audio, getSettings }
    this.audio = callbacks.audio;
    this.getSettings = callbacks.getSettings || (() => ({ screenShake: true, damageFlash: true }));

    this.w = ARENA.w; this.h = ARENA.h; this.wall = ARENA.wall;
    canvas.width = this.w; canvas.height = this.h;
    this.ctx.imageSmoothingEnabled = false;

    this.rng = config.rng;
    this.stats = config.stats;
    this.dev = !!config.dev;
    this.paused = false;
    this.finished = false;
    this.time = 0;
    this.shake = 0;
    this.flash = 0;
    this.enemiesDefeated = 0;
    this.coins = 0;

    this.keys = {};
    this.mouse = { x: this.w / 2, y: this.h / 3, down: false, rdown: false };

    this.player = {
      x: this.w / 2, y: this.h - 120, vx: 0, vy: 0,
      hp: config.hp, maxHp: this.stats.maxHp,
      energy: this.stats.energyMax, shield: this.stats.shieldMax,
      iframes: 0, dodgeT: 0, dodgeCd: 0, dodgeDir: 0,
      atkCd: 0, atkAnim: 0, facing: -Math.PI / 2, hurt: 0,
      buffT: 0, sinceHit: 99, walkPhase: 0, dead: false, deathT: 0,
    };

    this.enemies = [];
    this.projectiles = [];
    this.effects = [];
    this.texts = [];
    this.pickups = [];
    this.waves = [];
    this.waveIndex = 0;
    this.bossPhase = 1;
    this.introT = 1.2;

    this._buildWaves();
  }

  // ---------- setup ----------
  _buildWaves() {
    const r = this.cfg.roster || {};
    const t = this.cfg.encounterType;
    if (t === "boss") {
      this.waves = [[{ type: "proprietor", boss: true }]];
    } else if (t === "elite") {
      const adds = (r.adds || []).map((a) => ({ type: a }));
      this.waves = [[{ type: r.elite, elite: true }, ...adds]];
    } else {
      const list = (r.enemies || ["guest", "guest"]).map((e) => ({ type: e }));
      if (list.length > 4) {
        this.waves = [list.slice(0, Math.ceil(list.length / 2)), list.slice(Math.ceil(list.length / 2))];
      } else {
        this.waves = [list];
      }
    }
  }

  _scaleHp(base) {
    const d = this.cfg.stageIndex || 0;
    return Math.round(base * (1 + 0.1 * d));
  }

  _spawnWave() {
    const wave = this.waves[this.waveIndex];
    if (!wave) return;
    for (const spec of wave) {
      const def = ENEMY_DEFS[spec.type];
      if (!def) continue;
      let x, y, tries = 0;
      do {
        x = this.rng.int(this.wall + 40, this.w - this.wall - 40);
        y = this.rng.int(this.wall + 40, this.h - this.wall - 200);
        tries++;
      } while (dst(x, y, this.player.x, this.player.y) < 200 && tries < 30);
      const hp = def.boss ? this._bossHp() : this._scaleHp(def.hp);
      this.enemies.push({
        ...def, type: spec.type, x, y, vx: 0, vy: 0,
        hp, maxHp: hp, r: def.r, dead: false,
        hitFlash: 0, cursed: 0, dot: 0, dotTick: 0,
        atkCd: this.rng.int(5, 20) / 10, state: "idle", stateT: 0,
        telegraph: 0, dashVx: 0, dashVy: 0, spawnT: 0.4,
        invisT: 0, phaseAnnounced: false, contactCd: 0, walkPhase: this.rng.int(0, 60) / 10,
      });
    }
    if (wave.some((s) => s.boss)) this.audio && this.audio.sfx("boss");
  }

  _bossHp() {
    return 780;
  }

  // ---------- lifecycle ----------
  start() {
    this._onKey = (e) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (e.type === "keydown") {
        this.keys[k] = true;
        if (k === " " || k === "Spacebar") { e.preventDefault(); this._trySpecial(); }
        if (k === "k" && this.dev) { for (const en of this.enemies) if (!en.dead) { en.spawnT = 0; this._killEnemy(en); } }
      } else {
        this.keys[k] = false;
      }
    };
    this._onMouseMove = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - rect.left) / rect.width) * this.w;
      this.mouse.y = ((e.clientY - rect.top) / rect.height) * this.h;
    };
    this._onMouseDown = (e) => {
      if (e.button === 0) { this.mouse.down = true; this._tryAttack(); }
      if (e.button === 2) { e.preventDefault(); this._trySpecial(); }
    };
    this._onMouseUp = (e) => { if (e.button === 0) this.mouse.down = false; };
    this._onCtx = (e) => e.preventDefault();

    window.addEventListener("keydown", this._onKey);
    window.addEventListener("keyup", this._onKey);
    this.canvas.addEventListener("mousemove", this._onMouseMove);
    this.canvas.addEventListener("mousedown", this._onMouseDown);
    window.addEventListener("mouseup", this._onMouseUp);
    this.canvas.addEventListener("contextmenu", this._onCtx);

    this._spawnWave();
    this.last = performance.now();
    this._raf = requestAnimationFrame(this._loop);
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener("keydown", this._onKey);
    window.removeEventListener("keyup", this._onKey);
    if (this.canvas) {
      this.canvas.removeEventListener("mousemove", this._onMouseMove);
      this.canvas.removeEventListener("mousedown", this._onMouseDown);
      this.canvas.removeEventListener("contextmenu", this._onCtx);
    }
    window.removeEventListener("mouseup", this._onMouseUp);
  }

  setPaused(p) {
    this.paused = p;
    if (!p) { this.last = performance.now(); }
  }

  _loop = (now) => {
    this._raf = requestAnimationFrame(this._loop);
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.05) dt = 0.05;
    if (!this.paused && !this.finished) this.update(dt);
    this.render();
  };

  // ---------- player actions ----------
  _tryAttack() {
    const p = this.player;
    if (p.dead || this.paused || this.finished || this.introT > 0) return;
    if (p.atkCd > 0 || p.dodgeT > 0) return;
    p.atkCd = 0.42 / this.stats.attackSpeed;
    p.atkAnim = 0.18;
    p.facing = angTo(p.x, p.y, this.mouse.x, this.mouse.y);
    this.audio && this.audio.sfx("attack");
    // arc hit
    const s = this.stats;
    let dmgMult = s.damageMult;
    if (p.buffT > 0) dmgMult += s.dodgeDamageBuff;
    if (p.hp / p.maxHp < 0.35) dmgMult += s.lowHpBonus;
    for (const e of this.enemies) {
      if (e.dead || e.spawnT > 0) continue;
      const d = dst(p.x, p.y, e.x, e.y);
      if (d > s.attackRange + e.r) continue;
      const a = angTo(p.x, p.y, e.x, e.y);
      if (Math.abs(angDiff(p.facing, a)) > s.attackArc / 2) continue;
      const crit = this.rng.chance(s.critChance);
      let dmg = s.baseDamage * dmgMult * (crit ? s.critDamage : 1);
      this._damageEnemy(e, dmg, crit, p.facing);
    }
    // spawn slash effect
    this.effects.push({ kind: "slash", x: p.x, y: p.y, ang: p.facing, t: 0.18, max: 0.18, range: s.attackRange, arc: s.attackArc });
  }

  _trySpecial() {
    const p = this.player;
    if (p.dead || this.paused || this.finished || this.introT > 0) return;
    if (p.energy < this.stats.specialCost || p.dodgeT > 0) return;
    p.energy -= this.stats.specialCost;
    p.facing = angTo(p.x, p.y, this.mouse.x, this.mouse.y);
    this.audio && this.audio.sfx("special");
    this._fireSpecial(p.x, p.y, p.facing);
    if (this.stats.specialShadowClone) {
      const off = 26;
      const px = p.x + Math.cos(p.facing + Math.PI / 2) * off;
      const py = p.y + Math.sin(p.facing + Math.PI / 2) * off;
      setTimeout(() => { if (!this.finished) this._fireSpecial(px, py, p.facing, true); }, 90);
    }
  }

  _fireSpecial(x, y, ang, shadow = false) {
    const s = this.stats;
    this.projectiles.push({
      x, y, vx: Math.cos(ang) * s.specialSpeed, vy: Math.sin(ang) * s.specialSpeed,
      dmg: s.specialDamage * s.damageMult, r: 9, fromEnemy: false, pierce: 2, life: 1.6,
      color: shadow ? PALETTE.shadow : PALETTE.energy, special: true,
    });
  }

  _tryDodge() {
    const p = this.player;
    if (p.dead || p.dodgeCd > 0 || p.dodgeT > 0 || this.introT > 0) return;
    let dx = (this.keys.d || this.keys.arrowright ? 1 : 0) - (this.keys.a || this.keys.arrowleft ? 1 : 0);
    let dy = (this.keys.s || this.keys.arrowdown ? 1 : 0) - (this.keys.w || this.keys.arrowup ? 1 : 0);
    if (dx === 0 && dy === 0) { dx = Math.cos(p.facing); dy = Math.sin(p.facing); }
    const mag = Math.hypot(dx, dy) || 1;
    p.dodgeDir = Math.atan2(dy / mag, dx / mag);
    p.dodgeT = 0.18;
    p.dodgeCd = this.stats.dodgeCooldown;
    p.iframes = Math.max(p.iframes, this.stats.dodgeIframes);
    p.buffT = this.stats.dodgeDamageBuff > 0 ? 3.0 : 0;
    if (this.stats.shieldOnDodge > 0) p.shield = Math.min(this.stats.shieldMax || 40, p.shield + this.stats.shieldOnDodge);
    this.audio && this.audio.sfx("dodge");
    if (this.stats.dodgeAfterimage > 0) {
      this.effects.push({ kind: "afterimage", x: p.x, y: p.y, t: 0.5, max: 0.5, dmg: this.stats.dodgeAfterimage, r: 26, hits: new Set() });
    }
  }

  // ---------- damage ----------
  _damageEnemy(e, dmg, crit, fromAng) {
    if (e.dead || e.spawnT > 0) return;
    let mult = 1;
    if (e.cursed > 0) mult += 0.15 * (1 + this.stats.curseDamageMult);
    dmg *= mult;
    e.hp -= dmg;
    e.hitFlash = 0.12;
    if (this.stats.curseOnHit) e.cursed = 3.0;
    if (this.stats.dotOnHit > 0) { e.dot = this.stats.dotOnHit; e.dotT = 3.0; }
    // knockback
    if (!e.boss) {
      const kb = crit ? 90 : 55;
      e.x += Math.cos(fromAng) * kb * 0.08;
      e.y += Math.sin(fromAng) * kb * 0.08;
    }
    this.texts.push({ x: e.x, y: e.y - e.r - 4, v: Math.round(dmg), t: 0.7, max: 0.7, crit });
    this.audio && this.audio.sfx(crit ? "crit" : "hit");
    if (e.hp <= 0) this._killEnemy(e);
  }

  _killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    this.enemiesDefeated++;
    const coins = Math.round(e.coins * (1 + this.stats.coinBonus));
    this.coins += coins;
    // lifesteal
    if (this.stats.lifestealOnKill > 0 && !this.player.dead) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + this.stats.lifestealOnKill);
    }
    this.audio && this.audio.sfx("death");
    for (let i = 0; i < 8; i++) {
      const a = this.rng.int(0, 628) / 100;
      this.effects.push({ kind: "particle", x: e.x, y: e.y, vx: Math.cos(a) * this.rng.int(40, 140), vy: Math.sin(a) * this.rng.int(40, 140), t: 0.5, max: 0.5, color: e.accent });
    }
    this.texts.push({ x: e.x, y: e.y, v: "+" + coins, t: 0.9, max: 0.9, coin: true });
    if (e.boss) this._boss_defeated();
  }

  _hurtPlayer(dmg, fromX, fromY) {
    const p = this.player;
    if (p.dead || p.iframes > 0 || p.dodgeT > 0 || this.dev) return;
    if (p.shield > 0) {
      const absorbed = Math.min(p.shield, dmg);
      p.shield -= absorbed;
      dmg -= absorbed;
    }
    if (dmg > 0) p.hp -= dmg;
    p.sinceHit = 0;
    p.iframes = 0.65;
    p.hurt = 0.3;
    const st = this.getSettings();
    if (st.screenShake) this.shake = Math.min(14, this.shake + 8);
    if (st.damageFlash) this.flash = 0.25;
    this.audio && this.audio.sfx("hurt");
    this.cb.onHpChange && this.cb.onHpChange(Math.max(0, p.hp));
    if (p.hp <= 0 && !p.dead) {
      p.hp = 0; p.dead = true; p.deathT = 0;
    }
  }

  // ---------- update ----------
  update(dt) {
    this.time += dt;
    if (this.introT > 0) { this.introT -= dt; }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 40);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt);

    const p = this.player;

    if (p.dead) {
      p.deathT += dt;
      this._updateEffects(dt);
      if (p.deathT > 1.4 && !this.finished) {
        this.finished = true;
        this.cb.onDeath && this.cb.onDeath({ enemiesDefeated: this.enemiesDefeated, coins: this.coins });
      }
      return;
    }

    // timers
    p.atkCd = Math.max(0, p.atkCd - dt);
    p.dodgeCd = Math.max(0, p.dodgeCd - dt);
    p.iframes = Math.max(0, p.iframes - dt);
    p.atkAnim = Math.max(0, p.atkAnim - dt);
    p.hurt = Math.max(0, p.hurt - dt);
    p.buffT = Math.max(0, p.buffT - dt);
    p.sinceHit += dt;
    p.energy = Math.min(this.stats.energyMax, p.energy + this.stats.energyRegen * dt);

    // shield regen
    if (this.stats.shieldMax > 0 && p.sinceHit > 3.5 && p.shield < this.stats.shieldMax) {
      p.shield = Math.min(this.stats.shieldMax, p.shield + 15 * dt);
    }

    if (this.keys.shift) this._tryDodge();
    if (this.mouse.down) this._tryAttack();

    // movement
    if (p.dodgeT > 0) {
      p.dodgeT -= dt;
      const spd = this.stats.dodgeDistance / 0.18;
      p.x += Math.cos(p.dodgeDir) * spd * dt;
      p.y += Math.sin(p.dodgeDir) * spd * dt;
    } else {
      let dx = (this.keys.d || this.keys.arrowright ? 1 : 0) - (this.keys.a || this.keys.arrowleft ? 1 : 0);
      let dy = (this.keys.s || this.keys.arrowdown ? 1 : 0) - (this.keys.w || this.keys.arrowup ? 1 : 0);
      const mag = Math.hypot(dx, dy);
      if (mag > 0) {
        dx /= mag; dy /= mag;
        p.x += dx * this.stats.moveSpeed * dt;
        p.y += dy * this.stats.moveSpeed * dt;
        p.walkPhase += dt * 10;
      } else {
        p.walkPhase = 0;
      }
      if (this.introT <= 0) p.facing = angTo(p.x, p.y, this.mouse.x, this.mouse.y);
    }
    p.x = clamp(p.x, this.wall + 12, this.w - this.wall - 12);
    p.y = clamp(p.y, this.wall + 12, this.h - this.wall - 12);

    if (this.introT <= 0) {
      this._updateEnemies(dt);
      this._updateProjectiles(dt);
    }
    this._updateEffects(dt);
    this._updateTexts(dt);

    // wave / completion
    const alive = this.enemies.filter((e) => !e.dead);
    if (alive.length === 0 && this.introT <= 0 && !this.finished) {
      if (this.waveIndex < this.waves.length - 1) {
        this.waveIndex++;
        this._spawnWave();
      } else {
        this._win();
      }
    }
    this.cb.onEnergyChange && this.cb.onEnergyChange(p.energy);
  }

  _win() {
    if (this.finished) return;
    this.finished = true;
    let hp = this.player.hp;
    if (this.cfg.encounterType !== "boss") hp = Math.min(this.player.maxHp, hp + this.stats.healPerRoom);
    this.cb.onComplete && this.cb.onComplete({
      won: true, hp, enemiesDefeated: this.enemiesDefeated, coins: this.coins,
      boss: this.cfg.encounterType === "boss",
    });
  }

  _boss_defeated() {
    // handled through _win via enemies cleared
  }

  _updateEnemies(dt) {
    const p = this.player;
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.spawnT > 0) { e.spawnT -= dt; continue; }
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.walkPhase += dt * 8;
      if (e.cursed > 0) e.cursed -= dt;
      if (e.contactCd > 0) e.contactCd -= dt;
      // DoT
      if (e.dot > 0 && e.dotT > 0) {
        e.dotT -= dt; e.dotTick -= dt;
        if (e.dotTick <= 0) { e.dotTick = 0.5; this._damageEnemy(e, e.dot * 0.5, false, 0); if (e.dead) continue; }
        if (e.dotT <= 0) e.dot = 0;
      }
      const curseSlow = e.cursed > 0 ? 0.82 : 1;

      if (e.boss) { this._bossAI(e, dt); continue; }
      if (e.elite) { this._eliteAI(e, dt, curseSlow); continue; }
      this._normalAI(e, dt, curseSlow);

      // contact damage
      const d = dst(e.x, e.y, p.x, p.y);
      if (d < e.r + 12 && e.contactCd <= 0 && e.state !== "vanish") {
        this._hurtPlayer(e.contact, e.x, e.y);
        e.contactCd = 0.7;
      }
    }
    // separation to avoid stacking
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i];
      if (a.dead || a.spawnT > 0) continue;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const b = this.enemies[j];
        if (b.dead || b.spawnT > 0) continue;
        const dd = dst(a.x, a.y, b.x, b.y);
        const min = a.r + b.r;
        if (dd < min && dd > 0.01) {
          const push = (min - dd) / 2;
          const ang = angTo(a.x, a.y, b.x, b.y);
          if (!a.boss) { a.x -= Math.cos(ang) * push; a.y -= Math.sin(ang) * push; }
          if (!b.boss) { b.x += Math.cos(ang) * push; b.y += Math.sin(ang) * push; }
        }
      }
      a.x = clamp(a.x, this.wall + a.r, this.w - this.wall - a.r);
      a.y = clamp(a.y, this.wall + a.r, this.h - this.wall - a.r);
    }
  }

  _normalAI(e, dt, slow) {
    const p = this.player;
    const ang = angTo(e.x, e.y, p.x, p.y);
    const d = dst(e.x, e.y, p.x, p.y);
    if (e.type === "guest") {
      e.x += Math.cos(ang) * e.speed * slow * dt;
      e.y += Math.sin(ang) * e.speed * slow * dt;
    } else if (e.type === "bellhop") {
      e.atkCd -= dt;
      if (e.state === "dash") {
        e.stateT -= dt;
        e.x += e.dashVx * dt; e.y += e.dashVy * dt;
        if (e.stateT <= 0) { e.state = "idle"; e.atkCd = 1.0; }
      } else if (e.state === "telegraph") {
        e.stateT -= dt; e.telegraph = e.stateT;
        if (e.stateT <= 0) {
          e.state = "dash"; e.stateT = 0.3;
          const a2 = angTo(e.x, e.y, p.x, p.y);
          e.dashVx = Math.cos(a2) * 520; e.dashVy = Math.sin(a2) * 520;
        }
      } else {
        if (d < 240 && e.atkCd <= 0) { e.state = "telegraph"; e.stateT = 0.42; }
        else { e.x += Math.cos(ang) * e.speed * slow * dt; e.y += Math.sin(ang) * e.speed * slow * dt; }
      }
    } else if (e.type === "housekeeper") {
      e.atkCd -= dt;
      const desired = 250;
      if (d < desired - 40) { e.x -= Math.cos(ang) * e.speed * slow * dt; e.y -= Math.sin(ang) * e.speed * slow * dt; }
      else if (d > desired + 60) { e.x += Math.cos(ang) * e.speed * slow * dt; e.y += Math.sin(ang) * e.speed * slow * dt; }
      if (e.atkCd <= 0) { e.atkCd = 1.7; this._enemyProjectile(e.x, e.y, ang, 240, 12); }
    } else if (e.type === "faceless") {
      e.atkCd -= dt;
      if (e.state === "vanish") {
        e.stateT -= dt; e.invisT = e.stateT;
        if (e.stateT <= 0) {
          // reappear near player
          const a2 = this.rng.int(0, 628) / 100;
          e.x = clamp(p.x + Math.cos(a2) * 60, this.wall + e.r, this.w - this.wall - e.r);
          e.y = clamp(p.y + Math.sin(a2) * 60, this.wall + e.r, this.h - this.wall - e.r);
          e.state = "idle"; e.atkCd = 2.6; e.contactCd = 0;
        }
      } else {
        e.x += Math.cos(ang) * e.speed * slow * dt;
        e.y += Math.sin(ang) * e.speed * slow * dt;
        if (e.atkCd <= 0 && d < 300) { e.state = "vanish"; e.stateT = 1.0; e.invisT = 1.0; }
      }
    }
  }

  _eliteAI(e, dt, slow) {
    const p = this.player;
    const ang = angTo(e.x, e.y, p.x, p.y);
    const d = dst(e.x, e.y, p.x, p.y);
    e.atkCd -= dt;
    if (e.type === "bellcaptain") {
      if (e.state === "dash") {
        e.stateT -= dt; e.x += e.dashVx * dt; e.y += e.dashVy * dt;
        if (e.stateT <= 0) {
          e.dashCount = (e.dashCount || 0) - 1;
          if (e.dashCount > 0) { e.state = "telegraph"; e.stateT = 0.28; }
          else { e.state = "idle"; e.atkCd = 1.6; this._radial(e.x, e.y, 8, 210, 12); }
        }
      } else if (e.state === "telegraph") {
        e.stateT -= dt; e.telegraph = e.stateT;
        if (e.stateT <= 0) {
          e.state = "dash"; e.stateT = 0.28;
          const a2 = angTo(e.x, e.y, p.x, p.y);
          e.dashVx = Math.cos(a2) * 560; e.dashVy = Math.sin(a2) * 560;
        }
      } else {
        if (e.atkCd <= 0) { e.state = "telegraph"; e.stateT = 0.4; e.dashCount = 3; }
        else { e.x += Math.cos(ang) * e.speed * slow * dt; e.y += Math.sin(ang) * e.speed * slow * dt; }
      }
    } else if (e.type === "matron") {
      const desired = 260;
      if (d < desired - 40) { e.x -= Math.cos(ang) * e.speed * slow * dt; e.y -= Math.sin(ang) * e.speed * slow * dt; }
      else if (d > desired + 60) { e.x += Math.cos(ang) * e.speed * slow * dt; e.y += Math.sin(ang) * e.speed * slow * dt; }
      if (e.atkCd <= 0) {
        e.atkCd = 1.9;
        for (let i = -2; i <= 2; i++) this._enemyProjectile(e.x, e.y, ang + i * 0.22, 250, 12);
      }
      e.summonCd = (e.summonCd || 5) - dt;
      if (e.summonCd <= 0 && this.enemies.filter((x) => !x.dead).length < 5) {
        e.summonCd = 7;
        this._summon("guest", e.x, e.y);
      }
    }
  }

  _bossAI(e, dt) {
    const p = this.player;
    // phase transition
    if (this.bossPhase === 1 && e.hp <= e.maxHp * 0.5) {
      this.bossPhase = 2;
      e.state = "phase"; e.stateT = 1.4; e.pattern = null;
      this.projectiles = this.projectiles.filter((pr) => !pr.fromEnemy);
      const st = this.getSettings();
      if (st.screenShake) this.shake = 16;
      this.audio && this.audio.sfx("boss");
      this._radial(e.x, e.y, 16, 200, 14);
      this.texts.push({ x: e.x, y: e.y - 60, v: "The Proprietor sheds its skin", t: 2.0, max: 2.0, boss: true });
    }
    const ang = angTo(e.x, e.y, p.x, p.y);
    const d = dst(e.x, e.y, p.x, p.y);
    const speedMul = this.bossPhase === 2 ? 1.3 : 1;

    if (e.state === "phase") { e.stateT -= dt; if (e.stateT <= 0) { e.state = "idle"; e.atkCd = 0.6; } return; }

    if (e.state === "charge") {
      e.stateT -= dt; e.x += e.dashVx * dt; e.y += e.dashVy * dt;
      e.x = clamp(e.x, this.wall + e.r, this.w - this.wall - e.r);
      e.y = clamp(e.y, this.wall + e.r, this.h - this.wall - e.r);
      if (e.stateT <= 0) { e.state = "recover"; e.stateT = this.bossPhase === 2 ? 0.9 : 1.2; }
      return;
    }
    if (e.state === "recover") { e.stateT -= dt; if (e.stateT <= 0) { e.state = "idle"; e.atkCd = 0.5; } return; }
    if (e.state === "telegraph") {
      e.stateT -= dt; e.telegraph = e.stateT;
      if (e.stateT <= 0) {
        if (e.pattern === "charge") {
          e.state = "charge"; e.stateT = 0.55;
          const a2 = angTo(e.x, e.y, p.x, p.y);
          e.dashVx = Math.cos(a2) * 620; e.dashVy = Math.sin(a2) * 620;
        } else if (e.pattern === "radial") {
          e.state = "idle"; e.atkCd = 0.8;
          this._radial(e.x, e.y, this.bossPhase === 2 ? 16 : 12, 200, 14);
        } else if (e.pattern === "spiral") {
          e.state = "spiral"; e.stateT = 1.6; e.spiralA = 0;
        } else if (e.pattern === "summon") {
          e.state = "idle"; e.atkCd = 1.0;
          this._summon("bellhop", e.x - 40, e.y); this._summon("guest", e.x + 40, e.y);
        }
      }
      return;
    }
    if (e.state === "spiral") {
      e.stateT -= dt; e.spiralA += dt * 7;
      e.spiralTick = (e.spiralTick || 0) - dt;
      if (e.spiralTick <= 0) {
        e.spiralTick = 0.09;
        this._enemyProjectile(e.x, e.y, e.spiralA, 200, 12);
        this._enemyProjectile(e.x, e.y, e.spiralA + Math.PI, 200, 12);
      }
      if (e.stateT <= 0) { e.state = "idle"; e.atkCd = 0.8; }
      return;
    }

    // idle: drift slowly + choose next pattern
    if (d > 180) { e.x += Math.cos(ang) * e.speed * 0.5 * dt; e.y += Math.sin(ang) * e.speed * 0.5 * dt; }
    e.atkCd -= dt;
    if (e.atkCd <= 0) {
      const patterns = this.bossPhase === 2 ? ["charge", "radial", "spiral", "summon"] : ["charge", "radial", "summon"];
      let pat = this.rng.pick(patterns);
      if (this.enemies.filter((x) => !x.dead && !x.boss).length >= 4 && pat === "summon") pat = "radial";
      e.pattern = pat;
      e.state = "telegraph";
      e.stateT = (pat === "charge" ? 0.7 : 0.6) / speedMul;
    }
  }

  _summon(type, x, y) {
    const def = ENEMY_DEFS[type];
    const hp = this._scaleHp(def.hp);
    this.enemies.push({
      ...def, type, x: clamp(x, this.wall + 30, this.w - this.wall - 30),
      y: clamp(y, this.wall + 30, this.h - this.wall - 30),
      vx: 0, vy: 0, hp, maxHp: hp, r: def.r, dead: false, hitFlash: 0, cursed: 0, dot: 0, dotTick: 0,
      atkCd: 1, state: "idle", stateT: 0, telegraph: 0, spawnT: 0.5, invisT: 0, contactCd: 0, walkPhase: 0,
    });
  }

  _radial(x, y, count, speed, dmg) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU;
      this._enemyProjectile(x, y, a, speed, dmg);
    }
  }

  _enemyProjectile(x, y, ang, speed, dmg) {
    this.projectiles.push({
      x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
      dmg, r: 7, fromEnemy: true, pierce: 0, life: 4, color: PALETTE.danger,
    });
  }

  _updateProjectiles(dt) {
    const p = this.player;
    for (const pr of this.projectiles) {
      if (pr.dead) continue;
      pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.life -= dt;
      if (pr.life <= 0 || pr.x < this.wall || pr.x > this.w - this.wall || pr.y < this.wall || pr.y > this.h - this.wall) {
        pr.dead = true; continue;
      }
      if (pr.fromEnemy) {
        // reflect?
        if (this.stats.reflectProjectile > 0 && p.dodgeT <= 0 && dst(pr.x, pr.y, p.x, p.y) < 20 && p.iframes <= 0) {
          if (this.rng.chance(this.stats.reflectProjectile)) {
            pr.fromEnemy = false; pr.vx *= -1; pr.vy *= -1; pr.color = PALETTE.energy;
            pr.dmg = pr.dmg * 1.2; pr.pierce = 1; continue;
          }
        }
        if (dst(pr.x, pr.y, p.x, p.y) < pr.r + 11) { this._hurtPlayer(pr.dmg, pr.x, pr.y); pr.dead = true; }
      } else {
        for (const e of this.enemies) {
          if (e.dead || e.spawnT > 0) continue;
          if (dst(pr.x, pr.y, e.x, e.y) < pr.r + e.r) {
            const crit = this.rng.chance(this.stats.critChance);
            const dmg = pr.dmg * (crit ? this.stats.critDamage : 1);
            this._damageEnemy(e, dmg, crit, Math.atan2(pr.vy, pr.vx));
            pr.pierce -= 1;
            if (pr.pierce < 0) { pr.dead = true; break; }
          }
        }
      }
    }
    this.projectiles = this.projectiles.filter((pr) => !pr.dead);
  }

  _updateEffects(dt) {
    for (const ef of this.effects) {
      ef.t -= dt;
      if (ef.kind === "particle") { ef.x += ef.vx * dt; ef.y += ef.vy * dt; ef.vx *= 0.9; ef.vy *= 0.9; }
      if (ef.kind === "afterimage") {
        for (const e of this.enemies) {
          if (e.dead || e.spawnT > 0 || ef.hits.has(e)) continue;
          if (dst(ef.x, ef.y, e.x, e.y) < ef.r + e.r) { ef.hits.add(e); this._damageEnemy(e, ef.dmg, false, 0); }
        }
      }
    }
    this.effects = this.effects.filter((e) => e.t > 0);
  }

  _updateTexts(dt) {
    for (const t of this.texts) { t.t -= dt; t.y -= dt * 22; }
    this.texts = this.texts.filter((t) => t.t > 0);
  }

  // ---------- render ----------
  render() {
    const ctx = this.ctx;
    ctx.save();
    let sx = 0, sy = 0;
    if (this.shake > 0) { sx = (Math.random() - 0.5) * this.shake; sy = (Math.random() - 0.5) * this.shake; }
    ctx.translate(sx, sy);
    this._drawRoom(ctx);
    // pickups/effects under
    this._drawEffectsUnder(ctx);
    // entities sorted by y
    const drawables = [...this.enemies.filter((e) => !e.dead)];
    drawables.sort((a, b) => a.y - b.y);
    let playerDrawn = false;
    for (const e of drawables) {
      if (!playerDrawn && this.player.y < e.y) { this._drawPlayer(ctx); playerDrawn = true; }
      this._drawEnemy(ctx, e);
    }
    if (!playerDrawn) this._drawPlayer(ctx);

    this._drawProjectiles(ctx);
    this._drawEffectsOver(ctx);
    this._drawTexts(ctx);
    ctx.restore();

    // flash
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(178,58,58,${this.flash * 0.5})`;
      ctx.fillRect(0, 0, this.w, this.h);
    }
    this._drawHUD(ctx);
    if (this.introT > 0) this._drawIntro(ctx);
    if (this.player.dead) this._drawDeathFade(ctx);
  }

  _drawRoom(ctx) {
    const A = AREAS[this.cfg.area] || AREAS.lobby;
    ctx.fillStyle = PALETTE.black;
    ctx.fillRect(0, 0, this.w, this.h);
    // floor tiles
    const ts = 48;
    for (let y = this.wall; y < this.h - this.wall; y += ts) {
      for (let x = this.wall; x < this.w - this.wall; x += ts) {
        const check = ((x / ts | 0) + (y / ts | 0)) % 2 === 0;
        ctx.fillStyle = check ? A.floor : A.floor2;
        ctx.fillRect(x, y, ts, ts);
      }
    }
    // subtle floor lift for readability
    ctx.fillStyle = "rgba(150,150,170,0.05)";
    ctx.fillRect(this.wall, this.wall, this.w - this.wall * 2, this.h - this.wall * 2);
    // subtle vignette floor grime
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(this.wall, this.wall, this.w - this.wall * 2, 10);
    // walls
    ctx.fillStyle = A.wall;
    ctx.fillRect(0, 0, this.w, this.wall);
    ctx.fillRect(0, this.h - this.wall, this.w, this.wall);
    ctx.fillRect(0, 0, this.wall, this.h);
    ctx.fillRect(this.w - this.wall, 0, this.wall, this.h);
    // wall trim
    ctx.fillStyle = A.accent;
    ctx.fillRect(0, this.wall - 4, this.w, 3);
    ctx.fillRect(0, this.h - this.wall, this.w, 3);
    ctx.fillRect(this.wall - 4, 0, 3, this.h);
    ctx.fillRect(this.w - this.wall + 1, 0, 3, this.h);
    // decorative props (non-colliding): wall lamps + rug
    // rug
    ctx.fillStyle = "rgba(90,34,51,0.25)";
    ctx.fillRect(this.w / 2 - 130, this.h / 2 - 90, 260, 180);
    ctx.strokeStyle = "rgba(200,163,74,0.15)"; ctx.lineWidth = 3;
    ctx.strokeRect(this.w / 2 - 120, this.h / 2 - 80, 240, 160);
    // wall lamps glow
    const lampY = this.wall - 6;
    for (const lx of [this.w * 0.25, this.w * 0.5, this.w * 0.75]) {
      const flick = 0.5 + Math.sin(this.time * 6 + lx) * 0.12 + Math.random() * 0.05;
      const g = ctx.createRadialGradient(lx, lampY, 4, lx, lampY, 90);
      g.addColorStop(0, `rgba(200,163,74,${0.22 * flick})`);
      g.addColorStop(1, "rgba(200,163,74,0)");
      ctx.fillStyle = g; ctx.fillRect(lx - 90, lampY - 20, 180, 130);
      ctx.fillStyle = "#c8a34a"; ctx.fillRect(lx - 3, lampY - 6, 6, 10);
    }
    // ambient darkness around edges (kept light for gameplay readability)
    const vg = ctx.createRadialGradient(this.w / 2, this.h / 2, 260, this.w / 2, this.h / 2, 600);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.4)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, this.w, this.h);
  }

  _drawEffectsUnder(ctx) {
    for (const ef of this.effects) {
      if (ef.kind === "afterimage") {
        ctx.fillStyle = `rgba(74,134,184,${ef.t / ef.max * 0.5})`;
        ctx.beginPath(); ctx.arc(ef.x, ef.y, ef.r, 0, TAU); ctx.fill();
      }
    }
    // telegraph rings for boss/elite charge
    for (const e of this.enemies) {
      if (e.dead || e.spawnT > 0) continue;
      if (e.state === "telegraph" && (e.pattern === "charge" || e.type === "bellhop" || e.type === "bellcaptain")) {
        const a = angTo(e.x, e.y, this.player.x, this.player.y);
        ctx.strokeStyle = "rgba(200,90,58,0.6)"; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + Math.cos(a) * 600, e.y + Math.sin(a) * 600); ctx.stroke();
      }
    }
    // spawn indicators
    for (const e of this.enemies) {
      if (e.dead || e.spawnT <= 0) continue;
      ctx.strokeStyle = `rgba(200,163,74,${0.6})`; ctx.lineWidth = 2;
      const rr = 20 * (1 - e.spawnT / 0.5);
      ctx.beginPath(); ctx.arc(e.x, e.y, 16 + rr, 0, TAU); ctx.stroke();
    }
  }

  _px(ctx, x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); }

  _drawPlayer(ctx) {
    const p = this.player;
    if (p.dead && p.deathT > 1.2) return;
    const bob = Math.sin(p.walkPhase) * 1.5;
    const x = Math.round(p.x), y = Math.round(p.y + bob);
    // readability underglow so the player pops against dark floors
    const ug = ctx.createRadialGradient(x, p.y, 4, x, p.y, 36);
    ug.addColorStop(0, "rgba(216,203,176,0.14)");
    ug.addColorStop(1, "rgba(216,203,176,0)");
    ctx.fillStyle = ug; ctx.beginPath(); ctx.arc(x, p.y, 36, 0, TAU); ctx.fill();
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath(); ctx.ellipse(x, p.y + 16, 12, 5, 0, 0, TAU); ctx.fill();
    // dodge ghost
    if (p.dodgeT > 0) { ctx.globalAlpha = 0.5; }
    const flashing = (p.iframes > 0 && Math.floor(this.time * 20) % 2 === 0) || p.hurt > 0;
    const cloth = flashing ? "#c96b6b" : PALETTE.cloth;
    const clothHi = flashing ? "#e08a8a" : PALETTE.clothHi;
    // body (dark coat)
    this._px(ctx, x - 7, y - 6, 14, 20, cloth);
    this._px(ctx, x - 7, y - 6, 14, 4, clothHi);
    // legs
    this._px(ctx, x - 6, y + 12, 5, 6, "#14141c");
    this._px(ctx, x + 1, y + 12, 5, 6, "#14141c");
    // head
    this._px(ctx, x - 5, y - 18, 10, 12, PALETTE.skin);
    // hair (black)
    this._px(ctx, x - 6, y - 20, 12, 6, PALETTE.hair);
    this._px(ctx, x - 6, y - 16, 3, 6, PALETTE.hair);
    this._px(ctx, x + 3, y - 16, 3, 6, PALETTE.hair);
    // face direction hint (eyes)
    const fx = Math.cos(p.facing) > 0 ? 1 : -1;
    this._px(ctx, x - 1 + fx * 2, y - 12, 2, 2, "#1a1a22");
    // arm / weapon indicator toward facing
    const hx = x + Math.cos(p.facing) * 12;
    const hy = y + Math.sin(p.facing) * 8;
    this._px(ctx, hx - 2, hy - 2, 4, 4, PALETTE.creamDim);
    ctx.globalAlpha = 1;
  }

  _drawEnemy(ctx, e) {
    const x = Math.round(e.x), y = Math.round(e.y);
    const bob = Math.sin(e.walkPhase) * 1.5;
    // invisibility for faceless
    let alpha = 1;
    if (e.state === "vanish") alpha = 0.18 + Math.sin(this.time * 20) * 0.05;
    ctx.globalAlpha = alpha;
    // shadow
    ctx.globalAlpha = alpha * 0.4; ctx.fillStyle = "#000";
    ctx.beginPath(); ctx.ellipse(x, y + e.r * 0.8, e.r * 0.8, e.r * 0.3, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = alpha;

    const flash = e.hitFlash > 0;
    const body = flash ? "#ffffff" : e.color;
    const acc = flash ? "#ffffff" : e.accent;
    const cursedTint = e.cursed > 0;

    if (e.boss) this._drawBoss(ctx, e, x, y, body, acc);
    else if (e.type === "guest") this._drawGuest(ctx, x, y + bob, e.r, body, acc);
    else if (e.type === "bellhop" || e.type === "bellcaptain") this._drawBellhop(ctx, x, y + bob, e.r, body, acc, e.elite);
    else if (e.type === "housekeeper" || e.type === "matron") this._drawKeeper(ctx, x, y + bob, e.r, body, acc, e.elite);
    else if (e.type === "faceless") this._drawFaceless(ctx, x, y + bob, e.r, body, acc);

    if (cursedTint) {
      ctx.fillStyle = "rgba(120,60,180,0.25)";
      ctx.beginPath(); ctx.arc(x, y, e.r + 3, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // hp bar for elite/boss or damaged
    if ((e.elite || e.boss || e.hp < e.maxHp) && e.spawnT <= 0) {
      const bw = e.boss ? 220 : e.r * 2.4;
      const bx = x - bw / 2, by = y - e.r - (e.boss ? 22 : 12);
      ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
      ctx.fillStyle = e.boss ? PALETTE.burgundyHi : PALETTE.hp;
      ctx.fillRect(bx, by, bw * clamp(e.hp / e.maxHp, 0, 1), 3);
    }
  }

  _drawGuest(ctx, x, y, r, body, acc) {
    this._px(ctx, x - r + 2, y - r, (r - 2) * 2, r * 1.6, body);
    this._px(ctx, x - r + 2, y - r, (r - 2) * 2, 3, acc);
    this._px(ctx, x - 4, y - r - 8, 8, 9, "#c9b8a0"); // pale head
    this._px(ctx, x - 5, y - r - 10, 10, 4, "#3a2a30"); // hair
    this._px(ctx, x - 3, y - r - 4, 2, 2, "#1a1a22");
    this._px(ctx, x + 1, y - r - 4, 2, 2, "#1a1a22");
  }
  _drawBellhop(ctx, x, y, r, body, acc, elite) {
    this._px(ctx, x - r + 1, y - r, (r - 1) * 2, r * 1.7, body);
    this._px(ctx, x - r + 1, y - r + 4, (r - 1) * 2, 2, acc); // button row
    this._px(ctx, x - 1, y - r, 2, r * 1.6, "#2a1016");
    this._px(ctx, x - 4, y - r - 9, 8, 8, "#c9a98c");
    this._px(ctx, x - 5, y - r - 13, 10, 5, elite ? PALETTE.gold : acc); // bellhop hat
    this._px(ctx, x - 5, y - r - 8, 10, 2, "#1a1010");
  }
  _drawKeeper(ctx, x, y, r, body, acc, elite) {
    this._px(ctx, x - r + 1, y - r, (r - 1) * 2, r * 1.7, body);
    this._px(ctx, x - r + 1, y - 2, (r - 1) * 2, 4, "#d8d0c0"); // apron
    this._px(ctx, x - 4, y - r - 9, 8, 8, "#c9b8a0");
    this._px(ctx, x - 6, y - r - 12, 12, 5, elite ? acc : "#d8d0c0"); // bonnet
  }
  _drawFaceless(ctx, x, y, r, body, acc) {
    this._px(ctx, x - r + 2, y - r, (r - 2) * 2, r * 1.7, body);
    this._px(ctx, x - 5, y - r - 9, 10, 10, PALETTE.shadow); // head, no face
    // faint void where face should be
    this._px(ctx, x - 3, y - r - 6, 6, 5, "#0a0810");
  }
  _drawBoss(ctx, e, x, y, body, acc) {
    const r = e.r;
    const pulse = Math.sin(this.time * 4) * 3;
    // tall gaunt figure - the proprietor
    const col = this.bossPhase === 2 ? "#3a1830" : body;
    // robe
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(x - r, y + r + 10);
    ctx.lineTo(x - r * 0.6, y - r);
    ctx.lineTo(x + r * 0.6, y - r);
    ctx.lineTo(x + r, y + r + 10);
    ctx.closePath(); ctx.fill();
    // shoulders
    this._px(ctx, x - r * 0.7, y - r, r * 1.4, 8, acc);
    // head
    this._px(ctx, x - 8, y - r - 22 - pulse, 16, 20, "#d8cbb0");
    this._px(ctx, x - 10, y - r - 26 - pulse, 20, 8, PALETTE.hair);
    // glowing eyes
    ctx.fillStyle = this.bossPhase === 2 ? "#ff5a4a" : "#c8a34a";
    this._px(ctx, x - 5, y - r - 16 - pulse, 3, 4, ctx.fillStyle);
    this._px(ctx, x + 2, y - r - 16 - pulse, 3, 4, ctx.fillStyle);
    // aura
    const g = ctx.createRadialGradient(x, y, 10, x, y, 80);
    g.addColorStop(0, this.bossPhase === 2 ? "rgba(255,90,74,0.25)" : "rgba(94,34,51,0.25)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 80, 0, TAU); ctx.fill();
  }

  _drawProjectiles(ctx) {
    for (const pr of this.projectiles) {
      ctx.fillStyle = pr.color;
      ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r * 0.5, 0, TAU); ctx.fill();
    }
  }

  _drawEffectsOver(ctx) {
    for (const ef of this.effects) {
      if (ef.kind === "slash") {
        const a = 1 - ef.t / ef.max;
        ctx.strokeStyle = `rgba(216,203,176,${(1 - a) * 0.9})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.range * (0.55 + a * 0.45), ef.ang - ef.arc / 2, ef.ang + ef.arc / 2);
        ctx.stroke();
      } else if (ef.kind === "particle") {
        ctx.globalAlpha = ef.t / ef.max;
        this._px(ctx, ef.x, ef.y, 3, 3, ef.color);
        ctx.globalAlpha = 1;
      }
    }
  }

  _drawTexts(ctx) {
    ctx.textAlign = "center";
    for (const t of this.texts) {
      const a = clamp(t.t / t.max, 0, 1);
      if (t.boss) {
        ctx.font = "bold 20px 'Courier New', monospace";
        ctx.fillStyle = `rgba(255,90,74,${a})`;
      } else if (t.coin) {
        ctx.font = "bold 13px 'Courier New', monospace";
        ctx.fillStyle = `rgba(200,163,74,${a})`;
      } else {
        ctx.font = `bold ${t.crit ? 18 : 13}px 'Courier New', monospace`;
        ctx.fillStyle = t.crit ? `rgba(255,220,120,${a})` : `rgba(230,220,200,${a})`;
      }
      ctx.fillText(t.v, t.x, t.y);
    }
    ctx.textAlign = "left";
  }

  _drawHUD(ctx) {
    const p = this.player;
    // HP bar
    const bx = 20, by = 20, bw = 260, bh = 20;
    ctx.fillStyle = "rgba(8,8,13,0.8)"; ctx.fillRect(bx - 3, by - 3, bw + 6, bh + 6);
    ctx.fillStyle = PALETTE.hpDim; ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = PALETTE.hp; ctx.fillRect(bx, by, bw * clamp(p.hp / p.maxHp, 0, 1), bh);
    if (p.shield > 0) { ctx.fillStyle = "rgba(120,180,220,0.7)"; ctx.fillRect(bx, by, bw * clamp(p.shield / (this.stats.shieldMax || 40), 0, 1), 5); }
    ctx.fillStyle = PALETTE.cream; ctx.font = "12px 'Courier New', monospace";
    ctx.fillText(`${Math.ceil(p.hp)} / ${p.maxHp}`, bx + 8, by + 15);
    // energy
    const ey = by + bh + 6;
    ctx.fillStyle = "rgba(8,8,13,0.8)"; ctx.fillRect(bx - 3, ey - 3, bw + 6, 12);
    ctx.fillStyle = "#1c2740"; ctx.fillRect(bx, ey, bw, 8);
    ctx.fillStyle = PALETTE.energy; ctx.fillRect(bx, ey, bw * clamp(p.energy / this.stats.energyMax, 0, 1), 8);
    // dodge cd indicator
    ctx.fillStyle = p.dodgeCd > 0 ? "#555" : PALETTE.cream;
    ctx.fillText(p.dodgeCd > 0 ? "DODGE …" : "DODGE ✦", bx, ey + 26);
    // coins
    ctx.textAlign = "right";
    ctx.fillStyle = PALETTE.gold; ctx.font = "bold 16px 'Courier New', monospace";
    ctx.fillText(`◈ ${this.coins}`, this.w - 20, 30);
    // enemies left
    const left = this.enemies.filter((e) => !e.dead).length;
    ctx.fillStyle = PALETTE.creamDim; ctx.font = "12px 'Courier New', monospace";
    const total = this.waves.length;
    ctx.fillText(this.cfg.encounterType === "boss" ? "THE PROPRIETOR" : `Enemies: ${left}  ·  Wave ${this.waveIndex + 1}/${total}`, this.w - 20, 50);
    ctx.textAlign = "left";
  }

  _drawIntro(ctx) {
    const A = AREAS[this.cfg.area] || AREAS.lobby;
    ctx.fillStyle = "rgba(8,8,13,0.55)"; ctx.fillRect(0, 0, this.w, this.h);
    ctx.textAlign = "center";
    ctx.fillStyle = PALETTE.cream; ctx.font = "bold 30px 'Courier New', monospace";
    const label = this.cfg.encounterType === "boss" ? "THE FORBIDDEN FLOOR" : A.name;
    ctx.fillText(label, this.w / 2, this.h / 2);
    ctx.font = "14px 'Courier New', monospace"; ctx.fillStyle = PALETTE.creamDim;
    const sub = this.cfg.encounterType === "boss" ? "It has been waiting." :
      this.cfg.encounterType === "elite" ? "Something larger stirs." : "You are not alone.";
    ctx.fillText(sub, this.w / 2, this.h / 2 + 28);
    ctx.textAlign = "left";
  }

  _drawDeathFade(ctx) {
    const a = clamp(this.player.deathT / 1.4, 0, 1);
    ctx.fillStyle = `rgba(8,8,13,${a * 0.85})`;
    ctx.fillRect(0, 0, this.w, this.h);
  }
}
