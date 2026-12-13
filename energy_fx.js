import * as THREE from 'three';

/**
 * Multi-Archetype 3D Weapon VFX Engine (5 genuinely distinct visual systems!)
 *  - thor   : High-Voltage Electric-Blue Lightning Arcs + Sparks
 *  - modao  : Floating Voronoi Purple Crystal Shards + Swirling Dark Shadow Aura Mist
 *  - dragon : Volumetric DragonFlame Jet Plume from underbarrel launcher + Molten Embers
 *  - lucia  : Counter-Rotating 3D Golden Solar Corona Halo Rings + Floating Radiant Feathers
 *  - optic  : Precision Tactical Laser Sight Beam + Holographic Rangefinder Scan Pulse
 *
 * All meshes sit in the Selective Bloom pass so weapons stay crisp and glare-free.
 */

export const FX_PRESETS = {
  thor:   { label: '雷神 · 高压电弧' },
  modao:  { label: '魔刀 · 千刃紫芒' },
  dragon: { label: '飓风之龙 · 龙炎喷射' },
  lucia:  { label: '露西亚 · 日冕光羽' },
  optic:  { label: '全息 · 激光扫描' }
};

export function detectWeaponPreset(asset) {
  if (!asset) return 'optic';
  const key = `${asset.id || ''} ${asset.name || ''} ${asset.filename || ''}`.toLowerCase();
  if (key.includes('thor') || key.includes('雷神')) return 'thor';
  if (key.includes('modao') || key.includes('魔刀')) return 'modao';
  if (key.includes('lucia') || key.includes('露西亚')) return 'lucia';
  if (key.includes('hurricane') || key.includes('飓风')) return 'dragon';
  if (key.includes('holo') || key.includes('sight') || key.includes('瞄具') || key.includes('optic')) return 'optic';
  return 'optic';
}

// ---------------------------------------------------------------------------
// Procedural Canvas Textures (zero external network assets)
// ---------------------------------------------------------------------------
function makeRadialSprite(stops) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeFlameTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  // Elongated fiery jet gradient from hot white-gold nozzle (y=256) to crimson tip (y=0)
  const g = ctx.createLinearGradient(0, 256, 0, 0);
  g.addColorStop(0.0, 'rgba(255,255,220,0.95)');
  g.addColorStop(0.18, 'rgba(255,190,65,0.90)');
  g.addColorStop(0.50, 'rgba(255,85,15,0.68)');
  g.addColorStop(0.82, 'rgba(200,25,5,0.22)');
  g.addColorStop(1.0, 'rgba(120,0,0,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);

  // Taper edges horizontally with radial soft mask
  ctx.globalCompositeOperation = 'destination-in';
  const hg = ctx.createLinearGradient(0, 0, 128, 0);
  hg.addColorStop(0.0, 'rgba(0,0,0,0)');
  hg.addColorStop(0.25, 'rgba(255,255,255,0.85)');
  hg.addColorStop(0.50, 'rgba(255,255,255,1.0)');
  hg.addColorStop(0.75, 'rgba(255,255,255,0.85)');
  hg.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, 128, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Lightning Ribbon helpers (used exclusively by M4A1-Thor)
// ---------------------------------------------------------------------------
function createRibbonGeometry(numPoints) {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(numPoints * 2 * 3);
  const indices = [];
  for (let i = 0; i < numPoints - 1; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

function updateRibbonGeometry(geo, points, cameraPos, halfWidth) {
  const count = points.length;
  if (count < 2) return;
  const arr = geo.attributes.position.array;
  const segDir = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const side = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const p = points[i];
    if (i === 0) segDir.subVectors(points[1], p);
    else if (i === count - 1) segDir.subVectors(p, points[i - 1]);
    else segDir.subVectors(points[i + 1], points[i - 1]);
    if (segDir.lengthSq() < 1e-10) segDir.set(1, 0, 0);
    segDir.normalize();

    toCam.subVectors(cameraPos, p).normalize();
    side.crossVectors(segDir, toCam);
    if (side.lengthSq() < 1e-8) side.set(0, 1, 0);
    side.normalize();

    const t = i / (count - 1);
    const w = halfWidth * (0.22 + 0.78 * Math.sin(t * Math.PI));
    const b = i * 6;
    arr[b + 0] = p.x + side.x * w;
    arr[b + 1] = p.y + side.y * w;
    arr[b + 2] = p.z + side.z * w;
    arr[b + 3] = p.x - side.x * w;
    arr[b + 4] = p.y - side.y * w;
    arr[b + 5] = p.z - side.z * w;
  }
  geo.attributes.position.needsUpdate = true;
  geo.computeBoundingSphere();
}

function buildLightningPath(start, end, numSegments, jitterScale, archOutVec) {
  const steps = Math.max(2, Math.round(Math.log2(numSegments)));
  const span = start.distanceTo(end);
  let disp = span * jitterScale;
  let curr = [start.clone(), end.clone()];
  for (let s = 0; s < steps; s++) {
    const next = [curr[0]];
    for (let i = 0; i < curr.length - 1; i++) {
      const mid = new THREE.Vector3().addVectors(curr[i], curr[i + 1]).multiplyScalar(0.5);
      mid.x += (Math.random() - 0.5) * 2.0 * disp;
      mid.y += (Math.random() - 0.5) * 2.0 * disp;
      mid.z += (Math.random() - 0.5) * 2.0 * disp;
      if (s === 0 && archOutVec) mid.addScaledVector(archOutVec, span * 0.085);
      next.push(mid, curr[i + 1]);
    }
    curr = next;
    disp *= 0.54;
  }
  return curr;
}

// ---------------------------------------------------------------------------
// Custom 3D Geometries for Shards (Modao) & Feathers (Lucia)
// ---------------------------------------------------------------------------
function createCrystalShardGeometry() {
  // Razor-sharp asymmetric elongated Voronoi blade splinter
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.72);
  shape.lineTo(0.20, 0.14);
  shape.lineTo(0.11, -0.54);
  shape.lineTo(0, -0.66);
  shape.lineTo(-0.16, -0.26);
  shape.lineTo(-0.22, 0.22);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.045, bevelEnabled: false });
  geo.center();
  return geo;
}

function createFeatherGeometry() {
  // Graceful tapered angelic radiant feather blade
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.65);
  shape.quadraticCurveTo(0.22, 0.25, 0.14, -0.25);
  shape.quadraticCurveTo(0.05, -0.52, 0, -0.65);
  shape.quadraticCurveTo(-0.05, -0.52, -0.14, -0.25);
  shape.quadraticCurveTo(-0.22, 0.25, 0, 0.65);
  const geo = new THREE.ShapeGeometry(shape, 8);
  geo.center();
  return geo;
}

// ---------------------------------------------------------------------------
// Main Multi-System VFX Controller
// ---------------------------------------------------------------------------
export class WeaponEnergyFX {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = '__armory_energy_fx__';
    this.scene.add(this.group);

    this.enabled = false;
    this.presetKey = 'thor';
    this.intensity = 1.0;
    this.animBoost = 0.0; // Driven by inspect timeline (e.g. shatter peak / flame surge / halo expand)
    this.modaoState = null; // Synced with GN_Modao_Shatter curved whip arc parameters
    this.thorState = null;  // Synced with M4A1-Thor 3-way cryogenic vent plumes
    this.luciaState = null; // Synced with Lucia DawnFeather golden plasma slash arc wave

    this.parts = [];
    this.modelRadius = 0.5;
    this.modelCenter = new THREE.Vector3();
    this._time = 0;
    this._accum = 0;
    this._reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.sparkTex = makeRadialSprite([
      [0.0, 'rgba(255,255,255,1.0)'],
      [0.3, 'rgba(220,245,255,0.85)'],
      [0.65, 'rgba(130,195,255,0.22)'],
      [1.0, 'rgba(0,0,0,0.0)']
    ]);
    this.mistTex = makeRadialSprite([
      [0.0, 'rgba(175,90,255,0.55)'],
      [0.4, 'rgba(120,38,225,0.32)'],
      [0.75, 'rgba(60,18,140,0.10)'],
      [1.0, 'rgba(0,0,0,0.0)']
    ]);
    this.cryoTex = makeRadialSprite([
      [0.0, 'rgba(225,244,255,0.52)'],
      [0.35, 'rgba(155,215,255,0.30)'],
      [0.72, 'rgba(85,165,245,0.09)'],
      [1.0, 'rgba(0,0,0,0.0)']
    ]);
    this.flameTex = makeFlameTexture();

    this._initThorSystem();
    this._initModaoSystem();
    this._initDragonSystem();
    this._initLuciaSystem();
    this._initOpticSystem();

    this.applyPreset('thor');
    this.group.visible = false;
  }

  // ===== 1. M4A1-THOR: High-Voltage Electric-Blue Lightning Arcs =====
  _initThorSystem() {
    this.thorGroup = new THREE.Group();
    this.group.add(this.thorGroup);

    this.thorCoreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xb8efff).multiplyScalar(2.35),
      transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.thorGlowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x0d88ff).multiplyScalar(1.85),
      transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });

    this.thorBolts = [];
    for (let i = 0; i < 6; i++) {
      const coreGeo = createRibbonGeometry(17);
      const glowGeo = createRibbonGeometry(17);
      const coreMesh = new THREE.Mesh(coreGeo, this.thorCoreMat);
      const glowMesh = new THREE.Mesh(glowGeo, this.thorGlowMat);
      coreMesh.frustumCulled = false;
      glowMesh.frustumCulled = false;
      this.thorGroup.add(glowMesh, coreMesh);
      this.thorBolts.push({ coreGeo, glowGeo, coreMesh, glowMesh, points: [], widthScale: 0.75 + Math.random() * 0.5 });
    }
    this.thorBranches = [];
    for (let i = 0; i < 6; i++) {
      const coreGeo = createRibbonGeometry(9);
      const glowGeo = createRibbonGeometry(9);
      const coreMesh = new THREE.Mesh(coreGeo, this.thorCoreMat);
      const glowMesh = new THREE.Mesh(glowGeo, this.thorGlowMat);
      coreMesh.frustumCulled = false;
      glowMesh.frustumCulled = false;
      this.thorGroup.add(glowMesh, coreMesh);
      this.thorBranches.push({ coreGeo, glowGeo, coreMesh, glowMesh, points: [] });
    }

    this.thorSparkCount = 44;
    this.thorSparkPos = new Float32Array(this.thorSparkCount * 3);
    this.thorSparkVel = Array.from({ length: this.thorSparkCount }, () => new THREE.Vector3());
    this.thorSparkLife = new Float32Array(this.thorSparkCount).map(() => Math.random());
    this.thorSparkGeo = new THREE.BufferGeometry();
    this.thorSparkGeo.setAttribute('position', new THREE.BufferAttribute(this.thorSparkPos, 3));
    this.thorSparkMat = new THREE.PointsMaterial({
      size: 0.01, map: this.sparkTex, color: new THREE.Color(0x52c8ff).multiplyScalar(2.1),
      transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    const pts = new THREE.Points(this.thorSparkGeo, this.thorSparkMat);
    pts.frustumCulled = false;
    this.thorGroup.add(pts);

    // 3-Way Swept Volumetric Cryogenic Steam Jet Plumes (smooth flowing GLSL frost mist, zero bead dots!)
    // Matches M4A1-Thor v5_anim_v2_storyboard F049 (magwell hiss), F084 (3-way swept vents), F096 (chamber + muzzle plume)
    this.thorCryoGroup = new THREE.Group();
    this.thorCryoGroup.visible = false;
    this.thorGroup.add(this.thorCryoGroup);

    const makeCryoPlumeMat = () => new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPower: { value: 0 },
        uSeed: { value: 0 }
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uPower;
        uniform float uSeed;
        varying vec2 vUv;

        float cryoNoise(vec2 p) {
          float n = sin(p.x * 5.2 + p.y * 2.7) * 0.5 + 0.5;
          float n2 = sin(p.x * 11.4 - p.y * 7.8 + 1.7) * 0.5 + 0.5;
          float n3 = sin(p.x * 21.0 + p.y * 15.3 - 0.9) * 0.5 + 0.5;
          return n * 0.52 + n2 * 0.32 + n3 * 0.16;
        }

        void main() {
          if (uPower <= 0.01) discard;
          // vUv.y = 0 at vent nozzle, 1 at trailing wispy tip; vUv.x = 0..1 across width
          float along = vUv.y;
          // Plume expands softly as cold gas bills outward from narrow nozzle to wide wispy cloud
          float halfW = mix(0.18, 0.50, pow(along, 0.65));
          float lat = abs(vUv.x - 0.5) / max(0.05, halfW);
          if (lat > 1.0) discard;

          float radialMask = pow(1.0 - lat * lat, 1.75);
          float lengthMask = smoothstep(0.0, 0.12, along) * pow(1.0 - along, 1.15);

          // Fast scrolling turbulent vapor wisps moving outward along +Y (nozzle -> tail)
          vec2 flowUv = vec2((vUv.x - 0.5) * 3.2, along * 3.4 - uTime * 3.8 + uSeed);
          float wisp1 = cryoNoise(flowUv);
          float wisp2 = cryoNoise(flowUv * 1.9 + vec2(uSeed * 2.1, -uTime * 2.4));
          float cloud = mix(0.42, 1.15, wisp1 * 0.65 + wisp2 * 0.35);

          // Crisp frosty-white nozzle core fading to icy electric-blue trailing mist
          float coreHot = exp(-pow(along / 0.28, 2.0)) * (1.0 - lat);
          vec3 iceMist = vec3(0.45, 0.78, 1.00);
          vec3 frostWhite = vec3(0.92, 0.98, 1.00);
          vec3 col = mix(iceMist, frostWhite, clamp(coreHot * 0.75 + wisp1 * 0.45, 0.0, 1.0));

          float alpha = clamp(radialMask * lengthMask * cloud * uPower * 0.62, 0.0, 0.78);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 0.92, alpha);
        }
      `,
      transparent: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    // Helper: create a 3-sheet crossed volumetric plume whose local +Y points along jet direction
    const buildCryoJet = (length, width, seed) => {
      const grp = new THREE.Group();
      const mat = makeCryoPlumeMat();
      mat.uniforms.uSeed.value = seed;
      for (let k = 0; k < 3; k++) {
        const geo = new THREE.PlaneGeometry(width, length, 1, 6);
        geo.translate(0, length * 0.5, 0);
        const m = new THREE.Mesh(geo, mat);
        m.rotation.y = (k * Math.PI) / 3;
        m.frustumCulled = false;
        grp.add(m);
      }
      this.thorCryoGroup.add(grp);
      return { grp, mat, baseLen: length };
    };

    // 5 exact cryogenic exhaust jets matching M4A1-Thor V5 storyboard:
    //  0: Left receiver swept vent (back-up-left)   1: Right receiver swept vent (back-up-right)
    //  2: Magwell lower hiss (down-back)            3: Right open-bolt chamber blast (-Z outward)
    //  4: Front suppressor muzzle plume (-X forward-up)
    this.thorCryoJets = {
      ventL:   buildCryoJet(0.18, 0.075, 1.1),
      ventR:   buildCryoJet(0.18, 0.075, 3.7),
      magwell: buildCryoJet(0.12, 0.072, 6.3),
      chamber: buildCryoJet(0.14, 0.068, 9.5),
      muzzle:  buildCryoJet(0.19, 0.064, 12.8)
    };
  }

  // ===== 2. MODAO QIANREN: Arc-Synced Micro Violet Starlight Sparks & Subtle Shadow Qi Motes =====
  // (No fake giant shard slabs! The 1,249 REAL 3D metallic crystal shards in Modao_Thousand_Shards
  //  now physically shatter and glow on the GPU; these delicate particles follow the exact curved whip arc.)
  _initModaoSystem() {
    this.modaoGroup = new THREE.Group();
    this.group.add(this.modaoGroup);

    this.modaoSparkCount = 64;
    this.modaoSparkPos = new Float32Array(this.modaoSparkCount * 3);
    this.modaoSparkMeta = Array.from({ length: this.modaoSparkCount }, (_, i) => ({
      u: 0.06 + Math.random() * 0.94,
      life: Math.random(),
      speed: 0.35 + Math.random() * 0.55,
      angle: Math.random() * Math.PI * 2,
      rad: 0.008 + Math.random() * 0.048,
      drift: (i % 2 === 0 ? 1 : -1) * (0.4 + Math.random() * 0.8),
      phase: Math.random() * Math.PI * 2
    }));
    this.modaoSparkGeo = new THREE.BufferGeometry();
    this.modaoSparkGeo.setAttribute('position', new THREE.BufferAttribute(this.modaoSparkPos, 3));
    this.modaoSparkMat = new THREE.PointsMaterial({
      size: 0.011, map: this.sparkTex, color: new THREE.Color(0x7c5cff).multiplyScalar(1.55),
      transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    const sparkPts = new THREE.Points(this.modaoSparkGeo, this.modaoSparkMat);
    sparkPts.frustumCulled = false;
    this.modaoGroup.add(sparkPts);

    // Whisper-thin dark-violet Qi motes drifting delicately along the fractured crystal arc
    this.modaoMistCount = 42;
    this.modaoMistPos = new Float32Array(this.modaoMistCount * 3);
    this.modaoMistMeta = Array.from({ length: this.modaoMistCount }, () => ({
      u: 0.08 + Math.random() * 0.92,
      life: Math.random(),
      driftY: 0.024 + Math.random() * 0.048,
      driftZ: (Math.random() - 0.5) * 0.032,
      swirl: Math.random() * Math.PI * 2
    }));
    this.modaoMistGeo = new THREE.BufferGeometry();
    this.modaoMistGeo.setAttribute('position', new THREE.BufferAttribute(this.modaoMistPos, 3));
    this.modaoMistMat = new THREE.PointsMaterial({
      size: 0.056, map: this.mistTex, color: new THREE.Color(0x6d28d9).multiplyScalar(1.08),
      transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    const mistPts = new THREE.Points(this.modaoMistGeo, this.modaoMistMat);
    mistPts.frustumCulled = false;
    this.modaoGroup.add(mistPts);
  }

  // ===== 3. HURRICANE DRAGON: Volumetric DragonFlame Jet + Molten Ember Shower =====
  _initDragonSystem() {
    this.dragonGroup = new THREE.Group();
    this.group.add(this.dragonGroup);

    // Multi-layered intersecting flame plume cones/planes shooting out of the underbarrel DragonFlame Launcher
    this.flameJetGroup = new THREE.Group();
    this.dragonGroup.add(this.flameJetGroup);

    this.flameOuterMat = new THREE.MeshBasicMaterial({
      map: this.flameTex,
      color: new THREE.Color(0xff5514).multiplyScalar(2.0),
      transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.flameCoreMat = new THREE.MeshBasicMaterial({
      map: this.flameTex,
      color: new THREE.Color(0xffe082).multiplyScalar(2.4),
      transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });

    // Build 4 crossed volumetric flame sheets aligned along -X (muzzle direction)
    this.flameSheets = [];
    for (let i = 0; i < 4; i++) {
      const geo = new THREE.PlaneGeometry(0.11, 0.34, 1, 8);
      // Shift so base is at y=0 and flame shoots toward +Y, then rotate to shoot along -X
      geo.translate(0, 0.17, 0);
      const mat = i < 2 ? this.flameOuterMat : this.flameCoreMat;
      const m = new THREE.Mesh(geo, mat);
      m.rotation.z = Math.PI / 2; // +Y -> -X
      m.rotation.x = (i * Math.PI) / 4;
      if (i >= 2) m.scale.set(0.55, 0.68, 0.55);
      m.frustumCulled = false;
      this.flameJetGroup.add(m);
      this.flameSheets.push({ mesh: m, baseScale: m.scale.clone(), phase: i * 1.4 });
    }

    // (Coaxial 8-segment molten drum turbine rings are now rendered by LivingWeaponEnergy in living_energy.js)
    this.dragonHeatRing = null;

    // 72 rushing molten embers spraying forward & upward from flame nozzle and quad barrels
    this.emberCount = 72;
    this.emberPos = new Float32Array(this.emberCount * 3);
    this.emberVel = Array.from({ length: this.emberCount }, () => new THREE.Vector3());
    this.emberLife = new Float32Array(this.emberCount).map(() => Math.random());
    this.emberGeo = new THREE.BufferGeometry();
    this.emberGeo.setAttribute('position', new THREE.BufferAttribute(this.emberPos, 3));
    this.emberMat = new THREE.PointsMaterial({
      size: 0.015, map: this.sparkTex, color: new THREE.Color(0xff8c24).multiplyScalar(2.3),
      transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    const embers = new THREE.Points(this.emberGeo, this.emberMat);
    embers.frustumCulled = false;
    this.dragonGroup.add(embers);
  }

  // ===== 4. LUCIA (明煌耀日): Counter-Rotating Solar Corona Rings + Floating Radiant Feathers =====
  _initLuciaSystem() {
    this.luciaGroup = new THREE.Group();
    this.group.add(this.luciaGroup);

    this.solarRingOuterMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xf59e0b).multiplyScalar(1.28),
      transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.solarRingInnerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xfde68a).multiplyScalar(1.32),
      transparent: true, opacity: 0.44, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });

    // Dual counter-rotating 3D halo assembly anchored on the SolarCore / Drum
    this.solarHaloGroup = new THREE.Group();
    this.luciaGroup.add(this.solarHaloGroup);

    this.haloRing1 = new THREE.Mesh(new THREE.RingGeometry(0.118, 0.1215, 72), this.solarRingOuterMat);
    this.haloRing2 = new THREE.Mesh(new THREE.RingGeometry(0.086, 0.0888, 56, 1, 0, Math.PI * 1.45), this.solarRingInnerMat);
    this.haloRing3 = new THREE.Mesh(new THREE.RingGeometry(0.142, 0.1446, 72, 1, 0, Math.PI * 0.85), this.solarRingOuterMat);
    // Add 12 delicate sun-ray ticks around haloRing1
    const tickGeo = new THREE.PlaneGeometry(0.0022, 0.015);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tick = new THREE.Mesh(tickGeo, this.solarRingInnerMat);
      tick.position.set(Math.cos(a) * 0.128, Math.sin(a) * 0.128, 0);
      tick.rotation.z = a - Math.PI / 2;
      this.haloRing1.add(tick);
    }
    this.solarHaloGroup.add(this.haloRing1, this.haloRing2, this.haloRing3);

    // 38 graceful floating radiant golden-white angelic feathers
    const featherGeo = createFeatherGeometry();
    this.featherMatGold = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xfbbf24).multiplyScalar(1.38),
      transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.featherMatIvory = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xfff4d6).multiplyScalar(1.28),
      transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });

    this.feathers = [];
    for (let i = 0; i < 38; i++) {
      const mesh = new THREE.Mesh(featherGeo, i % 2 === 0 ? this.featherMatGold : this.featherMatIvory);
      mesh.frustumCulled = false;
      this.luciaGroup.add(mesh);
      this.feathers.push({
        mesh,
        life: Math.random(),
        startOffset: new THREE.Vector3((Math.random() - 0.5) * 0.75, (Math.random() - 0.3) * 0.22, (Math.random() - 0.5) * 0.28),
        riseSpeed: 0.045 + Math.random() * 0.055,
        swayFreq: 1.4 + Math.random() * 1.6,
        swayAmp: 0.015 + Math.random() * 0.025,
        scale: 0.016 + Math.random() * 0.018,
        phase: Math.random() * Math.PI * 2
      });
    }

    // Golden solar stardust motes
    this.luciaDustCount = 45;
    this.luciaDustPos = new Float32Array(this.luciaDustCount * 3);
    this.luciaDustMeta = Array.from({ length: this.luciaDustCount }, () => ({
      life: Math.random(),
      ox: (Math.random() - 0.5) * 0.8,
      oy: (Math.random() - 0.4) * 0.26,
      oz: (Math.random() - 0.5) * 0.28
    }));
    this.luciaDustGeo = new THREE.BufferGeometry();
    this.luciaDustGeo.setAttribute('position', new THREE.BufferAttribute(this.luciaDustPos, 3));
    this.luciaDustMat = new THREE.PointsMaterial({
      size: 0.011, map: this.sparkTex, color: new THREE.Color(0xfef08a).multiplyScalar(2.1),
      transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    const dust = new THREE.Points(this.luciaDustGeo, this.luciaDustMat);
    dust.frustumCulled = false;
    this.luciaGroup.add(dust);

    // DawnFeather Golden Plasma Crescent Slash Wave (matches Lucia v10_showcase_contact_sheet Panel 2!)
    this.luciaSlashMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPower: { value: 0 },
        uIntensity: { value: 1.0 }
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uPower;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          if (uPower <= 0.01) discard;
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0 || r < 0.35) discard;
          // Forward-sweeping crescent oriented toward -X (left in UV space: p.x < 0)
          float ang = atan(p.y, -p.x);
          float arcMask = smoothstep(2.05, 0.55, abs(ang));
          // Tapered sharp crescent ring thickness: thick at leading -X apex, razor-thin at tips
          float outerR = 0.92;
          float innerR = mix(0.60, 0.90, clamp(abs(ang) / 1.95, 0.0, 1.0));
          float bladeMask = smoothstep(innerR - 0.06, innerR + 0.08, r) * smoothstep(outerR + 0.04, outerR - 0.05, r);
          float rimHot = exp(-pow((r - outerR + 0.04) / 0.055, 2.0));
          float flow = 0.78 + 0.28 * sin(ang * 6.0 - uTime * 9.0 + r * 12.0);
          float e = (bladeMask * 0.85 + rimHot * 1.15) * arcMask * flow * uPower;
          if (e < 0.02) discard;
          vec3 amber = vec3(1.0, 0.56, 0.08);
          vec3 sunCore = vec3(1.0, 0.95, 0.74);
          vec3 col = mix(amber, sunCore, clamp(rimHot * 0.85 + bladeMask * 0.3, 0.0, 1.0));
          gl_FragColor = vec4(col * 1.42, clamp(e * 0.88 * uIntensity, 0.0, 0.95));
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.luciaSlashArc = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), this.luciaSlashMat);
    this.luciaSlashArc.rotation.x = -Math.PI / 2; // Lies cleanly in horizontal XZ plane around underbarrel blade!
    this.luciaSlashArc.frustumCulled = false;
    this.luciaSlashArc.visible = false;
    this.luciaGroup.add(this.luciaSlashArc);

    // Subtle Rotating Golden Astrolabe Showcase Floor Rings (matches Lucia v10_showcase_contact_sheet Panels 2 & 9!)
    this.luciaFloorGroup = new THREE.Group();
    this.luciaFloorMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xf59e0b).multiplyScalar(1.15),
      transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    const fRingA = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.468, 96), this.luciaFloorMat);
    const fRingB = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.326, 72, 1, 0, Math.PI * 1.65), this.luciaFloorMat);
    const fRingC = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.585, 96, 1, 0, Math.PI * 1.2), this.luciaFloorMat);
    fRingA.rotation.x = -Math.PI / 2;
    fRingB.rotation.x = -Math.PI / 2;
    fRingC.rotation.x = -Math.PI / 2;
    this.luciaFloorRings = [fRingA, fRingB, fRingC];
    this.luciaFloorGroup.add(fRingA, fRingB, fRingC);
    this.luciaGroup.add(this.luciaFloorGroup);
  }

  // ===== 5. TACTICAL OPTIC / GENERIC: Laser Sight Beam + Holographic Scan Frame =====
  _initOpticSystem() {
    this.opticGroup = new THREE.Group();
    this.group.add(this.opticGroup);

    // Razor-thin precision laser sight beam projecting out of lens along -X (firearms standard!)
    const beamGeo = new THREE.CylinderGeometry(0.00018, 0.00042, 0.105, 10, 1, true);
    beamGeo.rotateZ(Math.PI / 2);
    beamGeo.translate(-0.0525, 0, 0);
    this.opticBeamMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x22d3ee).multiplyScalar(1.25),
      transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.opticBeam = new THREE.Mesh(beamGeo, this.opticBeamMat);
    this.opticGroup.add(this.opticBeam);

    // Crisp razor-thin red tactical laser core
    const redGeo = new THREE.CylinderGeometry(0.00010, 0.00010, 0.105, 8, 1, true);
    redGeo.rotateZ(Math.PI / 2);
    redGeo.translate(-0.0525, 0, 0);
    this.opticRedMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff3b30).multiplyScalar(1.85),
      transparent: true, opacity: 0.90, blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.opticRedCore = new THREE.Mesh(redGeo, this.opticRedMat);
    this.opticGroup.add(this.opticRedCore);

    // Glowing holographic target dot traveling on the scan plane
    this.opticTargetDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.0011, 10, 10),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xff453a).multiplyScalar(1.9),
        transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false
      })
    );
    this.opticGroup.add(this.opticTargetDot);

    // Sweeping holographic scan frame ahead of the optic window
    const framePts = [
      new THREE.Vector3(0, -0.009, -0.011),
      new THREE.Vector3(0,  0.009, -0.011),
      new THREE.Vector3(0,  0.009,  0.011),
      new THREE.Vector3(0, -0.009,  0.011),
      new THREE.Vector3(0, -0.009, -0.011)
    ];
    const frameGeo = new THREE.BufferGeometry().setFromPoints(framePts);
    this.opticScanMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0x38bdf8).multiplyScalar(1.55),
      transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending
    });
    this.opticScanFrame = new THREE.Line(frameGeo, this.opticScanMat);
    this.opticGroup.add(this.opticScanFrame);
  }

  // ---------------------------------------------------------------------------
  // Controls & Binding
  // ---------------------------------------------------------------------------
  applyPreset(key) {
    this.presetKey = FX_PRESETS[key] ? key : 'thor';
    this.thorGroup.visible   = (this.presetKey === 'thor');
    this.modaoGroup.visible  = (this.presetKey === 'modao');
    this.dragonGroup.visible = (this.presetKey === 'dragon');
    this.luciaGroup.visible  = (this.presetKey === 'lucia');
    this.opticGroup.visible  = (this.presetKey === 'optic');
    this._applyIntensity();
  }

  _applyIntensity() {
    const k = this.intensity;
    this.thorGlowMat.opacity = THREE.MathUtils.clamp(0.24 * k + 0.08, 0.08, 0.55);
    this.thorCoreMat.opacity = THREE.MathUtils.clamp(0.74 * k + 0.16, 0.2, 0.96);
    this.modaoSparkMat.opacity = THREE.MathUtils.clamp(0.56 * k + 0.20, 0.15, 0.92);
    this.modaoMistMat.opacity = THREE.MathUtils.clamp(0.14 * k + 0.06, 0.04, 0.30);
    this.flameOuterMat.opacity = THREE.MathUtils.clamp(0.58 * k + 0.18, 0.15, 0.95);
    this.flameCoreMat.opacity = THREE.MathUtils.clamp(0.68 * k + 0.20, 0.2, 0.98);
    this.solarRingOuterMat.opacity = THREE.MathUtils.clamp(0.38 * k + 0.14, 0.12, 0.68);
    this.solarRingInnerMat.opacity = THREE.MathUtils.clamp(0.32 * k + 0.12, 0.10, 0.60);
    this.featherMatGold.opacity = THREE.MathUtils.clamp(0.62 * k + 0.20, 0.2, 0.94);
    this.opticBeamMat.opacity = THREE.MathUtils.clamp(0.20 * k + 0.08, 0.06, 0.42);
  }

  setIntensity(val) {
    this.intensity = val;
    this._applyIntensity();
  }

  setAnimBoost(val) {
    this.animBoost = THREE.MathUtils.clamp(val || 0, 0, 1);
  }

  setModaoState(st) {
    this.modaoState = st || null;
  }

  setThorState(st) {
    this.thorState = st || null;
  }

  setLuciaState(st) {
    this.luciaState = st || null;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    this.group.visible = this.enabled;
    if (this.enabled) this._accum = 999;
  }

  bindModel(parts, modelCenter, modelRadius, autoPresetKey) {
    this.parts = parts || [];
    this.modelCenter.copy(modelCenter);
    this.modelRadius = Math.max(0.02, modelRadius);
    this.thorSparkMat.size = Math.max(0.0025, this.modelRadius * 0.018);
    this.modaoSparkMat.size = Math.max(0.0035, this.modelRadius * 0.022);
    this.modaoMistMat.size = Math.max(0.014, this.modelRadius * 0.072);
    this.emberMat.size = Math.max(0.004, this.modelRadius * 0.024);
    this.luciaDustMat.size = Math.max(0.003, this.modelRadius * 0.018);
    if (autoPresetKey && FX_PRESETS[autoPresetKey]) {
      this.applyPreset(autoPresetKey);
    }
    this._accum = 999;
  }

  _findPartBox(substrList) {
    const lowerSubs = substrList.map((s) => s.toLowerCase());
    for (const part of this.parts) {
      if (!part.visible) continue;
      const n = (part.name || '').toLowerCase();
      if (lowerSubs.some((s) => n.includes(s))) {
        const box = new THREE.Box3().setFromObject(part.obj);
        if (!box.isEmpty()) return box;
      }
    }
    return null;
  }

  _findPartPoint(substrList, offsetFrac = [0, 0, 0]) {
    const box = this._findPartBox(substrList);
    if (!box) return null;
    const c = new THREE.Vector3();
    const sz = new THREE.Vector3();
    box.getCenter(c);
    box.getSize(sz);
    c.x += sz.x * offsetFrac[0];
    c.y += sz.y * offsetFrac[1];
    c.z += sz.z * offsetFrac[2];
    return c;
  }

  // ---------------------------------------------------------------------------
  // Per-Frame Update Dispatch
  // ---------------------------------------------------------------------------
  update(dt, camera) {
    if (!this.enabled || !this.parts.length) return;
    this._time += dt;

    if (this.presetKey === 'thor') this._updateThor(dt, camera);
    else if (this.presetKey === 'modao') this._updateModao(dt);
    else if (this.presetKey === 'dragon') this._updateDragon(dt);
    else if (this.presetKey === 'lucia') this._updateLucia(dt);
    else if (this.presetKey === 'optic') this._updateOptic(dt);
  }

  _updateThor(dt, camera) {
    const refresh = this._reducedMotion ? 0.55 : 0.056;
    this._accum += dt;
    if (this._accum >= refresh) {
      this._accum = 0;
      const pairs = [];
      const reactorL = this._findPartPoint(['reactor_ring', 'reactor_lens'], [0, 0.05, 0.48]);
      const beastRear = this._findPartPoint(['beast_head_armor'], [0.35, 0.12, 0.42]);
      const upperStrip = this._findPartPoint(['upper_light_strips', 'carry_handle'], [0, -0.1, 0.35]);
      const beastFront = this._findPartPoint(['beast_head_armor'], [-0.42, 0.08, 0.36]);
      const beastRight = this._findPartPoint(['beast_head_armor'], [-0.15, 0.15, -0.45]);
      const eyes = this._findPartPoint(['dragon_eyes_glow', 'dragon_eye'], [0, 0.12, 0.38]);
      const snout = this._findPartPoint(['snout_blade', 'front_sight'], [0, 0.15, 0.1]);
      const supp = this._findPartPoint(['suppressor'], [0.3, 0.15, 0.15]);
      const stock = this._findPartPoint(['buttstock'], [-0.32, 0.22, 0.32]);
      const stockTail = this._findPartPoint(['buttstock'], [0.32, 0.15, -0.25]);
      const recRight = this._findPartPoint(['receiver_right'], [0.05, 0.15, -0.46]);

      if (reactorL && beastRear) pairs.push([reactorL, beastRear, new THREE.Vector3(0, 0.3, 1)]);
      if (beastRear && (eyes || beastFront)) pairs.push([beastRear, eyes || beastFront, new THREE.Vector3(0, 0.6, 0.8)]);
      if ((eyes || beastFront) && (snout || supp)) pairs.push([eyes || beastFront, snout || supp, new THREE.Vector3(0, 0.8, 0.5)]);
      if (reactorL && stock) pairs.push([reactorL, stock, new THREE.Vector3(0, 0.4, 0.9)]);
      if (upperStrip && beastRight) pairs.push([upperStrip, beastRight, new THREE.Vector3(0, 0.7, -0.7)]);
      if (recRight && stockTail) pairs.push([recRight, stockTail, new THREE.Vector3(0, 0.5, -0.9)]);

      if (pairs.length < 2) {
        const c = this.modelCenter, r = this.modelRadius;
        pairs.push(
          [c.clone().add(new THREE.Vector3(-r * 0.55, r * 0.1, r * 0.2)), c.clone().add(new THREE.Vector3(0, r * 0.22, r * 0.25)), new THREE.Vector3(0, 0.6, 0.8)],
          [c.clone().add(new THREE.Vector3(0, r * 0.22, r * 0.25)), c.clone().add(new THREE.Vector3(r * 0.55, r * 0.1, -r * 0.18)), new THREE.Vector3(0, 0.7, -0.6)]
        );
      }

      const j = this.modelRadius * 0.025;
      for (let i = 0; i < this.thorBolts.length; i++) {
        const b = this.thorBolts[i];
        if (i < pairs.length) {
          const [pA, pB, arch] = pairs[i];
          const s = pA.clone().add(new THREE.Vector3((Math.random() - 0.5) * j, (Math.random() - 0.5) * j, (Math.random() - 0.5) * j));
          const e = pB.clone().add(new THREE.Vector3((Math.random() - 0.5) * j, (Math.random() - 0.5) * j, (Math.random() - 0.5) * j));
          b.points = buildLightningPath(s, e, 16, 0.052 * (0.75 + 0.45 * this.intensity), arch);
          b.coreMesh.visible = true;
          b.glowMesh.visible = true;
        } else {
          b.coreMesh.visible = false;
          b.glowMesh.visible = false;
        }
      }
      for (let i = 0; i < this.thorBranches.length; i++) {
        const br = this.thorBranches[i];
        const parent = this.thorBolts[i % Math.max(1, pairs.length)];
        if (parent && parent.coreMesh.visible && parent.points.length > 6 && Math.random() < 0.72) {
          const start = parent.points[3 + Math.floor(Math.random() * (parent.points.length - 6))].clone();
          const len = this.modelRadius * (0.075 + Math.random() * 0.12);
          const dir = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.25) * 0.9, Math.random() - 0.5).normalize();
          br.points = buildLightningPath(start, start.clone().addScaledVector(dir, len), 8, 0.06, null);
          br.coreMesh.visible = true;
          br.glowMesh.visible = true;
        } else {
          br.coreMesh.visible = false;
          br.glowMesh.visible = false;
        }
      }
    }

    const baseW = Math.max(0.00035, this.modelRadius * 0.0017) * (0.72 + 0.38 * this.intensity + 0.35 * this.animBoost);
    for (const b of this.thorBolts) {
      if (!b.coreMesh.visible || b.points.length < 2) continue;
      updateRibbonGeometry(b.coreGeo, b.points, camera.position, baseW * b.widthScale);
      updateRibbonGeometry(b.glowGeo, b.points, camera.position, baseW * 2.4 * b.widthScale);
    }
    for (const br of this.thorBranches) {
      if (!br.coreMesh.visible || br.points.length < 2) continue;
      updateRibbonGeometry(br.coreGeo, br.points, camera.position, baseW * 0.58);
      updateRibbonGeometry(br.glowGeo, br.points, camera.position, baseW * 1.9);
    }

    if (!this._reducedMotion) {
      const arr = this.thorSparkGeo.attributes.position.array;
      for (let i = 0; i < this.thorSparkCount; i++) {
        this.thorSparkLife[i] += dt * (0.7 + (i % 5) * 0.16);
        if (this.thorSparkLife[i] >= 1.0) {
          this.thorSparkLife[i] = 0;
          const b = this.thorBolts[i % 4];
          const o = (b && b.points.length > 0) ? b.points[Math.floor(Math.random() * b.points.length)] : this.modelCenter;
          arr[i * 3 + 0] = o.x + (Math.random() - 0.5) * this.modelRadius * 0.08;
          arr[i * 3 + 1] = o.y + (Math.random() - 0.5) * this.modelRadius * 0.08;
          arr[i * 3 + 2] = o.z + (Math.random() - 0.5) * this.modelRadius * 0.08;
          this.thorSparkVel[i].set((Math.random() - 0.5) * 0.14, 0.08 + Math.random() * 0.16, (Math.random() - 0.5) * 0.14);
        } else {
          arr[i * 3 + 0] += this.thorSparkVel[i].x * dt;
          arr[i * 3 + 1] += this.thorSparkVel[i].y * dt;
          arr[i * 3 + 2] += this.thorSparkVel[i].z * dt;
        }
      }
      this.thorSparkGeo.attributes.position.needsUpdate = true;
    }

    // Update 3-Way Swept Volumetric Cryogenic Steam Plumes (smooth flowing frost vapor, zero dots!)
    const st = this.thorState;
    const seamHiss = st ? st.seamHiss : 0;
    const ventJets = st ? st.ventJets : 0;
    const muzzlePlume = st ? st.muzzlePlume : 0;
    const maxCryo = Math.max(seamHiss, ventJets, muzzlePlume);

    if (maxCryo > 0.015) {
      this.thorCryoGroup.visible = true;
      const t = this._reducedMotion ? 0 : this._time;
      const upAxis = new THREE.Vector3(0, 1, 0);
      const orientJet = (jet, origin, dirVec, power) => {
        if (power <= 0.015) {
          jet.grp.visible = false;
          jet.mat.uniforms.uPower.value = 0;
          return;
        }
        jet.grp.visible = true;
        jet.grp.position.copy(origin);
        const dir = dirVec.clone().normalize();
        jet.grp.quaternion.setFromUnitVectors(upAxis, dir);
        const lenScale = (0.58 + 0.55 * power) * (0.85 + 0.25 * this.intensity);
        const widScale = (0.72 + 0.36 * power) * (0.85 + 0.20 * this.intensity);
        jet.grp.scale.set(widScale, lenScale, widScale);
        jet.mat.uniforms.uTime.value = t;
        jet.mat.uniforms.uPower.value = power * THREE.MathUtils.clamp(0.75 + 0.3 * this.intensity, 0.5, 1.25);
      };

      const pRecL = this._findPartPoint(['reactor_ring', 'receiver_left'], [0.08, 0.28, 0.45]) || this.modelCenter;
      const pRecR = this._findPartPoint(['receiver_right'], [0.05, 0.28, -0.45]) || this.modelCenter;
      const pMag = this._findPartPoint(['magwell_red', 'receiver_left'], [-0.30, -0.42, 0.0]) || this.modelCenter;
      const pBolt = this._findPartPoint(['chamber_bolt'], [0.05, 0.08, -0.45]) || this.modelCenter;
      const suppBox = this._findPartBox(['suppressor']);
      const pMuz = suppBox
        ? new THREE.Vector3(suppBox.min.x - 0.002, (suppBox.min.y + suppBox.max.y) * 0.5, (suppBox.min.z + suppBox.max.z) * 0.5)
        : this.modelCenter;

      orientJet(this.thorCryoJets.ventL,   pRecL, new THREE.Vector3(0.82, 0.46, 0.38),  ventJets);
      orientJet(this.thorCryoJets.ventR,   pRecR, new THREE.Vector3(0.82, 0.46, -0.38), ventJets);
      orientJet(this.thorCryoJets.magwell, pMag,  new THREE.Vector3(0.32, -0.88, 0.18), seamHiss);
      orientJet(this.thorCryoJets.chamber, pBolt, new THREE.Vector3(0.45, 0.34, -0.82), ventJets);
      orientJet(this.thorCryoJets.muzzle,  pMuz,  new THREE.Vector3(-0.92, 0.34, 0.04), muzzlePlume);
    } else {
      this.thorCryoGroup.visible = false;
    }
  }

  _updateModao(dt) {
    // Follow the exact live curved whip arc of the 1,249 real shattered shards!
    const bladeBox = this._findPartBox(['thousand_shards']) || new THREE.Box3().setFromCenterAndSize(
      this.modelCenter,
      new THREE.Vector3(this.modelRadius * 1.3, this.modelRadius * 0.08, this.modelRadius * 0.04)
    );
    const bladeCenter = new THREE.Vector3();
    const bladeSize = new THREE.Vector3();
    bladeBox.getCenter(bladeCenter);
    bladeBox.getSize(bladeSize);

    const st = this.modaoState;
    const shatter = st ? st.shatter : 0;
    const whipBend = st ? st.whipBend : 0;
    const sheathX = st ? st.sheathMouthX : -0.96;
    // Hide sparks when fully sheathed inside the black scabbard (F001-F016)
    const exposedFrac = THREE.MathUtils.clamp((-0.05 - sheathX) / 0.82, 0, 1);
    const activeVis = exposedFrac > 0.03;
    this.modaoGroup.visible = this.enabled && this.presetKey === 'modao' && activeVis;
    if (!activeVis) return;

    const lenX = Math.max(0.15, bladeSize.x);
    const rootWorldX = bladeBox.max.x; // S-curve demon root end (+X end of shards box)
    const t = this._reducedMotion ? 0 : this._time;

    // Helper: map normalized blade coordinate u in [0, 1] onto the exact live GN_Modao_Shatter whip arc
    const arcPoint = (u, out) => {
      const restX = rootWorldX - u * lenX;
      const ext = shatter * 0.62 * Math.pow(u, 1.12);
      const whipPow = Math.pow(u, 1.88);
      const bendY = whipBend * 0.37 * whipPow;
      const arcPullX = whipBend * 0.072 * whipPow;
      const bendZ = whipBend * 0.042 * Math.sin(u * Math.PI) * (0.35 + 0.65 * u);
      out.set(restX - ext + arcPullX, bladeCenter.y + bendY, bladeCenter.z + bendZ);
      return out;
    };

    const tmp = new THREE.Vector3();
    const spArr = this.modaoSparkGeo.attributes.position.array;
    const spreadScale = 0.35 + shatter * 1.55;
    for (let i = 0; i < this.modaoSparkCount; i++) {
      const s = this.modaoSparkMeta[i];
      if (!this._reducedMotion) s.life += dt * s.speed;
      if (s.life >= 1.0) s.life -= 1.0;
      const u = THREE.MathUtils.clamp(s.u * exposedFrac, 0.02, 1.0);
      arcPoint(u, tmp);
      const ang = s.angle + t * s.drift + s.life * 2.4;
      const r = s.rad * spreadScale * (0.3 + 0.9 * u) * (0.65 + 0.5 * Math.sin(s.life * Math.PI));
      spArr[i * 3 + 0] = tmp.x + Math.sin(t * 1.7 + s.phase) * 0.015 * spreadScale;
      spArr[i * 3 + 1] = tmp.y + Math.sin(ang) * r + s.life * 0.018 * (0.4 + shatter);
      spArr[i * 3 + 2] = tmp.z + Math.cos(ang) * r;
    }
    this.modaoSparkGeo.attributes.position.needsUpdate = true;

    const mArr = this.modaoMistGeo.attributes.position.array;
    for (let i = 0; i < this.modaoMistCount; i++) {
      const m = this.modaoMistMeta[i];
      if (!this._reducedMotion) m.life += dt * 0.36;
      if (m.life >= 1.0) m.life -= 1.0;
      const u = THREE.MathUtils.clamp(m.u * exposedFrac, 0.04, 1.0);
      arcPoint(u, tmp);
      mArr[i * 3 + 0] = tmp.x + Math.sin(t * 1.1 + m.swirl) * 0.018;
      mArr[i * 3 + 1] = tmp.y + (m.life - 0.3) * m.driftY * (0.7 + shatter * 1.1);
      mArr[i * 3 + 2] = tmp.z + Math.cos(t * 1.4 + m.swirl) * (0.012 + Math.abs(m.driftZ)) * spreadScale;
    }
    this.modaoMistGeo.attributes.position.needsUpdate = true;
  }

  _updateDragon(dt) {
    // Anchor flame jet directly to underbarrel DragonFlame Launcher front nozzle!
    const launcherBox = this._findPartBox(['dragonflame_launcher']);
    const drumBox = this._findPartBox(['rotarydrum_cage', 'rotarydrum_8shells']);
    const nozzle = new THREE.Vector3();
    if (launcherBox) {
      launcherBox.getCenter(nozzle);
      nozzle.x = launcherBox.min.x + 0.008; // Front muzzle of DragonFlame launcher (-X)
    } else {
      nozzle.copy(this.modelCenter).add(new THREE.Vector3(-this.modelRadius * 0.72, -this.modelRadius * 0.1, 0));
    }
    this.flameJetGroup.position.copy(nozzle);

    const t = this._reducedMotion ? 0 : this._time;
    const surge = 0.85 + 0.30 * this.intensity + this.animBoost * 0.95;
    for (const f of this.flameSheets) {
      const flickerL = 0.88 + 0.22 * Math.sin(t * 28.0 + f.phase) + 0.10 * Math.cos(t * 43.0 + f.phase * 2.1);
      const flickerW = 0.90 + 0.18 * Math.cos(t * 24.0 + f.phase);
      f.mesh.scale.set(
        f.baseScale.x * flickerW * (0.85 + 0.25 * this.intensity),
        f.baseScale.y * flickerL * surge,
        f.baseScale.z * flickerW
      );
    }

    // Coaxial drum turbine shader lives in LivingWeaponEnergy (properly aligned to drum X-axis YZ faces)

    // Rushing molten ember sparks shooting out from nozzle + rising along quad barrels
    const arr = this.emberGeo.attributes.position.array;
    for (let i = 0; i < this.emberCount; i++) {
      if (!this._reducedMotion) this.emberLife[i] += dt * (0.75 + (i % 6) * 0.18);
      if (this.emberLife[i] >= 1.0) {
        this.emberLife[i] = 0;
        const fromNozzle = i < this.emberCount * 0.72;
        if (fromNozzle) {
          arr[i * 3 + 0] = nozzle.x - Math.random() * 0.05;
          arr[i * 3 + 1] = nozzle.y + (Math.random() - 0.5) * 0.035;
          arr[i * 3 + 2] = nozzle.z + (Math.random() - 0.5) * 0.035;
          this.emberVel[i].set(
            -(0.32 + Math.random() * 0.45) * surge,
            0.06 + (Math.random() - 0.2) * 0.18,
            (Math.random() - 0.5) * 0.16
          );
        } else {
          const ox = this.modelCenter.x + (Math.random() - 0.65) * this.modelRadius * 0.9;
          arr[i * 3 + 0] = ox;
          arr[i * 3 + 1] = this.modelCenter.y + (Math.random() - 0.4) * 0.12;
          arr[i * 3 + 2] = this.modelCenter.z + (Math.random() - 0.5) * 0.14;
          this.emberVel[i].set(-0.08, 0.12 + Math.random() * 0.16, (Math.random() - 0.5) * 0.08);
        }
      } else if (!this._reducedMotion) {
        arr[i * 3 + 0] += this.emberVel[i].x * dt;
        arr[i * 3 + 1] += this.emberVel[i].y * dt;
        arr[i * 3 + 2] += this.emberVel[i].z * dt;
        this.emberVel[i].y += 0.12 * dt; // warm thermal buoyancy
      }
    }
    this.emberGeo.attributes.position.needsUpdate = true;
  }

  _updateLucia(dt) {
    // Anchor dual counter-rotating Solar Corona Halo Rings to SolarCore / Rotary Drum
    const corePos = this._findPartPoint(['solarcore_holo', 'drum_gold', 'solarcore_shellglow'], [0, 0.04, 0]) || this.modelCenter;
    this.solarHaloGroup.position.copy(corePos);

    const t = this._reducedMotion ? 0 : this._time;
    const haloScale = (0.92 + 0.15 * this.intensity + this.animBoost * 0.24) * (this.modelRadius / 0.48);
    this.solarHaloGroup.scale.setScalar(haloScale);

    // Graceful tilted celestial astrolabe orbits wrapping horizontally/diagonally around the weapon
    this.haloRing1.rotation.set(Math.PI * 0.36, -0.25, t * 0.55);
    this.haloRing2.rotation.set(-Math.PI * 0.30, 0.38, -t * 0.95);
    this.haloRing3.rotation.set(Math.PI * 0.46, t * 0.38, 0.25);

    // Floating sunlit golden-white feathers drifting gracefully upward
    const c = this.modelCenter;
    const scaleFactor = this.modelRadius / 0.48;
    for (const f of this.feathers) {
      if (!this._reducedMotion) f.life += dt * 0.24;
      if (f.life >= 1.0) f.life -= 1.0;
      const swayX = Math.sin(t * f.swayFreq + f.phase) * f.swayAmp;
      const swayZ = Math.cos(t * f.swayFreq * 0.85 + f.phase) * f.swayAmp;
      const yRise = (f.life - 0.25) * 0.34 * (1.0 + this.animBoost * 0.45);
      f.mesh.position.set(
        c.x + f.startOffset.x * scaleFactor + swayX,
        c.y + f.startOffset.y * scaleFactor + yRise * scaleFactor,
        c.z + f.startOffset.z * scaleFactor + swayZ
      );
      // Fade scale softly at birth & vanish
      const env = Math.sin(f.life * Math.PI);
      f.mesh.scale.setScalar(f.scale * scaleFactor * (0.45 + 0.75 * env) * (0.8 + 0.3 * this.intensity));
      f.mesh.rotation.set(
        0.5 * Math.sin(t * 1.4 + f.phase),
        t * 0.9 + f.phase,
        0.4 * Math.cos(t * 1.1 + f.phase)
      );
    }

    const arr = this.luciaDustGeo.attributes.position.array;
    for (let i = 0; i < this.luciaDustCount; i++) {
      const d = this.luciaDustMeta[i];
      if (!this._reducedMotion) d.life += dt * 0.32;
      if (d.life >= 1.0) d.life -= 1.0;
      arr[i * 3 + 0] = c.x + d.ox * scaleFactor + Math.sin(t + i) * 0.015;
      arr[i * 3 + 1] = c.y + (d.oy + (d.life - 0.3) * 0.25) * scaleFactor;
      arr[i * 3 + 2] = c.z + d.oz * scaleFactor + Math.cos(t * 0.9 + i) * 0.015;
    }
    this.luciaDustGeo.attributes.position.needsUpdate = true;

    // Update DawnFeather Golden Plasma Crescent Slash Wave (matches Lucia V10 Panel 2!)
    const lSt = this.luciaState;
    const slashPower = lSt ? lSt.slashWave : 0;
    if (slashPower > 0.015) {
      const bladeBox = this._findPartBox(['dawnfeather', 'launcher_ivory']) || null;
      const slashCenter = new THREE.Vector3();
      if (bladeBox) {
        bladeBox.getCenter(slashCenter);
        slashCenter.x = bladeBox.min.x + 0.095;
        slashCenter.y = bladeBox.min.y + 0.012;
      } else {
        slashCenter.copy(c).add(new THREE.Vector3(-this.modelRadius * 0.55, -this.modelRadius * 0.22, 0));
      }
      this.luciaSlashArc.position.copy(slashCenter);
      const sc = (0.72 + slashPower * 0.58) * scaleFactor;
      this.luciaSlashArc.scale.set(sc * 1.18, sc * 0.92, 1);
      this.luciaSlashArc.rotation.z = Math.sin(t * 2.2) * 0.08;
      this.luciaSlashMat.uniforms.uTime.value = t;
      this.luciaSlashMat.uniforms.uPower.value = slashPower;
      this.luciaSlashMat.uniforms.uIntensity.value = this.intensity;
      this.luciaSlashArc.visible = true;
    } else {
      this.luciaSlashArc.visible = false;
    }

    // Update Rotating Golden Astrolabe Showcase Floor Rings (at Y = 0.002)
    this.luciaFloorGroup.position.set(c.x, 0.002, c.z);
    this.luciaFloorGroup.scale.setScalar(scaleFactor);
    this.luciaFloorRings[0].rotation.z = t * 0.22;
    this.luciaFloorRings[1].rotation.z = -t * 0.36;
    this.luciaFloorRings[2].rotation.z = t * 0.16;
    this.luciaFloorMat.opacity = THREE.MathUtils.clamp((0.26 + this.animBoost * 0.22) * this.intensity, 0.10, 0.58);
  }

  _updateOptic(dt) {
    const lensPos = this._findPartPoint(['reticle_cyan', 'optical_lens'], [-0.4, 0, 0]) || this.modelCenter;
    this.opticBeam.position.copy(lensPos);
    this.opticRedCore.position.copy(lensPos);
    const s = Math.max(0.4, this.modelRadius / 0.048);
    this.opticBeam.scale.set(s * (0.9 + 0.25 * this.intensity), s, s);
    this.opticRedCore.scale.set(s * (0.9 + 0.25 * this.intensity), s, s);

    const t = this._reducedMotion ? 0.5 : (this._time * 0.72) % 1.0;
    const scanDist = -(0.008 + t * 0.048) * s;
    this.opticScanFrame.position.copy(lensPos).add(new THREE.Vector3(scanDist, 0, 0));
    this.opticScanFrame.scale.setScalar(s * (0.85 + t * 0.48));
    this.opticScanMat.opacity = (1.0 - t) * 0.78 * this.intensity;
    this.opticTargetDot.position.copy(lensPos).add(new THREE.Vector3(scanDist, 0, 0));
    this.opticTargetDot.scale.setScalar(s * (0.9 + 0.25 * Math.sin(this._time * 12)));
  }
}
