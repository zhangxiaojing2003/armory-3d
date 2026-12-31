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

function updateTaperedRibbonGeometry(geo, points, cameraPos, halfWidth) {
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

    // Thick high-energy root at impact point -> razor-tapered lightning fissure tip
    const t = i / (count - 1);
    const w = halfWidth * Math.pow(Math.max(0.02, 1.0 - t * 0.92), 0.78);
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

function samplePolylineRange(fullPts, maxFrac, outCount) {
  const n = fullPts.length;
  if (n < 2) return fullPts;
  const clamped = Math.max(0.04, Math.min(1.0, maxFrac));
  const out = [];
  const lastIdx = (n - 1) * clamped;
  for (let i = 0; i < outCount; i++) {
    const f = (i / (outCount - 1)) * lastIdx;
    const i0 = Math.min(n - 2, Math.floor(f));
    const frac = f - i0;
    out.push(new THREE.Vector3().lerpVectors(fullPts[i0], fullPts[i0 + 1], frac));
  }
  return out;
}

function buildLightningPath(start, end, numSegments, jitterScale, archOutVec, archRatio = 0.085) {
  const steps = Math.max(2, Math.round(Math.log2(numSegments)));
  const span = start.distanceTo(end);
  let disp = span * jitterScale;
  let curr = [start.clone(), end.clone()];
  const segDir = new THREE.Vector3();
  const rnd = new THREE.Vector3();
  const perp = new THREE.Vector3();
  for (let s = 0; s < steps; s++) {
    const next = [curr[0]];
    for (let i = 0; i < curr.length - 1; i++) {
      const a = curr[i];
      const b = curr[i + 1];
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      segDir.subVectors(b, a);
      if (segDir.lengthSq() > 1e-10) {
        segDir.normalize();
        rnd.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5);
        // Perpendicular displacement gives crisp angular lightning elbows instead of muddy zig-zags
        perp.copy(rnd).addScaledVector(segDir, -rnd.dot(segDir));
        if (perp.lengthSq() > 1e-8) perp.normalize();
        const kink = (s <= 1 ? (0.7 + Math.random() * 1.15) : (0.45 + Math.random() * 0.95));
        mid.addScaledVector(perp, disp * kink);
      } else {
        mid.x += (Math.random() - 0.5) * 2.0 * disp;
        mid.y += (Math.random() - 0.5) * 2.0 * disp;
        mid.z += (Math.random() - 0.5) * 2.0 * disp;
      }
      if (s === 0 && archOutVec) mid.addScaledVector(archOutVec, span * archRatio);
      next.push(mid, b);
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
    this.stormState = null; // Synced with Stormbreaker / Mjolnir 5-act Bifrost cinema timeline
    this.luciaState = null; // Synced with Lucia DawnFeather golden plasma slash arc wave

    this.parts = [];
    this.vfxSockets = {};
    this.modelRadius = 0.5;
    this.modelCenter = new THREE.Vector3();
    this.asgardSurge = 0;
    this._thorSparksSeeded = false;
    this._asgardSparksSeeded = false;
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
    this._initAsgardStormSystem();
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

  // ===== 1B. STORMBREAKER & MJOLNIR: Cinema-Grade 3-Tier MCU Bifrost Storm Lightning =====
  // Dedicated high-frequency jagged multi-fork plasma system (white-hot core + cyan sheath + indigo corona)
  // anchored directly to `SOCKET_VFX_*` GLB nodes + directional 3D velocity-streaked electric sparks!
  _initAsgardStormSystem() {
    this.asgardGroup = new THREE.Group();
    this.group.add(this.asgardGroup);

    this.asgardCoreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xeaf9ff).multiplyScalar(2.65),
      transparent: true, opacity: 0.94, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.asgardCyanMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x0cb2ff).multiplyScalar(2.25),
      transparent: true, opacity: 0.56, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.asgardIndigoMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x0a38ff).multiplyScalar(1.55),
      transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });

    const makeTriBolt = (numPts, wScale, lifeMin, lifeMax) => {
      const coreGeo = createRibbonGeometry(numPts);
      const cyanGeo = createRibbonGeometry(numPts);
      const indigoGeo = createRibbonGeometry(numPts);
      const coreMesh = new THREE.Mesh(coreGeo, this.asgardCoreMat);
      const cyanMesh = new THREE.Mesh(cyanGeo, this.asgardCyanMat);
      const indigoMesh = new THREE.Mesh(indigoGeo, this.asgardIndigoMat);
      coreMesh.frustumCulled = false;
      cyanMesh.frustumCulled = false;
      indigoMesh.frustumCulled = false;
      this.asgardGroup.add(indigoMesh, cyanMesh, coreMesh);
      return {
        coreGeo, cyanGeo, indigoGeo, coreMesh, cyanMesh, indigoMesh,
        points: [], widthScale: wScale,
        timer: Math.random() * lifeMax,
        life: lifeMin + Math.random() * (lifeMax - lifeMin),
        lifeMin, lifeMax,
        visible: true
      };
    };

    // 11 primary hero lightning discharges with staggered organic lifetimes
    this.asgardBolts = [];
    for (let i = 0; i < 11; i++) {
      this.asgardBolts.push(makeTriBolt(17, 0.78 + (i < 4 ? 0.35 : 0.15) * Math.random(), 0.032, 0.076));
    }

    // 10 tight surface-crawling micro-arcs hugging cutting edge, spine flutes & Groot bark
    this.asgardCrawlArcs = [];
    for (let i = 0; i < 10; i++) {
      this.asgardCrawlArcs.push(makeTriBolt(13, 0.48 + Math.random() * 0.22, 0.026, 0.062));
    }

    // 18 sharp multi-order jagged fork branches snapping off primary bolt elbows
    this.asgardBranches = [];
    for (let i = 0; i < 18; i++) {
      const coreGeo = createRibbonGeometry(9);
      const cyanGeo = createRibbonGeometry(9);
      const coreMesh = new THREE.Mesh(coreGeo, this.asgardCoreMat);
      const cyanMesh = new THREE.Mesh(cyanGeo, this.asgardCyanMat);
      coreMesh.frustumCulled = false;
      cyanMesh.frustumCulled = false;
      this.asgardGroup.add(cyanMesh, coreMesh);
      this.asgardBranches.push({
        coreGeo, cyanGeo, coreMesh, cyanMesh,
        points: [],
        widthScale: 0.42 + Math.random() * 0.26,
        timer: Math.random() * 0.055,
        life: 0.024 + Math.random() * 0.044
      });
    }

    // 72 razor-fine directional 3D velocity-streaked electric sparks (ZERO round blurry dots, ZERO (0,0,0) orb!)
    this.asgardSparkCount = 72;
    const streakShape = new THREE.Shape();
    streakShape.moveTo(0, 0.55);
    streakShape.lineTo(0.065, 0.06);
    streakShape.lineTo(0, -0.55);
    streakShape.lineTo(-0.065, -0.06);
    streakShape.closePath();
    const streakGeo = new THREE.ShapeGeometry(streakShape, 1);
    streakGeo.center();
    this.asgardSparkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x9ce8ff).multiplyScalar(2.85),
      transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.asgardSparkMesh = new THREE.InstancedMesh(streakGeo, this.asgardSparkMat, this.asgardSparkCount);
    this.asgardSparkMesh.frustumCulled = false;
    this.asgardGroup.add(this.asgardSparkMesh);

    this.asgardSparkMeta = Array.from({ length: this.asgardSparkCount }, () => ({
      pos: new THREE.Vector3(0, -999, 0),
      vel: new THREE.Vector3(0, 0.1, 0),
      life: Math.random(),
      speed: 1.4 + Math.random() * 2.1,
      size: 0.55 + Math.random() * 0.95
    }));
    this._asgardDummy = new THREE.Object3D();
    this._asgardUp = new THREE.Vector3(0, 1, 0);
    this._asgardDir = new THREE.Vector3();
    this._asgardZeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.asgardSparkCount; i++) {
      this.asgardSparkMesh.setMatrixAt(i, this._asgardZeroMat);
    }
    this.asgardSparkMesh.instanceMatrix.needsUpdate = true;

    // -----------------------------------------------------------------------
    // 1C. 5-ACT WAKANDA BIFROST CINEMA DEMO VFX (Hidden at t=0 idle, erupts during Play/Scrub!)
    //   - Precision Etched Bifrost 9-Realm Floor Rune Seal (saturated cobalt/cyan, zero white dial wash!)
    //   - Translucent Prismatic-Stream Bifrost Sky Column (crystal-clear hero axe inside!)
    //   - Aerodynamic Razor Cyclone Plasma Trails (aligned with spinning axe!)
    //   - 3 Massive Sky-to-Crown Jagged Thunderbolts + 6 Sky Forks (Act 3)
    //   - Blade-Side (-X) Plasma Cleave Crescent Slash with strict World-Y Floor Clip (ZERO underground clip!)
    //   - Exact Blade-Impact Starburst Flare + Ground Surge Column + Dual Mach Shockwaves + Progressive Ground Fissure Lightning
    // -----------------------------------------------------------------------
    this.asgardDemoGroup = new THREE.Group();
    this.asgardGroup.add(this.asgardDemoGroup);

    const DEMO_VERT = `
      varying vec2 vUv;
      varying vec3 vNormalVS;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vViewPos = -mv.xyz;
        vNormalVS = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `;

    // (1) Bifrost 9-Realm Precision Etched Floor Rune Seal (fine electric cobalt/cyan etching, never milky white!)
    this.asgardSealMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPower: { value: 0 },
        uIntensity: { value: 1.0 },
        uImpact: { value: 0 }
      },
      vertexShader: DEMO_VERT,
      fragmentShader: `
        uniform float uTime; uniform float uPower; uniform float uIntensity; uniform float uImpact;
        varying vec2 vUv;
        void main() {
          if (uPower <= 0.01) discard;
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          float a = atan(p.y, p.x);

          // Razor-fine etched concentric Asgardian Bifrost rings (no chunky white clock dial!)
          float ringOuter = exp(-pow((r - 0.88) / 0.010, 2.0));
          float ringRim2  = exp(-pow((r - 0.82) / 0.007, 2.0)) * 0.65;
          float ringMid   = exp(-pow((r - 0.60) / 0.008, 2.0)) * 0.82;
          float ringInner = exp(-pow((r - 0.34) / 0.008, 2.0)) * 0.72;

          // 9-Realm radial Bifrost hairlines + fine rotating runic dashes
          float spoke = pow(0.5 + 0.5 * cos((a - uTime * 0.30) * 9.0), 48.0) * smoothstep(0.16, 0.24, r) * smoothstep(0.89, 0.84, r);
          float runeBand = smoothstep(0.64, 0.67, r) * smoothstep(0.80, 0.77, r);
          float runeTicks = step(0.45, sin((a + uTime * 0.40) * 18.0)) * step(0.28, cos((a - uTime * 0.22) * 27.0));
          float innerTri = pow(0.5 + 0.5 * cos((a + uTime * 0.50) * 3.0), 30.0) * smoothstep(0.14, 0.34, r) * smoothstep(0.60, 0.40, r);

          // Subtle scorched deep-cobalt sheen only (keeps axe & shockwave 100% dominant!)
          float swirl = 0.5 + 0.5 * sin(a * 6.0 - r * 12.0 - uTime * 3.8);
          float discGlow = exp(-pow(r / 0.52, 2.0)) * (0.025 + 0.045 * uImpact) * swirl;

          float lineMask = clamp(ringOuter * 1.05 + ringRim2 + ringMid + ringInner + spoke * 0.80 + runeBand * runeTicks * 0.48 + innerTri * 0.42, 0.0, 1.25);
          // During heavy impact, dim seal lines slightly so expanding shockwave & fissures own the floor!
          float impactAtten = mix(1.0, 0.62, clamp(uImpact, 0.0, 1.0));
          float energy = (lineMask * impactAtten + discGlow) * smoothstep(1.0, 0.90, r);

          // High-saturation electric cobalt -> Bifrost cyan -> whisper prismatic outer border
          vec3 prism = 0.5 + 0.5 * cos(vec3(0.0, 2.05, 4.15) + a * 2.0 - uTime * 1.6);
          vec3 deepCobalt   = vec3(0.02, 0.18, 0.95);
          vec3 electricCyan = vec3(0.06, 0.68, 1.00);
          vec3 iceEdge      = vec3(0.45, 0.88, 1.00);
          vec3 col = mix(deepCobalt, electricCyan, clamp(lineMask * 0.78, 0.0, 1.0));
          col = mix(col, prism * 0.92, clamp((ringOuter + ringRim2) * 0.42, 0.0, 0.55));
          col = mix(col, iceEdge, clamp(ringOuter * 0.22, 0.0, 0.26));

          float alpha = clamp(energy * uPower * uIntensity * 0.46, 0.0, 0.44);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 0.88, alpha);
        }
      `,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.asgardSealMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 1.66), this.asgardSealMat);
    this.asgardSealMesh.rotation.x = -Math.PI / 2;
    this.asgardSealMesh.frustumCulled = false;
    this.asgardSealMesh.visible = false;
    this.asgardDemoGroup.add(this.asgardSealMesh);

    // (2) Swirling Prismatic-Stream Bifrost Sky Column (razor helical energy filaments, crystal-clear center!)
    this.asgardBeamMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uIntensity: { value: 1.0 } },
      vertexShader: DEMO_VERT,
      fragmentShader: `
        uniform float uTime; uniform float uPower; uniform float uIntensity;
        varying vec2 vUv;
        varying vec3 vNormalVS;
        varying vec3 vViewPos;
        void main() {
          if (uPower <= 0.01) discard;
          float ndv = abs(dot(normalize(vNormalVS), normalize(vViewPos)));
          float edgeRim = pow(1.0 - ndv, 2.6);
          float yFade = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.68, vUv.y);

          // Crisp narrow downward-rushing helical Bifrost energy threads (NO milky frosted glass tube!)
          float s1 = pow(0.5 + 0.5 * sin(vUv.x * 37.699 + vUv.y * 8.0 + uTime * 10.5), 6.5);
          float s2 = pow(0.5 + 0.5 * sin(vUv.x * 62.831 - vUv.y * 14.0 + uTime * 15.0), 8.0);
          float s3 = pow(0.5 + 0.5 * cos(vUv.x * 25.132 + vUv.y * 18.0 + uTime * 7.5), 5.0);
          float streams = s1 * 0.72 + s2 * 0.62 + s3 * 0.38;

          // Rich Bifrost spectral dispersion along grazing rim + deep electric cyan body
          vec3 prism = 0.5 + 0.5 * cos(vec3(0.15, 2.15, 4.25) + vUv.x * 12.566 - vUv.y * 2.5 + uTime * 2.4);
          vec3 deepBlue = vec3(0.03, 0.24, 0.96);
          vec3 cyanCol  = vec3(0.07, 0.66, 1.00);
          vec3 col = mix(deepBlue, cyanCol, clamp(streams * 0.85, 0.0, 1.0));
          col = mix(col, prism * 1.05, clamp(edgeRim * 0.72 + s2 * 0.30, 0.0, 0.82));

          float veil = 0.018 * pow(ndv, 1.5);
          float alpha = clamp((veil + streams * (0.20 + 0.34 * edgeRim) + edgeRim * 0.26) * yFade * uPower * uIntensity * 0.72, 0.0, 0.36);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 0.92, alpha);
        }
      `,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    const beamGeo = new THREE.CylinderGeometry(0.34, 0.25, 2.5, 40, 1, true);
    beamGeo.translate(0, 1.25, 0);
    this.asgardBeamMesh = new THREE.Mesh(beamGeo, this.asgardBeamMat);
    this.asgardBeamMesh.frustumCulled = false;
    this.asgardBeamMesh.visible = false;
    this.asgardDemoGroup.add(this.asgardBeamMesh);

    // (3) Wakanda Boomerang Cyclone Plasma Vortex (sleek razor aerodynamic slipstreams, ZERO blurry white hoops!)
    this.asgardCycloneMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uIntensity: { value: 1.0 } },
      vertexShader: DEMO_VERT,
      fragmentShader: `
        uniform float uTime; uniform float uPower; uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          if (uPower <= 0.01) discard;
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0 || r < 0.26) discard;
          float a = atan(p.y, p.x);

          // Razor-thin twin boomerang blade-tip ionization arcs + trailing whip ribbons
          float r1 = exp(-pow((r - 0.84) / 0.016, 2.0));
          float r2 = exp(-pow((r - 0.68) / 0.022, 2.0));
          float r3 = exp(-pow((r - 0.50) / 0.018, 2.0));
          float t1 = pow(0.5 + 0.5 * sin(a * 2.0 - uTime * 22.0 + r * 4.0), 5.5);
          float t2 = pow(0.5 + 0.5 * sin(a * 2.0 - uTime * 22.0 + 1.8 - r * 5.0), 4.5);
          float t3 = pow(0.5 + 0.5 * sin(a * 3.0 - uTime * 28.0 - r * 6.0), 6.0);

          float energy = (r1 * (0.20 + 1.15 * t1) + r2 * t2 * 0.72 + r3 * t3 * 0.50) * smoothstep(1.0, 0.91, r);
          vec3 deepBlue = vec3(0.03, 0.26, 0.98);
          vec3 cyanCol  = vec3(0.10, 0.74, 1.00);
          vec3 iceEdge  = vec3(0.65, 0.94, 1.00);
          vec3 col = mix(deepBlue, cyanCol, clamp(energy * 0.85, 0.0, 1.0));
          col = mix(col, iceEdge, clamp(r1 * t1 * 0.55, 0.0, 0.65));

          float alpha = clamp(energy * uPower * uIntensity * 0.58, 0.0, 0.52);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 0.98, alpha);
        }
      `,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.asgardCycloneMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 1.44), this.asgardCycloneMat);
    this.asgardCycloneMesh.rotation.x = -Math.PI / 2;
    this.asgardCycloneMesh.frustumCulled = false;
    this.asgardCycloneMesh.visible = false;
    this.asgardDemoGroup.add(this.asgardCycloneMesh);

    // (4) Blade-Side (-X) High-Voltage Plasma Axe-Cleave Arc (Act 4 downward snap cleave!)
    //   - Fixed 180° bug: uses atan(p.y, -p.x) so the crescent strictly hugs the LEFT (-X) Uru Axe Blade!
    //   - World-space floor clip (vWorldPos.y >= 0.008) makes underground plane clipping mathematically IMPOSSIBLE!
    //   - Sleek multi-filament plasma blade-trail (zero blotchy grey cloud fog!)
    this.asgardSlashMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uSweep: { value: 0.5 }, uIntensity: { value: 1.0 } },
      vertexShader: DEMO_VERT,
      fragmentShader: `
        uniform float uTime; uniform float uPower; uniform float uSweep; uniform float uIntensity;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          if (uPower <= 0.01) discard;
          // Hard world-space floor cut: NEVER protrude beneath Y=0 floor grid!
          if (vWorldPos.y < 0.006) discard;
          float floorFade = smoothstep(0.006, 0.065, vWorldPos.y);

          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0 || r < 0.36) discard;

          // Center angle on -X (the Uru axe blade side!): ang = +1.42 (high overhead) -> -0.58 (ground impact)
          float ang = atan(p.y, -p.x);
          if (ang > 1.52 || ang < -0.70) discard;
          float arcU = clamp((1.42 - ang) / 2.00, 0.0, 1.0);
          float arcEnds = smoothstep(1.52, 1.32, ang) * smoothstep(-0.70, -0.46, ang);

          // Fast directional leading blade head + crisp tapering slipstream wake
          float headDist = arcU - uSweep;
          float leadingHead = exp(-pow(headDist / 0.14, 2.0));
          float wakeMask = smoothstep(uSweep - 0.56, uSweep - 0.02, arcU) * smoothstep(uSweep + 0.09, uSweep - 0.01, arcU);
          float sweepEnv = max(leadingHead, wakeMask * 0.78);

          // High-voltage jagged plasma jitter along the razor cutting edge
          float zig = 0.012 * sin(arcU * 42.0 - uTime * 36.0) + 0.007 * cos(arcU * 78.0 + uTime * 28.0);
          float rOuter = 0.87 + zig * (0.45 + 0.55 * leadingHead);
          float razorEdge = exp(-pow((r - rOuter) / 0.014, 2.0));
          float plasmaRib1 = exp(-pow((r - (0.78 + zig * 1.1)) / 0.018, 2.0)) * (0.35 + 0.65 * pow(0.5 + 0.5 * sin(arcU * 26.0 - uTime * 30.0), 2.5));
          float plasmaRib2 = exp(-pow((r - (0.68 - zig * 0.9)) / 0.024, 2.0)) * (0.25 + 0.75 * pow(0.5 + 0.5 * cos(arcU * 34.0 - uTime * 24.0), 3.0));
          float tightSheath = exp(-pow((r - 0.81) / 0.075, 2.0)) * 0.22 * leadingHead;

          float energy = (razorEdge * 1.35 + plasmaRib1 * 0.72 + plasmaRib2 * 0.44 + tightSheath) * arcEnds * sweepEnv * floorFade;
          vec3 deepCobalt = vec3(0.03, 0.28, 1.00);
          vec3 elecCyan   = vec3(0.08, 0.76, 1.00);
          vec3 iceBlade   = vec3(0.76, 0.96, 1.00);
          vec3 col = mix(deepCobalt, elecCyan, clamp(plasmaRib1 * 0.8 + razorEdge * 0.5, 0.0, 1.0));
          col = mix(col, iceBlade, clamp(razorEdge * 0.86 * (0.55 + 0.45 * leadingHead), 0.0, 0.92));

          float alpha = clamp(energy * uPower * uIntensity * 0.74, 0.0, 0.76);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 1.14, alpha);
        }
      `,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.asgardSlashMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.30, 1.30), this.asgardSlashMat);
    this.asgardSlashMesh.frustumCulled = false;
    this.asgardSlashMesh.visible = false;
    this.asgardDemoGroup.add(this.asgardSlashMesh);

    // (4B) Ground-Plant Impact Starburst Flare & Instant Surge Plume (triggers at exact blade contact!)
    this.asgardImpactFlareMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uFlash: { value: 0 }, uIntensity: { value: 1.0 } },
      vertexShader: DEMO_VERT,
      fragmentShader: `
        uniform float uTime; uniform float uFlash; uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          if (uFlash <= 0.01) discard;
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          float a = atan(p.y, p.x);

          // Crisp radial plasma rays + compact diamond impact core (never a giant white fog blob!)
          float rays1 = pow(0.5 + 0.5 * cos(a * 12.0 + uTime * 9.0), 7.0);
          float rays2 = pow(0.5 + 0.5 * sin(a * 20.0 - uTime * 14.0), 9.0);
          float core  = exp(-pow(r / 0.16, 2.0));
          float ring  = exp(-pow((r - 0.24 - (1.0 - uFlash) * 0.22) / 0.032, 2.0)) * 0.85;
          float spikes = (rays1 * 0.72 + rays2 * 0.48) * exp(-pow(r / 0.56, 1.6)) * smoothstep(0.05, 0.16, r);

          float energy = (core * 1.15 + ring + spikes) * smoothstep(1.0, 0.82, r);
          vec3 col = mix(vec3(0.04, 0.42, 1.0), vec3(0.14, 0.82, 1.0), clamp(energy * 0.85, 0.0, 1.0));
          col = mix(col, vec3(0.84, 0.98, 1.0), clamp(core * 0.85 + ring * 0.35, 0.0, 0.92));

          float alpha = clamp(energy * uFlash * uIntensity * 0.84, 0.0, 0.82);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 1.22, alpha);
        }
      `,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.asgardImpactFlareMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), this.asgardImpactFlareMat);
    this.asgardImpactFlareMesh.rotation.x = -Math.PI / 2;
    this.asgardImpactFlareMesh.frustumCulled = false;
    this.asgardImpactFlareMesh.visible = false;
    this.asgardDemoGroup.add(this.asgardImpactFlareMesh);

    // Low-profile jagged ground-burst plasma shock skirt (uneven organic flame tongues, ZERO flat top edge or obscuring tube!)
    this.asgardImpactPillarMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uFlash: { value: 0 }, uIntensity: { value: 1.0 } },
      vertexShader: DEMO_VERT,
      fragmentShader: `
        uniform float uTime; uniform float uFlash; uniform float uIntensity;
        varying vec2 vUv;
        varying vec3 vNormalVS;
        varying vec3 vViewPos;
        void main() {
          if (uFlash <= 0.01) discard;
          float ndv = abs(dot(normalize(vNormalVS), normalize(vViewPos)));
          float rim = pow(1.0 - ndv, 2.4);
          // Organic jagged top silhouette: varying spike reach per azimuth so top NEVER looks cut straight!
          float ang = vUv.x * 6.2831853;
          float reach = 0.42 + 0.28 * sin(ang * 7.0 + uTime * 8.0) + 0.18 * cos(ang * 13.0 - uTime * 11.0);
          float yNorm = vUv.y / max(0.22, reach);
          if (yNorm > 1.0) discard;
          float yEnv = smoothstep(0.0, 0.10, vUv.y) * pow(max(0.0, 1.0 - yNorm), 2.35);
          float streaks = pow(0.5 + 0.5 * sin(ang * 11.0 - vUv.y * 10.0 - uTime * 26.0), 4.5)
                        + pow(0.5 + 0.5 * cos(ang * 17.0 + vUv.y * 14.0 - uTime * 19.0), 5.0) * 0.65;
          float energy = (streaks * 0.78 + rim * 0.35) * yEnv;
          vec3 col = mix(vec3(0.03, 0.30, 1.00), vec3(0.16, 0.84, 1.00), clamp(streaks * 0.75, 0.0, 1.0));
          col = mix(col, vec3(0.74, 0.96, 1.00), clamp(streaks * (1.0 - vUv.y) * 0.55, 0.0, 0.65));
          float alpha = clamp(energy * uFlash * uIntensity * 0.64, 0.0, 0.54);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 1.08, alpha);
        }
      `,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    const impPillarGeo = new THREE.CylinderGeometry(0.32, 0.09, 0.44, 36, 1, true);
    impPillarGeo.translate(0, 0.22, 0);
    this.asgardImpactPillarMesh = new THREE.Mesh(impPillarGeo, this.asgardImpactPillarMat);
    this.asgardImpactPillarMesh.frustumCulled = false;
    this.asgardImpactPillarMesh.visible = false;
    this.asgardDemoGroup.add(this.asgardImpactPillarMesh);

    // (5) Dual-Stage Expanding Ground Electric Shockwave Ring (Act 4 impact!)
    this.asgardShockMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uShock: { value: 0 }, uPower: { value: 0 }, uIntensity: { value: 1.0 } },
      vertexShader: DEMO_VERT,
      fragmentShader: `
        uniform float uTime; uniform float uShock; uniform float uPower; uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          if (uPower <= 0.01) discard;
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          float a = atan(p.y, p.x);

          // Explosive fast-out, drag-decelerating shockwave physics (pow 0.52)
          float waveR = mix(0.06, 0.94, pow(uShock, 0.52));
          float echoR = mix(0.03, 0.64, pow(uShock, 0.68));
          float jitter = 0.012 * sin(a * 18.0 + uTime * 26.0) + 0.007 * cos(a * 31.0 - uTime * 21.0);

          // Razor leading plasma crest + directional inward plasma streaks + crisp secondary Mach ring (zero mesh wave dots!)
          float dWave = r - (waveR + jitter);
          float crest = exp(-pow(dWave / 0.016, 2.0));
          float radialWash = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(a * 16.0 + uTime * 6.0), 3.0);
          float wake  = smoothstep(waveR - 0.16, waveR, r) * smoothstep(waveR + 0.02, waveR - 0.004, r) * 0.24 * radialWash;
          float echo  = exp(-pow((r - echoR - jitter * 0.60) / 0.012, 2.0)) * 0.52;
          float radialFil = pow(0.5 + 0.5 * sin(a * 10.0 + sin(r * 8.0) * 0.8), 18.0) * smoothstep(0.05, 0.14, r) * smoothstep(waveR + 0.02, waveR - 0.08, r) * 0.34;

          float fadeOut = (1.0 - smoothstep(0.56, 1.0, uShock)) * smoothstep(1.0, 0.90, r);
          float energy = (crest * 1.32 + wake + echo + radialFil) * fadeOut;

          vec3 deepCobalt = vec3(0.02, 0.24, 1.00);
          vec3 elecCyan   = vec3(0.07, 0.72, 1.00);
          vec3 iceCrest   = vec3(0.76, 0.96, 1.00);
          vec3 col = mix(deepCobalt, elecCyan, clamp(wake * 1.5 + echo * 0.9 + radialFil, 0.0, 1.0));
          col = mix(col, iceCrest, clamp(crest * 0.84, 0.0, 0.90));

          float alpha = clamp(energy * uPower * uIntensity * 0.70, 0.0, 0.64);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 1.12, alpha);
        }
      `,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    this.asgardShockMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 2.35), this.asgardShockMat);
    this.asgardShockMesh.rotation.x = -Math.PI / 2;
    this.asgardShockMesh.frustumCulled = false;
    this.asgardShockMesh.visible = false;
    this.asgardDemoGroup.add(this.asgardShockMesh);

    // (6) 3 Massive Sky-to-Crown Jagged Thunderbolts (Act 3) + 6 Sky Forks
    //     + 2 Instant Impact Counter-Surge Bolts (Act 4 contact)
    //     + 10 Progressive Ground Fissure Lightning Veins + 6 Fissure Branches (Act 4 impact!)
    this.asgardSkyBolts = [];
    for (let i = 0; i < 3; i++) {
      this.asgardSkyBolts.push(makeTriBolt(33, 1.48 - i * 0.22, 0.030, 0.062));
    }
    this.asgardSkyForks = [];
    for (let i = 0; i < 6; i++) {
      const coreGeo = createRibbonGeometry(9);
      const cyanGeo = createRibbonGeometry(9);
      const coreMesh = new THREE.Mesh(coreGeo, this.asgardCoreMat);
      const cyanMesh = new THREE.Mesh(cyanGeo, this.asgardCyanMat);
      coreMesh.frustumCulled = false;
      cyanMesh.frustumCulled = false;
      coreMesh.visible = cyanMesh.visible = false;
      this.asgardDemoGroup.add(cyanMesh, coreMesh);
      this.asgardSkyForks.push({ coreGeo, cyanGeo, coreMesh, cyanMesh, points: [], timer: 999, life: 0.04 });
    }
    this.asgardImpactBolts = [];
    for (let i = 0; i < 2; i++) {
      this.asgardImpactBolts.push(makeTriBolt(33, 1.65 - i * 0.35, 0.024, 0.048));
    }
    // 10 deterministic asymmetric ground lightning fissure trunks + 6 secondary forks that tear outward smoothly!
    this.asgardGroundCracks = [];
    this._asgardCrackSeedPos = new THREE.Vector3(999, 999, 999);
    for (let i = 0; i < 10; i++) {
      const coreGeo = createRibbonGeometry(13);
      const cyanGeo = createRibbonGeometry(13);
      const indigoGeo = createRibbonGeometry(13);
      const coreMesh = new THREE.Mesh(coreGeo, this.asgardCoreMat);
      const cyanMesh = new THREE.Mesh(cyanGeo, this.asgardCyanMat);
      const indigoMesh = new THREE.Mesh(indigoGeo, this.asgardIndigoMat);
      coreMesh.frustumCulled = false;
      cyanMesh.frustumCulled = false;
      indigoMesh.frustumCulled = false;
      coreMesh.visible = cyanMesh.visible = indigoMesh.visible = false;
      this.asgardDemoGroup.add(indigoMesh, cyanMesh, coreMesh);
      this.asgardGroundCracks.push({
        coreGeo, cyanGeo, indigoGeo, coreMesh, cyanMesh, indigoMesh,
        fullPoints: [],
        lengthFactor: 0.68 + (i % 3) * 0.16 + ((i * 7) % 5) * 0.035,
        angleOffset: ((i * 1.6180339) % 1.0 - 0.5) * 0.24
      });
    }
    this.asgardGroundBranches = [];
    for (let i = 0; i < 6; i++) {
      const coreGeo = createRibbonGeometry(9);
      const cyanGeo = createRibbonGeometry(9);
      const coreMesh = new THREE.Mesh(coreGeo, this.asgardCoreMat);
      const cyanMesh = new THREE.Mesh(cyanGeo, this.asgardCyanMat);
      coreMesh.frustumCulled = false;
      cyanMesh.frustumCulled = false;
      coreMesh.visible = cyanMesh.visible = false;
      this.asgardDemoGroup.add(cyanMesh, coreMesh);
      this.asgardGroundBranches.push({ coreGeo, cyanGeo, coreMesh, cyanMesh, fullPoints: [], parentIdx: i });
    }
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
    this.thorGroup.visible    = (this.presetKey === 'thor');
    this.asgardGroup.visible  = (this.presetKey === 'mjolnir' || this.presetKey === 'stormbreaker');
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
    this.asgardCoreMat.opacity = THREE.MathUtils.clamp(0.84 * k + 0.14, 0.25, 0.98);
    this.asgardCyanMat.opacity = THREE.MathUtils.clamp(0.42 * k + 0.14, 0.14, 0.72);
    this.asgardIndigoMat.opacity = THREE.MathUtils.clamp(0.18 * k + 0.06, 0.06, 0.36);
    this.asgardSparkMat.opacity = THREE.MathUtils.clamp(0.72 * k + 0.18, 0.2, 0.96);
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

  setStormState(st) {
    this.stormState = st || null;
  }

  setLuciaState(st) {
    this.luciaState = st || null;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    this.group.visible = this.enabled;
    if (this.enabled) this._accum = 999;
  }

  bindModel(parts, modelCenter, modelRadius, autoPresetKey, vfxSockets = null) {
    this.parts = parts || [];
    this.vfxSockets = vfxSockets || {};
    this.modelCenter.copy(modelCenter);
    this.modelRadius = Math.max(0.02, modelRadius);
    this._thorSparksSeeded = false;
    this._asgardSparksSeeded = false;
    // Scatter thor sparks around modelCenter immediately so ZERO particles ever pile up at (0,0,0)!
    const arr = this.thorSparkGeo.attributes.position.array;
    for (let i = 0; i < this.thorSparkCount; i++) {
      arr[i * 3 + 0] = modelCenter.x + (Math.random() - 0.5) * this.modelRadius * 0.22;
      arr[i * 3 + 1] = modelCenter.y + (Math.random() - 0.5) * this.modelRadius * 0.22;
      arr[i * 3 + 2] = modelCenter.z + (Math.random() - 0.5) * this.modelRadius * 0.22;
    }
    this.thorSparkGeo.attributes.position.needsUpdate = true;
    for (const b of this.asgardBolts) b.timer = 999;
    for (const c of this.asgardCrawlArcs) c.timer = 999;
    for (const br of this.asgardBranches) br.timer = 999;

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

  _getVfxSocketPos(name) {
    const node = this.vfxSockets && this.vfxSockets[name];
    if (!node) return null;
    node.updateMatrixWorld(true);
    return new THREE.Vector3().setFromMatrixPosition(node.matrixWorld);
  }

  // ---------------------------------------------------------------------------
  // Per-Frame Update Dispatch
  // ---------------------------------------------------------------------------
  update(dt, camera) {
    if (!this.enabled || !this.parts.length) return;
    this._time += dt;

    if (this.presetKey === 'mjolnir' || this.presetKey === 'stormbreaker') {
      this._updateAsgardStorm(dt, camera);
    } else if (this.presetKey === 'thor') {
      this._updateThor(dt, camera);
    } else if (this.presetKey === 'modao') this._updateModao(dt);
    else if (this.presetKey === 'dragon') this._updateDragon(dt);
    else if (this.presetKey === 'lucia') this._updateLucia(dt);
    else if (this.presetKey === 'optic') this._updateOptic(dt);
    else if (this.presetKey === 'tangdao') this._updateTangdao(dt);
    else if (this.presetKey === 'chiron') this._updateChiron(dt);
  }

  _buildAsgardAnchors() {
    const pairs = [];
    const crawls = [];

    if (this.presetKey === 'mjolnir') {
      const crown = this._getVfxSocketPos('SOCKET_Top_Crown') || this._getVfxSocketPos('SOCKET_VFX_TRAIL_01') || this._findPartLocalPoint(['top_crown', 'head_body'], [-0.52, 0.0, 0.0]);
      const headUpF = this._findPartLocalPoint(['head_body'], [0.0, 0.48, 0.48]);
      const headDnF = this._findPartLocalPoint(['head_body'], [0.0, -0.48, 0.48]);
      const headUpB = this._findPartLocalPoint(['head_body'], [0.0, 0.48, -0.48]);
      const headDnB = this._findPartLocalPoint(['head_body'], [0.0, -0.48, -0.48]);
      const neck = this._getVfxSocketPos('SOCKET_Head_Center') || this._getVfxSocketPos('SOCKET_VFX_CORE') || this._findPartLocalPoint(['neck_collar', 'head_body'], [0.46, 0.0, 0.35]);
      const rings = this._findPartLocalPoint(['handle_rings', 'leather_grip'], [0.0, 0.0, 0.52]);
      const pommel = this._getVfxSocketPos('SOCKET_Pommel_Pin') || this._getVfxSocketPos('SOCKET_VFX_TIP') || this._findPartLocalPoint(['pommel_cap'], [0.15, 0.0, 0.42]);

      const dF = this._findPartWorldDir(['head_body'], new THREE.Vector3(0, 0.3, 1));
      const dB = this._findPartWorldDir(['head_body'], new THREE.Vector3(0, 0.3, -1));
      const dU = this._findPartWorldDir(['head_body'], new THREE.Vector3(-0.3, 1, 0.3));
      const dD = this._findPartWorldDir(['head_body'], new THREE.Vector3(0.2, -1, 0.4));

      if (crown && headUpF) pairs.push([crown, headUpF, dU, 0.14]);
      if (headUpF && headDnF) pairs.push([headUpF, headDnF, dF, 0.14]);
      if (crown && headDnB) pairs.push([crown, headDnB, dB, 0.14]);
      if (headUpB && headDnB) pairs.push([headUpB, headDnB, dB, 0.13]);
      if (headUpB && neck) pairs.push([headUpB, neck, dB, 0.14]);
      if (headUpF && rings) pairs.push([headUpF, rings, dF, 0.15]);
      if (neck && pommel) pairs.push([neck, pommel, dD, 0.15]);
      if (crown) pairs.push([crown, crown.clone().addScaledVector(dU, this.modelRadius * 0.24), dU, 0.20]);

      if (headUpF && headUpB) crawls.push([headUpF, headUpB, dU]);
      if (headDnF && headDnB) crawls.push([headDnF, headDnB, dD]);
      if (headUpF && neck) crawls.push([headUpF, neck, dF]);
      if (headDnB && rings) crawls.push([headDnB, rings, dB]);
      return { pairs, crawls };
    }

    // STORMBREAKER: Prefer exact GLB `SOCKET_VFX_*` anchors (100% synced with Blender V4!), fallback to live bbox
    const pCore = this._getVfxSocketPos('SOCKET_VFX_CORE') || this._findPartLocalPoint(['center_bridge'], [0.0, 0.0, 0.0]);
    const pTip = this._getVfxSocketPos('SOCKET_VFX_TIP') || this._findPartLocalPoint(['axe_blade'], [0.0, -0.48, 0.0]);
    const pCrown = this._getVfxSocketPos('SOCKET_VFX_TRAIL_01') || this._findPartLocalPoint(['hammer_poll'], [0.0, 0.48, 0.0]);
    const pFront = this._getVfxSocketPos('SOCKET_VFX_TRAIL_02') || this._findPartLocalPoint(['axe_blade'], [-0.47, -0.06, 0.0]);
    const pRear = this._getVfxSocketPos('SOCKET_VFX_TRAIL_03') || this._findPartLocalPoint(['axe_blade'], [0.47, -0.05, 0.0]);
    const pPollF = this._getVfxSocketPos('SOCKET_VFX_POLL_F') || this._findPartLocalPoint(['hammer_poll'], [-0.36, 0.34, 0.40]);
    const pPollR = this._getVfxSocketPos('SOCKET_VFX_POLL_R') || this._findPartLocalPoint(['hammer_poll'], [0.36, 0.34, -0.40]);
    const pGrootMid = this._getVfxSocketPos('SOCKET_VFX_GROOT_MID') || this._findPartLocalPoint(['groot_main_trunk', 'groot_handle', 'groot_shaft'], [0.05, 0.08, 0.35]);
    const pGrootTail = this._getVfxSocketPos('SOCKET_VFX_GROOT_TAIL') || this._findPartLocalPoint(['groot_main_trunk', 'groot_handle', 'groot_roottail'], [0.46, 0.04, 0.0]);

    const dZpos = this._findPartWorldDir(['axe_blade'], new THREE.Vector3(0, 0.15, 1));
    const dZneg = this._findPartWorldDir(['axe_blade'], new THREE.Vector3(0, 0.15, -1));
    const dUpF = this._findPartWorldDir(['hammer_poll'], new THREE.Vector3(-0.55, 0.72, 0.42));
    const dUpR = this._findPartWorldDir(['hammer_poll'], new THREE.Vector3(0.55, 0.75, -0.35));
    const dDnF = this._findPartWorldDir(['axe_blade'], new THREE.Vector3(-0.45, -0.78, 0.42));
    const dDnR = this._findPartWorldDir(['axe_blade'], new THREE.Vector3(0.45, -0.75, -0.35));
    const dOutL = this._findPartWorldDir(['axe_blade'], new THREE.Vector3(-0.85, -0.40, 0.30));

    // 11 dramatic MCU primary arcs + atmospheric whips off crown & crescent horn!
    if (pPollF && pFront) pairs.push([pPollF, pFront, dUpF, 0.16]);
    if (pFront && pTip) pairs.push([pFront, pTip, dDnF, 0.13]);
    if (pTip && pRear) pairs.push([pTip, pRear, dDnR, 0.13]);
    if (pCrown && pCore) pairs.push([pCrown, pCore, dZpos, 0.15]);
    if (pCore && pRear) pairs.push([pCore, pRear, dZpos, 0.15]);
    if (pPollR && pCore) pairs.push([pPollR, pCore, dZneg, 0.15]);
    if (pRear && pGrootMid) pairs.push([pRear, pGrootMid, dZpos, 0.16]);
    if (pCore && pGrootMid) pairs.push([pCore, pGrootMid, dZneg, 0.15]);
    if (pGrootMid && pGrootTail) pairs.push([pGrootMid, pGrootTail, dZpos, 0.17]);
    // High-energy atmospheric Bifrost whips snapping off hammer crown & front blade horn!
    if (pCrown) pairs.push([pCrown, pCrown.clone().addScaledVector(dUpF, this.modelRadius * 0.24), dUpF, 0.22]);
    if (pFront) pairs.push([pFront, pFront.clone().addScaledVector(dOutL, this.modelRadius * 0.22), dOutL, 0.22]);

    // 10 tight contour-crawling micro-arcs directly along Uru runes, spine flute, bevel & Groot vines!
    if (pCrown && pPollF) crawls.push([pCrown, pPollF, dZpos]);
    if (pCrown && pPollR) crawls.push([pCrown, pPollR, dZneg]);
    if (pPollF && pCore) crawls.push([pPollF, pCore, dZpos]);
    if (pCore && pTip) crawls.push([pCore, pTip, dZpos]);
    if (pCore && pTip) crawls.push([pCore, pTip, dZneg]);
    if (pFront && pTip) crawls.push([pFront, pTip, dZpos]);
    if (pTip && pRear) crawls.push([pTip, pRear, dZneg]);
    if (pFront && pCore) crawls.push([pFront, pCore, dZpos]);
    if (pCore && pGrootMid) crawls.push([pCore, pGrootMid, dZpos]);
    if (pGrootMid && pGrootTail) crawls.push([pGrootMid, pGrootTail, dZneg]);

    return { pairs, crawls };
  }

  _updateAsgardStorm(dt, camera) {
    // Periodic high-voltage Bifrost surge pulse (~every 1.9s)
    const surgePhase = (this._time % 1.92) / 1.92;
    const autoSurge = surgePhase < 0.13 ? Math.sin((surgePhase / 0.13) * Math.PI) : 0;
    const flicker = 0.82 + 0.18 * Math.sin(this._time * 37.0) * Math.cos(this._time * 23.0);
    const surge = Math.max(autoSurge, this.animBoost * 0.9);
    this.asgardSurge = surge;

    const k = this.intensity;
    this.asgardCoreMat.opacity = THREE.MathUtils.clamp((0.84 * k + 0.14 + surge * 0.22) * flicker, 0.25, 1.0);
    this.asgardCyanMat.opacity = THREE.MathUtils.clamp((0.40 * k + 0.14 + surge * 0.28) * flicker, 0.12, 0.82);
    this.asgardIndigoMat.opacity = THREE.MathUtils.clamp((0.18 * k + 0.06 + surge * 0.18) * flicker, 0.06, 0.44);

    const { pairs, crawls } = this._buildAsgardAnchors();
    const jitterPos = this.modelRadius * 0.015;
    const timeScale = this._reducedMotion ? 0.15 : 1.0;

    // 1. Update primary hero bolts with asynchronous staggered lifetimes
    for (let i = 0; i < this.asgardBolts.length; i++) {
      const b = this.asgardBolts[i];
      b.timer += dt * timeScale;
      if (i >= pairs.length) {
        b.coreMesh.visible = b.cyanMesh.visible = b.indigoMesh.visible = false;
        continue;
      }
      if (b.timer >= b.life || b.points.length < 2) {
        b.timer = 0;
        b.life = (b.lifeMin + Math.random() * (b.lifeMax - b.lifeMin)) * (surge > 0.35 ? 0.68 : 1.0);
        const [pA, pB, arch, jit] = pairs[i];
        // Atmospheric corona whips (indices >= 9) snap intermittently and strongly during surges!
        const isWhip = i >= 9;
        const showWhip = !isWhip || (Math.random() < (0.42 + surge * 0.52));
        if (!showWhip) {
          b.visible = false;
          b.coreMesh.visible = b.cyanMesh.visible = b.indigoMesh.visible = false;
          continue;
        }
        b.visible = true;
        const s = pA.clone().add(new THREE.Vector3((Math.random() - 0.5) * jitterPos, (Math.random() - 0.5) * jitterPos, (Math.random() - 0.5) * jitterPos));
        const e = pB.clone().add(new THREE.Vector3((Math.random() - 0.5) * jitterPos, (Math.random() - 0.5) * jitterPos, (Math.random() - 0.5) * jitterPos));
        b.points = buildLightningPath(s, e, 16, jit * (0.85 + 0.32 * k), arch, isWhip ? 0.14 : 0.10);
        b.coreMesh.visible = b.cyanMesh.visible = b.indigoMesh.visible = true;
      }
    }

    // 2. Update tight contour-crawling surface micro-arcs
    for (let i = 0; i < this.asgardCrawlArcs.length; i++) {
      const c = this.asgardCrawlArcs[i];
      c.timer += dt * timeScale;
      if (i >= crawls.length) {
        c.coreMesh.visible = c.cyanMesh.visible = c.indigoMesh.visible = false;
        continue;
      }
      if (c.timer >= c.life || c.points.length < 2) {
        c.timer = 0;
        c.life = c.lifeMin + Math.random() * (c.lifeMax - c.lifeMin);
        const [pA, pB, arch] = crawls[i];
        const s = pA.clone().addScaledVector(arch, this.modelRadius * 0.008);
        const e = pB.clone().addScaledVector(arch, this.modelRadius * 0.008);
        c.points = buildLightningPath(s, e, 12, 0.085, arch, 0.032);
        const on = Math.random() < (0.72 + surge * 0.25);
        c.coreMesh.visible = c.cyanMesh.visible = c.indigoMesh.visible = on;
      }
    }

    // 3. Update multi-order jagged fork branches snapping off active primary elbows
    const activeBolts = this.asgardBolts.filter((b) => b.coreMesh.visible && b.points.length > 6);
    for (let i = 0; i < this.asgardBranches.length; i++) {
      const br = this.asgardBranches[i];
      br.timer += dt * timeScale;
      if (br.timer >= br.life || br.points.length < 2) {
        br.timer = 0;
        br.life = 0.022 + Math.random() * 0.044;
        const parent = activeBolts.length ? activeBolts[i % activeBolts.length] : null;
        if (parent && Math.random() < (0.64 + surge * 0.30)) {
          const idx = 2 + Math.floor(Math.random() * (parent.points.length - 5));
          const origin = parent.points[idx].clone();
          const len = this.modelRadius * (0.065 + Math.random() * (0.115 + surge * 0.075));
          const dir = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.38) * 0.85, Math.random() - 0.5).normalize();
          br.points = buildLightningPath(origin, origin.clone().addScaledVector(dir, len), 8, 0.21, null, 0.0);
          br.coreMesh.visible = br.cyanMesh.visible = true;
        } else {
          br.coreMesh.visible = br.cyanMesh.visible = false;
        }
      }
    }

    // 4. Rebuild camera-billboarded 3-tier ribbons every frame (refined sleek core so V5 Uru reliefs & Groot vines stay razor-clear!)
    const baseW = Math.max(0.00028, this.modelRadius * 0.00126) * (0.74 + 0.30 * k + 0.36 * surge);
    for (const b of this.asgardBolts) {
      if (!b.coreMesh.visible || b.points.length < 2) continue;
      const w = baseW * b.widthScale;
      updateRibbonGeometry(b.coreGeo, b.points, camera.position, w);
      updateRibbonGeometry(b.cyanGeo, b.points, camera.position, w * 2.85);
      updateRibbonGeometry(b.indigoGeo, b.points, camera.position, w * 6.5);
    }
    for (const c of this.asgardCrawlArcs) {
      if (!c.coreMesh.visible || c.points.length < 2) continue;
      const w = baseW * c.widthScale;
      updateRibbonGeometry(c.coreGeo, c.points, camera.position, w);
      updateRibbonGeometry(c.cyanGeo, c.points, camera.position, w * 2.6);
      updateRibbonGeometry(c.indigoGeo, c.points, camera.position, w * 5.6);
    }
    for (const br of this.asgardBranches) {
      if (!br.coreMesh.visible || br.points.length < 2) continue;
      const w = baseW * br.widthScale;
      updateRibbonGeometry(br.coreGeo, br.points, camera.position, w);
      updateRibbonGeometry(br.cyanGeo, br.points, camera.position, w * 2.7);
    }

    // 5. Update directional 3D velocity-streaked micro-sparks (with parabolic fountain spray on Act 4 ground impact!)
    const st = this.stormState;
    const isImpactSpray = Boolean(st && (st.impactPower || 0) > 0.14);
    const pTipLive = this.presetKey === 'mjolnir'
      ? (this._getVfxSocketPos('SOCKET_Strike_Front') || this._getVfxSocketPos('SOCKET_Head_Center') || this._findPartLocalPoint(['head_body'], [0, -0.48, 0]) || this.modelCenter)
      : (this._getVfxSocketPos('SOCKET_VFX_TIP') || this._getVfxSocketPos('SOCKET_VFX_CORE') || this.modelCenter);
    const pFrontLive = this.presetKey === 'mjolnir'
      ? (this._getVfxSocketPos('SOCKET_Top_Crown') || pTipLive)
      : (this._getVfxSocketPos('SOCKET_VFX_TRAIL_02') || pTipLive);
    const impactOrigX = this.presetKey === 'stormbreaker'
      ? (pTipLive.x * 0.70 + pFrontLive.x * 0.30)
      : (pTipLive.x * 0.78 + pFrontLive.x * 0.22);
    const impactOrigZ = this.presetKey === 'stormbreaker'
      ? (pTipLive.z * 0.70 + pFrontLive.z * 0.30)
      : (pTipLive.z * 0.78 + pFrontLive.z * 0.22);

    const spawnSources = activeBolts.length ? activeBolts : this.asgardCrawlArcs;
    const sparkLenBase = this.modelRadius * (0.017 + surge * 0.011 + (isImpactSpray ? 0.010 : 0));
    const sparkWidBase = this.modelRadius * 0.0023;
    for (let i = 0; i < this.asgardSparkCount; i++) {
      const m = this.asgardSparkMeta[i];
      const useFountain = isImpactSpray && i < 48;
      if (!this._asgardSparksSeeded || m.life >= 1.0) {
        m.life = this._asgardSparksSeeded ? 0.0 : Math.random();
        if (useFountain) {
          const ang = Math.random() * Math.PI * 2.0;
          const rOff = Math.random() * this.modelRadius * 0.08;
          m.pos.set(
            impactOrigX + Math.cos(ang) * rOff,
            0.014 + Math.random() * 0.04,
            impactOrigZ + Math.sin(ang) * rOff
          );
          const sf = this.modelRadius / 0.56;
          const horiz = (0.48 + Math.random() * 0.92) * (0.6 + 0.5 * (st.impactPower || 0)) * (0.45 + 0.55 * sf);
          m.vel.set(
            Math.cos(ang) * horiz,
            (0.38 + Math.random() * 0.82) * (0.45 + 0.55 * sf),
            Math.sin(ang) * horiz
          );
          m.speed = 1.15 + Math.random() * 1.45;
          m.size = 0.72 + Math.random() * 0.95;
        } else {
          const src = spawnSources.length ? spawnSources[i % spawnSources.length] : null;
          const pt = (src && src.points.length)
            ? src.points[Math.floor(Math.random() * src.points.length)]
            : this.modelCenter;
          m.pos.copy(pt).add(new THREE.Vector3(
            (Math.random() - 0.5) * this.modelRadius * 0.04,
            (Math.random() - 0.5) * this.modelRadius * 0.04,
            (Math.random() - 0.5) * this.modelRadius * 0.04
          ));
          const radial = m.pos.clone().sub(this.modelCenter);
          if (radial.lengthSq() > 1e-6) radial.normalize();
          else radial.set(0, 1, 0);
          m.vel.copy(radial).multiplyScalar(0.14 + Math.random() * 0.18).add(new THREE.Vector3(
            (Math.random() - 0.5) * 0.20,
            0.04 + Math.random() * 0.18,
            (Math.random() - 0.5) * 0.20
          ));
          m.speed = 1.6 + Math.random() * 2.2;
          m.size = 0.55 + Math.random() * 0.85;
        }
      } else if (!this._reducedMotion) {
        m.life += dt * m.speed;
        if (useFountain) {
          m.vel.y -= 1.85 * dt; // Authentic ballistic gravity arc for impact sparks!
          m.pos.addScaledVector(m.vel, dt);
          if (m.pos.y < 0.008) {
            m.pos.y = 0.008;
            m.vel.y = Math.abs(m.vel.y) * 0.32;
            m.vel.x *= 0.72;
            m.vel.z *= 0.72;
          }
        } else {
          m.pos.addScaledVector(m.vel, dt);
          m.vel.multiplyScalar(1.0 - Math.min(0.4, dt * 1.8));
        }
      }

      const fade = Math.sin(Math.min(1.0, m.life) * Math.PI);
      if (fade < 0.04) {
        this.asgardSparkMesh.setMatrixAt(i, this._asgardZeroMat);
      } else {
        this._asgardDir.copy(m.vel);
        if (this._asgardDir.lengthSq() < 1e-6) this._asgardDir.set(0, 1, 0);
        else this._asgardDir.normalize();
        this._asgardDummy.position.copy(m.pos);
        this._asgardDummy.quaternion.setFromUnitVectors(this._asgardUp, this._asgardDir);
        const s = fade * m.size;
        this._asgardDummy.scale.set(sparkWidBase * s, sparkLenBase * s, sparkWidBase * s);
        this._asgardDummy.updateMatrix();
        this.asgardSparkMesh.setMatrixAt(i, this._asgardDummy.matrix);
      }
    }
    this._asgardSparksSeeded = true;
    this.asgardSparkMesh.instanceMatrix.needsUpdate = true;

    // 6. Update 5-Act Wakanda Bifrost Cinema Demo Spatial VFX (only visible during Play / Scrub!)
    this._updateAsgardDemoEffects(dt, camera, baseW);
  }

  _buildAsgardGroundFissurePaths(ix, iz, scaleFactor) {
    // Build 10 deterministic asymmetric radial lightning fissure paths + 6 secondary branches
    // anchored cleanly at the blade impact point (ix, 0.010, iz) so fissures tear outward cohesively!
    const pseudo = (seed) => {
      const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    const maxRadius = 1.02 * scaleFactor;
    for (let i = 0; i < this.asgardGroundCracks.length; i++) {
      const gc = this.asgardGroundCracks[i];
      const ang = (i / this.asgardGroundCracks.length) * Math.PI * 2.0 + gc.angleOffset;
      const len = maxRadius * gc.lengthFactor;
      const pts = [];
      const steps = 13;
      let curAng = ang;
      for (let s = 0; s < steps; s++) {
        const u = s / (steps - 1);
        const r = (0.04 + u * len);
        if (s > 0 && s < steps - 1) {
          curAng += (pseudo(i * 19.3 + s * 7.7) - 0.5) * 0.28 * (1.0 - u * 0.35);
        }
        const hLift = 0.008 + Math.sin(u * Math.PI) * 0.014 * (0.4 + pseudo(i * 5.1 + s * 11.3));
        pts.push(new THREE.Vector3(ix + Math.cos(curAng) * r, hLift, iz + Math.sin(curAng) * r));
      }
      gc.fullPoints = pts;
    }
    for (let i = 0; i < this.asgardGroundBranches.length; i++) {
      const br = this.asgardGroundBranches[i];
      const parent = this.asgardGroundCracks[(i * 2) % this.asgardGroundCracks.length];
      const forkIdx = 4 + (i % 3);
      const origin = parent.fullPoints[forkIdx].clone();
      const baseDir = origin.clone().sub(new THREE.Vector3(ix, origin.y, iz));
      const baseAng = Math.atan2(baseDir.z, baseDir.x) + (i % 2 === 0 ? 1 : -1) * (0.48 + pseudo(i * 13.7) * 0.32);
      const bLen = maxRadius * (0.28 + pseudo(i * 29.1) * 0.20);
      const bPts = [];
      let curA = baseAng;
      for (let s = 0; s < 9; s++) {
        const u = s / 8;
        if (s > 0) curA += (pseudo(i * 41.3 + s * 9.1) - 0.5) * 0.34;
        bPts.push(new THREE.Vector3(
          origin.x + Math.cos(curA) * u * bLen,
          0.008 + Math.sin(u * Math.PI) * 0.010,
          origin.z + Math.sin(curA) * u * bLen
        ));
      }
      br.fullPoints = bPts;
    }
    this._asgardCrackSeedPos.set(ix, 0, iz);
  }

  _updateAsgardDemoEffects(dt, camera, baseW) {
    const st = this.stormState;
    const hideAll = () => {
      this.asgardSealMesh.visible = false;
      this.asgardBeamMesh.visible = false;
      this.asgardCycloneMesh.visible = false;
      this.asgardSlashMesh.visible = false;
      this.asgardImpactFlareMesh.visible = false;
      this.asgardImpactPillarMesh.visible = false;
      this.asgardShockMesh.visible = false;
      for (const b of this.asgardSkyBolts) b.coreMesh.visible = b.cyanMesh.visible = b.indigoMesh.visible = false;
      for (const f of this.asgardSkyForks) f.coreMesh.visible = f.cyanMesh.visible = false;
      for (const ib of this.asgardImpactBolts) ib.coreMesh.visible = ib.cyanMesh.visible = ib.indigoMesh.visible = false;
      for (const g of this.asgardGroundCracks) g.coreMesh.visible = g.cyanMesh.visible = g.indigoMesh.visible = false;
      for (const gb of this.asgardGroundBranches) gb.coreMesh.visible = gb.cyanMesh.visible = false;
    };

    if (!st) {
      hideAll();
      return;
    }

    const t = this._reducedMotion ? 0 : this._time;
    const k = this.intensity;
    const scaleFactor = this.modelRadius / 0.56;
    const timeScale = this._reducedMotion ? 0.15 : 1.0;

    // Exact live weapon anchors:
    //   - Stormbreaker: SOCKET_VFX_CORE / SOCKET_VFX_TIP (blade bottom) / SOCKET_VFX_TRAIL_01 (crown)
    //   - Mjolnir V2:   SOCKET_Head_Center / SOCKET_Strike_Front (lower strike face) / SOCKET_Top_Crown
    const isMjolnir = this.presetKey === 'mjolnir';
    const pCore = isMjolnir
      ? (this._getVfxSocketPos('SOCKET_Head_Center') || this._findPartLocalPoint(['head_body'], [0, 0, 0]) || this.modelCenter)
      : (this._getVfxSocketPos('SOCKET_VFX_CORE') || this.modelCenter);
    const pTip = isMjolnir
      ? (this._getVfxSocketPos('SOCKET_Strike_Front') || this._findPartLocalPoint(['head_body'], [0, -0.48, 0]) || pCore)
      : (this._getVfxSocketPos('SOCKET_VFX_TIP') || pCore);
    const pFront = isMjolnir
      ? (this._getVfxSocketPos('SOCKET_Top_Crown') || this._findPartLocalPoint(['top_crown', 'head_body'], [-0.48, 0, 0]) || pTip)
      : (this._getVfxSocketPos('SOCKET_VFX_TRAIL_02') || pTip);
    const pCrown = isMjolnir
      ? (this._getVfxSocketPos('SOCKET_Top_Crown') || this._getVfxSocketPos('SOCKET_Strike_Rear') || this._findPartLocalPoint(['top_crown', 'head_body'], [-0.45, 0.35, 0]) || this.modelCenter)
      : (this._getVfxSocketPos('SOCKET_VFX_TRAIL_01') || this._findPartLocalPoint(['hammer_poll', 'top_crown'], [0, 0.48, 0]) || this.modelCenter);

    const sealX = this.modelCenter.x * 0.52 + pCore.x * 0.48;
    const sealZ = this.modelCenter.z * 0.52 + pCore.z * 0.48;
    const impactX = isMjolnir
      ? (pTip.x * 0.78 + pFront.x * 0.22)
      : (pTip.x * 0.72 + pFront.x * 0.28);
    const impactZ = isMjolnir
      ? (pTip.z * 0.78 + pFront.z * 0.22)
      : (pTip.z * 0.72 + pFront.z * 0.28);
    const isPostImpact = (st.impactPower || 0) > 0.015 || (st.t || 0) >= 0.66;
    const floorSealX = isPostImpact ? impactX : sealX;
    const floorSealZ = isPostImpact ? impactZ : sealZ;

    // (1) Floor Bifrost 9-Realm Precision Etched Rune Seal
    if (st.portalGlow > 0.015) {
      this.asgardSealMesh.visible = true;
      this.asgardSealMesh.position.set(floorSealX, 0.0022, floorSealZ);
      this.asgardSealMesh.scale.setScalar(scaleFactor * (0.90 + 0.10 * st.portalGlow));
      this.asgardSealMat.uniforms.uTime.value = t;
      this.asgardSealMat.uniforms.uPower.value = st.portalGlow;
      this.asgardSealMat.uniforms.uIntensity.value = k;
      this.asgardSealMat.uniforms.uImpact.value = st.impactPower || 0;
    } else {
      this.asgardSealMesh.visible = false;
    }

    // (2) Swirling Prismatic-Stream Bifrost Sky Column (Act 1)
    if (st.bifrostBeam > 0.015) {
      this.asgardBeamMesh.visible = true;
      this.asgardBeamMesh.position.set(sealX, 0.003, sealZ);
      const bScaleXZ = scaleFactor * (0.82 + 0.28 * st.bifrostBeam);
      this.asgardBeamMesh.scale.set(bScaleXZ, scaleFactor, bScaleXZ);
      this.asgardBeamMat.uniforms.uTime.value = t;
      this.asgardBeamMat.uniforms.uPower.value = st.bifrostBeam;
      this.asgardBeamMat.uniforms.uIntensity.value = k;
    } else {
      this.asgardBeamMesh.visible = false;
    }

    // (3) Wakanda Boomerang / Mjolnir Spin-Up Cyclone Plasma Vortex (Act 2 - scaled & aligned cleanly!)
    if (st.cycloneSpin > 0.015) {
      this.asgardCycloneMesh.visible = true;
      this.asgardCycloneMesh.position.set(
        this.modelCenter.x,
        pCore.y * 0.68 + (this.modelCenter.y + 0.16 * scaleFactor) * 0.32,
        this.modelCenter.z
      );
      // Match weapon's cyclone roll/pitch tilt so plasma slipstreams hug the rotating boomerang plane!
      this.asgardCycloneMesh.rotation.set(-Math.PI / 2 + 0.22 * st.cycloneSpin, 0, -0.20 * st.cycloneSpin);
      this.asgardCycloneMesh.scale.setScalar(scaleFactor * (0.86 + 0.18 * st.cycloneSpin));
      this.asgardCycloneMat.uniforms.uTime.value = t;
      this.asgardCycloneMat.uniforms.uPower.value = st.cycloneSpin;
      this.asgardCycloneMat.uniforms.uIntensity.value = k;
    } else {
      this.asgardCycloneMesh.visible = false;
    }

    // (4) Massive Sky-to-Crown Jagged Thunderbolts (Act 3)
    if (st.skyStrike > 0.015) {
      for (let i = 0; i < this.asgardSkyBolts.length; i++) {
        const sb = this.asgardSkyBolts[i];
        sb.timer += dt * timeScale;
        if (sb.timer >= sb.life || sb.points.length < 2) {
          sb.timer = 0;
          sb.life = sb.lifeMin + Math.random() * (sb.lifeMax - sb.lifeMin);
          const spread = (i === 0 ? 0.10 : 0.32) * scaleFactor;
          const skyTop = new THREE.Vector3(
            pCrown.x + (Math.random() - 0.5) * spread * 2.0,
            pCrown.y + (2.1 + Math.random() * 0.55) * scaleFactor,
            pCrown.z + (Math.random() - 0.5) * spread * 2.0
          );
          const hitPt = pCrown.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.025, 0.01, (Math.random() - 0.5) * 0.025));
          sb.points = buildLightningPath(skyTop, hitPt, 32, 0.13 + i * 0.03, new THREE.Vector3((Math.random() - 0.5), 0, (Math.random() - 0.5)), 0.04);
        }
        sb.coreMesh.visible = sb.cyanMesh.visible = sb.indigoMesh.visible = true;
        const w = baseW * sb.widthScale * (0.75 + 0.65 * st.skyStrike);
        updateRibbonGeometry(sb.coreGeo, sb.points, camera.position, w);
        updateRibbonGeometry(sb.cyanGeo, sb.points, camera.position, w * 3.1);
        updateRibbonGeometry(sb.indigoGeo, sb.points, camera.position, w * 7.2);
      }
      for (let i = 0; i < this.asgardSkyForks.length; i++) {
        const sf = this.asgardSkyForks[i];
        sf.timer += dt * timeScale;
        const parent = this.asgardSkyBolts[i % this.asgardSkyBolts.length];
        if (sf.timer >= sf.life || sf.points.length < 2) {
          sf.timer = 0;
          sf.life = 0.024 + Math.random() * 0.045;
          if (parent.points.length > 10 && Math.random() < 0.78) {
            const idx = 6 + Math.floor(Math.random() * (parent.points.length - 10));
            const origin = parent.points[idx].clone();
            const len = scaleFactor * (0.22 + Math.random() * 0.34);
            const dir = new THREE.Vector3(Math.random() - 0.5, -0.55 - Math.random() * 0.4, Math.random() - 0.5).normalize();
            sf.points = buildLightningPath(origin, origin.clone().addScaledVector(dir, len), 8, 0.22, null, 0.0);
            sf.coreMesh.visible = sf.cyanMesh.visible = true;
          } else {
            sf.coreMesh.visible = sf.cyanMesh.visible = false;
          }
        }
        if (sf.coreMesh.visible && sf.points.length >= 2) {
          const w = baseW * 0.68 * (0.7 + 0.5 * st.skyStrike);
          updateRibbonGeometry(sf.coreGeo, sf.points, camera.position, w);
          updateRibbonGeometry(sf.cyanGeo, sf.points, camera.position, w * 2.8);
        }
      }
    } else {
      for (const b of this.asgardSkyBolts) b.coreMesh.visible = b.cyanMesh.visible = b.indigoMesh.visible = false;
      for (const f of this.asgardSkyForks) f.coreMesh.visible = f.cyanMesh.visible = false;
    }

    // (5) Blade-Side (-X) Plasma Cleave Crescent Arc (Act 4 fast downward swing, strictly clipped above floor!)
    if (st.slashWave > 0.015) {
      this.asgardSlashMesh.visible = true;
      // Anchor at weapon pivot slightly biased toward the axe head so radius ~0.51m kisses the swinging Uru blade arc!
      this.asgardSlashMesh.position.set(
        this.modelCenter.x - 0.04 * scaleFactor,
        this.modelCenter.y + 0.14 * scaleFactor,
        this.modelCenter.z + 0.01
      );
      this.asgardSlashMesh.rotation.set(0.05, 0.12, 0.0);
      this.asgardSlashMesh.scale.setScalar(scaleFactor * (0.94 + 0.14 * st.slashWave));
      this.asgardSlashMat.uniforms.uTime.value = t;
      this.asgardSlashMat.uniforms.uPower.value = st.slashWave;
      this.asgardSlashMat.uniforms.uSweep.value = st.slashSweep;
      this.asgardSlashMat.uniforms.uIntensity.value = k;
    } else {
      this.asgardSlashMesh.visible = false;
    }

    // (5B) Instant Blade-Plant Impact Starburst Flare + Upward Plasma Surge Plume + Counter-Strike Bolts
    const flash = st.impactFlash || 0;
    if (flash > 0.018) {
      this.asgardImpactFlareMesh.visible = true;
      this.asgardImpactFlareMesh.position.set(impactX, 0.008, impactZ);
      this.asgardImpactFlareMesh.scale.setScalar(scaleFactor * (0.62 + 0.55 * flash));
      this.asgardImpactFlareMat.uniforms.uTime.value = t;
      this.asgardImpactFlareMat.uniforms.uFlash.value = flash;
      this.asgardImpactFlareMat.uniforms.uIntensity.value = k;

      this.asgardImpactPillarMesh.visible = true;
      this.asgardImpactPillarMesh.position.set(impactX, 0.004, impactZ);
      const pXZ = scaleFactor * (0.72 + 0.45 * (1.0 - flash));
      this.asgardImpactPillarMesh.scale.set(pXZ, scaleFactor * (0.75 + 0.45 * flash), pXZ);
      this.asgardImpactPillarMat.uniforms.uTime.value = t;
      this.asgardImpactPillarMat.uniforms.uFlash.value = flash;
      this.asgardImpactPillarMat.uniforms.uIntensity.value = k;

      for (let i = 0; i < this.asgardImpactBolts.length; i++) {
        const ib = this.asgardImpactBolts[i];
        ib.timer += dt * timeScale;
        if (ib.timer >= ib.life || ib.points.length < 2) {
          ib.timer = 0;
          ib.life = ib.lifeMin + Math.random() * (ib.lifeMax - ib.lifeMin);
          const groundPt = new THREE.Vector3(impactX + (Math.random() - 0.5) * 0.04, 0.012, impactZ + (Math.random() - 0.5) * 0.04);
          const skyPt = new THREE.Vector3(
            impactX + (Math.random() - 0.5) * 0.42 * scaleFactor,
            (2.2 + Math.random() * 0.5) * scaleFactor,
            impactZ + (Math.random() - 0.5) * 0.42 * scaleFactor
          );
          ib.points = buildLightningPath(groundPt, skyPt, 32, 0.14 + i * 0.04, new THREE.Vector3((Math.random() - 0.5), 0, (Math.random() - 0.5)), 0.05);
        }
        ib.coreMesh.visible = ib.cyanMesh.visible = ib.indigoMesh.visible = true;
        const w = baseW * ib.widthScale * (0.65 + 0.85 * flash);
        updateRibbonGeometry(ib.coreGeo, ib.points, camera.position, w);
        updateRibbonGeometry(ib.cyanGeo, ib.points, camera.position, w * 3.1);
        updateRibbonGeometry(ib.indigoGeo, ib.points, camera.position, w * 7.0);
      }
    } else {
      this.asgardImpactFlareMesh.visible = false;
      this.asgardImpactPillarMesh.visible = false;
      for (const ib of this.asgardImpactBolts) ib.coreMesh.visible = ib.cyanMesh.visible = ib.indigoMesh.visible = false;
    }

    // (6) Dual-Stage Expanding Ground Shockwave Ring + Cohesive Progressive Ground Fissure Lightning (Act 4 Impact!)
    if (st.impactPower > 0.015) {
      this.asgardShockMesh.visible = true;
      this.asgardShockMesh.position.set(impactX, 0.0055, impactZ);
      this.asgardShockMesh.scale.setScalar(scaleFactor);
      this.asgardShockMat.uniforms.uTime.value = t;
      this.asgardShockMat.uniforms.uShock.value = st.impactShock;
      this.asgardShockMat.uniforms.uPower.value = st.impactPower;
      this.asgardShockMat.uniforms.uIntensity.value = k;

      // Rebuild deterministic fissure network only when impact anchor moves meaningfully
      const dxSeed = impactX - this._asgardCrackSeedPos.x;
      const dzSeed = impactZ - this._asgardCrackSeedPos.z;
      if (this.asgardGroundCracks[0].fullPoints.length < 2 || (dxSeed * dxSeed + dzSeed * dzSeed) > 0.0064) {
        this._buildAsgardGroundFissurePaths(impactX, impactZ, scaleFactor);
      }

      // Tear cracks swiftly outward in sync with shockwave front, then shimmer & pulse cleanly in place!
      const tearReach = Math.min(1.0, Math.pow(Math.max(0.02, st.impactShock), 0.50) * 1.18);
      const liveJitter = 0.0045 * scaleFactor * st.impactPower;
      for (let i = 0; i < this.asgardGroundCracks.length; i++) {
        const gc = this.asgardGroundCracks[i];
        const segPts = samplePolylineRange(gc.fullPoints, tearReach, 13);
        if (!this._reducedMotion) {
          for (let j = 1; j < segPts.length; j++) {
            const ph = t * 34.0 + i * 2.7 + j * 1.9;
            segPts[j].x += Math.sin(ph) * liveJitter;
            segPts[j].z += Math.cos(ph * 1.13) * liveJitter;
            segPts[j].y = Math.max(0.006, segPts[j].y + Math.sin(ph * 1.7) * liveJitter * 0.45);
          }
        }
        const pulseMod = 0.72 + 0.28 * Math.sin(t * 28.0 + i * 1.7);
        const w = baseW * (1.12 * st.impactPower * pulseMod);
        gc.coreMesh.visible = gc.cyanMesh.visible = gc.indigoMesh.visible = true;
        updateTaperedRibbonGeometry(gc.coreGeo, segPts, camera.position, w);
        updateTaperedRibbonGeometry(gc.cyanGeo, segPts, camera.position, w * 3.0);
        updateTaperedRibbonGeometry(gc.indigoGeo, segPts, camera.position, w * 6.4);
      }

      // Secondary fissure forks sprout once the main veins pass the fork elbow (~35% shock)
      const branchProgress = THREE.MathUtils.clamp((tearReach - 0.36) / 0.52, 0.0, 1.0);
      for (let i = 0; i < this.asgardGroundBranches.length; i++) {
        const br = this.asgardGroundBranches[i];
        if (branchProgress > 0.05 && br.fullPoints.length >= 2) {
          const bPts = samplePolylineRange(br.fullPoints, branchProgress, 9);
          const w = baseW * (0.68 * st.impactPower * branchProgress);
          br.coreMesh.visible = br.cyanMesh.visible = true;
          updateTaperedRibbonGeometry(br.coreGeo, bPts, camera.position, w);
          updateTaperedRibbonGeometry(br.cyanGeo, bPts, camera.position, w * 2.8);
        } else {
          br.coreMesh.visible = br.cyanMesh.visible = false;
        }
      }
    } else {
      this.asgardShockMesh.visible = false;
      for (const g of this.asgardGroundCracks) g.coreMesh.visible = g.cyanMesh.visible = g.indigoMesh.visible = false;
      for (const gb of this.asgardGroundBranches) gb.coreMesh.visible = gb.cyanMesh.visible = false;
    }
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
