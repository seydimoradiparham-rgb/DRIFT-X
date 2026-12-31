import { useEffect, useRef, useState } from 'react';

type Controls = { gas: boolean; reverse: boolean; left: boolean; right: boolean; drift: boolean; nitro: boolean };
type GameState = { speed: number; score: number; angle: number; drifting: boolean; best: number };

const emptyControls = (): Controls => ({ gas: false, reverse: false, left: false, right: false, drift: false, nitro: false });

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controls = useRef<Controls>(emptyControls());
  const running = useRef(false);
  const stateRef = useRef({ x: 0, y: 0, heading: 0, vx: 0, vy: 0, score: 0, marks: [] as {x:number;y:number;life:number}[], lastMark: 0, best: 0 });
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
    const rainDrops = Array.from({length:110},()=>({
      x:Math.random()*Math.max(1,width), y:Math.random()*Math.max(1,height),
      length:8+Math.random()*13, speed:330+Math.random()*250, drift:(Math.random()-.5)*70
    }));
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
    const reset = () => { const s = stateRef.current; s.x = 0; s.y = 0; s.heading = 0; s.vx = 0; s.vy = 0; s.score = 0; s.marks = []; };
    const roadDistance = (x:number,y:number) => Math.min(Math.abs(x-Math.round(x/360)*360),Math.abs(y-Math.round(y/360)*360));
    const drawCar = (x:number,y:number,heading:number) => {
      ctx.save(); ctx.translate(x,y); ctx.rotate(heading);
      ctx.fillStyle = '#090d12';
      for (const wx of [-13,13]) for (const wy of [-20,20]) { ctx.fillRect(wx-4,wy-5,8,11); }
      // Glossy clear-coat body with a soft metallic base gradient.
      ctx.beginPath(); ctx.moveTo(0,-29); ctx.lineTo(15,-18); ctx.lineTo(17,19); ctx.lineTo(10,27); ctx.lineTo(-10,27); ctx.lineTo(-17,19); ctx.lineTo(-15,-18); ctx.closePath();
      const paint=ctx.createLinearGradient(-17,-8,17,10);
      paint.addColorStop(0,'#89969e'); paint.addColorStop(.22,'#f8fbff');
      paint.addColorStop(.48,'#aab8c2'); paint.addColorStop(.72,'#e8f4f8'); paint.addColorStop(1,'#687781');
      ctx.fillStyle=paint;ctx.fill();
      // Clear-coat reflections: broad translucent sheen and sharp specular streak.
      ctx.save();ctx.clip();
      const coat=ctx.createLinearGradient(-15,-22,13,20);
      coat.addColorStop(0,'rgba(255,255,255,.52)');
      coat.addColorStop(.28,'rgba(255,255,255,.12)');
      coat.addColorStop(.55,'rgba(255,255,255,0)');
      coat.addColorStop(.82,'rgba(80,220,235,.16)');
      coat.addColorStop(1,'rgba(255,255,255,.24)');
      ctx.fillStyle=coat;ctx.fillRect(-18,-30,36,60);
      ctx.strokeStyle='rgba(255,255,255,.72)';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(-10,-20);ctx.quadraticCurveTo(-3,-8,-8,8);ctx.stroke();
      ctx.strokeStyle='rgba(255,255,255,.28)';ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(11,-14);ctx.quadraticCurveTo(14,2,7,18);ctx.stroke();
      ctx.restore();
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
        // Weight transfer: acceleration loads the rear, braking unloads it,
        // and cornering shifts load toward the outside tires.
        const longitudinalTransfer = c.gas ? 0.16 : c.reverse ? -0.13 : c.drift ? -0.08 : 0;
        const lateralTransfer = steer * Math.min(speed / 180, 1) * 0.09;
        const rearLoad = Math.max(0.72, Math.min(1.22, 1 + longitudinalTransfer));
        const outsideLoad = 1 + Math.abs(lateralTransfer) * 0.35;
        // Oversteer: handbrake + throttle loosen rear grip and add an arcade yaw response.
        const baseGrip = c.drift ? (c.gas ? 0.82 : 1.05) : 5.8;
        const grip = baseGrip * rearLoad * outsideLoad;
        const turnPower = Math.min(speed/125, 1.5) * (c.drift ? 1.7 : 1);
        // Countersteer: steering against the direction of lateral slip catches the slide.
        const lateralSlip = s.vx * -forwardY + s.vy * forwardX;
        const forwardMotion = s.vx * forwardX + s.vy * forwardY;
        const slipAngle = Math.atan2(lateralSlip, Math.max(1, Math.abs(forwardMotion)));
        const countersteering = c.drift && speed > 55 && steer !== 0 && steer * lateralSlip < 0;
        s.heading += steer * turnPower * dt * (speed > 8 ? 1 : .25);
        if (countersteering) {
          const catchStrength = Math.min(Math.abs(slipAngle), 0.72) * 2.15;
          s.heading -= Math.sign(lateralSlip) * catchStrength * dt;
        }
        if (c.drift && c.gas && speed > 65) {
          const rearSlide = Math.min(Math.abs(lateralSlip) / Math.max(speed, 1), 0.9);
          s.heading += Math.sign(lateralSlip || steer || 1) * rearSlide * 0.95 * dt;
        }
        if (c.gas) { s.vx += forwardX * 470 * dt; s.vy += forwardY * 470 * dt; }
        if (c.reverse) { s.vx -= forwardX * 300 * dt; s.vy -= forwardY * 300 * dt; }
        if (c.nitro && c.gas) { s.vx += forwardX * 250 * dt; s.vy += forwardY * 250 * dt; }
        const lateral = s.vx * -forwardY + s.vy * forwardX;
        const forward = s.vx * forwardX + s.vy * forwardY;
        const sideGrip = grip * (1 + Math.abs(lateralTransfer) * 0.55);
        const side = lateral * Math.max(0, 1 - sideGrip * dt);
        const fwd = forward * Math.max(0, 1 - .5 * dt);
        s.vx = forwardX*fwd - forwardY*side;
        s.vy = forwardY*fwd + forwardX*side;
        if (!c.gas && !c.reverse) { s.vx *= Math.pow(.985,dt*60); s.vy *= Math.pow(.985,dt*60); }
        const dist = roadDistance(s.x,s.y);
        const offroad = dist > 61;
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
      // Urban grid: dark city blocks, wide asphalt streets and concrete sidewalks.
      ctx.fillStyle = '#202a29'; ctx.fillRect(s.x-width,s.y-height,width*2,height*2);
      const minGX=Math.floor((s.x-width/2)/360)-1, maxGX=Math.ceil((s.x+width/2)/360)+1;
      const minGY=Math.floor((s.y-height/2)/360)-1, maxGY=Math.ceil((s.y+height/2)/360)+1;
      const buildingColors=['#46504e','#535b59','#3d4948','#5a605b','#414b50'];
      for(let gx=minGX;gx<=maxGX;gx++) for(let gy=minGY;gy<=maxGY;gy++){
        const bx=gx*360+82, by=gy*360+82, bw=196, bh=196;
        ctx.fillStyle='#121a1b';ctx.fillRect(bx+9,by+12,bw,bh);
        ctx.fillStyle='#89908a';ctx.fillRect(bx-5,by-5,bw+10,bh+10);
        ctx.fillStyle=buildingColors[Math.abs(gx*7+gy*11)%buildingColors.length];ctx.fillRect(bx,by,bw,bh);
        ctx.fillStyle='rgba(255,255,255,.08)';ctx.fillRect(bx+12,by+12,bw-24,8);
        ctx.fillStyle='#293536';ctx.fillRect(bx+22,by+25,bw-44,bh-50);
        ctx.fillStyle='#7e8d86';
        for(let wx=bx+30;wx<bx+bw-20;wx+=32){ctx.fillRect(wx,by+32,13,5);ctx.fillRect(wx,by+bh-39,13,5);}
        for(let wy=by+48;wy<by+bh-40;wy+=32){ctx.fillRect(bx+29,wy,5,13);ctx.fillRect(bx+bw-34,wy,5,13);}
        ctx.fillStyle='#202a2a';ctx.fillRect(bx+72,by+65,52,52);
        ctx.fillStyle='#9ca69b';ctx.fillRect(bx+80,by+73,36,36);
        ctx.fillStyle='#36423e';ctx.fillRect(bx+86,by+79,24,24);
      }
      // Street asphalt strips and lane separators.
      ctx.fillStyle='#777b76';
      for(let gx=minGX;gx<=maxGX;gx++)ctx.fillRect(gx*360-75,minGY*360-360,150,(maxGY-minGY+2)*360);
      for(let gy=minGY;gy<=maxGY;gy++)ctx.fillRect(minGX*360-360,gy*360-75,(maxGX-minGX+2)*360,150);
      ctx.fillStyle='#292e31';
      for(let gx=minGX;gx<=maxGX;gx++)ctx.fillRect(gx*360-66,minGY*360-360,132,(maxGY-minGY+2)*360);
      for(let gy=minGY;gy<=maxGY;gy++)ctx.fillRect(minGX*360-360,gy*360-66,(maxGX-minGX+2)*360,132);
      // Fine asphalt grain: deterministic speckles clipped to the road network.
      // World-space sampling keeps the texture stable while the camera moves.
      for(let tx=Math.floor((s.x-width/2)/24)*24;tx<s.x+width/2+24;tx+=24){
        for(let ty=Math.floor((s.y-height/2)/24)*24;ty<s.y+height/2+24;ty+=24){
          const onVerticalRoad=Math.abs(tx-Math.round(tx/360)*360)<65;
          const onHorizontalRoad=Math.abs(ty-Math.round(ty/360)*360)<65;
          if(!onVerticalRoad&&!onHorizontalRoad)continue;
          const seed=Math.abs(Math.sin(tx*12.9898+ty*78.233)*43758.5453);
          const px=tx+((seed*17)%19), py=ty+((seed*31)%19);
          ctx.fillStyle=seed>.5?'rgba(210,215,207,.12)':'rgba(0,0,0,.18)';
          ctx.fillRect(px,py,seed>.8?2:1,1);
        }
      }
      // Wet-road reflections: soft cool highlights and broken puddle streaks.
      // Kept subtle so lane markings and the car remain easy to read.
      for(let gx=minGX;gx<=maxGX;gx++){
        const x=gx*360;
        const sheen=ctx.createLinearGradient(x-58,0,x+58,0);
        sheen.addColorStop(0,'rgba(120,190,205,0)');
        sheen.addColorStop(.42,'rgba(145,205,218,.055)');
        sheen.addColorStop(.53,'rgba(220,238,238,.10)');
        sheen.addColorStop(.62,'rgba(120,190,205,.035)');
        sheen.addColorStop(1,'rgba(120,190,205,0)');
        ctx.fillStyle=sheen;ctx.fillRect(x-58,minGY*360-360,116,(maxGY-minGY+2)*360);
        for(let gy=minGY;gy<=maxGY;gy++){
          const seed=Math.abs(Math.sin(gx*91.7+gy*37.2)*10000);
          const py=gy*360+((seed*13)%245)-122;
          ctx.fillStyle='rgba(190,225,230,.075)';
          ctx.beginPath();ctx.ellipse(x+((seed*7)%46)-23,py,8+(seed%17),2+(seed%2),seed,0,Math.PI*2);ctx.fill();
        }
      }
      for(let gy=minGY;gy<=maxGY;gy++){
        const y=gy*360;
        const sheen=ctx.createLinearGradient(0,y-58,0,y+58);
        sheen.addColorStop(0,'rgba(120,190,205,0)');
        sheen.addColorStop(.42,'rgba(145,205,218,.055)');
        sheen.addColorStop(.53,'rgba(220,238,238,.10)');
        sheen.addColorStop(.62,'rgba(120,190,205,.035)');
        sheen.addColorStop(1,'rgba(120,190,205,0)');
        ctx.fillStyle=sheen;ctx.fillRect(minGX*360-360,y-58,(maxGX-minGX+2)*360,116);
        for(let gx=minGX;gx<=maxGX;gx++){
          const seed=Math.abs(Math.sin(gx*43.1+gy*81.3)*10000);
          const px=gx*360+((seed*19)%245)-122;
          ctx.fillStyle='rgba(190,225,230,.075)';
          ctx.beginPath();ctx.ellipse(px,y+((seed*11)%46)-23,2+(seed%2),8+(seed%17),seed,0,Math.PI*2);ctx.fill();
        }
      }
      // Dashed center lines and curb edges.
      ctx.strokeStyle='rgba(239,231,192,.65)';ctx.lineWidth=2;ctx.setLineDash([18,20]);ctx.beginPath();
      for(let gx=minGX;gx<=maxGX;gx++){ctx.moveTo(gx*360,minGY*360-360);ctx.lineTo(gx*360,(maxGY+1)*360);}
      for(let gy=minGY;gy<=maxGY;gy++){ctx.moveTo(minGX*360-360,gy*360);ctx.lineTo((maxGX+1)*360,gy*360);}
      ctx.stroke();ctx.setLineDash([]);
      ctx.strokeStyle='rgba(230,235,222,.55)';ctx.lineWidth=3;ctx.beginPath();
      for(let gx=minGX;gx<=maxGX;gx++){ctx.moveTo(gx*360-69,minGY*360-360);ctx.lineTo(gx*360-69,(maxGY+1)*360);ctx.moveTo(gx*360+69,minGY*360-360);ctx.lineTo(gx*360+69,(maxGY+1)*360);}
      for(let gy=minGY;gy<=maxGY;gy++){ctx.moveTo(minGX*360-360,gy*360-69);ctx.lineTo((maxGX+1)*360,gy*360-69);ctx.moveTo(minGX*360-360,gy*360+69);ctx.lineTo((maxGX+1)*360,gy*360+69);}
      ctx.stroke();
      // Crosswalk markings at each intersection.
      ctx.fillStyle='rgba(235,239,229,.55)';
      for(let gx=minGX;gx<=maxGX;gx++)for(let gy=minGY;gy<=maxGY;gy++){
        for(let n=-4;n<=4;n++){ctx.fillRect(gx*360-62+n*14,gy*360-92,8,18);ctx.fillRect(gx*360-62+n*14,gy*360+74,8,18);ctx.fillRect(gx*360-92,gy*360-62+n*14,18,8);ctx.fillRect(gx*360+74,gy*360-62+n*14,18,8);}
      }
      // Street lamps and small planted corners.
      for(let gx=minGX;gx<=maxGX;gx++)for(let gy=minGY;gy<=maxGY;gy++){
        for(const ox of [-88,88])for(const oy of [-88,88]){
          ctx.fillStyle='#263b34';ctx.beginPath();ctx.arc(gx*360+ox,gy*360+oy,10,0,Math.PI*2);ctx.fill();
          ctx.fillStyle='#d9f4b4';ctx.beginPath();ctx.arc(gx*360+ox-2,gy*360+oy-2,3,0,Math.PI*2);ctx.fill();
        }
      }
      // Emissive city lighting: soft pools of light around street lamps.
      // Screen-space blur is avoided; radial gradients keep the glow smooth and inexpensive.
      for(let gx=minGX;gx<=maxGX;gx++)for(let gy=minGY;gy<=maxGY;gy++){
        for(const ox of [-88,88])for(const oy of [-88,88]){
          const lx=gx*360+ox-2, ly=gy*360+oy-2;
          const glow=ctx.createRadialGradient(lx,ly,1,lx,ly,38);
          glow.addColorStop(0,'rgba(217,255,177,.24)');
          glow.addColorStop(.22,'rgba(176,244,154,.12)');
          glow.addColorStop(1,'rgba(176,244,154,0)');
          ctx.fillStyle=glow;ctx.fillRect(lx-38,ly-38,76,76);
        }
      }
      // A restrained cyan spill from illuminated storefront windows.
      ctx.fillStyle='rgba(92,220,224,.055)';
      for(let gx=minGX;gx<=maxGX;gx++)for(let gy=minGY;gy<=maxGY;gy++){
        const bx=gx*360+82, by=gy*360+82;
        ctx.fillRect(bx+24,by+31,164,3);
        ctx.fillRect(bx+24,by+162,164,3);
      }
      // Skid marks left behind by the car.
      for(const m of s.marks) { ctx.globalAlpha=Math.min(.48,m.life); ctx.fillStyle='#080b0c'; ctx.beginPath(); ctx.arc(m.x,m.y,4,0,Math.PI*2); ctx.fill(); }
      ctx.globalAlpha=1;
      // Motion blur: faint trailing car silhouettes and directional speed streaks.
      const motionSpeed=Math.hypot(s.vx,s.vy);
      if(motionSpeed>115){
        const blurStrength=Math.min(0.19,(motionSpeed-115)/850);
        for(let ghost=3;ghost>=1;ghost--){
          ctx.globalAlpha=blurStrength*(1-ghost*.19);
          drawCar(s.x-s.vx*ghost*.012,s.y-s.vy*ghost*.012,s.heading);
        }
        ctx.globalAlpha=1;
        const streakCount=Math.min(30,Math.floor(motionSpeed/9));
        const dirX=-s.vx/Math.max(1,motionSpeed), dirY=-s.vy/Math.max(1,motionSpeed);
        ctx.save();
        ctx.strokeStyle='rgba(190,220,226,.13)';ctx.lineWidth=1;
        for(let streak=0;streak<streakCount;streak++){
          const seed=Math.abs(Math.sin(streak*91.73+Math.floor(s.x*.03)+Math.floor(s.y*.02))*10000);
          const px=s.x-width/2+(seed%(width||1)), py=s.y-height/2+((seed*1.71)%(height||1));
          const len=8+(seed%24);
          ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px+dirX*len,py+dirY*len);ctx.stroke();
        }
        ctx.restore();
      }
      drawCar(s.x,s.y,s.heading);
      ctx.restore();
      // speed glow and minimal vignette
      const grd=ctx.createRadialGradient(width/2,height/2,Math.min(width,height)*.25,width/2,height/2,Math.max(width,height)*.75);
      grd.addColorStop(0,'rgba(0,0,0,0)'); grd.addColorStop(1,'rgba(0,0,0,.45)'); ctx.fillStyle=grd; ctx.fillRect(0,0,width,height);
      // Rain scattering: angled rain streaks, with extra spray kicked outward by car speed.
      const carSpeed = Math.hypot(s.vx,s.vy);
      const windX = Math.max(-150,Math.min(150,-s.vx*.22));
      ctx.lineWidth=1;
      for(const drop of rainDrops){
        drop.x += (windX+drop.drift)*dt;
        drop.y += drop.speed*dt;
        if(drop.y>height+24 || drop.x<-24 || drop.x>width+24){
          drop.x=Math.random()*width; drop.y=-20-Math.random()*height*.25;
        }
        ctx.strokeStyle='rgba(190,218,226,.23)';
        ctx.beginPath();ctx.moveTo(drop.x,drop.y);ctx.lineTo(drop.x+windX*.035,drop.y+drop.length);ctx.stroke();
      }
      if(carSpeed>95){
        const spray=Math.min(18,Math.floor(carSpeed/24));
        ctx.save();ctx.translate(width/2,height/2);
        for(let n=0;n<spray;n++){
          const side=n%2===0?-1:1;
          const back=18+((n*17)%30), spread=side*(15+((n*11)%24));
          ctx.fillStyle='rgba(190,225,235,.25)';
          ctx.beginPath();ctx.ellipse(-Math.cos(s.heading)*back+Math.sin(s.heading)*spread,
            -Math.sin(s.heading)*back-Math.cos(s.heading)*spread,1.3,3.8,s.heading,0,Math.PI*2);ctx.fill();
        }
        ctx.restore();
      }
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
    <header className="hud-top"><div className="logo"><b>D</b> DRIFT<span> / X</span></div><div className="track-name"><i/> CITY / FREE ROAM</div><div className="top-buttons"><button onClick={()=>setPlaying(v=>!v)}>{playing?'PAUSE':'PLAY'}</button><button onClick={()=>{window.location.reload()}}>RESET ↻</button></div></header>
    <section className="score-hud"><small>DRIFT SCORE</small><strong>{hud.score.toString().padStart(6,'0')}</strong><div className="score-meta"><span>{hud.drifting?'DRIFTING':'READY'}</span><b>BEST {hud.best.toString().padStart(6,'0')}</b></div></section>
    <section className="speed-hud"><strong>{hud.speed}</strong><span>KM/H</span><div className="angle">ANGLE <b>{hud.angle}°</b></div></section>
    {!playing && <div className="start-screen"><div className="start-card"><span className="overline">DRIFT-X / URBAN GEOMETRY</span><h1>JUST<br/><em>DRIFT.</em></h1><p>یه دور بزن، گاز بده و با ترمز دستی دریفت بکش.</p><button className="start-btn" onClick={start}>شروع بازی <b>↗</b></button><small>WASD / ARROWS · SPACE = DRIFT</small></div></div>}
    {playing && <div className="touch-ui">
      <div className="steer"><button onPointerDown={()=>setControl('left',true)} onPointerUp={()=>setControl('left',false)} onPointerCancel={()=>setControl('left',false)} onPointerLeave={()=>setControl('left',false)}>◀</button><button onPointerDown={()=>setControl('right',true)} onPointerUp={()=>setControl('right',false)} onPointerCancel={()=>setControl('right',false)} onPointerLeave={()=>setControl('right',false)}>▶</button></div>
      <div className="pedals"><button className="drift-btn" onPointerDown={()=>setControl('drift',true)} onPointerUp={()=>setControl('drift',false)} onPointerCancel={()=>setControl('drift',false)} onPointerLeave={()=>setControl('drift',false)}>DRIFT</button><button className="gas-btn" onPointerDown={()=>setControl('gas',true)} onPointerUp={()=>setControl('gas',false)} onPointerCancel={()=>setControl('gas',false)} onPointerLeave={()=>setControl('gas',false)}>GAS</button></div>
    </div>}
    <footer><span>W / ↑ GAS</span><span>A D / ← → STEER</span><span>SPACE HANDBRAKE</span><span>R RESET</span></footer>
  </main>;
}
