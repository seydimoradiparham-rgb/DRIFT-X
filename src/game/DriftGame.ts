import * as THREE from 'three';

type Telemetry = { speed: number; score: number; combo: number; offroad: boolean; boost: number; driftAngle: number; drifting: boolean; lap: number; lapTime: number; lastLapTime: number; bestLap: number; raceTime: number };
type Update = (telemetry: Telemetry) => void;

export class DriftGame {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(55, 1, 0.1, 500);
  private clock = new THREE.Clock();
  private car = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private tailLights: THREE.Mesh[] = [];
  private mount: HTMLElement;
  private keys = new Set<string>();
  private velocity = new THREE.Vector3();
  private heading = 0;
  private speed = 0;
  private score = 0;
  private combo = 1;
  private handbrake = false;
  private paused = true;
  private smoke: THREE.Mesh[] = [];
  private smokeCursor = 0;
  private skidMarks: THREE.Mesh[] = [];
  private skidCursor = 0;
  private skidTimer = 0;
  private onUpdate: Update;
  private road: THREE.Mesh | null = null;
  private trackCurve: THREE.CatmullRomCurve3 | null = null;
  private trackSamples: THREE.Vector3[] = [];
  private startPosition = new THREE.Vector3();
  private startHeading = 0;
  private readonly trackHalfWidth = 6.5;
  private offroad = false;
  private boost = 100;
  private telemetryTimer = 0;
  private underglow: THREE.PointLight | null = null;
  private audioContext: AudioContext | null = null;
  private engineOscillator: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private skidOscillator: OscillatorNode | null = null;
  private skidGain: GainNode | null = null;
  private muted = false;
  private compactDevice = false;
  private quality: "performance" | "quality" = "performance";
  private lap = 0;
  private lapElapsed = 0;
  private lastLapTime = 0;
  private raceElapsed = 0;
  private bestLap = 0;
  private lapArmed = false;
  private previousFinishSide = 0;
  private finishTangent = new THREE.Vector3(0, 0, 1);

  constructor(mount: HTMLElement, onUpdate: Update) {
    this.mount = mount;
    this.onUpdate = onUpdate;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.compactDevice = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.compactDevice ? 1.25 : 1.35));
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    mount.appendChild(this.renderer.domElement);
    this.buildWorld();
    this.buildCar();
    this.buildSmoke();
    this.buildSkidMarks();
    this.resize();
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('blur', this.clearControls);
    this.renderer.setAnimationLoop(this.animate);
  }

  private keyDown = (e: KeyboardEvent) => {
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
    this.keys.add(e.code.toLowerCase());
    if (e.code === 'KeyR') this.resetCar();
  };
  private keyUp = (e: KeyboardEvent) => this.keys.delete(e.code.toLowerCase());
  private clearControls = () => { this.keys.clear(); this.handbrake = false; };

  private buildWorld() {
    this.scene.background = new THREE.Color(0x070a12);
    this.scene.fog = new THREE.FogExp2(0x080b15, 0.012);
    const hemi = new THREE.HemisphereLight(0x9bb9ff, 0x14101f, 1.5);
    this.scene.add(hemi);
    const moon = new THREE.DirectionalLight(0xb7d4ff, 2.2);
    moon.position.set(-25, 35, 10);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    this.scene.add(moon);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), new THREE.MeshStandardMaterial({ color: 0x101522, roughness: 0.92 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.16;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const grid = new THREE.GridHelper(300, 100, 0x263451, 0x182239);
    grid.position.y = -0.12;
    this.scene.add(grid);

    const points = [
      new THREE.Vector3(-8, 0, 42), new THREE.Vector3(-28, 0, 20),
      new THREE.Vector3(-30, 0, -10), new THREE.Vector3(-12, 0, -34),
      new THREE.Vector3(18, 0, -35), new THREE.Vector3(34, 0, -12),
      new THREE.Vector3(30, 0, 20), new THREE.Vector3(8, 0, 42),
    ];
    const curve = new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.18);
    this.trackCurve = curve;
    this.trackSamples = Array.from({ length: 180 }, (_, i) => curve.getPointAt(i / 180));
    this.startPosition.copy(curve.getPointAt(0.96));
    const startTangent = curve.getTangentAt(0.96);
    this.startHeading = Math.atan2(startTangent.x, startTangent.z);
    this.finishTangent.copy(startTangent).normalize();
    const finishSide = new THREE.Vector3(this.finishTangent.z, 0, -this.finishTangent.x).normalize();
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.2, 0.22), new THREE.MeshStandardMaterial({ color: side < 0 ? 0x16dce8 : 0xff3f9b, emissive: side < 0 ? 0x087d8c : 0x8c164d, emissiveIntensity: 2.2, metalness: 0.65 }));
      post.position.copy(this.startPosition).addScaledVector(finishSide, side * 6.1);
      post.position.y = 2.1;
      this.scene.add(post);
    }
    const finishBeam = new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.16, 0.2), new THREE.MeshBasicMaterial({ color: 0x8ffaff }));
    finishBeam.position.copy(this.startPosition);
    finishBeam.position.y = 4.2;
    finishBeam.rotation.y = this.startHeading;
    this.scene.add(finishBeam);
    const roadGeometry = this.makeRoad(curve, 13, 180);
    const roadMaterial = new THREE.MeshStandardMaterial({ color: 0x252a35, roughness: 0.42, metalness: 0.18 });
    this.road = new THREE.Mesh(roadGeometry, roadMaterial);
    this.road.position.y = -0.02;
    this.road.receiveShadow = true;
    this.scene.add(this.road);

    const edge = new THREE.Mesh(new THREE.TubeGeometry(curve, 180, 0.045, 6, true), new THREE.MeshBasicMaterial({ color: 0x19c9d8 }));
    edge.position.y = 0.08;
    this.scene.add(edge);
    const leftEdge: THREE.Vector3[] = [];
    const rightEdge: THREE.Vector3[] = [];
    for (let i = 0; i < 180; i++) {
      const t = i / 180;
      const p = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
      leftEdge.push(p.clone().addScaledVector(side, 6.35));
      rightEdge.push(p.clone().addScaledVector(side, -6.35));
    }
    const cyanEdge = new THREE.CatmullRomCurve3(leftEdge, true, 'catmullrom', 0.12);
    const pinkEdge = new THREE.CatmullRomCurve3(rightEdge, true, 'catmullrom', 0.12);
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(cyanEdge, 180, 0.075, 6, true), new THREE.MeshBasicMaterial({ color: 0x19dce8 })));
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(pinkEdge, 180, 0.075, 6, true), new THREE.MeshBasicMaterial({ color: 0xff3f9b })));

    const dashMat = new THREE.MeshBasicMaterial({ color: 0x9da9bb });
    for (let i = 0; i < 90; i++) {
      const p = curve.getPointAt(i / 90);
      const tangent = curve.getTangentAt(i / 90);
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.025, 1.15), dashMat);
      dash.position.set(p.x, 0.035, p.z);
      dash.rotation.y = Math.atan2(tangent.x, tangent.z);
      this.scene.add(dash);
    }

    for (let i = 0; i < 42; i++) {
      const t = i / 42;
      const p = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
      const sign = i % 2 ? 1 : -1;
      const pos = p.clone().addScaledVector(side, sign * (12 + (i % 3) * 3));
      const height = 4 + (i * 17 % 13);
      const building = new THREE.Mesh(
        new THREE.BoxGeometry(4 + (i % 3) * 2, height, 4 + (i % 4)),
        new THREE.MeshStandardMaterial({ color: i % 3 ? 0x141c2b : 0x21172a, roughness: 0.8, metalness: 0.25 })
      );
      building.position.set(pos.x, height / 2 - 0.1, pos.z);
      building.castShadow = true;
      building.receiveShadow = true;
      this.scene.add(building);
      for (let y = 1.3; y < height - 0.5; y += 1.5) {
        const windowMat = new THREE.MeshBasicMaterial({ color: i % 2 ? 0x1c9caa : 0xe15b9d });
        for (let x = -1; x <= 1; x++) {
          const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.55), windowMat);
          pane.position.set(pos.x + x * 0.9, y, pos.z + 2.01);
          this.scene.add(pane);
        }
      }
      if (i % (this.compactDevice ? 6 : 3) === 0) {
        const lamp = new THREE.PointLight(i % 2 ? 0x16d9e8 : 0xff3f9b, 16, 19, 2);
        lamp.position.set(pos.x, 5, pos.z);
        this.scene.add(lamp);
      }
    }

    const trackLightCount = this.compactDevice ? 7 : 14;
    for (let i = 0; i < trackLightCount; i++) {
      const t = i / trackLightCount;
      const p = curve.getPointAt(t);
      const light = new THREE.PointLight(i % 2 ? 0x12cddd : 0xff3f9d, 30, 24, 2);
      light.position.set(p.x, 5.5, p.z);
      this.scene.add(light);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.5, 8), new THREE.MeshStandardMaterial({ color: 0x30394b, metalness: 0.8 }));
      pole.position.set(p.x + 8, 2.75, p.z);
      this.scene.add(pole);
    }

    const skyStars = new THREE.BufferGeometry();
    const starPositions: number[] = [];
    for (let i = 0; i < 800; i++) starPositions.push((Math.random() - 0.5) * 260, 18 + Math.random() * 85, (Math.random() - 0.5) * 260);
    skyStars.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    this.scene.add(new THREE.Points(skyStars, new THREE.PointsMaterial({ color: 0x9cb7e8, size: 0.22 })));
  }

  private makeRoad(curve: THREE.CatmullRomCurve3, width: number, segments: number) {
    const vertices: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const p = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize().multiplyScalar(width / 2);
      vertices.push(p.x + side.x, 0, p.z + side.z, p.x - side.x, 0, p.z - side.z);
      if (i < segments) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  private buildCar() {
    const paint = new THREE.MeshPhysicalMaterial({ color: 0x17b9c9, metalness: 0.82, roughness: 0.23, clearcoat: 1, clearcoatRoughness: 0.12 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x10131b, metalness: 0.65, roughness: 0.35 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x101c2c, metalness: 0.4, roughness: 0.12, transparent: true, opacity: 0.86 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.55, 4.25), paint);
    body.position.y = 0.72;
    body.castShadow = true;
    this.car.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.62, 1.95), glass);
    cabin.position.set(0, 1.22, -0.18);
    cabin.castShadow = true;
    this.car.add(cabin);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.12, 1.1), paint);
    hood.position.set(0, 0.99, 1.25);
    this.car.add(hood);
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.22, 0.24), dark);
    bumper.position.set(0, 0.48, 2.1);
    this.car.add(bumper);
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.35), dark);
    spoiler.position.set(0, 1.3, -2.02);
    this.car.add(spoiler);
    for (const x of [-1, 1]) {
      for (const z of [-1.35, 1.35]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 20), dark);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x * 1.04, 0.43, z);
        wheel.castShadow = true;
        this.car.add(wheel);
        this.wheels.push(wheel);
      }
    }
    for (const x of [-0.68, 0.68]) {
      const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.06), new THREE.MeshBasicMaterial({ color: 0xb9f8ff }));
      headlight.position.set(x, 0.82, 2.14);
      this.car.add(headlight);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.06), new THREE.MeshBasicMaterial({ color: 0xff315e }));
      tail.position.set(x, 0.82, -2.14);
      this.car.add(tail);
      this.tailLights.push(tail);
      const beamTarget = new THREE.Object3D();
      beamTarget.position.set(x * 0.65, 0.2, 22);
      this.car.add(beamTarget);
      const beam = new THREE.SpotLight(0xbdeeff, 18, 42, 0.34, 0.65, 1.4);
      beam.position.set(x, 0.78, 2.05);
      beam.target = beamTarget;
      beam.castShadow = false;
      this.car.add(beam);
    }
    this.underglow = new THREE.PointLight(0x12d5e7, 7, 5);
    this.underglow.position.y = 0.15;
    this.car.add(this.underglow);
    this.car.position.copy(this.startPosition);
    this.car.position.y = 0;
    this.heading = this.startHeading;
    this.car.rotation.y = this.startHeading;
    this.scene.add(this.car);
    this.camera.position.set(0, 5, 40);
  }

  private buildSmoke() {
    const material = new THREE.MeshBasicMaterial({ color: 0xb9c8d8, transparent: true, opacity: 0.22, depthWrite: false });
    for (let i = 0; i < 34; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.5, 7, 6), material.clone());
      puff.visible = false;
      this.scene.add(puff);
      this.smoke.push(puff);
    }
  }

  setControl(key: string, down: boolean) {
    if (down) this.keys.add(key);
    else this.keys.delete(key);
  }

  private startEngineAudio() {
    if (!this.audioContext) {
      const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;
      this.audioContext = new AudioContextClass();
      this.engineOscillator = this.audioContext.createOscillator();
      this.engineGain = this.audioContext.createGain();
      this.engineOscillator.type = 'sawtooth';
      this.engineOscillator.frequency.value = 48;
      this.engineGain.gain.value = 0;
      this.engineOscillator.connect(this.engineGain);
      this.engineGain.connect(this.audioContext.destination);
      this.engineOscillator.start();
      this.skidOscillator = this.audioContext.createOscillator();
      this.skidGain = this.audioContext.createGain();
      this.skidOscillator.type = 'triangle';
      this.skidOscillator.frequency.value = 180;
      this.skidGain.gain.value = 0;
      this.skidOscillator.connect(this.skidGain);
      this.skidGain.connect(this.audioContext.destination);
      this.skidOscillator.start();
    }
    if (this.audioContext.state === 'suspended') void this.audioContext.resume();
  }

  setQuality(quality: "performance" | "quality") {
    this.quality = this.compactDevice ? "performance" : quality;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.compactDevice ? 1.25 : this.quality === "quality" ? 1.65 : 1.2));
    this.renderer.shadowMap.enabled = !this.compactDevice && this.quality === "quality";
    this.renderer.setSize(this.mount.clientWidth || window.innerWidth, this.mount.clientHeight || window.innerHeight);
    this.renderer.render(this.scene, this.camera);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.engineGain && this.audioContext) this.engineGain.gain.setTargetAtTime(muted || this.paused ? 0 : 0.018, this.audioContext.currentTime, 0.06);
    if (this.skidGain && this.audioContext && (muted || this.paused)) this.skidGain.gain.setTargetAtTime(0, this.audioContext.currentTime, 0.05);
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.keys.clear();
    this.handbrake = false;
    this.clock.getDelta();
    if (!paused) this.startEngineAudio();
    if (this.engineGain && this.audioContext) {
      this.engineGain.gain.setTargetAtTime(paused || this.muted ? 0 : 0.018, this.audioContext.currentTime, 0.08);
    }
    if (this.skidGain && this.audioContext && paused) this.skidGain.gain.setTargetAtTime(0, this.audioContext.currentTime, 0.05);
  }

  reset() {
    this.resetCar();
  }

  private resetCar() {
    this.car.position.copy(this.startPosition);
    this.car.position.y = 0;
    this.heading = this.startHeading;
    this.speed = 0;
    this.velocity.set(0, 0, 0);
    this.score = 0;
    this.combo = 1;
    this.car.rotation.set(0, this.startHeading, 0);
    this.keys.clear();
    this.handbrake = false;
    this.smoke.forEach((puff) => { puff.visible = false; });
    this.skidMarks.forEach((mark) => { mark.visible = false; mark.userData.age = 0; });
    this.skidTimer = 0;
    this.offroad = false;
    this.boost = 100;
    this.lap = 0;
    this.lapElapsed = 0;
    this.lastLapTime = 0;
    this.raceElapsed = 0;
    this.lapArmed = false;
    this.previousFinishSide = 0;
    this.telemetryTimer = 0;
    const cameraOffset = new THREE.Vector3(-Math.sin(this.startHeading) * 8, 5.2, -Math.cos(this.startHeading) * 8);
    this.camera.position.copy(this.startPosition).add(cameraOffset);
    this.camera.lookAt(this.startPosition.clone().add(new THREE.Vector3(Math.sin(this.startHeading) * 3, 1.1, Math.cos(this.startHeading) * 3)));
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    this.onUpdate({ speed: 0, score: 0, combo: 1, offroad: false, boost: 100, driftAngle: 0, drifting: false, lap: 0, lapTime: 0, lastLapTime: 0, bestLap: this.bestLap, raceTime: 0 });
    this.renderer.render(this.scene, this.camera);
  }

  private animate = () => {
    if (this.paused) return;
    const dt = Math.min(this.clock.getDelta(), 0.035);
    this.raceElapsed += dt;
    this.lapElapsed += dt;
    const forward = this.keys.has('keyw') || this.keys.has('arrowup');
    const reverse = this.keys.has('keys') || this.keys.has('arrowdown');
    const left = this.keys.has('keya') || this.keys.has('arrowleft');
    const right = this.keys.has('keyd') || this.keys.has('arrowright');
    this.handbrake = this.keys.has('space');

    const boosting = (this.keys.has('shiftleft') || this.keys.has('shiftright')) && this.boost > 0 && forward;
    if (forward) this.speed += (boosting ? 37 : 23) * dt;
    if (boosting) this.boost = Math.max(0, this.boost - 25 * dt);
    else this.boost = Math.min(100, this.boost + 8 * dt);
    if (reverse) this.speed -= 32 * dt;
    if (!forward && !reverse) this.speed *= Math.pow(0.986, dt * 60);
    const speedCap = boosting || this.speed > 48 ? 58 : 48;
    this.speed = THREE.MathUtils.clamp(this.speed, -12, speedCap);

    const steer = (left ? 1 : 0) - (right ? 1 : 0);
    const speedFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / 9, 0, 1);
    const grip = this.handbrake ? 0.42 : 1;
    this.heading += steer * (0.95 + speedFactor * 1.25) * grip * dt * Math.sign(this.speed || 1);

    const forwardVec = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    const sideVec = new THREE.Vector3(forwardVec.z, 0, -forwardVec.x);
    const lateral = this.velocity.dot(sideVec);
    const desired = forwardVec.clone().multiplyScalar(this.speed);
    const slipRetention = this.handbrake ? 0.985 : 0.91;
    this.velocity.addScaledVector(sideVec, -lateral * (1 - slipRetention));
    this.velocity.lerp(desired, 1 - Math.pow(this.handbrake ? 0.9 : 0.68, dt * 60));
    this.offroad = this.isOffroad(this.car.position);
    if (this.offroad) {
      this.speed *= Math.pow(0.965, dt * 60);
      this.velocity.multiplyScalar(Math.pow(0.94, dt * 60));
    }
    this.car.position.addScaledVector(this.velocity, dt);
    this.car.position.y = 0;
    this.car.rotation.y = this.heading;
    const finishSide = this.car.position.clone().sub(this.startPosition).dot(this.finishTangent);
    if (finishSide > 2) this.lapArmed = true;
    if (this.lapArmed && this.previousFinishSide < 0 && finishSide >= 0 && Math.abs(this.speed) > 4) {
      const sideTravel = finishSide - this.previousFinishSide;
      const crossingFraction = sideTravel > 0 ? THREE.MathUtils.clamp(-this.previousFinishSide / sideTravel, 0, 1) : 1;
      const completedLapTime = Math.max(0, this.lapElapsed - dt * (1 - crossingFraction));
      if (this.lap > 0 && completedLapTime > 8) {
        this.lastLapTime = completedLapTime;
        this.bestLap = this.bestLap > 0 ? Math.min(this.bestLap, completedLapTime) : completedLapTime;
      }
      this.lap += 1;
      this.lapElapsed = 0;
      this.lapArmed = false;
    }
    this.previousFinishSide = finishSide;
    if (this.underglow) this.underglow.intensity = boosting ? 17 : 7;
    const currentLateral = this.velocity.dot(sideVec);
    const driftAngle = Math.atan2(Math.abs(currentLateral), Math.max(1, Math.abs(this.speed)));
    const drifting = this.handbrake && Math.abs(this.speed) > 5 && Math.abs(steer) > 0;
    this.car.rotation.z = THREE.MathUtils.lerp(this.car.rotation.z, drifting ? steer * -0.07 : 0, dt * 4);
    this.car.rotation.x = Math.sin(this.clock.elapsedTime * 8) * Math.min(0.012, Math.abs(this.speed) * 0.0003);

    this.tailLights.forEach((light) => {
      (light.material as THREE.MeshBasicMaterial).color.setHex(reverse ? 0xffa0b0 : 0xff315e);
    });

    this.wheels.forEach((wheel, i) => {
      wheel.rotation.x += this.speed * dt * 1.8;
      if (i === 1 || i === 3) wheel.rotation.y = steer * 0.25;
    });

    if (drifting && !this.offroad && driftAngle > 0.08) {
      this.skidTimer += dt;
      if (this.skidTimer >= 0.055) { this.spawnSkidMarks(); this.skidTimer = 0; }
      this.score += Math.abs(this.speed) * driftAngle * this.combo * dt * 35;
      this.combo = Math.min(5, 1 + driftAngle * 3.5 + Math.abs(this.speed) / 45);
      this.spawnSmoke();
    } else {
      this.skidTimer = 0;
      this.combo = THREE.MathUtils.lerp(this.combo, 1, dt * 1.5);
    }

    this.skidMarks.forEach((mark) => {
      if (!mark.visible) return;
      mark.userData.age += dt;
      const age = mark.userData.age as number;
      (mark.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.38 * (1 - age / 12));
      if (age >= 12) mark.visible = false;
    });

    const target = this.car.position.clone().add(new THREE.Vector3(-Math.sin(this.heading) * 8, 5.2, -Math.cos(this.heading) * 8));
    this.camera.position.lerp(target, 1 - Math.pow(0.001, dt));
    const look = this.car.position.clone().add(new THREE.Vector3(Math.sin(this.heading) * 3, 1.1, Math.cos(this.heading) * 3));
    this.camera.lookAt(look);
    const targetFov = 55 + Math.min(9, Math.abs(this.speed) * 0.19);
    if (Math.abs(this.camera.fov - targetFov) > 0.08) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, dt * 2.5);
      this.camera.updateProjectionMatrix();
    }

    this.smoke.forEach((puff) => {
      if (!puff.visible) return;
      puff.position.y += dt * 0.8;
      puff.scale.multiplyScalar(1 + dt * 0.7);
      const mat = puff.material as THREE.MeshBasicMaterial;
      mat.opacity -= dt * 0.12;
      if (mat.opacity <= 0.015) puff.visible = false;
    });

    if (this.engineOscillator && this.audioContext) {
      const rpmTone = 48 + Math.abs(this.speed) * 3.1 + (forward ? 18 : 0) + (boosting ? 28 : 0);
      this.engineOscillator.frequency.setTargetAtTime(rpmTone, this.audioContext.currentTime, 0.06);
    }
    if (this.skidOscillator && this.skidGain && this.audioContext) {
      this.skidOscillator.frequency.setTargetAtTime(150 + driftAngle * 420, this.audioContext.currentTime, 0.04);
      this.skidGain.gain.setTargetAtTime(!this.muted && drifting && !this.offroad ? Math.min(0.014, driftAngle * 0.035) : 0, this.audioContext.currentTime, 0.07);
    }
    this.telemetryTimer += dt;
    if (this.telemetryTimer >= 1 / 20) {
      this.telemetryTimer %= 1 / 20;
      this.onUpdate({ speed: Math.abs(this.speed) * 3.6, score: this.score, combo: this.combo, offroad: this.offroad, boost: this.boost, driftAngle: drifting ? THREE.MathUtils.radToDeg(driftAngle) : 0, drifting: drifting && !this.offroad && driftAngle > 0.08, lap: this.lap, lapTime: this.lapElapsed, lastLapTime: this.lastLapTime, bestLap: this.bestLap, raceTime: this.raceElapsed });
    }
    this.renderer.render(this.scene, this.camera);
  };

  private isOffroad(position: THREE.Vector3) {
    if (this.trackSamples.length === 0) return false;
    let nearestSq = Number.POSITIVE_INFINITY;
    for (const point of this.trackSamples) {
      const dx = position.x - point.x;
      const dz = position.z - point.z;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq < nearestSq) nearestSq = distanceSq;
    }
    return nearestSq > (this.trackHalfWidth - 0.45) ** 2;
  }

  private buildSkidMarks() {
    const geometry = new THREE.PlaneGeometry(0.16, 1.05);
    for (let i = 0; i < 96; i++) {
      const material = new THREE.MeshBasicMaterial({ color: 0x080a0e, transparent: true, opacity: 0, depthWrite: false });
      const mark = new THREE.Mesh(geometry, material);
      mark.rotation.x = -Math.PI / 2;
      mark.position.y = 0.025;
      mark.visible = false;
      mark.userData.age = 0;
      this.scene.add(mark);
      this.skidMarks.push(mark);
    }
  }

  private spawnSkidMarks() {
    for (const x of [-0.82, 0.82]) {
      const mark = this.skidMarks[this.skidCursor++ % this.skidMarks.length];
      mark.position.set(
        this.car.position.x + Math.cos(this.heading) * x - Math.sin(this.heading) * -1.35,
        0.026,
        this.car.position.z - Math.sin(this.heading) * x - Math.cos(this.heading) * -1.35
      );
      mark.rotation.y = this.heading;
      mark.userData.age = 0;
      mark.visible = true;
      (mark.material as THREE.MeshBasicMaterial).opacity = 0.38;
    }
  }

  private spawnSmoke() {
    const puff = this.smoke[this.smokeCursor++ % this.smoke.length];
    const side = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));
    puff.position.copy(this.car.position).addScaledVector(side, (Math.random() > 0.5 ? 1 : -1) * 0.9);
    puff.position.y = 0.35;
    puff.scale.setScalar(0.45 + Math.random() * 0.3);
    (puff.material as THREE.MeshBasicMaterial).opacity = 0.24;
    puff.visible = true;
  }

  private resize = () => {
    const width = this.mount.clientWidth || window.innerWidth;
    const height = this.mount.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.paused) this.renderer.render(this.scene, this.camera);
  };

  destroy() {
    this.renderer.setAnimationLoop(null);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('keyup', this.keyUp);
    window.removeEventListener('blur', this.clearControls);
    this.engineGain?.disconnect();
    this.engineOscillator?.stop();
    this.skidOscillator?.stop();
    void this.audioContext?.close();
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        materials.forEach((material) => material.dispose());
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.mount) this.mount.removeChild(this.renderer.domElement);
  }
}