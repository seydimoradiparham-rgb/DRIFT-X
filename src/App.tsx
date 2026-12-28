import { useEffect, useRef, useState } from 'react';
import type { DriftGame as DriftGameInstance } from './game/DriftGame';

function formatLapTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--.---';
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  const whole = Math.floor(seconds % 60).toString().padStart(2, '0');
  const millis = Math.floor((seconds % 1) * 1000).toString().padStart(3, '0');
  return `${minutes}:${whole}.${millis}`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<DriftGameInstance | null>(null);
  const [speed, setSpeed] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(1);
  const [started, setStarted] = useState(false);
  const startedRef = useRef(false);
  const [sessionEntered, setSessionEntered] = useState(false);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  const [offroad, setOffroad] = useState(false);
  const [boost, setBoost] = useState(100);
  const [driftAngle, setDriftAngle] = useState(0);
  const [drifting, setDrifting] = useState(false);
  const [lap, setLap] = useState(0);
  const [lapTime, setLapTime] = useState(0);
  const [lastLapTime, setLastLapTime] = useState(0);
  const [raceTime, setRaceTime] = useState(0);
  const [gameError, setGameError] = useState("");
  const [quality, setQuality] = useState<"performance" | "quality">(() => {
    try { return window.localStorage.getItem("drift-x-quality") === "quality" ? "quality" : "performance"; }
    catch { return "performance"; }
  });
  const qualityRef = useRef(quality);
  const [bestLap, setBestLap] = useState(() => {
    try { const value = Number(window.localStorage.getItem("drift-x-best-lap") || 0); return Number.isFinite(value) && value > 0 ? value : 0; }
    catch { return 0; }
  });
  const [bestScore, setBestScore] = useState(() => {
    try { const value = Number(window.localStorage.getItem("drift-x-best") || 0); return Number.isFinite(value) && value >= 0 ? value : 0; }
    catch { return 0; }
  });
  const hold = (key: string, down: boolean) => gameRef.current?.setControl(key, down);
  const formatClock = (seconds: number) => {
    const safe = Math.max(0, Math.floor(seconds));
    return `${Math.floor(safe / 60).toString().padStart(2, "0")}:${(safe % 60).toString().padStart(2, "0")}`;
  };

  useEffect(() => {
    const roundedScore = Math.floor(score);
    if (roundedScore <= Math.floor(bestScore)) return;
    setBestScore(roundedScore);
    try { window.localStorage.setItem('drift-x-best', String(roundedScore)); }
    catch { /* Best score remains available for this session. */ }
  }, [score, bestScore]);

  useEffect(() => {
    qualityRef.current = quality;
    gameRef.current?.setQuality(quality);
    try { window.localStorage.setItem("drift-x-quality", quality); } catch { /* Quality preference remains for this session. */ }
  }, [quality]);

  useEffect(() => {
    if (bestLap <= 0) return;
    try { window.localStorage.setItem('drift-x-best-lap', String(bestLap)); }
    catch { /* Best lap remains available for this session. */ }
  }, [bestLap]);

  useEffect(() => {
    const handleSessionKeys = (event: KeyboardEvent) => {
      if (!sessionEntered || event.repeat || (event.code !== "Escape" && event.code !== "KeyP")) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      event.preventDefault();
      const next = !started;
      startedRef.current = next;
      setStarted(next);
      gameRef.current?.setPaused(!next);
    };
    window.addEventListener("keydown", handleSessionKeys);
    return () => window.removeEventListener("keydown", handleSessionKeys);
  }, [sessionEntered, started]);

  useEffect(() => {
    const pauseOnBlur = () => {
      if (!started) return;
      startedRef.current = false;
      setStarted(false);
      gameRef.current?.setPaused(true);
    };
    window.addEventListener("blur", pauseOnBlur);
    return () => window.removeEventListener("blur", pauseOnBlur);
  }, [started]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden && started) {
        startedRef.current = false;
        setStarted(false);
        gameRef.current?.setPaused(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [started]);

  useEffect(() => {
    if (!mountRef.current) return;
    let disposed = false;
    let game: DriftGameInstance | null = null;

    const showError = (error: unknown) => {
      if (!disposed) setGameError(error instanceof Error ? error.message : "WebGL could not be initialized.");
    };

    void import('./game/DriftGame').then(({ DriftGame }) => {
      if (disposed || !mountRef.current) return;
      try {
        const instance = new DriftGame(mountRef.current, (state) => {
          setSpeed(state.speed);
          setScore(state.score);
          setCombo(state.combo);
          setOffroad(state.offroad);
          setBoost(state.boost);
          setDriftAngle(state.driftAngle);
          setDrifting(state.drifting);
          setLap(state.lap);
          setLapTime(state.lapTime);
          setLastLapTime(state.lastLapTime);
          setRaceTime(state.raceTime);
          setBestLap((current) => state.bestLap > 0 && (current <= 0 || state.bestLap < current) ? state.bestLap : current);
        });
        if (disposed) {
          instance.destroy();
          return;
        }
        game = instance;
        gameRef.current = instance;
        instance.setPaused(!startedRef.current);
        instance.setQuality(qualityRef.current);
        instance.setMuted(mutedRef.current);
        setGameError("");
      } catch (error) {
        showError(error);
      }
    }).catch(showError);

    return () => {
      disposed = true;
      if (gameRef.current === game) gameRef.current = null;
      game?.destroy();
    };
  }, []);

  return (
    <main className={`game-shell${started ? " is-playing" : ""}`}>
      <div className="scene" ref={mountRef} />
      <div className="vignette" />
      {gameError && <div className="game-error" role="alert"><b>3D SESSION UNAVAILABLE</b><span>This browser could not start the WebGL renderer. Try updating the browser and enabling hardware acceleration.</span><small>{gameError}</small></div>}
      <header className="topbar">
        <a className="brand" href="#" aria-label="DRIFT X home">
          <span className="brand-mark">D</span>
          <span>DRIFT<span className="brand-accent">X</span></span>
        </a>
        <div className="top-center"><span className="live-dot" /> NIGHT SESSION <i> / </i> TOKYO DOCKS</div>
        <div className="top-actions"><button className="pause-button quality-button" onClick={() => setQuality((current) => current === "performance" ? "quality" : "performance")} aria-label="Toggle graphics quality" aria-pressed={quality === "quality"} title="Switch graphics quality">{quality === "performance" ? "PERF" : "QUALITY"} <span>◈</span></button><button className="pause-button" onClick={() => gameRef.current?.reset()}>RESET <span>↻</span></button><button className="pause-button" onClick={() => { const next = !started; startedRef.current = next; setStarted(next); gameRef.current?.setPaused(!next); }}>{started ? 'PAUSE' : 'RESUME'} <span>Ⅱ</span></button><button className="pause-button sound-button" aria-label={muted ? 'Unmute engine' : 'Mute engine'} onClick={() => { const next = !muted; mutedRef.current = next; setMuted(next); gameRef.current?.setMuted(next); }}>{muted ? 'SOUND OFF' : 'SOUND ON'}</button></div>
      </header>

      <section className="hero-copy">
        <div className="eyebrow"><span /> UNDER THE CITY LIGHTS</div>
        <h1>OWN THE<br /><em>SLIDE.</em></h1>
        <p>Find the angle. Hold the line.<br />Make every corner count.</p>
        <div className="hero-rule"><span>01</span><div /><span>TIME ATTACK</span></div>
      </section>

      <section className="score-panel">
        <div className="panel-label">DRIFT SCORE <span>✳</span></div>
        {drifting && <div className="drift-status" role="status"><i /> DRIFT ACTIVE</div>}
        <div className="score-value">{Math.floor(score).toString().padStart(6, '0')}</div>
        <div className="combo-row"><span className="combo-pill">{combo.toFixed(1)}x</span><span>ANGLE MULTIPLIER</span></div>
        <div className="angle-readout"><span>{drifting ? 'DRIFT ANGLE' : 'ANGLE'}</span><b>{Math.round(driftAngle)}°</b></div>
        <div className="score-line"><span style={{ width: `${Math.min(100, (score % 5000) / 50)}%` }} /></div>
        <div className="best-score">PERSONAL BEST <b>{Math.floor(bestScore).toString().padStart(6, '0')}</b></div>
        <div className="lap-timing"><div><span>SESSION</span><b>{formatClock(raceTime)}</b></div><div><span>LAP</span><b>{lap.toString().padStart(2, '0')}</b></div><div><span>CURRENT</span><b>{formatLapTime(lapTime)}</b></div><div><span>LAST</span><b>{formatLapTime(lastLapTime)}</b></div><div><span>BEST LAP</span><b>{formatLapTime(bestLap)}</b></div></div>
      </section>

      <section className="speed-panel">
        <div className="speed-number">{Math.round(speed).toString().padStart(3, '0')}<small> KM/H</small></div>
        <div className="gear-readout">GEAR <b>{speed < 2 ? 'N' : Math.min(6, Math.max(1, Math.ceil(speed / 32)))}</b></div>
        <div className="boost-readout"><span>NITRO</span><div><i style={{ width: `${boost}%` }} /></div><b>{Math.round(boost)}%</b></div>
        <div className={`speed-caption${offroad ? " is-offroad" : ""}`}>{offroad ? "OFF TRACK — LOW GRIP" : drifting ? "SLIDE CONTROL / RWD" : "NISSAN-INSPIRED / RWD CLASS"}</div>
      </section>

      <div className="bottom-left">
        <div className="track-tag"><span className="track-icon">⌁</span><div><b>DOCKSIDE LOOP</b><small>SECTOR 01 — NIGHT</small></div></div>
      </div>
      <div className="bottom-right">
        <div className="key-hint"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>DRIVE</span></div>
        <div className="key-hint"><kbd>SPACE</kbd><span>HANDBRAKE</span></div>
        <div className="key-hint"><kbd>SHIFT</kbd><span>NITRO</span></div>
        <div className="key-hint"><kbd>R</kbd><span>RESET</span></div>
      </div>

      {!started && <div className="start-overlay">
        <button className="start-button" onClick={() => { setSessionEntered(true); startedRef.current = true; setStarted(true); gameRef.current?.setPaused(false); }}><span>{sessionEntered ? 'RESUME SESSION' : 'ENTER THE SESSION'}</span><b>↗</b></button>
        <small>WASD / ARROWS TO DRIVE · SPACE TO INITIATE · P / ESC TO PAUSE</small>
      </div>}
      {started && <div className="mobile-controls" aria-label="Touch driving controls">
        <div className="touch-steer">
          <button aria-label="Steer left" onPointerDown={() => hold('keya', true)} onPointerUp={() => hold('keya', false)} onPointerCancel={() => hold('keya', false)} onPointerLeave={() => hold('keya', false)}>‹</button>
          <button aria-label="Steer right" onPointerDown={() => hold('keyd', true)} onPointerUp={() => hold('keyd', false)} onPointerCancel={() => hold('keyd', false)} onPointerLeave={() => hold('keyd', false)}>›</button>
        </div>
        <div className="touch-pedals">
          <button className="touch-brake" onPointerDown={() => hold('space', true)} onPointerUp={() => hold('space', false)} onPointerCancel={() => hold('space', false)} onPointerLeave={() => hold('space', false)}>DRIFT</button>
          <button className="touch-gas" onPointerDown={() => hold('keyw', true)} onPointerUp={() => hold('keyw', false)} onPointerCancel={() => hold('keyw', false)} onPointerLeave={() => hold('keyw', false)}>GAS</button>
          <button className="touch-nitro" onPointerDown={() => hold('shiftleft', true)} onPointerUp={() => hold('shiftleft', false)} onPointerCancel={() => hold('shiftleft', false)} onPointerLeave={() => hold('shiftleft', false)}>NOS</button>
          <button className="touch-reverse" onPointerDown={() => hold('keys', true)} onPointerUp={() => hold('keys', false)} onPointerCancel={() => hold('keys', false)} onPointerLeave={() => hold('keys', false)}>REV</button>
        </div>
      </div>}
      <div className="corner-label">DRIFT-X <span>BUILD 0.4 // TIME ATTACK</span></div>
    </main>
  );
}