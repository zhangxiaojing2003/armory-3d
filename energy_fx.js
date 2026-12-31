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
  mjolnir:      { label: '雷神之锤 · 阿斯加德雷暴' },
  stormbreaker: { label: '风暴战斧 · 虹桥雷霆' },
  thor:         { label: 'M4A1-雷神 · 高压电弧' },
  chiron:       { label: '布加迪 · 展厅流光' },
  tangdao:      { label: '阿赖耶 · 幽蓝灵能' },
  modao:        { label: '魔刀 · 千刃紫芒' },
  dragon:       { label: '飓风之龙 · 龙炎喷射' },
  lucia:        { label: '露西亚 · 明煌耀日' },
  optic:        { label: '全息 · 激光扫描' }
};

export function detectWeaponPreset(asset) {
  if (!asset) return 'optic';
  const key = `${asset.id || ''} ${asset.name || ''} ${asset.filename || ''}`.toLowerCase();
  if (key.includes('mjolnir') || key.includes('雷神之锤')) return 'mjolnir';
  if (key.includes('stormbreaker') || key.includes('风暴战斧')) return 'stormbreaker';
  if (key.includes('chiron') || key.includes('bugatti') || key.includes('布加迪')) return 'chiron';
  if (key.includes('baiyuekui') || key.includes('tangdao') || key.includes('alaya') || key.includes('白月魁') || key.includes('唐刀')) return 'tangdao';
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

function createGoldSliverGeometry() {
  // Razor-sharp elongated diamond metallic-gold ember fleck (matches Lucia V10 v10_preview_v3_f224.png!)
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.55);
  shape.lineTo(0.11, 0.08);
  shape.lineTo(0, -0.55);
  shape.lineTo(-0.09, -0.05);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape, 1);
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
    this._initTangdaoSystem();
    this._initChironSystem();

    this.applyPreset('thor');
    this.group.visible = false;
  }

  // ===== 1. M4A1-THOR: High-Voltage Electric-Blue Lightning Arcs =====
  _initThorSystem() {
    this.thorGroup = new THREE.Group();
    this.group.add(this.thorGroup);

    this.thorCoreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x9be7ff).multiplyScalar(2.05),
      transparent: true, opacity: 0.90, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.thorGlowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x0066ff).multiplyScalar(2.15),
      transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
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

    // Authentic CF M4A1-雷神 Side-Vent Pneumatic Cooling Vapor ("嘶——")
    // Ultra-soft translucent icy-blue mist puffs venting ONLY from receiver cooling slots, right ejection port & dragon gills
    // (Zero opaque white cotton-swab tubes sticking out the muzzle or magwell!)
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

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float cryoNoise(vec2 p) {
          return vnoise(p) * 0.56 + vnoise(p * 2.15 + 3.7) * 0.30 + vnoise(p * 4.4 - 1.9) * 0.14;
        }

        void main() {
          if (uPower <= 0.01) discard;
          float along = vUv.y;
          // Fans gently outward from narrow pneumatic slit into wide gossamer cloud
          float halfW = mix(0.12, 0.50, pow(along, 0.55));
          float lat = abs(vUv.x - 0.5) / max(0.04, halfW);
          if (lat > 1.0) discard;

          float radialMask = pow(1.0 - lat * lat, 2.2);
          float lengthMask = smoothstep(0.0, 0.14, along) * pow(1.0 - along, 1.65);

          // Fast swirling turbulent vapor clouds dissolving quickly into ambient air
          vec2 flowUv = vec2((vUv.x - 0.5) * 3.8, along * 3.8 - uTime * 5.2 + uSeed);
          float w1 = cryoNoise(flowUv);
          float w2 = cryoNoise(flowUv * 2.1 + vec2(uSeed * 1.7, -uTime * 3.6));
          float wisp = smoothstep(0.24, 0.88, w1 * 0.62 + w2 * 0.38);

          // Cool electric-ice pneumatic vapor (translucent wispy mist, never opaque solid white!)
          float hotSlit = exp(-pow(along / 0.22, 2.0)) * (1.0 - lat);
          vec3 coolCyan = vec3(0.28, 0.72, 1.00);
          vec3 iceVapor = vec3(0.84, 0.95, 1.00);
          vec3 col = mix(coolCyan, iceVapor, clamp(hotSlit * 0.65 + w1 * 0.55, 0.0, 1.0));

          float alpha = clamp(radialMask * lengthMask * wisp * uPower * 0.36, 0.0, 0.42);
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(col * 0.86, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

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

    // 4 subtle authentic CF side-cooling pneumatic vents (short 9–12 cm wispy plumes, ZERO muzzle/magwell sticks!)
    this.thorCryoJets = {
      ventL:   buildCryoJet(0.115, 0.068, 1.1), // Left receiver vent beside sapphire reactor
      chamber: buildCryoJet(0.115, 0.066, 4.7), // Right open-bolt ejection port exhaust
      gillL:   buildCryoJet(0.092, 0.052, 8.3), // Left dragon-head gill cooling slit
      gillR:   buildCryoJet(0.092, 0.052, 11.9) // Right dragon-head gill cooling slit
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

  // ===== 4. LUCIA (明煌耀日): Architectural Astrolabe Sanctuary + 【拂晓炎翎】Fiery Katana Slash + Gold Slivers =====
  _initLuciaSystem() {
    this.luciaGroup = new THREE.Group();
    this.group.add(this.luciaGroup);

    // Rich 24K architectural gold materials (restrained luminance -> sculpted gold inlay, zero milky white washout)
    this.luciaGoldSolidMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xf6b83b).multiplyScalar(1.18),
      transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.luciaGoldSoftMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xd97706).multiplyScalar(1.08),
      transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.luciaAmberAccentMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffcf5c).multiplyScalar(1.22),
      transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });

    // Helper: build segmented architectural astrolabe ring with clean breaks & radial graduation ticks
    const buildAstrolabeRing = (rIn, rOut, arcs, tickCount, tickLen, matRing, matTick) => {
      const grp = new THREE.Group();
      for (const [startDeg, spanDeg] of arcs) {
        const segs = Math.max(12, Math.round(spanDeg / 3));
        const g = new THREE.RingGeometry(
          rIn, rOut, segs, 1,
          THREE.MathUtils.degToRad(startDeg),
          THREE.MathUtils.degToRad(spanDeg)
        );
        const m = new THREE.Mesh(g, matRing);
        m.frustumCulled = false;
        grp.add(m);
      }
      if (tickCount > 0) {
        const tickGeo = new THREE.PlaneGeometry((rOut - rIn) * 0.55, tickLen);
        const rMid = rOut + tickLen * 0.65;
        for (let i = 0; i < tickCount; i++) {
          const a = (i / tickCount) * Math.PI * 2;
          const tk = new THREE.Mesh(tickGeo, matTick);
          tk.position.set(Math.cos(a) * rMid, Math.sin(a) * rMid, 0);
          tk.rotation.z = a - Math.PI / 2;
          tk.frustumCulled = false;
          grp.add(tk);
        }
      }
      return grp;
    };

    // 4A. Sculpted Multi-Tier Floor Astrolabe Platform (matches Lucia V10 v10_preview_v3_f224.png!)
    this.luciaFloorGroup = new THREE.Group();
    this.luciaFloorAuraMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uIntensity: { value: 1.0 }, uBoost: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime; uniform float uIntensity; uniform float uBoost;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          float a = atan(p.y, p.x);
          // Subtle warm golden sanctuary halo concentrated along the astrolabe ring tracks
          float track1 = exp(-pow((r - 0.44) / 0.10, 2.0));
          float track2 = exp(-pow((r - 0.72) / 0.12, 2.0));
          float rays = 0.72 + 0.28 * sin(a * 12.0 - uTime * 0.8);
          float e = (track1 * 0.26 + track2 * 0.18) * rays * smoothstep(1.0, 0.82, r);
          vec3 col = mix(vec3(0.92, 0.42, 0.04), vec3(1.0, 0.78, 0.24), track1);
          gl_FragColor = vec4(col, clamp(e * (0.65 + uBoost * 0.45) * uIntensity, 0.0, 0.34));
        }
      `,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    const floorGlowDisc = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 1.36), this.luciaFloorAuraMat);
    floorGlowDisc.rotation.x = -Math.PI / 2;
    floorGlowDisc.position.y = -0.001;
    this.luciaFloorGroup.add(floorGlowDisc);

    // 3 concentric sculpted broken astrolabe dial rings with radial sun-clock notches
    this.luciaFloorInner = buildAstrolabeRing(
      0.245, 0.256,
      [[8, 98], [122, 108], [248, 96]],
      12, 0.016, this.luciaGoldSolidMat, this.luciaAmberAccentMat
    );
    this.luciaFloorMid = buildAstrolabeRing(
      0.382, 0.396,
      [[0, 74], [88, 76], [178, 74], [268, 78]],
      24, 0.014, this.luciaGoldSolidMat, this.luciaGoldSoftMat
    );
    this.luciaFloorOuter = buildAstrolabeRing(
      0.565, 0.576,
      [[10, 44], [68, 46], [130, 44], [190, 46], [250, 44], [310, 44]],
      0, 0, this.luciaGoldSoftMat, this.luciaGoldSoftMat
    );
    // Cardinal diamond markers on outer ring
    const dGeo = createGoldSliverGeometry();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const dm = new THREE.Mesh(dGeo, this.luciaAmberAccentMat);
      dm.position.set(Math.cos(a) * 0.57, Math.sin(a) * 0.57, 0.001);
      dm.rotation.z = a - Math.PI / 2;
      dm.scale.set(0.036, 0.044, 1);
      this.luciaFloorOuter.add(dm);
    }
    this.luciaFloorInner.rotation.x = -Math.PI / 2;
    this.luciaFloorMid.rotation.x = -Math.PI / 2;
    this.luciaFloorOuter.rotation.x = -Math.PI / 2;
    this.luciaFloorGroup.add(this.luciaFloorInner, this.luciaFloorMid, this.luciaFloorOuter);
    this.luciaGroup.add(this.luciaFloorGroup);

    // 4B. Grand Outer Celestial Sanctuary Arch Rings (upper-hemisphere broken golden arches, r=0.72 & 0.84m,
    // staying strictly above floor y>=0 and tilted gracefully behind/around the weapon — ZERO underground stab or edge-on line!)
    this.luciaGrandGroup = new THREE.Group();
    this.luciaGrandArc1 = buildAstrolabeRing(
      0.72, 0.733,
      [[8, 72], [96, 76]],
      0, 0, this.luciaGoldSoftMat, this.luciaAmberAccentMat
    );
    // Upper-arch radial sun-ticks strictly within 12°..168° (above floor only!)
    const archTickGeo = new THREE.PlaneGeometry(0.008, 0.022);
    for (let i = 0; i <= 8; i++) {
      const a = THREE.MathUtils.degToRad(14 + i * 19);
      const tk = new THREE.Mesh(archTickGeo, this.luciaAmberAccentMat);
      tk.position.set(Math.cos(a) * 0.746, Math.sin(a) * 0.746, 0);
      tk.rotation.z = a - Math.PI / 2;
      tk.frustumCulled = false;
      this.luciaGrandArc1.add(tk);
    }
    this.luciaGrandArc2 = buildAstrolabeRing(
      0.84, 0.850,
      [[16, 52], [84, 48], [142, 26]],
      0, 0, this.luciaGoldSoftMat, this.luciaGoldSoftMat
    );
    this.luciaGrandGroup.add(this.luciaGrandArc1, this.luciaGrandArc2);
    this.luciaGroup.add(this.luciaGrandGroup);

    // 4C. Underbarrel【拂晓炎翎】Form-Fitting Fiery Blade Aura (always cleanly ignites DawnFeather bayonet!)
    this.luciaBladeAuraMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uIntensity: { value: 1.0 }, uBoost: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime; uniform float uIntensity; uniform float uBoost;
        varying vec2 vUv;
        void main() {
          // Tapered fiery katana-tip silhouette hugging underbarrel blade (vUv.x=0 at tip -X, 1 at rear +X)
          float tipCurve = smoothstep(0.0, 0.28, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
          float yNorm = (vUv.y - 0.5) * 2.0; // -1 bottom razor edge, +1 top spine
          // Sharp curved blade flame peaking along bottom cutting edge (yNorm ~ -0.15)
          float envY = exp(-pow((yNorm + 0.12) / (0.34 + uBoost * 0.14), 2.0));
          float flame1 = 0.5 + 0.5 * sin(vUv.x * 22.0 + uTime * 9.5 + sin(yNorm * 6.0) * 1.4);
          float flame2 = 0.5 + 0.5 * sin(vUv.x * 42.0 + uTime * 15.0 - yNorm * 4.0);
          float coreEdge = exp(-pow((yNorm + 0.08) / 0.10, 2.0)) * (0.7 + 0.3 * flame1);
          float e = (envY * (0.45 + 0.55 * flame1 * 0.65 + 0.35 * flame2) + coreEdge * 0.9) * tipCurve;
          if (e < 0.04) discard;
          vec3 crimson = vec3(1.0, 0.26, 0.02);
          vec3 goldHot = vec3(1.0, 0.72, 0.12);
          vec3 sunRim  = vec3(1.0, 0.94, 0.68);
          vec3 col = mix(crimson, goldHot, clamp(e * 0.9, 0.0, 1.0));
          col = mix(col, sunRim, clamp(coreEdge * 0.85, 0.0, 1.0));
          float alpha = clamp(e * (0.58 + uBoost * 0.38) * uIntensity, 0.0, 0.90);
          gl_FragColor = vec4(col * (1.25 + uBoost * 0.40), alpha);
        }
      `,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.luciaBladeAura = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.064), this.luciaBladeAuraMat);
    this.luciaBladeAura.frustumCulled = false;
    this.luciaGroup.add(this.luciaBladeAura);

    // 4D. 【拂晓炎翎】Sweeping Multi-Layered Fiery Solar Katana Crescent Slash Wave (34%–82% skill!)
    const makeSlashMat = (isEcho) => new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPower: { value: 0 },
        uSweep: { value: 0.5 },
        uIntensity: { value: 1.0 }
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime; uniform float uPower; uniform float uSweep; uniform float uIntensity;
        varying vec2 vUv;

        float fbmFlame(vec2 p) {
          float v = 0.0;
          v += 0.55 * (sin(p.x * 5.0 + p.y * 3.0) * 0.5 + 0.5);
          v += 0.30 * (sin(p.x * 11.5 - p.y * 7.2 + 1.3) * 0.5 + 0.5);
          v += 0.15 * (sin(p.x * 23.0 + p.y * 16.0 - 0.8) * 0.5 + 0.5);
          return v;
        }

        void main() {
          if (uPower <= 0.01) discard;
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0 || r < 0.32) discard;

          // Angle around -X muzzle axis (ang = 0 straight forward toward -X)
          float ang = atan(p.y, -p.x);
          // Dynamic directional katana sweep: leading edge sweeps from -1.45 rad -> +1.45 rad!
          float leadAng = mix(-1.35, 1.45, uSweep);
          float trailSpan = ${isEcho ? '1.65' : '2.15'};
          float dTrail = leadAng - ang; // positive behind leading edge
          float sweepEnv = smoothstep(-0.22, 0.14, dTrail) * smoothstep(trailSpan, 0.25, dTrail);
          float globalArc = smoothstep(2.15, 1.25, abs(ang));
          float arcMask = max(sweepEnv, globalArc * 0.38 * uPower) * globalArc;
          if (arcMask < 0.01) discard;

          // Razor-sharp curved katana silhouette: widest at leading sweep head, tapering sharply to tail tip
          float taper = clamp(dTrail / trailSpan, 0.0, 1.0);
          float outerR = ${isEcho ? '0.80' : '0.94'} - taper * 0.06;
          float thickness = mix(${isEcho ? '0.13' : '0.28'}, 0.03, pow(taper, 1.35));
          float innerR = outerR - thickness;

          float radialPos = clamp((r - innerR) / max(0.02, outerR - innerR), 0.0, 1.0);
          float bodyMask = smoothstep(0.0, 0.22, radialPos) * smoothstep(1.02, 0.92, radialPos);
          // Razor incandescent outer cutting edge
          float razorEdge = exp(-pow((r - (outerR - 0.02)) / 0.022, 2.0));

          // Turbulent fiery solar-flame plasma ribbons streaming tangentially along the slash curve!
          float streaks = fbmFlame(vec2(ang * 3.8 - uTime * 7.5, radialPos * 6.5 - uTime * 3.0));
          float wisps = pow(fbmFlame(vec2(ang * 7.2 - uTime * 11.0, radialPos * 10.0)), 1.5);
          float plasma = bodyMask * (0.38 + 0.85 * streaks) * (0.65 + 0.55 * wisps);

          // Rich blazing crimson-orange solar fire -> deep 24K molten amber-gold -> razor incandescent gold rim
          vec3 crimsonFire = vec3(1.00, 0.14, 0.00);
          vec3 moltenGold  = vec3(1.00, 0.52, 0.03);
          vec3 razorSun    = vec3(1.00, 0.86, 0.36);

          vec3 col = mix(crimsonFire, moltenGold, clamp(radialPos * 1.12 + streaks * 0.32, 0.0, 1.0));
          col = mix(col, razorSun, clamp(razorEdge * 0.90, 0.0, 1.0));

          float energy = (plasma * ${isEcho ? '0.62' : '0.96'} + razorEdge * ${isEcho ? '0.72' : '1.18'}) * arcMask * uPower;
          float alpha = clamp(energy * 0.84 * uIntensity, 0.0, 0.92);
          if (alpha < 0.015) discard;
          gl_FragColor = vec4(col * (${isEcho ? '1.05' : '1.22'}), alpha);
        }
      `,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });

    this.luciaSlashGroup = new THREE.Group();
    this.luciaSlashGroup.visible = false;
    this.luciaSlashMainMat = makeSlashMat(false);
    this.luciaSlashEchoMat = makeSlashMat(true);
    this.luciaSlashMain = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.66), this.luciaSlashMainMat);
    this.luciaSlashMain.rotation.x = -Math.PI / 2;
    this.luciaSlashEcho = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.54), this.luciaSlashEchoMat);
    this.luciaSlashEcho.rotation.x = -Math.PI / 2;
    this.luciaSlashEcho.position.y = 0.014;
    this.luciaSlashEcho.rotation.z = 0.22;
    this.luciaSlashMain.frustumCulled = false;
    this.luciaSlashEcho.frustumCulled = false;
    this.luciaSlashGroup.add(this.luciaSlashMain, this.luciaSlashEcho);
    this.luciaGroup.add(this.luciaSlashGroup);

    // 4E. 56 Ultra-Sleek Sharp 3D Golden Diamond Ember Slivers (replaces clunky fat white ovals!)
    const sliverGeo = createGoldSliverGeometry();
    this.luciaSliverMatGold = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffb422).multiplyScalar(1.38),
      transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.luciaSliverMatAmber = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff6b0a).multiplyScalar(1.42),
      transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });

    this.luciaSlivers = [];
    for (let i = 0; i < 56; i++) {
      const mesh = new THREE.Mesh(sliverGeo, i % 3 === 0 ? this.luciaSliverMatAmber : this.luciaSliverMatGold);
      mesh.frustumCulled = false;
      this.luciaGroup.add(mesh);
      // Distribute gracefully around the wide perimeter ring & drifting behind/beside the weapon (never clumped on top of sight!)
      const ringAng = Math.random() * Math.PI * 2;
      const ringRad = 0.22 + Math.random() * 0.42;
      this.luciaSlivers.push({
        mesh,
        life: Math.random(),
        speed: 0.16 + Math.random() * 0.22,
        bx: Math.cos(ringAng) * ringRad * 1.15,
        by: -0.14 + Math.random() * 0.22,
        bz: Math.sin(ringAng) * ringRad * 0.85,
        swayFreq: 1.2 + Math.random() * 1.4,
        swayAmp: 0.012 + Math.random() * 0.022,
        scale: 0.008 + Math.random() * 0.011, // crisp 8-19 mm slender shards!
        phase: Math.random() * Math.PI * 2
      });
    }

    // 4F. High-Speed Fiery Solar Slash Sparks (spray cleanly off DawnFeather slash arc & underbarrel nozzle!)
    this.luciaDustCount = 54;
    this.luciaDustPos = new Float32Array(this.luciaDustCount * 3);
    this.luciaDustMeta = Array.from({ length: this.luciaDustCount }, () => ({
      life: Math.random(),
      speed: 0.45 + Math.random() * 0.65,
      ang: (Math.random() - 0.5) * 2.4,
      rad: 0.14 + Math.random() * 0.24,
      yOff: (Math.random() - 0.5) * 0.08
    }));
    this.luciaDustGeo = new THREE.BufferGeometry();
    this.luciaDustGeo.setAttribute('position', new THREE.BufferAttribute(this.luciaDustPos, 3));
    this.luciaDustMat = new THREE.PointsMaterial({
      size: 0.009, map: this.sparkTex, color: new THREE.Color(0xffb830).multiplyScalar(1.85),
      transparent: true, opacity: 0.84, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    const dust = new THREE.Points(this.luciaDustGeo, this.luciaDustMat);
    dust.frustumCulled = false;
    this.luciaGroup.add(dust);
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

  // ===== 6. BAI YUEKUI TANGDAO (阿赖耶 · 幽蓝灵能) =====
  _initTangdaoSystem() {
    this.tangdaoGroup = new THREE.Group();
    this.group.add(this.tangdaoGroup);

    this.tangdaoSparkCount = 68;
    this.tangdaoSparkPos = new Float32Array(this.tangdaoSparkCount * 3);
    this.tangdaoSparkMeta = Array.from({ length: this.tangdaoSparkCount }, () => ({
      u: Math.random(),
      life: Math.random(),
      speed: 0.35 + Math.random() * 0.55,
      rad: 0.006 + Math.random() * 0.022,
      ang: Math.random() * Math.PI * 2,
      drift: (Math.random() - 0.5) * 2.2
    }));
    this.tangdaoSparkGeo = new THREE.BufferGeometry();
    this.tangdaoSparkGeo.setAttribute('position', new THREE.BufferAttribute(this.tangdaoSparkPos, 3));
    this.tangdaoSparkMat = new THREE.PointsMaterial({
      size: 0.011, map: this.sparkTex, color: new THREE.Color(0x4fd1ff).multiplyScalar(1.9),
      transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    const sp = new THREE.Points(this.tangdaoSparkGeo, this.tangdaoSparkMat);
    sp.frustumCulled = false;
    this.tangdaoGroup.add(sp);

    this.tangdaoMistCount = 34;
    this.tangdaoMistPos = new Float32Array(this.tangdaoMistCount * 3);
    this.tangdaoMistMeta = Array.from({ length: this.tangdaoMistCount }, () => ({
      u: Math.random(),
      life: Math.random(),
      speed: 0.24 + Math.random() * 0.22,
      swirl: Math.random() * Math.PI * 2,
      yOff: (Math.random() - 0.3) * 0.024
    }));
    this.tangdaoMistGeo = new THREE.BufferGeometry();
    this.tangdaoMistGeo.setAttribute('position', new THREE.BufferAttribute(this.tangdaoMistPos, 3));
    this.tangdaoMistMat = new THREE.PointsMaterial({
      size: 0.044, map: this.cryoTex, color: new THREE.Color(0x38bdf8).multiplyScalar(1.45),
      transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    const ms = new THREE.Points(this.tangdaoMistGeo, this.tangdaoMistMat);
    ms.frustumCulled = false;
    this.tangdaoGroup.add(ms);
  }

  // ===== 7. BUGATTI CHIRON (布加迪 · 展厅空气流光) =====
  _initChironSystem() {
    this.chironGroup = new THREE.Group();
    this.group.add(this.chironGroup);

    // Sleek Molsheim wind-tunnel aerodynamic particles gliding over hood, roof & C-Line (-X -> +X)
    this.chironFlowCount = 72;
    this.chironFlowPos = new Float32Array(this.chironFlowCount * 3);
    this.chironFlowMeta = Array.from({ length: this.chironFlowCount }, (_, idx) => ({
      u: Math.random(),
      speed: 0.28 + Math.random() * 0.32,
      lane: (idx % 6) / 5.0 - 0.5, // spread symmetrically across Z width [-0.5, +0.5]
      layer: idx % 3,              // 0: roof streamline, 1: left/right fender C-line, 2: rear diffuser wake
      phase: Math.random() * Math.PI * 2
    }));
    this.chironFlowGeo = new THREE.BufferGeometry();
    this.chironFlowGeo.setAttribute('position', new THREE.BufferAttribute(this.chironFlowPos, 3));
    this.chironFlowMat = new THREE.PointsMaterial({
      size: 0.055, map: this.cryoTex, color: new THREE.Color(0x60a5fa).multiplyScalar(1.55),
      transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
    });
    const pts = new THREE.Points(this.chironFlowGeo, this.chironFlowMat);
    pts.frustumCulled = false;
    this.chironGroup.add(pts);

    // Subtle sapphire Molsheim showroom floor halo ellipse around Chiron footprint
    const ringGeo = new THREE.RingGeometry(1.18, 1.24, 64);
    ringGeo.rotateX(-Math.PI / 2);
    this.chironRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x38bdf8).multiplyScalar(1.25),
      transparent: true, opacity: 0.30, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.chironFloorRing = new THREE.Mesh(ringGeo, this.chironRingMat);
    this.chironFloorRing.frustumCulled = false;
    this.chironGroup.add(this.chironFloorRing);
  }

  // ---------------------------------------------------------------------------
  // Controls & Binding
  // ---------------------------------------------------------------------------
  applyPreset(key) {
    this.presetKey = FX_PRESETS[key] ? key : 'thor';
    this.thorGroup.visible    = (this.presetKey === 'thor' || this.presetKey === 'mjolnir' || this.presetKey === 'stormbreaker');
    this.modaoGroup.visible   = (this.presetKey === 'modao');
    this.dragonGroup.visible  = (this.presetKey === 'dragon');
    this.luciaGroup.visible   = (this.presetKey === 'lucia');
    this.opticGroup.visible   = (this.presetKey === 'optic');
    this.tangdaoGroup.visible = (this.presetKey === 'tangdao');
    this.chironGroup.visible  = (this.presetKey === 'chiron');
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
    this.luciaGoldSolidMat.opacity = THREE.MathUtils.clamp(0.56 * k + 0.22, 0.18, 0.92);
    this.luciaGoldSoftMat.opacity = THREE.MathUtils.clamp(0.28 * k + 0.14, 0.10, 0.62);
    this.luciaAmberAccentMat.opacity = THREE.MathUtils.clamp(0.48 * k + 0.18, 0.15, 0.85);
    this.luciaSliverMatGold.opacity = THREE.MathUtils.clamp(0.66 * k + 0.22, 0.20, 0.96);
    this.luciaSliverMatAmber.opacity = THREE.MathUtils.clamp(0.60 * k + 0.20, 0.18, 0.92);
    this.opticBeamMat.opacity = THREE.MathUtils.clamp(0.20 * k + 0.08, 0.06, 0.42);
    this.tangdaoSparkMat.opacity = THREE.MathUtils.clamp(0.58 * k + 0.22, 0.18, 0.95);
    this.tangdaoMistMat.opacity = THREE.MathUtils.clamp(0.18 * k + 0.08, 0.06, 0.38);
    this.chironFlowMat.opacity = THREE.MathUtils.clamp(0.36 * k + 0.12, 0.12, 0.72);
    this.chironRingMat.opacity = THREE.MathUtils.clamp(0.22 * k + 0.06, 0.06, 0.48);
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
    if (st && (this.presetKey === 'mjolnir' || this.presetKey === 'stormbreaker')) {
      this._accum = 999;
    }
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
    this.tangdaoSparkMat.size = Math.max(0.003, this.modelRadius * 0.020);
    this.tangdaoMistMat.size = Math.max(0.016, this.modelRadius * 0.068);
    this.chironFlowMat.size = Math.max(0.018, this.modelRadius * 0.028);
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

  _findPart(substrList) {
    const lowerSubs = substrList.map((s) => s.toLowerCase());
    for (const part of this.parts) {
      if (!part.visible) continue;
      const n = (part.name || '').toLowerCase();
      if (lowerSubs.some((s) => n.includes(s))) return part;
    }
    return null;
  }

  _findPartLocalPoint(substrList, frac = [0, 0, 0]) {
    // Evaluates a point in the mesh's LOCAL bounding box and transforms by LIVE matrixWorld!
    // Guarantees lightning & particles stay 100% locked onto rotating/tilting weapons (zero detachment!).
    const part = this._findPart(substrList);
    if (!part || !part.obj.geometry) return null;
    if (!part.obj.geometry.boundingBox) part.obj.geometry.computeBoundingBox();
    const lb = part.obj.geometry.boundingBox;
    if (!lb || lb.isEmpty()) return null;
    const c = new THREE.Vector3();
    const sz = new THREE.Vector3();
    lb.getCenter(c);
    lb.getSize(sz);
    c.x += sz.x * frac[0];
    c.y += sz.y * frac[1];
    c.z += sz.z * frac[2];
    part.obj.updateMatrixWorld(true);
    return c.applyMatrix4(part.obj.matrixWorld);
  }

  _findPartWorldDir(substrList, localDir) {
    const part = this._findPart(substrList);
    if (!part) return localDir.clone().normalize();
    const q = new THREE.Quaternion();
    part.obj.getWorldQuaternion(q);
    return localDir.clone().applyQuaternion(q).normalize();
  }

  // ---------------------------------------------------------------------------
  // Per-Frame Update Dispatch
  // ---------------------------------------------------------------------------
  update(dt, camera) {
    if (!this.enabled || !this.parts.length) return;
    this._time += dt;

    if (this.presetKey === 'thor' || this.presetKey === 'mjolnir' || this.presetKey === 'stormbreaker') {
      this._updateThor(dt, camera);
    } else if (this.presetKey === 'modao') this._updateModao(dt);
    else if (this.presetKey === 'dragon') this._updateDragon(dt);
    else if (this.presetKey === 'lucia') this._updateLucia(dt);
    else if (this.presetKey === 'optic') this._updateOptic(dt);
    else if (this.presetKey === 'tangdao') this._updateTangdao(dt);
    else if (this.presetKey === 'chiron') this._updateChiron(dt);
  }

  _updateThor(dt, camera) {
    const refresh = this._reducedMotion ? 0.55 : 0.056;
    this._accum += dt;
    if (this._accum >= refresh) {
      this._accum = 0;
      const pairs = [];

      if (this.presetKey === 'mjolnir') {
        // LIVE matrixWorld-tracked anchors welded directly to Mjolnir's rotating hammer head, crown, rings & pommel!
        const crown = this._findPartLocalPoint(['top_crown', 'head_body'], [-0.52, 0.0, 0.0]);
        const headUpF = this._findPartLocalPoint(['head_body'], [0.0, 0.48, 0.48]);
        const headDnF = this._findPartLocalPoint(['head_body'], [0.0, -0.48, 0.48]);
        const headUpB = this._findPartLocalPoint(['head_body'], [0.0, 0.48, -0.48]);
        const headDnB = this._findPartLocalPoint(['head_body'], [0.0, -0.48, -0.48]);
        const neck = this._findPartLocalPoint(['neck_collar', 'head_body'], [0.46, 0.0, 0.35]);
        const rings = this._findPartLocalPoint(['handle_rings', 'leather_grip'], [0.0, 0.0, 0.52]);
        const pommel = this._findPartLocalPoint(['pommel_cap'], [0.15, 0.0, 0.42]);

        const dF = this._findPartWorldDir(['head_body'], new THREE.Vector3(0, 0.3, 1));
        const dB = this._findPartWorldDir(['head_body'], new THREE.Vector3(0, 0.3, -1));
        const dU = this._findPartWorldDir(['head_body'], new THREE.Vector3(-0.3, 1, 0.3));
        const dD = this._findPartWorldDir(['head_body'], new THREE.Vector3(0.2, -1, 0.4));

        if (crown && headUpF) pairs.push([crown, headUpF, dU]);
        if (headUpF && headDnF) pairs.push([headUpF, headDnF, dF]);
        if (crown && headDnB) pairs.push([crown, headDnB, dB]);
        if (headUpB && neck) pairs.push([headUpB, neck, dB]);
        if (headUpF && rings) pairs.push([headUpF, rings, dF]);
        if (neck && pommel) pairs.push([neck, pommel, dD]);
      } else if (this.presetKey === 'stormbreaker') {
        // LIVE matrixWorld-tracked anchors welded to Stormbreaker's Uru axe blade, hammer poll, bridge & Groot shaft!
        const bladeFront = this._findPartLocalPoint(['axe_blade'], [-0.46, -0.10, 0.15]);
        const bladeBelly = this._findPartLocalPoint(['axe_blade'], [0.0, -0.48, 0.25]);
        const bladeRear  = this._findPartLocalPoint(['axe_blade'], [0.46, -0.08, -0.15]);
        const pollTopF   = this._findPartLocalPoint(['hammer_poll'], [-0.32, 0.46, 0.36]);
        const pollTopB   = this._findPartLocalPoint(['hammer_poll'], [0.32, 0.46, -0.36]);
        const bridge     = this._findPartLocalPoint(['center_bridge'], [0.0, 0.0, 0.55]);
        const grootMid   = this._findPartLocalPoint(['groot_handle', 'groot_shaft'], [0.05, 0.18, 0.45]);
        const grootTail  = this._findPartLocalPoint(['groot_handle', 'groot_roottail'], [0.42, 0.0, -0.35]);

        const dF = this._findPartWorldDir(['axe_blade'], new THREE.Vector3(0, 0.2, 1));
        const dB = this._findPartWorldDir(['axe_blade'], new THREE.Vector3(0, 0.2, -1));
        const dU = this._findPartWorldDir(['hammer_poll'], new THREE.Vector3(-0.4, 1, 0.3));
        const dD = this._findPartWorldDir(['axe_blade'], new THREE.Vector3(-0.3, -1, 0.4));

        if (pollTopF && bladeFront) pairs.push([pollTopF, bladeFront, dU]);
        if (bladeFront && bladeBelly) pairs.push([bladeFront, bladeBelly, dD]);
        if (bladeBelly && bladeRear) pairs.push([bladeBelly, bladeRear, dF]);
        if (pollTopB && bridge) pairs.push([pollTopB, bridge, dB]);
        if (bladeRear && grootMid) pairs.push([bladeRear, grootMid, dF]);
        if (grootMid && grootTail) pairs.push([grootMid, grootTail, dB]);
      } else {
        // M4A1-Thor Rifle anchors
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
      }

      if (pairs.length < 2) {
        const c = this.modelCenter, r = this.modelRadius;
        pairs.push(
          [c.clone().add(new THREE.Vector3(-r * 0.55, r * 0.1, r * 0.2)), c.clone().add(new THREE.Vector3(0, r * 0.22, r * 0.25)), new THREE.Vector3(0, 0.6, 0.8)],
          [c.clone().add(new THREE.Vector3(0, r * 0.22, r * 0.25)), c.clone().add(new THREE.Vector3(r * 0.55, r * 0.1, -r * 0.18)), new THREE.Vector3(0, 0.7, -0.6)]
        );
      }

      const j = this.modelRadius * 0.014;
      for (let i = 0; i < this.thorBolts.length; i++) {
        const b = this.thorBolts[i];
        if (i < pairs.length) {
          const [pA, pB, arch] = pairs[i];
          const s = pA.clone().add(new THREE.Vector3((Math.random() - 0.5) * j, (Math.random() - 0.5) * j, (Math.random() - 0.5) * j));
          const e = pB.clone().add(new THREE.Vector3((Math.random() - 0.5) * j, (Math.random() - 0.5) * j, (Math.random() - 0.5) * j));
          // Tighter contour-hugging electric arcs (never straying wildly far above the rifle silhouette!)
          b.points = buildLightningPath(s, e, 16, 0.036 * (0.72 + 0.42 * this.intensity), arch);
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
        if (parent && parent.coreMesh.visible && parent.points.length > 6 && Math.random() < 0.68) {
          const start = parent.points[3 + Math.floor(Math.random() * (parent.points.length - 6))].clone();
          const len = this.modelRadius * (0.045 + Math.random() * 0.075);
          const dir = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.35) * 0.65, Math.random() - 0.5).normalize();
          br.points = buildLightningPath(start, start.clone().addScaledVector(dir, len), 8, 0.042, null);
          br.coreMesh.visible = true;
          br.glowMesh.visible = true;
        } else {
          br.coreMesh.visible = false;
          br.glowMesh.visible = false;
        }
      }
    }

    // Razor-thin high-voltage electric sapphire filaments (crisp, sleek, never chunky blurry noodles!)
    const baseW = Math.max(0.00028, this.modelRadius * 0.00125) * (0.72 + 0.35 * this.intensity + 0.32 * this.animBoost);
    for (const b of this.thorBolts) {
      if (!b.coreMesh.visible || b.points.length < 2) continue;
      updateRibbonGeometry(b.coreGeo, b.points, camera.position, baseW * b.widthScale);
      updateRibbonGeometry(b.glowGeo, b.points, camera.position, baseW * 2.5 * b.widthScale);
    }
    for (const br of this.thorBranches) {
      if (!br.coreMesh.visible || br.points.length < 2) continue;
      updateRibbonGeometry(br.coreGeo, br.points, camera.position, baseW * 0.55);
      updateRibbonGeometry(br.glowGeo, br.points, camera.position, baseW * 1.9);
    }

    if (!this._reducedMotion) {
      // Keep electric micro-sparks TIGHT along the rifle body & arcs (no random dots floating high in empty space!)
      const arr = this.thorSparkGeo.attributes.position.array;
      for (let i = 0; i < this.thorSparkCount; i++) {
        this.thorSparkLife[i] += dt * (1.25 + (i % 5) * 0.28);
        if (this.thorSparkLife[i] >= 1.0) {
          this.thorSparkLife[i] = 0;
          const b = this.thorBolts[i % 4];
          const o = (b && b.points.length > 0) ? b.points[Math.floor(Math.random() * b.points.length)] : this.modelCenter;
          arr[i * 3 + 0] = o.x + (Math.random() - 0.5) * this.modelRadius * 0.035;
          arr[i * 3 + 1] = o.y + (Math.random() - 0.5) * this.modelRadius * 0.035;
          arr[i * 3 + 2] = o.z + (Math.random() - 0.5) * this.modelRadius * 0.035;
          this.thorSparkVel[i].set((Math.random() - 0.5) * 0.06, 0.015 + Math.random() * 0.045, (Math.random() - 0.5) * 0.06);
        } else {
          arr[i * 3 + 0] += this.thorSparkVel[i].x * dt;
          arr[i * 3 + 1] += this.thorSparkVel[i].y * dt;
          arr[i * 3 + 2] += this.thorSparkVel[i].z * dt;
        }
      }
      this.thorSparkGeo.attributes.position.needsUpdate = true;
    }

    // Update Authentic CF Side-Vent Pneumatic Cooling Mist Puffs ("嘶——")
    const st = this.thorState;
    const ventPuff = st ? (st.ventPuff || 0) : 0;
    const chamberPuff = st ? (st.chamberPuff || 0) : 0;
    const maxCryo = Math.max(ventPuff, chamberPuff);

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
        const lenScale = (0.62 + 0.48 * power) * (0.85 + 0.22 * this.intensity);
        const widScale = (0.76 + 0.32 * power) * (0.85 + 0.18 * this.intensity);
        jet.grp.scale.set(widScale, lenScale, widScale);
        jet.mat.uniforms.uTime.value = t;
        jet.mat.uniforms.uPower.value = power * THREE.MathUtils.clamp(0.78 + 0.28 * this.intensity, 0.5, 1.2);
      };

      const pRecL = this._findPartPoint(['reactor_ring', 'receiver_left'], [0.08, 0.20, 0.45]) || this.modelCenter;
      const pBolt = this._findPartPoint(['chamber_bolt'], [0.05, 0.05, -0.45]) || this.modelCenter;
      const pGillL = this._findPartPoint(['beast_head_armor'], [0.22, 0.05, 0.46]) || this.modelCenter;
      const pGillR = this._findPartPoint(['beast_head_armor'], [0.22, 0.05, -0.46]) || this.modelCenter;

      orientJet(this.thorCryoJets.ventL,   pRecL,  new THREE.Vector3(0.68, 0.34, 0.65),  ventPuff);
      orientJet(this.thorCryoJets.chamber, pBolt,  new THREE.Vector3(0.55, 0.24, -0.80), chamberPuff);
      orientJet(this.thorCryoJets.gillL,   pGillL, new THREE.Vector3(0.52, 0.18, 0.84),  ventPuff * 0.85);
      orientJet(this.thorCryoJets.gillR,   pGillR, new THREE.Vector3(0.52, 0.18, -0.84), ventPuff * 0.85);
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
    const c = this.modelCenter;
    const scaleFactor = this.modelRadius / 0.48;
    const t = this._reducedMotion ? 0 : this._time;
    const lSt = this.luciaState;
    const slashPower = lSt ? lSt.slashWave : 0;
    const slashSweep = lSt ? lSt.slashSweep : 0.5;
    const solarSurge = lSt ? lSt.solarSurge : 0;

    // 1. Sculpted Multi-Tier Floor Astrolabe Platform (y = 0.002)
    this.luciaFloorGroup.position.set(c.x, 0.002, c.z);
    this.luciaFloorGroup.scale.setScalar(scaleFactor);
    this.luciaFloorInner.rotation.z = t * 0.24;
    this.luciaFloorMid.rotation.z = -t * 0.16;
    this.luciaFloorOuter.rotation.z = t * 0.09;
    this.luciaFloorAuraMat.uniforms.uTime.value = t;
    this.luciaFloorAuraMat.uniforms.uIntensity.value = this.intensity;
    this.luciaFloorAuraMat.uniforms.uBoost.value = Math.max(slashPower, solarSurge);

    // 2. Grand Outer Celestial Sanctuary Arches (anchored cleanly on floor Y=0.004, curving strictly above ground!)
    this.luciaGrandGroup.position.set(c.x, 0.004, c.z);
    this.luciaGrandGroup.scale.setScalar(scaleFactor);
    // Gentle stately yaw sway around Y so arches frame the gun cleanly from behind without edge-on overlap
    this.luciaGrandArc1.rotation.set(0.18, -0.32 + Math.sin(t * 0.18) * 0.16, 0);
    this.luciaGrandArc2.rotation.set(-0.22, 0.42 + Math.cos(t * 0.14) * 0.14, 0);

    // 3. Underbarrel【拂晓炎翎】Form-Fitting Fiery Blade Aura
    const bladeBox = this._findPartBox(['dawnfeather', 'launcher_ivory']);
    const bladeCenter = new THREE.Vector3();
    if (bladeBox) {
      bladeBox.getCenter(bladeCenter);
      bladeCenter.x = bladeBox.min.x + 0.105;
      bladeCenter.y = bladeBox.min.y + 0.016;
    } else {
      bladeCenter.copy(c).add(new THREE.Vector3(-this.modelRadius * 0.62, -this.modelRadius * 0.22, 0));
    }
    this.luciaBladeAura.position.copy(bladeCenter);
    this.luciaBladeAura.scale.setScalar(scaleFactor * (1.0 + slashPower * 0.14));
    this.luciaBladeAuraMat.uniforms.uTime.value = t;
    this.luciaBladeAuraMat.uniforms.uIntensity.value = this.intensity;
    this.luciaBladeAuraMat.uniforms.uBoost.value = Math.max(slashPower, solarSurge);

    // 4. 【拂晓炎翎】Sweeping Multi-Layered Fiery Solar Katana Crescent Slash Wave (34%–82%)
    if (slashPower > 0.015) {
      this.luciaSlashGroup.visible = true;
      this.luciaSlashGroup.position.copy(bladeCenter).add(new THREE.Vector3(0.04 * scaleFactor, -0.008 * scaleFactor, 0));
      const sc = (0.78 + slashPower * 0.42) * scaleFactor;
      this.luciaSlashGroup.scale.set(sc * 1.15, sc, sc * 0.96);
      // Dynamic heroic 14 deg katana slash pitch
      this.luciaSlashGroup.rotation.set(0.14, 0, -0.08);
      for (const mat of [this.luciaSlashMainMat, this.luciaSlashEchoMat]) {
        mat.uniforms.uTime.value = t;
        mat.uniforms.uPower.value = slashPower;
        mat.uniforms.uSweep.value = slashSweep;
        mat.uniforms.uIntensity.value = this.intensity;
      }
    } else {
      this.luciaSlashGroup.visible = false;
    }

    // 5. 56 Ultra-Sleek Sharp Golden Diamond Ember Slivers drifting around the dark sanctuary
    for (const s of this.luciaSlivers) {
      if (!this._reducedMotion) s.life = (s.life + dt * s.speed) % 1.0;
      const swayX = Math.sin(t * s.swayFreq + s.phase) * s.swayAmp;
      const swayZ = Math.cos(t * s.swayFreq * 0.85 + s.phase) * s.swayAmp;
      const yRise = s.life * 0.48 * (1.0 + this.animBoost * 0.35);
      s.mesh.position.set(
        c.x + s.bx * scaleFactor + swayX,
        Math.max(0.015, c.y + (s.by + yRise) * scaleFactor),
        c.z + s.bz * scaleFactor + swayZ
      );
      const env = Math.sin(s.life * Math.PI);
      const sc = s.scale * scaleFactor * (0.45 + 0.75 * env) * (0.85 + 0.25 * this.intensity);
      s.mesh.scale.set(sc, sc * 1.35, sc);
      s.mesh.rotation.set(t * 1.1 + s.phase, t * 1.5 + s.phase, 0.35 + Math.sin(t + s.phase) * 0.5);
    }

    // 6. High-Speed Fiery Solar Slash Sparks spraying off the sweeping DawnFeather crescent & nozzle
    const arr = this.luciaDustGeo.attributes.position.array;
    const sparkRadScale = 0.65 + slashPower * 1.15;
    for (let i = 0; i < this.luciaDustCount; i++) {
      const d = this.luciaDustMeta[i];
      if (!this._reducedMotion) d.life = (d.life + dt * d.speed * (0.7 + slashPower * 0.9)) % 1.0;
      const u = d.life;
      if (slashPower > 0.08 && i < this.luciaDustCount * 0.65) {
        // Spray tangentially along the sweeping fiery katana crescent!
        const a = d.ang + (slashSweep - 0.5) * 1.4;
        const r = (0.16 + u * d.rad) * sparkRadScale * scaleFactor;
        arr[i * 3 + 0] = bladeCenter.x - Math.cos(a) * r;
        arr[i * 3 + 1] = bladeCenter.y + d.yOff * scaleFactor + u * 0.08 * scaleFactor;
        arr[i * 3 + 2] = bladeCenter.z + Math.sin(a) * r;
      } else {
        // Fine golden ember motes rising gracefully near the outer astrolabe sanctuary
        const a = d.ang * 2.6 + t * 0.25;
        const r = (0.28 + d.rad) * scaleFactor;
        arr[i * 3 + 0] = c.x + Math.cos(a) * r;
        arr[i * 3 + 1] = 0.02 + u * 0.42 * scaleFactor;
        arr[i * 3 + 2] = c.z + Math.sin(a) * r * 0.8;
      }
    }
    this.luciaDustGeo.attributes.position.needsUpdate = true;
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

  _updateTangdao(dt) {
    // Live-tracked azure/ice-cyan psionic motes & soft mist flowing along Blade_Main!
    const rootPt = this._findPartLocalPoint(['blade_main'], [0.46, 0.0, 0.0]) || this.modelCenter.clone().add(new THREE.Vector3(0.25, 0, 0));
    const tipPt  = this._findPartLocalPoint(['blade_main'], [-0.48, 0.0, 0.0]) || this.modelCenter.clone().add(new THREE.Vector3(-0.35, 0, 0));
    const upDir  = this._findPartWorldDir(['blade_main'], new THREE.Vector3(0, 1, 0));
    const sideDir = this._findPartWorldDir(['blade_main'], new THREE.Vector3(0, 0, 1));
    const t = this._reducedMotion ? 0 : this._time;
    const boost = 1.0 + this.animBoost * 0.85;

    const pt = new THREE.Vector3();
    const spArr = this.tangdaoSparkGeo.attributes.position.array;
    for (let i = 0; i < this.tangdaoSparkCount; i++) {
      const m = this.tangdaoSparkMeta[i];
      if (!this._reducedMotion) m.life = (m.life + dt * m.speed * boost) % 1.0;
      const u = (m.u + m.life * 0.55) % 1.0;
      pt.lerpVectors(rootPt, tipPt, u);
      const ang = m.ang + t * m.drift;
      const rad = m.rad * (0.65 + 0.75 * this.animBoost) * Math.sin(m.life * Math.PI);
      pt.addScaledVector(upDir, Math.sin(ang) * rad + m.life * 0.022 * boost);
      pt.addScaledVector(sideDir, Math.cos(ang) * rad);
      spArr[i * 3 + 0] = pt.x;
      spArr[i * 3 + 1] = pt.y;
      spArr[i * 3 + 2] = pt.z;
    }
    this.tangdaoSparkGeo.attributes.position.needsUpdate = true;

    const mArr = this.tangdaoMistGeo.attributes.position.array;
    for (let i = 0; i < this.tangdaoMistCount; i++) {
      const m = this.tangdaoMistMeta[i];
      if (!this._reducedMotion) m.life = (m.life + dt * m.speed) % 1.0;
      const u = (m.u + m.life * 0.42) % 1.0;
      pt.lerpVectors(rootPt, tipPt, u);
      pt.addScaledVector(upDir, m.yOff + m.life * 0.028 * boost);
      pt.addScaledVector(sideDir, Math.cos(t * 1.4 + m.swirl) * 0.014);
      mArr[i * 3 + 0] = pt.x;
      mArr[i * 3 + 1] = pt.y;
      mArr[i * 3 + 2] = pt.z;
    }
    this.tangdaoMistGeo.attributes.position.needsUpdate = true;
  }

  _updateChiron(dt) {
    // Sleek Molsheim wind-tunnel airflow streamlines hugging Chiron's hood, roof & C-Line (-X -> +X)
    const bodyBox = this._findPartBox(['body_paint', 'carbon_upper']);
    const c = new THREE.Vector3();
    const sz = new THREE.Vector3(4.4, 1.0, 2.1);
    if (bodyBox) {
      bodyBox.getCenter(c);
      bodyBox.getSize(sz);
    } else {
      c.copy(this.modelCenter);
    }

    const t = this._reducedMotion ? 0 : this._time;
    const speedBoost = 0.75 + this.animBoost * 2.15;
    const xMin = c.x - sz.x * 0.56;
    const xSpan = sz.x * 1.18;

    const arr = this.chironFlowGeo.attributes.position.array;
    for (let i = 0; i < this.chironFlowCount; i++) {
      const m = this.chironFlowMeta[i];
      if (!this._reducedMotion) m.u = (m.u + dt * m.speed * speedBoost) % 1.0;
      const u = m.u; // 0 = front horseshoe nose (-X) -> 1 = rear diffuser (+X)
      const px = xMin + u * xSpan;
      // Authentic Chiron aerodynamic roof silhouette curve (low nose -> windshield -> cabin crown -> rear deck)
      const roofProfile = Math.sin(Math.pow(u, 0.85) * Math.PI);
      let py, pz;
      if (m.layer === 0) {
        py = 0.34 + roofProfile * (sz.y * 0.94) + 0.08 * Math.sin(t * 2.0 + m.phase);
        pz = c.z + m.lane * sz.z * 0.68;
      } else if (m.layer === 1) {
        const sideSign = m.lane >= 0 ? 1 : -1;
        py = 0.44 + Math.sin(u * Math.PI) * 0.32;
        pz = c.z + sideSign * (sz.z * 0.52 + 0.07 * Math.sin(u * Math.PI));
      } else {
        py = 0.16 + u * 0.24 + 0.04 * Math.cos(t * 3.0 + m.phase);
        pz = c.z + m.lane * sz.z * 0.88;
      }
      arr[i * 3 + 0] = px;
      arr[i * 3 + 1] = py;
      arr[i * 3 + 2] = pz;
    }
    this.chironFlowGeo.attributes.position.needsUpdate = true;

    this.chironFloorRing.position.set(c.x, 0.008, c.z);
    this.chironFloorRing.scale.set(sz.x * 0.50, 1.0, sz.z * 0.58);
    this.chironRingMat.opacity = THREE.MathUtils.clamp((0.20 + 0.18 * this.animBoost) * this.intensity, 0.06, 0.52);
  }
}
