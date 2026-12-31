import { useEffect, useRef, useState } from 'react';

type Controls = { gas: boolean; reverse: boolean; left: boolean; right: boolean; drift: boolean; nitro: boolean };
type GameState = { speed: number; score: number; angle: number; drifting: boolean; best: number };

const emptyControls = (): Controls => ({ gas: false, reverse: false, left: false, right: false, drift: false, nitro: false });

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controls = useRef<Controls>(emptyControls());
  const running = useRef(false);
  const stateRef = useRef({ x: 0, y: -390, heading: Math.PI / 2, vx: 0, vy: 0, score: 0, marks: [] as {x:number;y:number;life:number}[], lastMark: 0, best: 0 });
  const [playing, setPlaying] = useState(false);
  const [hud, setHud] = useState<GameState>({ speed: 0, score: 0, angle: 0, drifting: false, best: 0 });
  const [muted, setMuted] = useState(true);
  const mutedRef = useRef(true);

  useEffect(() => {
    try { stateRef.current.best = Number(localStorage.getItem('drift-x-best') || 0); } catch {}
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let raf = 0;
    let last = performance.now();
    let hudTick = 0;
    let width = 0, height = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.6);
      width = window.innerWidth; height = window.innerHeight;
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      canvas.style.width = width + 'px'; canvas.style.height = height + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const keyMap: Record<string, keyof Controls> = {
      ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'reverse', KeyS: 'reverse',
      ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
      Space: 'drift', ShiftLeft: 'nitro', ShiftRight: 'nitro'
    };
    const down = (e: KeyboardEvent) => {
      if (keyMap[e.code]) { e.preventDefault(); controls.current[keyMap[e.code]] = true; }
      if (e.code === 'KeyR') reset();
      if (e.code === 'Escape' || e.code === 'KeyP') setPlaying(v => { running.current = !v; return !v; });
    };
    const up = (e: KeyboardEvent) => { if (keyMap[e.code]) { e.preventDefault(); controls.current[keyMap[e.code]] = false; } };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    const reset = () => { const s = stateRef.current; s.x = 0; s.y = -390; s.heading = Math.PI/2; s.vx = 0; s.vy = 0; s.score = 0; s.marks = []; };
    const ellipseDistance = (x:number,y:number) => Math.abs(Math.sqrt((x*x)/(620*620)+(y*y)/(390*390))-1);
    const drawCar = (x:number,y:number,heading:number) => {
      ctx.save(); ctx.translate(x,y); ctx.rotate(heading);
      ctx.fillStyle = '#090d12';
      for (const wx of [-13,13]) for (const wy of [-20,20]) { ctx.fillRect(wx-4,wy-5,8,11); }
      ctx.fillStyle = '#e9edf2'; ctx.beginPath(); ctx.moveTo(0,-29); ctx.lineTo(15,-18); ctx.lineTo(17,19); ctx.lineTo(10,27); ctx.lineTo(-10,27); ctx.lineTo(-17,19); ctx.lineTo(-15,-18); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#20d5df'; ctx.beginPath(); ctx.moveTo(-11,-13); ctx.lineTo(11,-13); ctx.lineTo(10,5); ctx.lineTo(-10,5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#111923'; ctx.fillRect(-10,9,20,10);
      ctx.fillStyle = '#f9fbff'; ctx.fillRect(-12,-25,6,3); ctx.fillRect(6,-25,6,3);
      ctx.fillStyle = '#ff4f7c'; ctx.fillRect(-12,23,5,3); ctx.fillRect(7,23,5,3);
      ctx.restore();
    };

    const frame = (now:number) => {
      const dt = Math.min((now-last)/1000, .035); last = now;
      const s = stateRef.current, c = controls.current;
      if (running.current) {
        const speed = Math.hypot(s.vx,s.vy);
        const forwardX = Math.cos(s.heading), forwardY = Math.sin(s.heading);
        const steer = (c.left ? 1 : 0) - (c.right ? 1 : 0);
        const grip = c.drift ? 1.35 : 5.8;
        const turnPower = Math.min(speed/125, 1.5) * (c.drift ? 1.7 : 1);
        s.heading += steer * turnPower * dt * (speed > 8 ? 1 : .25);
        if (c.gas) { s.vx += forwardX * 470 * dt; s.vy += forwardY * 470 * dt; }
        if (c.reverse) { s.vx -= forwardX * 300 * dt; s.vy -= forwardY * 300 * dt; }
        if (c.nitro && c.gas) { s.vx += forwardX * 250 * dt; s.vy += forwardY * 250 * dt; }
        const lateral = s.vx * -forwardY + s.vy * forwardX;
        const forward = s.vx * forwardX + s.vy * forwardY;
        const side = lateral * Math.max(0, 1 - grip * dt);
        const fwd = forward * Math.max(0, 1 - .5 * dt);
        s.vx = forwardX*fwd - forwardY*side;
        s.vy = forwardY*fwd + forwardX*side;
        if (!c.gas && !c.reverse) { s.vx *= Math.pow(.985,dt*60); s.vy *= Math.pow(.985,dt*60); }
        const dist = ellipseDistance(s.x,s.y);
        const offroad = dist > .23;
        if (offroad) { s.vx *= Math.pow(.91,dt*60); s.vy *= Math.pow(.91,dt*60); }
        s.x += s.vx*dt; s.y += s.vy*dt;
        const angle = Math.atan2(lateral, Math.max(1,Math.abs(forward))) * 180/Math.PI;
        const drifting = c.drift && speed > 85 && Math.abs(angle) > 8 && !offroad;
        if (drifting) {
          s.score += Math.abs(angle) * speed * dt * .055;
          s.lastMark += dt;
          if (s.lastMark > .035) { s.marks.push({x:s.x,y:s.y,life:1}); s.lastMark=0; }
          if (s.score > s.best) { s.best = Math.floor(s.score); try { localStorage.setItem('drift-x-best',String(s.best)); } catch {} }
        }
        s.marks.forEach(m => m.life -= dt*.008);
        s.marks = s.marks.filter(m => m.life > 0).slice(-600);
        hudTick += dt;
        if (hudTick > .08) { setHud({speed:Math.round(Math.hypot(s.vx,s.vy)*.34),score:Math.floor(s.score),angle:Math.round(angle),drifting,best:s.best}); hudTick=0; }
      }

      ctx.clearRect(0,0,width,height);
      ctx.fillStyle = '#142019'; ctx.fillRect(0,0,width,height);
      ctx.save(); ctx.translate(width/2-s.x,height/2-s.y);
      // grass texture
      ctx.fillStyle = '#1a2a20';
      for(let i=-1800;i<1800;i+=100) for(let j=-1400;j<1400;j+=100) { ctx.fillRect(i+((j*7)%29),j,2,2); }
      // track and shoulders
      ctx.beginPath(); ctx.ellipse(0,0,620,390,0,0,Math.PI*2); ctx.strokeStyle='#5c625b'; ctx.lineWidth=205; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0,0,620,390,0,0,Math.PI*2); ctx.strokeStyle='#252a2c'; ctx.lineWidth=174; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0,0,620,390,0,0,Math.PI*2); ctx.strokeStyle='rgba(235,240,229,.5)'; ctx.lineWidth=2; ctx.setLineDash([22,22]); ctx.stroke(); ctx.setLineDash([]);
      // curb segments
      ctx.beginPath(); ctx.ellipse(0,0,620,390,0,0,Math.PI*2); ctx.strokeStyle='#e6e3d8'; ctx.lineWidth=7; ctx.setLineDash([18,18]); ctx.stroke(); ctx.setLineDash([]);
      // skid marks
      for(const m of s.marks) { ctx.globalAlpha=Math.min(.48,m.life); ctx.fillStyle='#080b0c'; ctx.beginPath(); ctx.arc(m.x,m.y,4,0,Math.PI*2); ctx.fill(); }
      ctx.globalAlpha=1;
      // simple trackside lights and trees
      for(let a=0;a<Math.PI*2;a+=Math.PI/12) { const x=Math.cos(a)*760, y=Math.sin(a)*500; ctx.fillStyle='#263a2a'; ctx.beginPath(); ctx.arc(x,y,24,0,Math.PI*2); ctx.fill(); ctx.fillStyle='#a7f4df'; ctx.globalAlpha=.6; ctx.beginPath(); ctx.arc(x-5,y-7,3,0,Math.PI*2); ctx.fill(); ctx.globalAlpha=1; }
      drawCar(s.x,s.y,s.heading);
      ctx.restore();
      // speed glow and minimal vignette
      const grd=ctx.createRadialGradient(width/2,height/2,Math.min(width,height)*.25,width/2,height/2,Math.max(width,height)*.75);
      grd.addColorStop(0,'rgba(0,0,0,0)'); grd.addColorStop(1,'rgba(0,0,0,.45)'); ctx.fillStyle=grd; ctx.fillRect(0,0,width,height);
      raf=requestAnimationFrame(frame);
    };
    raf=requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize',resize); window.removeEventListener('keydown',down); window.removeEventListener('keyup',up); };
  }, []);

  useEffect(() => { running.current = playing; }, [playing]);
  const setControl = (key:keyof Controls,value:boolean) => { controls.current[key]=value; };
  const start = () => { setPlaying(true); running.current=true; };
  return <main className="game">
    <canvas ref={canvasRef} aria-label="Top-down drift racing game" />
    <header className="hud-top"><div className="logo"><b>D</b> DRIFT<span> / X</span></div><div className="track-name"><i/> PRACTICE CIRCUIT</div><div className="top-buttons"><button onClick={()=>setPlaying(v=>!v)}>{playing?'PAUSE':'PLAY'}</button><button onClick={()=>{window.location.reload()}}>RESET ↻</button></div></header>
    <section className="score-hud"><small>DRIFT SCORE</small><strong>{hud.score.toString().padStart(6,'0')}</strong><div className="score-meta"><span>{hud.drifting?'DRIFTING':'READY'}</span><b>BEST {hud.best.toString().padStart(6,'0')}</b></div></section>
    <section className="speed-hud"><strong>{hud.speed}</strong><span>KM/H</span><div className="angle">ANGLE <b>{hud.angle}°</b></div></section>
    {!playing && <div className="start-screen"><div className="start-card"><span className="overline">DRIFT-X / ARCADE</span><h1>JUST<br/><em>DRIFT.</em></h1><p>یه دور بزن، گاز بده و با ترمز دستی دریفت بکش.</p><button className="start-btn" onClick={start}>شروع بازی <b>↗</b></button><small>WASD / ARROWS · SPACE = DRIFT</small></div></div>}
    {playing && <div className="touch-ui">
      <div className="steer"><button onPointerDown={()=>setControl('left',true)} onPointerUp={()=>setControl('left',false)} onPointerCancel={()=>setControl('left',false)} onPointerLeave={()=>setControl('left',false)}>◀</button><button onPointerDown={()=>setControl('right',true)} onPointerUp={()=>setControl('right',false)} onPointerCancel={()=>setControl('right',false)} onPointerLeave={()=>setControl('right',false)}>▶</button></div>
      <div className="pedals"><button className="drift-btn" onPointerDown={()=>setControl('drift',true)} onPointerUp={()=>setControl('drift',false)} onPointerCancel={()=>setControl('drift',false)} onPointerLeave={()=>setControl('drift',false)}>DRIFT</button><button className="gas-btn" onPointerDown={()=>setControl('gas',true)} onPointerUp={()=>setControl('gas',false)} onPointerCancel={()=>setControl('gas',false)} onPointerLeave={()=>setControl('gas',false)}>GAS</button></div>
    </div>}
    <footer><span>W / ↑ GAS</span><span>A D / ← → STEER</span><span>SPACE HANDBRAKE</span><span>R RESET</span></footer>
  </main>;
}
