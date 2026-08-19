import React, { useEffect, useRef } from "react";
import { Arena } from "../../game/arena";

// Mounts the real-time combat engine. Reports outcomes via callbacks.
export default function ArenaCanvas({ config, audio, settingsRef, paused, onComplete, onDeath, onHpChange }) {
  const canvasRef = useRef(null);
  const arenaRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const arena = new Arena(canvas, config, {
      audio,
      getSettings: () => settingsRef.current,
      onComplete,
      onDeath,
      onHpChange,
    });
    arenaRef.current = arena;
    arena.start();
    return () => { arena.destroy(); arenaRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (arenaRef.current) arenaRef.current.setPaused(paused);
  }, [paused]);

  return (
    <div className="arena-wrap" data-testid="arena-canvas-wrap">
      <canvas ref={canvasRef} className="arena-canvas" data-testid="arena-canvas" />
    </div>
  );
}
