import React, { useState } from "react";
import { ITEM_MAP, RARITY_COLOR, STARTS } from "../../game/items";
import { CONTROLS_HELP } from "../../game/constants";
import { Heart, Zap, Coins, Skull, DoorOpen, Sparkles, RotateCcw, Home, Play, Settings as SettingsIcon, BookOpen, X } from "lucide-react";

export function Toggle({ on, onChange, testid }) {
  return (
    <div className={`tah-toggle ${on ? "on" : ""}`} data-testid={testid} onClick={() => onChange(!on)}>
      <div className="knob" />
    </div>
  );
}

export function Slider({ value, onChange, testid }) {
  return (
    <div className="flex items-center gap-3 w-full">
      <input type="range" min="0" max="100" value={Math.round(value * 100)} className="tah-slider"
        data-testid={testid} onChange={(e) => onChange(Number(e.target.value) / 100)} />
      <span className="tah-mono text-lg w-12 text-right" style={{ color: "var(--tah-gold)" }}>{Math.round(value * 100)}</span>
    </div>
  );
}

// ---------------- Main Menu ----------------
export function MainMenu({ onNewRun, onSettings, onHowTo, progression }) {
  const p = progression || {};
  return (
    <div className="tah-menu tah-vignette" style={{ backgroundImage: "url(/images/menu_bg.jpeg)" }} data-testid="main-menu">
      <div className="tah-menu-overlay" />
      <div className="relative flex flex-col items-center tah-fade-in" style={{ zIndex: 2 }}>
        <div className="tah-subtitle mb-3 text-xs md:text-sm">A Gothic Roguelite</div>
        <h1 className="tah-title text-4xl sm:text-5xl lg:text-6xl mb-1 tah-flicker">THE ABANDONED</h1>
        <h1 className="tah-title text-5xl sm:text-6xl lg:text-7xl mb-8">HOTEL</h1>
        <div className="flex flex-col gap-3 w-64">
          <button className="tah-btn primary flex items-center justify-center gap-2" data-testid="menu-new-run-btn" onClick={onNewRun}>
            <Play size={16} /> New Run
          </button>
          <button className="tah-btn flex items-center justify-center gap-2" data-testid="menu-howto-btn" onClick={onHowTo}>
            <BookOpen size={16} /> How to Play
          </button>
          <button className="tah-btn flex items-center justify-center gap-2" data-testid="menu-settings-btn" onClick={onSettings}>
            <SettingsIcon size={16} /> Settings
          </button>
        </div>
        <div className="mt-8 text-center tah-mono text-lg" style={{ color: "var(--tah-cream-dim)" }} data-testid="menu-progression">
          Runs: {p.totalRuns || 0} · Escapes: {p.wins || 0} · Guests Silenced: {p.enemiesDefeated || 0}
        </div>
      </div>
    </div>
  );
}

// ---------------- Tutorial / How to Play ----------------
export function TutorialScreen({ onBegin, onBack, mode }) {
  return (
    <div className="tah-overlay" data-testid="tutorial-screen">
      <div className="tah-panel p-8 max-w-lg w-full mx-4 tah-fade-in">
        <h2 className="tah-serif text-2xl mb-1" style={{ color: "var(--tah-gold)" }}>You Wake in the Lobby</h2>
        <p className="italic text-sm mb-5" style={{ color: "var(--tah-cream-dim)" }}>
          You do not remember arriving. The doors are locked. Something moves in the halls above.
        </p>
        <div className="space-y-2 mb-6">
          {CONTROLS_HELP.map(([action, keys]) => (
            <div key={action} className="flex justify-between items-center border-b pb-1" style={{ borderColor: "var(--tah-border)" }}>
              <span className="tah-serif text-sm tracking-wide">{action}</span>
              <span className="tah-mono text-lg" style={{ color: "var(--tah-gold)" }}>{keys}</span>
            </div>
          ))}
        </div>
        <ul className="text-sm space-y-1 mb-6" style={{ color: "var(--tah-cream-dim)" }}>
          <li>· Clear each room to advance deeper into the hotel.</li>
          <li>· After fights, choose an item. Items combine into powerful builds.</li>
          <li>· Elites are dangerous but reward richly. The Proprietor waits at the end.</li>
          <li>· Dodge through attacks — you are briefly invulnerable.</li>
        </ul>
        <div className="flex gap-3 justify-end">
          {onBack && <button className="tah-btn small" data-testid="tutorial-back-btn" onClick={onBack}>Back</button>}
          {onBegin && <button className="tah-btn primary" data-testid="tutorial-begin-btn" onClick={onBegin}>{mode === "howto" ? "Understood" : "Enter the Hotel"}</button>}
        </div>
      </div>
    </div>
  );
}

// ---------------- Map / Node choice ----------------
const NODE_META = {
  combat: { icon: Skull, color: "#b23a3a", label: "Combat" },
  elite: { icon: Skull, color: "#c8a34a", label: "Elite" },
  event: { icon: Sparkles, color: "#7a6ab0", label: "Event" },
  treasure: { icon: Sparkles, color: "#c8a34a", label: "Treasure" },
  shop: { icon: Coins, color: "#c8a34a", label: "Reception" },
  rest: { icon: Heart, color: "#6ec8a8", label: "Rest" },
  boss: { icon: DoorOpen, color: "#e0503a", label: "Final Boss" },
};

export function MapScreen({ stage, stageIndex, totalStages, area, hp, maxHp, currency, items, onChoose, onPause, dev, onDevSkipBoss }) {
  const options = stage.options;
  return (
    <div className="absolute inset-0 flex flex-col tah-vignette" style={{ background: "linear-gradient(180deg,#0a0a12,#06060a)" }} data-testid="map-screen">
      <HudBar hp={hp} maxHp={maxHp} currency={currency} items={items} onPause={onPause} />
      <div className="flex-1 flex flex-col items-center justify-center px-4 tah-fade-in">
        <div className="tah-subtitle text-xs mb-2">Floor {stageIndex + 1} of {totalStages}</div>
        <h2 className="tah-serif text-2xl md:text-3xl mb-1" style={{ color: "var(--tah-cream)" }}>Choose Your Path</h2>
        <p className="italic text-sm mb-8" style={{ color: "var(--tah-cream-dim)" }}>The hotel rearranges itself when you are not looking.</p>
        <div className="flex flex-wrap gap-5 justify-center max-w-3xl">
          {options.map((opt, i) => {
            const meta = NODE_META[opt.type];
            const Icon = meta.icon;
            return (
              <div key={i} className="tah-panel tah-node p-6 w-64" data-testid={`map-option-${opt.type}`} onClick={() => onChoose(opt)}>
                <div className="flex items-center gap-3 mb-3">
                  <Icon size={26} style={{ color: meta.color }} />
                  <span className="tah-serif text-lg" style={{ color: meta.color }}>{opt.label}</span>
                </div>
                <div className="tah-subtitle text-[10px] mb-2">{opt.type === "boss" ? "The Forbidden Floor" : NODE_META[opt.type].label}</div>
                <p className="text-sm" style={{ color: "var(--tah-cream-dim)" }}>{opt.desc}</p>
              </div>
            );
          })}
        </div>
        {dev && (
          <button className="tah-btn small mt-8" data-testid="dev-skip-boss-btn" onClick={onDevSkipBoss}>⚡ DEV: Skip to Boss</button>
        )}
      </div>
    </div>
  );
}

// ---------------- HUD bar (top of meta screens) ----------------
export function HudBar({ hp, maxHp, currency, items, onPause }) {
  return (
    <div className="flex items-center justify-between px-5 py-3 border-b" style={{ borderColor: "var(--tah-border)", background: "rgba(8,8,13,0.7)" }}>
      <div className="flex items-center gap-5">
        <div className="flex items-center gap-2" data-testid="hud-hp">
          <Heart size={16} style={{ color: "var(--tah-hp)" }} />
          <div className="w-40 h-3 border" style={{ borderColor: "var(--tah-border)", background: "#2a1414" }}>
            <div className="h-full" style={{ width: `${Math.max(0, (hp / maxHp) * 100)}%`, background: "var(--tah-hp)" }} />
          </div>
          <span className="tah-mono text-lg">{Math.ceil(hp)}/{maxHp}</span>
        </div>
        <div className="flex items-center gap-1" data-testid="hud-coins">
          <Coins size={16} style={{ color: "var(--tah-gold)" }} />
          <span className="tah-mono text-lg" style={{ color: "var(--tah-gold)" }}>{currency}</span>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <div className="hidden md:flex items-center gap-1 max-w-md flex-wrap justify-end" data-testid="hud-items">
          {items.map((id, i) => {
            const it = ITEM_MAP[id];
            if (!it) return null;
            return <span key={i} title={`${it.name}: ${it.desc}`} className="tah-mono text-sm px-2 py-0.5 border"
              style={{ borderColor: RARITY_COLOR[it.rarity], color: RARITY_COLOR[it.rarity] }}>{it.name}</span>;
          })}
        </div>
        <button className="tah-btn small" data-testid="hud-pause-btn" onClick={onPause}>Menu</button>
      </div>
    </div>
  );
}

// ---------------- Reward / item choice ----------------
export function RewardScreen({ offers, title, subtitle, picksRemaining, onPick, onSkip, canSkip }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center tah-vignette" style={{ background: "linear-gradient(180deg,#0a0a12,#06060a)" }} data-testid="reward-screen">
      <div className="tah-fade-in w-full max-w-4xl px-4">
        <div className="text-center mb-6">
          <h2 className="tah-serif text-3xl mb-1" style={{ color: "var(--tah-gold)" }}>{title || "The Room Falls Silent"}</h2>
          <p className="italic text-sm" style={{ color: "var(--tah-cream-dim)" }}>{subtitle || "Something remains among the dust. Choose one."}</p>
          {picksRemaining > 1 && <p className="tah-mono text-lg mt-1" style={{ color: "var(--tah-blue)" }}>Picks remaining: {picksRemaining}</p>}
        </div>
        <div className="flex flex-wrap gap-5 justify-center">
          {offers.map((it, i) => (
            <div key={i} className="tah-panel tah-item-card p-5 w-64 flex flex-col" data-testid={`reward-item-${it.id}`} onClick={() => onPick(it)}>
              <div className="tah-subtitle text-[10px] mb-1" style={{ color: RARITY_COLOR[it.rarity] }}>{it.rarity} · {it.cat}</div>
              <h3 className="tah-serif text-lg mb-2" style={{ color: RARITY_COLOR[it.rarity] }}>{it.name}</h3>
              <p className="text-sm flex-1" style={{ color: "var(--tah-cream-dim)" }}>{it.desc}</p>
            </div>
          ))}
        </div>
        {canSkip && (
          <div className="text-center mt-6">
            <button className="tah-btn small" data-testid="reward-skip-btn" onClick={onSkip}>Take nothing (+15 coins)</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------- Shop ----------------
export function ShopScreen({ currency, offers, onBuy, onLeave }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center tah-vignette" style={{ background: "linear-gradient(180deg,#0d0a12,#06060a)" }} data-testid="shop-screen">
      <div className="tah-fade-in w-full max-w-4xl px-4">
        <div className="text-center mb-2">
          <h2 className="tah-serif text-3xl" style={{ color: "var(--tah-gold)" }}>The Reception Desk</h2>
          <p className="italic text-sm" style={{ color: "var(--tah-cream-dim)" }}>No one is behind the counter. The prices are already written.</p>
        </div>
        <div className="text-center mb-6 flex items-center justify-center gap-2">
          <Coins size={18} style={{ color: "var(--tah-gold)" }} />
          <span className="tah-mono text-2xl" style={{ color: "var(--tah-gold)" }} data-testid="shop-coins">{currency}</span>
        </div>
        <div className="flex flex-wrap gap-5 justify-center">
          {offers.map((o, i) => {
            const afford = currency >= o.price && !o.sold;
            return (
              <div key={i} className="tah-panel p-5 w-60 flex flex-col" data-testid={`shop-offer-${o.key}`}>
                <div className="tah-subtitle text-[10px] mb-1" style={{ color: o.item ? RARITY_COLOR[o.item.rarity] : "var(--tah-blue)" }}>{o.tag}</div>
                <h3 className="tah-serif text-lg mb-2" style={{ color: o.item ? RARITY_COLOR[o.item.rarity] : "var(--tah-cream)" }}>{o.name}</h3>
                <p className="text-sm flex-1 mb-3" style={{ color: "var(--tah-cream-dim)" }}>{o.desc}</p>
                <button className="tah-btn small w-full" disabled={!afford} data-testid={`shop-buy-${o.key}`} onClick={() => onBuy(o)}>
                  {o.sold ? "Sold" : `Buy — ◈ ${o.price}`}
                </button>
              </div>
            );
          })}
        </div>
        <div className="text-center mt-7">
          <button className="tah-btn primary" data-testid="shop-leave-btn" onClick={onLeave}>Leave the Desk</button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Event ----------------
export function EventScreen({ event, result, onChoose, onContinue }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center tah-vignette" style={{ background: "linear-gradient(180deg,#0a0812,#050507)" }} data-testid="event-screen">
      <div className="tah-panel p-8 max-w-xl w-full mx-4 tah-fade-in">
        <h2 className="tah-serif text-2xl mb-3" style={{ color: "var(--tah-gold)" }}>{event.title}</h2>
        <p className="italic mb-6" style={{ color: "var(--tah-cream)" }}>{event.body}</p>
        {result ? (
          <>
            <p className="mb-6" style={{ color: "var(--tah-cream-dim)" }} data-testid="event-result">{result}</p>
            <div className="text-right">
              <button className="tah-btn primary" data-testid="event-continue-btn" onClick={onContinue}>Continue</button>
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-3">
            {event.choices.map((c, i) => (
              <button key={i} className="tah-btn text-left" style={{ letterSpacing: "0.04em", textTransform: "none" }}
                data-testid={`event-choice-${i}`} onClick={() => onChoose(i)}>{c.label}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------- Rest ----------------
export function RestScreen({ hp, maxHp, done, msg, onRest, onSearch, onLeave }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center tah-vignette" style={{ background: "linear-gradient(180deg,#0a0a12,#050507)" }} data-testid="rest-screen">
      <div className="tah-panel p-8 max-w-lg w-full mx-4 tah-fade-in">
        <h2 className="tah-serif text-2xl mb-2" style={{ color: "var(--tah-gold)" }}>A Quiet Room</h2>
        <p className="italic mb-6" style={{ color: "var(--tah-cream-dim)" }}>The dust here is undisturbed. For a moment, nothing is watching.</p>
        {done ? (
          <>
            <p className="mb-6" style={{ color: "var(--tah-cream)" }} data-testid="rest-result">{msg}</p>
            <div className="text-right"><button className="tah-btn primary" data-testid="rest-leave-btn" onClick={onLeave}>Move On</button></div>
          </>
        ) : (
          <div className="flex flex-col gap-3">
            <button className="tah-btn" data-testid="rest-heal-btn" onClick={onRest}>Rest — restore 40% health</button>
            <button className="tah-btn" data-testid="rest-search-btn" onClick={onSearch}>Search the room — gamble for coins</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------- Pause ----------------
export function PauseMenu({ onResume, onSettings, onQuit, onMenu }) {
  return (
    <div className="tah-overlay" data-testid="pause-menu">
      <div className="tah-panel p-8 w-80 tah-fade-in flex flex-col gap-3 items-stretch">
        <h2 className="tah-serif text-2xl text-center mb-3" style={{ color: "var(--tah-gold)" }}>Paused</h2>
        <button className="tah-btn primary" data-testid="pause-resume-btn" onClick={onResume}>Resume</button>
        <button className="tah-btn" data-testid="pause-settings-btn" onClick={onSettings}>Settings</button>
        <button className="tah-btn" data-testid="pause-menu-btn" onClick={onMenu}>Main Menu</button>
        <button className="tah-btn" data-testid="pause-quit-btn" onClick={onQuit}>Abandon Run</button>
      </div>
    </div>
  );
}

// ---------------- Results (death) ----------------
export function ResultsScreen({ stats, won, onRetry, onMenu }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center tah-vignette" style={{ background: "linear-gradient(180deg,#0a0508,#050507)" }} data-testid="results-screen">
      <div className="tah-panel p-8 max-w-md w-full mx-4 tah-fade-in text-center">
        <Skull size={40} className="mx-auto mb-3" style={{ color: "var(--tah-hp)" }} />
        <h2 className="tah-serif text-3xl mb-1" style={{ color: "var(--tah-hp)" }}>The Hotel Keeps You</h2>
        <p className="italic text-sm mb-6" style={{ color: "var(--tah-cream-dim)" }}>Another guest who never checked out.</p>
        <div className="grid grid-cols-2 gap-3 text-left mb-6">
          <StatRow label="Rooms Explored" value={stats.roomsVisited} />
          <StatRow label="Guests Silenced" value={stats.enemiesDefeated} />
          <StatRow label="Time" value={fmtTime(stats.durationSeconds)} />
          <StatRow label="Items Found" value={stats.itemsAcquired.length} />
        </div>
        {stats.newlyUnlocked && stats.newlyUnlocked.length > 0 && (
          <div className="mb-5 text-sm" style={{ color: "var(--tah-gold)" }} data-testid="results-unlocks">
            Unlocked: {stats.newlyUnlocked.map((u) => unlockName(u)).join(", ")}
          </div>
        )}
        <div className="flex gap-3 justify-center">
          <button className="tah-btn primary flex items-center gap-2" data-testid="results-retry-btn" onClick={onRetry}><RotateCcw size={15} /> Retry</button>
          <button className="tah-btn flex items-center gap-2" data-testid="results-menu-btn" onClick={onMenu}><Home size={15} /> Main Menu</button>
        </div>
      </div>
    </div>
  );
}

function StatRow({ label, value }) {
  return (
    <div className="flex justify-between border-b pb-1" style={{ borderColor: "var(--tah-border)" }}>
      <span className="text-sm" style={{ color: "var(--tah-cream-dim)" }}>{label}</span>
      <span className="tah-mono text-lg" style={{ color: "var(--tah-cream)" }}>{value}</span>
    </div>
  );
}

// ---------------- Ending sequence ----------------
export function EndingScreen({ stats, phase, onMenu, onNewRun }) {
  // phase: 0 = quiet/collapse text, 1 = exterior image + walking, 2 = "YOU ESCAPED" + results
  return (
    <div className="tah-ending" data-testid="ending-screen">
      <div className={`tah-ending-img ${phase >= 1 ? "show" : ""}`} style={{ backgroundImage: "url(/images/ending_bg.jpeg)" }} />
      <div className="tah-ending-vig" />
      {phase === 0 && (
        <div className="relative text-center tah-fade-in px-6" style={{ zIndex: 3 }}>
          <p className="tah-serif text-xl md:text-2xl leading-relaxed" style={{ color: "var(--tah-cream)" }}>
            The Proprietor is gone.<br />The hotel exhales, and begins to come apart —<br />
            <span style={{ color: "var(--tah-cream-dim)" }}>quietly, the way old things do.</span>
          </p>
        </div>
      )}
      {phase === 1 && (
        <div className="relative text-center tah-fade-in px-6" style={{ zIndex: 3 }}>
          <p className="tah-serif text-lg italic" style={{ color: "var(--tah-cream)" }}>The doors open. You walk out into the cold, pale morning.</p>
        </div>
      )}
      {phase >= 2 && (
        <div className="relative text-center tah-fade-in px-6 flex flex-col items-center" style={{ zIndex: 3 }} data-testid="ending-escaped">
          <DoorOpen size={44} style={{ color: "var(--tah-gold)" }} className="mb-4" />
          <h1 className="tah-title text-5xl md:text-6xl mb-2" style={{ color: "var(--tah-cream)" }}>YOU ESCAPED</h1>
          <p className="italic text-sm mb-6" style={{ color: "var(--tah-cream-dim)" }}>The Abandoned Hotel falls silent behind you.</p>
          <div className="tah-panel p-5 max-w-sm w-full mb-6">
            <div className="grid grid-cols-2 gap-2 text-left">
              <StatRow label="Rooms Explored" value={stats.roomsVisited} />
              <StatRow label="Guests Silenced" value={stats.enemiesDefeated} />
              <StatRow label="Escape Time" value={fmtTime(stats.durationSeconds)} />
              <StatRow label="Items Found" value={stats.itemsAcquired.length} />
            </div>
            {stats.newlyUnlocked && stats.newlyUnlocked.length > 0 && (
              <div className="mt-3 text-sm text-center" style={{ color: "var(--tah-gold)" }} data-testid="ending-unlocks">
                Unlocked: {stats.newlyUnlocked.map((u) => unlockName(u)).join(", ")}
              </div>
            )}
          </div>
          <div className="flex gap-3">
            <button className="tah-btn primary" data-testid="ending-newrun-btn" onClick={onNewRun}>New Run</button>
            <button className="tah-btn" data-testid="ending-menu-btn" onClick={onMenu}>Main Menu</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- Settings ----------------
export function SettingsPanel({ settings, onChange, onClose, onFullscreen }) {
  const V = (v) => Math.round(v * 100);
  return (
    <div className="tah-overlay" data-testid="settings-panel">
      <div className="tah-panel p-7 w-full max-w-md mx-4 tah-fade-in tah-scroll" style={{ maxHeight: "90vh" }}>
        <div className="flex items-center justify-between mb-5">
          <h2 className="tah-serif text-2xl" style={{ color: "var(--tah-gold)" }}>Settings</h2>
          <button data-testid="settings-close-btn" onClick={onClose} style={{ color: "var(--tah-cream-dim)" }}><X size={22} /></button>
        </div>

        <div className="tah-subtitle text-[10px] mb-2">Audio</div>
        <div className="space-y-3 mb-6">
          <SettingRow label="Master Volume"><Slider testid="set-master" value={settings.masterVolume} onChange={(v) => onChange({ masterVolume: v })} /></SettingRow>
          <SettingRow label="Music Volume"><Slider testid="set-music" value={settings.musicVolume} onChange={(v) => onChange({ musicVolume: v })} /></SettingRow>
          <SettingRow label="SFX Volume"><Slider testid="set-sfx" value={settings.sfxVolume} onChange={(v) => onChange({ sfxVolume: v })} /></SettingRow>
          <SettingRow label="Mute Music"><Toggle testid="set-mute" on={settings.muteMusic} onChange={(v) => onChange({ muteMusic: v })} /></SettingRow>
        </div>

        <div className="tah-subtitle text-[10px] mb-2">Display</div>
        <div className="space-y-3 mb-6">
          <SettingRow label="Fullscreen"><Toggle testid="set-fullscreen" on={settings.fullscreen} onChange={(v) => { onChange({ fullscreen: v }); onFullscreen && onFullscreen(v); }} /></SettingRow>
          <SettingRow label="Pixel-Perfect Scaling"><Toggle testid="set-pixel" on={settings.pixelPerfect} onChange={(v) => onChange({ pixelPerfect: v })} /></SettingRow>
        </div>

        <div className="tah-subtitle text-[10px] mb-2">Gameplay & Accessibility</div>
        <div className="space-y-3 mb-6">
          <SettingRow label="Screen Shake"><Toggle testid="set-shake" on={settings.screenShake} onChange={(v) => onChange({ screenShake: v })} /></SettingRow>
          <SettingRow label="Damage Flash"><Toggle testid="set-flash" on={settings.damageFlash} onChange={(v) => onChange({ damageFlash: v })} /></SettingRow>
        </div>

        <div className="tah-subtitle text-[10px] mb-2">Controls</div>
        <div className="space-y-1 mb-2">
          {CONTROLS_HELP.map(([a, k]) => (
            <div key={a} className="flex justify-between text-sm">
              <span style={{ color: "var(--tah-cream-dim)" }}>{a}</span>
              <span className="tah-mono text-base" style={{ color: "var(--tah-gold)" }}>{k}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SettingRow({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm w-40" style={{ color: "var(--tah-cream)" }}>{label}</span>
      <div className="flex-1 flex justify-end">{children}</div>
    </div>
  );
}

function fmtTime(s) {
  s = Math.floor(s || 0);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

function unlockName(u) {
  const it = ITEM_MAP[u.id];
  if (it) return it.name;
  const st = STARTS[u.id];
  if (st) return st.name;
  return u.id;
}
