import * as THREE from 'three';

/**
 * Dynamic 3D Weapon Energy Arc, Aura Light & Spark System
 * Tailored per weapon family (Thor, Modao, Hurricane Dragon, Lucia, Tactical Optics)
 * Anchors directly onto real sub-parts and tracks live exploded view seamlessly.
 */

export const FX_PRESETS = {
  thor: {
    label: '雷神 · 电光冰蓝',
    coreColor: new THREE.Color(0xb8efff).multiplyScalar(2.35),
    glowColor: new THREE.Color(0x0d88ff).multiplyScalar(1.85),
    sparkColor: new THREE.Color(0x52c8ff).multiplyScalar(2.1),
    auraHex: 0x2299ff,
    boltsPerFrame: 6,
    jitter: 0.052,
    widthMul: 1.0,
    sparkRise: 0.18
  },
  modao: {
    label: '魔刀 · 暗紫碎雷',
    coreColor: new THREE.Color(0xebd1ff).multiplyScalar(2.25),
    glowColor: new THREE.Color(0x8c2eff).multiplyScalar(1.85),
    sparkColor: new THREE.Color(0x64d2ff).multiplyScalar(2.1),
    auraHex: 0x9b4dff,
    boltsPerFrame: 5,
    jitter: 0.046,
    widthMul: 0.95,
    sparkRise: 0.22
  },
  dragon: {
    label: '飓风之龙 · 赤橙龙焰',
    coreColor: new THREE.Color(0xffe0b8).multiplyScalar(2.35),
    glowColor: new THREE.Color(0xff4a12).multiplyScalar(1.90),
    sparkColor: new THREE.Color(0xff9430).multiplyScalar(2.35),
    auraHex: 0xff5a1f,
    boltsPerFrame: 6,
    jitter: 0.056,
    widthMul: 1.08,
    sparkRise: 0.34
  },
  lucia: {
    label: '露西亚 · 晨曦金焰',
    coreColor: new THREE.Color(0xfff1c7).multiplyScalar(2.25),
    glowColor: new THREE.Color(0xf59e0b).multiplyScalar(1.80),
    sparkColor: new THREE.Color(0xfde047).multiplyScalar(2.2),
    auraHex: 0xf5a623,
    boltsPerFrame: 6,
    jitter: 0.042,
    widthMul: 0.92,
    sparkRise: 0.26
  },
  optic: {
    label: '全息 · 青光微脉冲',
    coreColor: new THREE.Color(0xcffafe).multiplyScalar(2.1),
    glowColor: new THREE.Color(0x06b6d4).multiplyScalar(1.65),
    sparkColor: new THREE.Color(0x67e8f9).multiplyScalar(1.95),
    auraHex: 0x06b6d4,
    boltsPerFrame: 4,
    jitter: 0.036,
    widthMul: 0.72,
    sparkRise: 0.16
  }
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

function createSparkTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.28, 'rgba(235,248,255,0.85)');
  g.addColorStop(0.62, 'rgba(150,210,255,0.22)');
  g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function updateRibbonGeometry(geo, points, cameraPos, halfWidth) {
  const count = points.length;
  if (count < 2) return;
  const posAttr = geo.attributes.position;
  const arr = posAttr.array;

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
    const taper = Math.sin(t * Math.PI);
    const w = halfWidth * (0.22 + 0.78 * taper);

    const base = i * 6;
    arr[base + 0] = p.x + side.x * w;
    arr[base + 1] = p.y + side.y * w;
    arr[base + 2] = p.z + side.z * w;
    arr[base + 3] = p.x - side.x * w;
    arr[base + 4] = p.y - side.y * w;
    arr[base + 5] = p.z - side.z * w;
  }
  posAttr.needsUpdate = true;
  geo.computeBoundingSphere();
}

function createRibbonGeometry(numPoints) {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(numPoints * 2 * 3);
  const indices = [];
  for (let i = 0; i < numPoints - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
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
      if (s === 0 && archOutVec) {
        mid.addScaledVector(archOutVec, span * 0.085);
      }
      next.push(mid);
      next.push(curr[i + 1]);
    }
    curr = next;
    disp *= 0.54;
  }
  return curr;
}

export class WeaponEnergyFX {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = '__armory_energy_fx__';
    this.scene.add(this.group);

    this.enabled = false;
    this.presetKey = 'thor';
    this.intensity = 1.0;
    this.parts = [];
    this.modelRadius = 0.5;
    this.modelCenter = new THREE.Vector3();

    this.numSegs = 16;
    this.maxMainBolts = 7;
    this.maxBranchBolts = 6;

    this.coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    this.glowMat = new THREE.MeshBasicMaterial({
      color: 0x0d88ff,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    this.mainBolts = [];
    for (let i = 0; i < this.maxMainBolts; i++) {
      const coreGeo = createRibbonGeometry(this.numSegs + 1);
      const glowGeo = createRibbonGeometry(this.numSegs + 1);
      const coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
      const glowMesh = new THREE.Mesh(glowGeo, this.glowMat);
      coreMesh.frustumCulled = false;
      glowMesh.frustumCulled = false;
      this.group.add(glowMesh);
      this.group.add(coreMesh);
      this.mainBolts.push({
        coreGeo,
        glowGeo,
        coreMesh,
        glowMesh,
        points: [],
        widthScale: 0.75 + Math.random() * 0.5
      });
    }

    this.branchBolts = [];
    for (let i = 0; i < this.maxBranchBolts; i++) {
      const coreGeo = createRibbonGeometry(9);
      const glowGeo = createRibbonGeometry(9);
      const coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
      const glowMesh = new THREE.Mesh(glowGeo, this.glowMat);
      coreMesh.frustumCulled = false;
      glowMesh.frustumCulled = false;
      this.group.add(glowMesh);
      this.group.add(coreMesh);
      this.branchBolts.push({ coreGeo, glowGeo, coreMesh, glowMesh, points: [] });
    }

    // Floating sparks / embers
    this.sparkCount = 48;
    this.sparkPositions = new Float32Array(this.sparkCount * 3);
    this.sparkVel = [];
    this.sparkLife = new Float32Array(this.sparkCount);
    for (let i = 0; i < this.sparkCount; i++) {
      this.sparkVel.push(new THREE.Vector3());
      this.sparkLife[i] = Math.random();
    }
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    this.sparkTex = createSparkTexture();
    this.sparkMat = new THREE.PointsMaterial({
      size: 0.01,
      map: this.sparkTex,
      color: 0x52c8ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true
    });
    this.sparks = new THREE.Points(this.sparkGeo, this.sparkMat);
    this.sparks.frustumCulled = false;
    this.group.add(this.sparks);

    this._accum = 0;
    this._time = 0;
    this._reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.applyPreset('thor');
    this.group.visible = false;
  }

  applyPreset(key) {
    this.presetKey = FX_PRESETS[key] ? key : 'thor';
    const p = FX_PRESETS[this.presetKey];
    this.coreMat.color.copy(p.coreColor).multiplyScalar(0.68 + this.intensity * 0.36);
    this.glowMat.color.copy(p.glowColor).multiplyScalar(0.65 + this.intensity * 0.38);
    this.sparkMat.color.copy(p.sparkColor);
    this.glowMat.opacity = THREE.MathUtils.clamp(0.24 * this.intensity + 0.08, 0.08, 0.52);
    this.coreMat.opacity = THREE.MathUtils.clamp(0.74 * this.intensity + 0.16, 0.2, 0.96);
  }

  setIntensity(val) {
    this.intensity = val;
    this.applyPreset(this.presetKey);
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    this.group.visible = this.enabled;
    if (this.enabled) {
      this._accum = 999;
    }
  }

  bindModel(parts, modelCenter, modelRadius, autoPresetKey) {
    this.parts = parts || [];
    this.modelCenter.copy(modelCenter);
    this.modelRadius = Math.max(0.02, modelRadius);
    this.sparkMat.size = Math.max(0.0022, this.modelRadius * 0.018);
    if (autoPresetKey && FX_PRESETS[autoPresetKey]) {
      this.applyPreset(autoPresetKey);
    }
    this._resetSparks();
    this._accum = 999;
  }

  _findPartPoint(substrList, offsetFrac = [0, 0, 0]) {
    const lowerSubs = substrList.map((s) => s.toLowerCase());
    for (const part of this.parts) {
      if (!part.visible) continue;
      const n = (part.name || '').toLowerCase();
      if (lowerSubs.some((s) => n.includes(s))) {
        const box = new THREE.Box3().setFromObject(part.obj);
        if (box.isEmpty()) continue;
        const c = new THREE.Vector3();
        const sz = new THREE.Vector3();
        box.getCenter(c);
        box.getSize(sz);
        c.x += sz.x * offsetFrac[0];
        c.y += sz.y * offsetFrac[1];
        c.z += sz.z * offsetFrac[2];
        return c;
      }
    }
    return null;
  }

  _buildAnchorPairs() {
    const pairs = [];
    const r = this.modelRadius;

    // 1. M4A1-Thor anchors
    const reactorL = this._findPartPoint(['reactor_ring', 'reactor_lens'], [0, 0.05, 0.48]);
    const beastRear = this._findPartPoint(['beast_head_armor'], [0.35, 0.12, 0.42]);
    if (reactorL && beastRear) {
      const upperStrip = this._findPartPoint(['upper_light_strips', 'carry_handle'], [0, -0.1, 0.35]);
      const beastFront = this._findPartPoint(['beast_head_armor'], [-0.42, 0.08, 0.36]);
      const beastRight = this._findPartPoint(['beast_head_armor'], [-0.15, 0.15, -0.45]);
      const eyes = this._findPartPoint(['dragon_eyes_glow', 'dragon_eye'], [0, 0.12, 0.38]);
      const snout = this._findPartPoint(['snout_blade', 'front_sight'], [0, 0.15, 0.1]);
      const supp = this._findPartPoint(['suppressor'], [0.3, 0.15, 0.15]);
      const stock = this._findPartPoint(['buttstock'], [-0.32, 0.22, 0.32]);
      const stockTail = this._findPartPoint(['buttstock'], [0.32, 0.15, -0.25]);
      const recRight = this._findPartPoint(['receiver_right'], [0.05, 0.15, -0.46]);

      pairs.push([reactorL, beastRear, new THREE.Vector3(0, 0.3, 1)]);
      if (eyes || beastFront) pairs.push([beastRear, eyes || beastFront, new THREE.Vector3(0, 0.6, 0.8)]);
      if ((eyes || beastFront) && (snout || supp)) pairs.push([eyes || beastFront, snout || supp, new THREE.Vector3(0, 0.8, 0.5)]);
      if (stock) pairs.push([reactorL, stock, new THREE.Vector3(0, 0.4, 0.9)]);
      if (upperStrip && beastRight) pairs.push([upperStrip, beastRight, new THREE.Vector3(0, 0.7, -0.7)]);
      if (recRight && stockTail) pairs.push([recRight, stockTail, new THREE.Vector3(0, 0.5, -0.9)]);
      return pairs;
    }

    // 2. Modao Qianren anchors
    const shardMid = this._findPartPoint(['thousand_shards'], [0.0, 0.18, -0.25]);
    if (shardMid) {
      const spine = this._findPartPoint(['demon_root'], [0, 0.1, 0.2]);
      const shardA = this._findPartPoint(['thousand_shards'], [0.38, 0.12, 0.3]);
      const shardTip = this._findPartPoint(['thousand_shards'], [-0.46, 0.08, 0.15]);
      const tsuba = this._findPartPoint(['guard_tsuba'], [0, 0.2, 0.2]);
      const pommel = this._findPartPoint(['pommel_eye', 'pommel_cap'], [0, 0.2, 0.2]);

      if (tsuba && spine) pairs.push([tsuba, spine, new THREE.Vector3(0, 0.8, 0.5)]);
      if (spine) pairs.push([spine, shardMid, new THREE.Vector3(0, 0.6, 0.7)]);
      if (shardA && shardTip) pairs.push([shardA, shardTip, new THREE.Vector3(0, 0.7, -0.7)]);
      if (shardTip) pairs.push([shardMid, shardTip, new THREE.Vector3(0, -0.5, 0.8)]);
      if (pommel && tsuba) pairs.push([pommel, tsuba, new THREE.Vector3(0, 0.9, 0.3)]);
      return pairs;
    }

    // 3. Lucia (NZ Future Hurricane Dragon Lucia) anchors
    const luciaCore = this._findPartPoint(['solarcore_holo', 'receiver_ivory'], [0, 0.15, 0.40]);
    if (luciaCore) {
      const crystal = this._findPartPoint(['solar_crystals', 'stock_ivory'], [0.1, 0.22, 0.35]);
      const drumL = this._findPartPoint(['solarcore_shellglow', 'drum_gold'], [0, 0.05, 0.50]);
      const drumR = this._findPartPoint(['solarcore_shellglow', 'drum_gold'], [0, 0.05, -0.50]);
      const bladeRear = this._findPartPoint(['plasmablade'], [0.38, 0.05, 0.25]);
      const bladeTip = this._findPartPoint(['plasmablade'], [-0.45, -0.05, 0.15]);
      const barrelTop = this._findPartPoint(['double_barrels_gold'], [-0.36, 0.28, 0.15]);
      const barrelRight = this._findPartPoint(['double_barrels_gold'], [-0.20, 0.18, -0.40]);

      if (crystal) pairs.push([crystal, luciaCore, new THREE.Vector3(0, 0.7, 0.6)]);
      if (drumL) pairs.push([luciaCore, drumL, new THREE.Vector3(0, 0.2, 1.0)]);
      if (drumL && bladeRear) pairs.push([drumL, bladeRear, new THREE.Vector3(0, -0.2, 0.9)]);
      if (bladeRear && bladeTip) pairs.push([bladeRear, bladeTip, new THREE.Vector3(0, -0.4, 0.8)]);
      if (barrelTop) pairs.push([luciaCore, barrelTop, new THREE.Vector3(0, 0.85, 0.4)]);
      if (drumR && barrelRight) pairs.push([drumR, barrelRight, new THREE.Vector3(0, 0.4, -0.9)]);
      return pairs;
    }

    // 4. Hurricane Dragon (Classic 4-barrel flame shotgun) anchors
    const dragonDrum = this._findPartPoint(['rotarydrum_cage', 'rotarydrum_8shells'], [0, 0.10, 0.48]);
    if (dragonDrum) {
      const dragonDrumR = this._findPartPoint(['rotarydrum_cage', 'rotarydrum_8shells'], [0, 0.10, -0.48]);
      const stock = this._findPartPoint(['08_buttstock', 'buttstock'], [-0.15, 0.22, 0.35]);
      const recTop = this._findPartPoint(['upperreceiver_armor'], [0.05, 0.28, 0.40]);
      const launcherRear = this._findPartPoint(['dragonflame_launcher'], [0.35, -0.05, 0.38]);
      const launcherTip = this._findPartPoint(['dragonflame_launcher'], [-0.46, -0.05, 0.20]);
      const upperBarrel = this._findPartPoint(['quadbarrels_upper'], [-0.44, 0.22, 0.22]);
      const lowerBarrel = this._findPartPoint(['quadbarrels_lower'], [-0.42, 0.05, -0.35]);

      if (stock && recTop) pairs.push([stock, recTop, new THREE.Vector3(0, 0.7, 0.6)]);
      if (recTop) pairs.push([recTop, dragonDrum, new THREE.Vector3(0, 0.35, 0.95)]);
      if (launcherRear) pairs.push([dragonDrum, launcherRear, new THREE.Vector3(0, -0.3, 0.95)]);
      if (launcherRear && launcherTip) pairs.push([launcherRear, launcherTip, new THREE.Vector3(0, -0.4, 0.85)]);
      if (recTop && upperBarrel) pairs.push([recTop, upperBarrel, new THREE.Vector3(0, 0.85, 0.45)]);
      if (dragonDrumR && lowerBarrel) pairs.push([dragonDrumR, lowerBarrel, new THREE.Vector3(0, 0.25, -0.95)]);
      return pairs;
    }

    // 5. Tactical Holographic Optic Sight anchors
    const reticle = this._findPartPoint(['reticle_cyan', 'optical_lens'], [0.1, 0, 0]);
    if (reticle) {
      const cap = this._findPartPoint(['battery_cap'], [0.25, 0.2, 0]);
      const turretU = this._findPartPoint(['turret_upper', 'turret_red_ring_upper'], [0, 0.1, 0.35]);
      const turretL = this._findPartPoint(['turret_lower', 'turret_red_ring_lower'], [0, 0, 0.35]);
      const lever = this._findPartPoint(['qd_lever'], [0.1, 0.25, 0.3]);
      const hoodTop = this._findPartPoint(['hood_body'], [0.15, 0.46, 0]);

      if (cap) pairs.push([cap, reticle, new THREE.Vector3(0.4, 0.3, 0.6)]);
      if (turretU) pairs.push([reticle, turretU, new THREE.Vector3(0.2, 0.6, -0.8)]);
      if (turretL && cap) pairs.push([turretL, cap, new THREE.Vector3(0.5, -0.2, -0.6)]);
      if (lever && hoodTop) pairs.push([lever, hoodTop, new THREE.Vector3(0, 0.6, 0.8)]);
      return pairs;
    }

    // 6. Generic fallback for any dropped/new 3D model
    const c = this.modelCenter;
    const a = c.clone().add(new THREE.Vector3(-r * 0.58, r * 0.14, r * 0.24));
    const b = c.clone().add(new THREE.Vector3(0, r * 0.26, r * 0.30));
    const d = c.clone().add(new THREE.Vector3(r * 0.58, r * 0.12, -r * 0.20));
    const e = c.clone().add(new THREE.Vector3(-r * 0.42, -0.06 * r, -r * 0.26));
    pairs.push([a, b, new THREE.Vector3(0, 0.6, 0.8)]);
    pairs.push([b, d, new THREE.Vector3(0, 0.7, -0.6)]);
    pairs.push([e, d, new THREE.Vector3(0, 0.4, -0.8)]);
    return pairs;
  }

  _resetSparks() {
    const c = this.modelCenter;
    const r = this.modelRadius;
    for (let i = 0; i < this.sparkCount; i++) {
      this._respawnSpark(i, c, r);
      this.sparkLife[i] = Math.random();
    }
    this.sparkGeo.attributes.position.needsUpdate = true;
  }

  _respawnSpark(i, center, radius) {
    const p = FX_PRESETS[this.presetKey] || FX_PRESETS.thor;
    let origin = center;
    const activeCount = Math.min(4, this.mainBolts.length);
    if (this.mainBolts[0].points.length > 2) {
      const b = this.mainBolts[Math.floor(Math.random() * activeCount)];
      if (b && b.points.length > 0) {
        origin = b.points[Math.floor(Math.random() * b.points.length)];
      }
    }
    const spread = radius * 0.08;
    this.sparkPositions[i * 3 + 0] = origin.x + (Math.random() - 0.5) * spread;
    this.sparkPositions[i * 3 + 1] = origin.y + (Math.random() - 0.5) * spread;
    this.sparkPositions[i * 3 + 2] = origin.z + (Math.random() - 0.5) * spread;
    this.sparkVel[i].set(
      (Math.random() - 0.5) * radius * 0.22,
      radius * (p.sparkRise * 0.7 + Math.random() * p.sparkRise),
      (Math.random() - 0.5) * radius * 0.22
    );
    this.sparkLife[i] = 0.0;
  }

  update(dt, camera) {
    if (!this.enabled || !this.parts.length) return;

    this._time += dt;
    const preset = FX_PRESETS[this.presetKey] || FX_PRESETS.thor;
    const refreshInterval = this._reducedMotion ? 0.55 : 0.058;
    this._accum += dt;

    if (this._accum >= refreshInterval) {
      this._accum = 0;
      const pairs = this._buildAnchorPairs();

      for (let i = 0; i < this.mainBolts.length; i++) {
        const bolt = this.mainBolts[i];
        if (i < pairs.length && i < preset.boltsPerFrame) {
          const [pA, pB, arch] = pairs[i];
          const j = this.modelRadius * 0.026;
          const s = pA.clone().add(new THREE.Vector3((Math.random() - 0.5) * j, (Math.random() - 0.5) * j, (Math.random() - 0.5) * j));
          const e = pB.clone().add(new THREE.Vector3((Math.random() - 0.5) * j, (Math.random() - 0.5) * j, (Math.random() - 0.5) * j));
          bolt.points = buildLightningPath(s, e, this.numSegs, preset.jitter * (0.75 + 0.45 * this.intensity), arch);
          bolt.coreMesh.visible = true;
          bolt.glowMesh.visible = true;
        } else {
          bolt.coreMesh.visible = false;
          bolt.glowMesh.visible = false;
        }
      }

      for (let i = 0; i < this.branchBolts.length; i++) {
        const br = this.branchBolts[i];
        const parent = this.mainBolts[i % Math.max(1, Math.min(pairs.length, preset.boltsPerFrame))];
        if (parent && parent.coreMesh.visible && parent.points.length > 6 && Math.random() < 0.72) {
          const idx = 3 + Math.floor(Math.random() * (parent.points.length - 6));
          const start = parent.points[idx].clone();
          const len = this.modelRadius * (0.075 + Math.random() * 0.13);
          const dir = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.25) * 0.9, Math.random() - 0.5).normalize();
          const end = start.clone().addScaledVector(dir, len);
          br.points = buildLightningPath(start, end, 8, preset.jitter * 1.15, null);
          br.coreMesh.visible = true;
          br.glowMesh.visible = true;
        } else {
          br.coreMesh.visible = false;
          br.glowMesh.visible = false;
        }
      }
    }

    const camPos = camera.position;
    const baseW = Math.max(0.00035, this.modelRadius * 0.0017 * (preset.widthMul || 1.0)) * (0.72 + 0.38 * this.intensity);

    for (const bolt of this.mainBolts) {
      if (!bolt.coreMesh.visible || bolt.points.length < 2) continue;
      updateRibbonGeometry(bolt.coreGeo, bolt.points, camPos, baseW * bolt.widthScale);
      updateRibbonGeometry(bolt.glowGeo, bolt.points, camPos, baseW * 2.4 * bolt.widthScale);
    }
    for (const br of this.branchBolts) {
      if (!br.coreMesh.visible || br.points.length < 2) continue;
      updateRibbonGeometry(br.coreGeo, br.points, camPos, baseW * 0.58);
      updateRibbonGeometry(br.glowGeo, br.points, camPos, baseW * 1.9);
    }

    if (!this._reducedMotion) {
      const posArr = this.sparkGeo.attributes.position.array;
      for (let i = 0; i < this.sparkCount; i++) {
        this.sparkLife[i] += dt * (0.65 + (i % 5) * 0.16);
        if (this.sparkLife[i] >= 1.0) {
          this._respawnSpark(i, this.modelCenter, this.modelRadius);
        } else {
          posArr[i * 3 + 0] += this.sparkVel[i].x * dt;
          posArr[i * 3 + 1] += this.sparkVel[i].y * dt;
          posArr[i * 3 + 2] += this.sparkVel[i].z * dt;
        }
      }
      this.sparkGeo.attributes.position.needsUpdate = true;
    }
  }
}
