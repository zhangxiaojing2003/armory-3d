import * as THREE from 'three';

/**
 * 1:1 Real-Time WebGL Port of Blender `GN_Modao_Shatter` + V5.5 3-Tier Per-Shard Luminescence
 * (Faithfully mirrors `projects/cike_wuliuqi/modao_qianren/scripts/upgrade_v5_per_shard_glow.py`
 *  and the 360-frame `modao_qianren_showcase_15s.mp4` showcase animation.)
 *
 * Instead of shifting the entire blade as one rigid bar or wrapping it in a fake flat aura plane,
 * this module extracts all 1,249 real watertight 3D Voronoi shards from `Modao_Thousand_Shards`
 * on load (~15 ms) and drives every single shard independently on the GPU at 60 fps:
 *   - 0%–25%  (F001–F090): Sheathed -> Straight -X unsheathe -> Scabbard parks cleanly below blade
 *   - 25%–41% (F090–F148): Demonic Awakening -> 1,249 shards hover-tremble & ignite violet cracks
 *   - 41%–69% (F148–F248): Thousand Shards Shatter -> Extend +0.62 m forward, sweep upward into
 *                          cohesive giant curved whip arc, individual 3D centroid tumble & swirl
 *   - 69%–82% (F248–F292): Wanren Guizong -> Rapid snap-back into razor-straight blade + violet flash
 *   - 82%–100%(F292–F360): Awakened Hero Hold -> Straight crystalline sword + parked "柒" scabbard
 */

// ---------------------------------------------------------------------------
// 1. Exact 360-Frame Keyframe Interpolation (Matches upgrade_v5_per_shard_glow.py)
// ---------------------------------------------------------------------------
function evalKeyframes(frame, keys, smooth = true) {
  if (frame <= keys[0][0]) return keys[0][1];
  const last = keys[keys.length - 1];
  if (frame >= last[0]) return last[1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [f0, v0] = keys[i];
    const [f1, v1] = keys[i + 1];
    if (frame >= f0 && frame <= f1) {
      let u = (frame - f0) / Math.max(1e-6, f1 - f0);
      if (smooth) u = u * u * (3 - 2 * u);
      return v0 + (v1 - v0) * u;
    }
  }
  return last[1];
}

const KF_SHEATH_MOUTH_X = [
  [1, -0.012], [16, -0.012], [66, -0.892], [72, -0.960], [360, -0.960]
];
const KF_SHATTER = [
  [1, 0.0], [146, 0.0], [154, 0.05], [196, 0.46], [248, 0.52], [272, 0.14], [292, 0.0], [360, 0.0]
];
const KF_WHIP_BEND = [
  [1, 0.0], [148, 0.0], [196, 0.94], [248, 1.00], [274, 0.18], [292, 0.0], [360, 0.0]
];
const KF_ORBITAL_SWIRL = [
  [1, 0.0], [150, 0.0], [196, 0.24], [248, 0.50], [276, 0.10], [292, 0.0], [360, 0.0]
];
const KF_HOVER_TREMBLE = [
  [1, 0.0], [90, 0.0], [120, 0.016], [146, 0.042], [168, 0.012], [292, 0.0], [360, 0.0]
];

// 3-tier per-shard luminescence curves from upgrade_v5_per_shard_glow.py lines 980-991
const KF_FACE_GLOW = [
  [1, 0.25], [68, 0.35], [96, 1.05], [148, 1.85],
  [196, 2.85], [248, 2.75], [292, 3.80], [314, 1.25], [360, 1.18]
];
const KF_WALL_GLOW = [
  [1, 1.2], [68, 1.6], [96, 5.2], [148, 8.2],
  [196, 12.0], [248, 11.2], [292, 15.0], [314, 4.8], [360, 4.5]
];
const KF_BEVEL_GLOW = [
  [1, 0.6], [68, 0.8], [96, 2.6], [148, 4.4],
  [196, 6.8], [248, 6.4], [292, 8.5], [314, 2.6], [360, 2.4]
];

// Scabbard offset relative to its GLB rest pose (rest pose = parked horizontally at y = -0.098 m below blade)
// At F1-F16, offset Y = +0.098 m seats the scabbard cleanly over the blade (y = 0) flush with Guard Tsuba!
const KF_SCABBARD_X = [
  [1, 0.0], [16, 0.0], [66, -0.880], [74, -0.880], [96, 0.0], [360, 0.0]
];
const KF_SCABBARD_Y = [
  [1, 0.098], [66, 0.098], [86, 0.0], [360, 0.0]
];

export function evaluateModaoShatterState(t) {
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  const frame = 1.0 + clamped * 359.0;

  const sheathMouthX = evalKeyframes(frame, KF_SHEATH_MOUTH_X);
  const shatter = evalKeyframes(frame, KF_SHATTER);
  const whipBend = evalKeyframes(frame, KF_WHIP_BEND);
  const orbitalSwirl = evalKeyframes(frame, KF_ORBITAL_SWIRL);
  const hoverTremble = evalKeyframes(frame, KF_HOVER_TREMBLE);

  const faceGlow = evalKeyframes(frame, KF_FACE_GLOW);
  const wallGlow = evalKeyframes(frame, KF_WALL_GLOW);
  const bevelGlow = evalKeyframes(frame, KF_BEVEL_GLOW);

  // Brief bright snap-back resonance peak right at F292 (81.1%) when 1,249 shards lock shut
  const snapDist = Math.abs(frame - 292.0) / 14.0;
  const snapFlash = Math.exp(-snapDist * snapDist);

  const scabX = evalKeyframes(frame, KF_SCABBARD_X);
  const scabY = evalKeyframes(frame, KF_SCABBARD_Y) - shatter * 0.004;

  let stageLabel = '觉醒定妆展示';
  if (frame < 16) stageLabel = '归鞘潜伏';
  else if (frame < 90) stageLabel = '魔刀出鞘';
  else if (frame < 148) stageLabel = '魔气觉醒 · 千刃微颤';
  else if (frame < 252) stageLabel = '千刃碎裂 · 巨弧御剑';
  else if (frame < 296) stageLabel = '万刃归宗 · 瞬闪合刃';
  else stageLabel = '觉醒定妆展示';

  const fxBoost = THREE.MathUtils.clamp(
    Math.max(shatter * 1.45, hoverTremble * 10.0, snapFlash * 0.95),
    0,
    1
  );

  return {
    frame,
    stageLabel,
    sheathMouthX,
    shatter,
    whipBend,
    orbitalSwirl,
    hoverTremble,
    faceGlow,
    wallGlow,
    bevelGlow,
    snapFlash,
    scabbardOffset: [scabX, scabY, 0],
    fxBoost
  };
}

// ---------------------------------------------------------------------------
// 2. Fast Connected-Component 1,249-Shard Extractor (Runs in ~15 ms on load)
// ---------------------------------------------------------------------------
function hashFloat(seed) {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function extractModaoShardAttributes(geometry) {
  const posAttr = geometry.attributes.position;
  const nrmAttr = geometry.attributes.normal;
  if (!posAttr) return { shardCount: 0, bladeScale: 1.0 };

  const vCount = posAttr.count;
  const pos = posAttr.array;
  const nrm = nrmAttr ? nrmAttr.array : null;

  // Compute local bounding box so spatial welding works identically in meters (GLB) or cm (FBX)
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < vCount; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);
  const spanZ = Math.max(1e-6, maxZ - minZ);
  // Detect meters (~0.73) vs cm (~73.0)
  const bladeScale = spanX > 5.0 ? 100.0 : 1.0;

  // Step 1: Weld coincident vertices into unique spatial points using a collision-free 42-bit integer key
  const Q = 16383;
  const invX = Q / spanX;
  const invY = Q / spanY;
  const invZ = Q / spanZ;
  const uniqueMap = new Map();
  const vertToUnique = new Int32Array(vCount);
  let uniqueCount = 0;

  for (let i = 0; i < vCount; i++) {
    const ix = Math.round((pos[i * 3] - minX) * invX);
    const iy = Math.round((pos[i * 3 + 1] - minY) * invY);
    const iz = Math.round((pos[i * 3 + 2] - minZ) * invZ);
    const key = ix * 268435456 + iy * 16384 + iz; // 14-bit x 3 = 42 bits (< 2^53 safe integer)
    let uid = uniqueMap.get(key);
    if (uid === undefined) {
      uid = uniqueCount++;
      uniqueMap.set(key, uid);
    }
    vertToUnique[i] = uid;
  }

  // Step 2: Union-Find across all triangles
  const parent = new Int32Array(uniqueCount);
  for (let i = 0; i < uniqueCount; i++) parent[i] = i;

  const find = (a) => {
    let r = a;
    while (parent[r] !== r) r = parent[r];
    while (parent[a] !== r) {
      const next = parent[a];
      parent[a] = r;
      a = next;
    }
    return r;
  };

  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const idxAttr = geometry.index;
  if (idxAttr) {
    const idx = idxAttr.array;
    for (let i = 0; i < idx.length; i += 3) {
      const u0 = vertToUnique[idx[i]];
      const u1 = vertToUnique[idx[i + 1]];
      const u2 = vertToUnique[idx[i + 2]];
      union(u0, u1);
      union(u1, u2);
    }
  } else {
    for (let i = 0; i < vCount; i += 3) {
      const u0 = vertToUnique[i];
      const u1 = vertToUnique[i + 1];
      const u2 = vertToUnique[i + 2];
      union(u0, u1);
      union(u1, u2);
    }
  }

  // Step 3: Compact component IDs and compute exact 3D centroid & radius per shard
  const rootToShard = new Int32Array(uniqueCount).fill(-1);
  let shardCount = 0;
  for (let i = 0; i < uniqueCount; i++) {
    const r = find(i);
    if (rootToShard[r] === -1) rootToShard[r] = shardCount++;
  }

  const sumX = new Float64Array(shardCount);
  const sumY = new Float64Array(shardCount);
  const sumZ = new Float64Array(shardCount);
  const counts = new Int32Array(shardCount);
  const vertShard = new Int32Array(vCount);

  for (let i = 0; i < vCount; i++) {
    const sid = rootToShard[find(vertToUnique[i])];
    vertShard[i] = sid;
    sumX[sid] += pos[i * 3];
    sumY[sid] += pos[i * 3 + 1];
    sumZ[sid] += pos[i * 3 + 2];
    counts[sid]++;
  }

  const cenX = new Float32Array(shardCount);
  const cenY = new Float32Array(shardCount);
  const cenZ = new Float32Array(shardCount);
  const rndX = new Float32Array(shardCount);
  const rndY = new Float32Array(shardCount);
  const rndZ = new Float32Array(shardCount);
  const tintArr = new Float32Array(shardCount);
  const floatArr = new Float32Array(shardCount);

  for (let s = 0; s < shardCount; s++) {
    const inv = 1.0 / Math.max(1, counts[s]);
    const cx = sumX[s] * inv;
    const cy = sumY[s] * inv;
    const cz = sumZ[s] * inv;
    cenX[s] = cx;
    cenY[s] = cy;
    cenZ[s] = cz;

    // Deterministic rich pseudo-random per shard anchored to rest centroid (in meters)
    const mx = cx / bladeScale;
    const my = cy / bladeScale;
    const mz = cz / bladeScale;
    const h0 = mx * 113.7 + my * 419.3 + mz * 971.1 + s * 0.137;
    rndX[s] = hashFloat(h0 + 1.1) * 2.0 - 1.0;
    rndY[s] = hashFloat(h0 + 2.7) * 2.0 - 1.0;
    rndZ[s] = hashFloat(h0 + 4.3) * 2.0 - 1.0;
    tintArr[s] = hashFloat(h0 + 7.9);

    // Identify the ~145 peripheral floating crystal splinters (outer Z thickness or perimeter spine/edge)
    const isPeripheral = (Math.abs(mz) > 0.0024 || Math.abs(my) > 0.0155 || counts[s] <= 54) ? 1.0 : 0.0;
    floatArr[s] = isPeripheral;
  }

  // Step 4: Pack 3 vertex attributes for GPU deformation & 3-tier luminescence
  const aShardCenter = new Float32Array(vCount * 3);
  const aShardRand = new Float32Array(vCount * 3);
  const aShardMeta = new Float32Array(vCount * 3); // x: tint, y: isFloatingSplinter, z: abs(restNormal.z)

  for (let i = 0; i < vCount; i++) {
    const s = vertShard[i];
    const b = i * 3;
    aShardCenter[b] = cenX[s];
    aShardCenter[b + 1] = cenY[s];
    aShardCenter[b + 2] = cenZ[s];

    aShardRand[b] = rndX[s];
    aShardRand[b + 1] = rndY[s];
    aShardRand[b + 2] = rndZ[s];

    aShardMeta[b] = tintArr[s];
    aShardMeta[b + 1] = floatArr[s];
    aShardMeta[b + 2] = nrm ? Math.abs(nrm[b + 2]) : 1.0;
  }

  geometry.setAttribute('aShardCenter', new THREE.BufferAttribute(aShardCenter, 3));
  geometry.setAttribute('aShardRand', new THREE.BufferAttribute(aShardRand, 3));
  geometry.setAttribute('aShardMeta', new THREE.BufferAttribute(aShardMeta, 3));

  return { shardCount, bladeScale };
}

// ---------------------------------------------------------------------------
// 3. GPU GLSL Vertex Shatter + V5.5 3-Tier Per-Shard Luminescence Shaders
// ---------------------------------------------------------------------------
const GLSL_SHARD_VERT_COMMON = `
attribute vec3 aShardCenter;
attribute vec3 aShardRand;
attribute vec3 aShardMeta;

uniform float uModaoTime;
uniform float uModaoShatter;
uniform float uModaoWhipBend;
uniform float uModaoOrbitalSwirl;
uniform float uModaoHoverTremble;
uniform float uModaoSheathMouthX;
uniform float uModaoBladeScale;

varying vec3 vShardRestCenter;
varying vec3 vShardMeta;
varying float vShardU;
varying float vShardExposed;

vec3 modaoRodrigues(vec3 v, vec3 axis, float ang) {
  float c = cos(ang);
  float s = sin(ang);
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

void computeModaoShardTransform(
  vec3 restCenterRaw,
  vec3 rnd,
  vec3 meta,
  out vec3 outDisp,
  out vec3 outAxis,
  out float outAngle,
  out float outPitchZ,
  out float outU,
  out float outExposed
) {
  float sc = max(0.001, uModaoBladeScale);
  vec3 c = restCenterRaw / sc; // guaranteed meters in Three.js Y-up space

  // Exact S-curve Demon Root boundary from upgrade_v5_per_shard_glow.py
  float tRoot = clamp((c.y + 0.0196) / 0.0392, 0.0, 1.0);
  float sRoot = tRoot * tRoot * (3.0 - 2.0 * tRoot);
  float sAdj = 0.72 * sRoot + 0.28 * pow(tRoot, 1.65);
  float rootX = mix(-0.117, -0.285, sAdj);

  // Normalized distance forward from S-curve Demon Root (0 at root seam -> 1 at kissaki tip)
  float u = clamp((rootX - c.x) / max(0.08, rootX - (-0.845)), 0.0, 1.0);
  outU = u;

  // Sheath-safe reveal mask: shards inside scabbard (c.x < sheathMouthX) stay locked!
  float exposed = smoothstep(uModaoSheathMouthX - 0.010, uModaoSheathMouthX + 0.028, c.x);
  outExposed = exposed;

  float isFloat = meta.y;
  float sh = uModaoShatter * exposed;
  float wb = uModaoWhipBend * exposed;
  float sw = uModaoOrbitalSwirl * exposed;
  float tr = uModaoHoverTremble * exposed;

  // 1. Pre-shatter Hover Tremble (F90-F168 magnetic levitation vibration)
  float trEnv = tr * (0.28 + 0.72 * u) * (1.0 + 0.45 * isFloat);
  vec3 trembleOff = vec3(
    sin(uModaoTime * 19.0 + rnd.x * 13.0) * 0.045,
    cos(uModaoTime * 23.0 + rnd.y * 15.0) * 0.14 + sign(c.y + 0.0001) * 0.065,
    sin(uModaoTime * 21.0 + rnd.z * 11.0) * 0.13
  ) * trEnv;

  // 2. Forward Extension along -X (Extend_Length = 0.62 m)
  float ext = sh * 0.62 * pow(u, 1.12) * (0.86 + 0.28 * (rnd.x * 0.5 + 0.5) + 0.20 * isFloat);

  // 3. Cohesive Giant Upward Curved Whip Arc (matches frame_0196 & frame_0248 silhouette!)
  float whipPow = pow(u, 1.88);
  float bendY = wb * 0.37 * whipPow;
  float arcPullX = wb * 0.072 * whipPow; // natural arc foreshortening along X
  float bendZ = wb * 0.042 * sin(u * 3.14159265) * (0.35 + 0.65 * u);

  // Tangent pitch angle of the whip curve so shards align aerodynamically along the sweeping arc
  // dy/du = wb * 0.37 * 1.88 * u^0.88, dx/du ~ -(0.65 + sh*0.62) -> rotation around +Z tilts -X upward (+Y)
  float slopeY = wb * 0.695 * pow(max(0.0001, u), 0.88);
  float dXSpan = 0.68 + sh * 0.55;
  outPitchZ = -atan(slopeY, dXSpan) * smoothstep(0.0, 0.12, u);

  // 4. Cohesive Radial Scatter (Spread_Radius = 0.056 m) + Orbital Swirl around whip centerline
  float spreadR = sh * 0.056 * pow(u, 0.76) * (0.85 + 0.80 * isFloat);
  // Subtle organic width flare toward the flying tip, tighter near Demon Root
  vec2 radYZ = vec2(
    rnd.y * 1.05 + sign(c.y + 0.0001) * 0.32,
    rnd.z * 1.05 + sign(c.z + 0.0001) * 0.26
  ) * spreadR * 1.55;

  // Gentle orbital swirl twisting shards around the flying blade arc
  float swirlAng = sw * (2.4 + 3.2 * u) * (0.55 + 0.45 * rnd.x) + uModaoTime * (0.55 + 0.45 * isFloat) * sh;
  float scos = cos(swirlAng);
  float ssin = sin(swirlAng);
  vec2 swirledYZ = vec2(
    radYZ.x * scos - radYZ.y * ssin,
    radYZ.x * ssin + radYZ.y * scos
  );

  // Tip feathering along tangent for graceful shard cloud tail
  float scatterX = rnd.x * spreadR * 1.45 * (0.65 + 0.75 * isFloat);

  // Subtle living zero-G hover drift during shatter hold
  vec3 aliveDrift = vec3(
    sin(uModaoTime * 2.1 + rnd.x * 9.0) * 0.006,
    cos(uModaoTime * 2.5 + rnd.y * 9.0) * 0.008,
    sin(uModaoTime * 2.3 + rnd.z * 9.0) * 0.007
  ) * sh * pow(u, 0.6);

  vec3 totalDispM = vec3(-ext + arcPullX + scatterX, bendY + swirledYZ.x, bendZ + swirledYZ.y) + trembleOff + aliveDrift;
  outDisp = totalDispM * sc;

  // 5. Individual 3D Per-Shard Tumble Rotation around own centroid (Spin_Amount = 1.75)
  outAxis = normalize(rnd + vec3(0.071, -0.113, 0.089));
  float tumble = (sh * 1.75 * (0.30 + 1.45 * u) * (0.65 + 0.75 * isFloat) + sw * 1.65 * u) * (0.65 + 0.70 * abs(rnd.y));
  float tremSpin = trEnv * 5.2 * (rnd.x + 0.35);
  outAngle = tumble + tremSpin;
}
`;

// V5.5 3-Tier Per-Shard Luminescence Fragment Function (Shared by PBR Pass 2 & Selective Bloom Pass 1)
const GLSL_SHARD_FRAG_COMMON = `
uniform float uModaoTime;
uniform float uModaoFaceGlow;
uniform float uModaoWallGlow;
uniform float uModaoBevelGlow;
uniform float uModaoSnapFlash;
uniform float uModaoIntensity;
uniform float uModaoShatter;
uniform float uModaoBladeScale;

varying vec3 vShardRestCenter;
varying vec3 vShardMeta;
varying float vShardU;
varying float vShardExposed;

vec3 computeModaoPerShardEmission(vec3 normalVS, vec3 viewDirVS, bool isBloomPass) {
  float tint = vShardMeta.x;
  float isFloat = vShardMeta.y;
  float absRestNz = vShardMeta.z;

  float sc = max(0.001, uModaoBladeScale);
  vec3 restM = vShardRestCenter / sc;

  // Classify each pixel's exact 3-slot zone from rest normal Z:
  //   Slot 0 (Flat crystal face)  : absRestNz > 0.80
  //   Slot 2 (45 deg bevel rim)   : 0.30 < absRestNz <= 0.80
  //   Slot 1 (3D fracture wall)   : absRestNz <= 0.30
  float isWall = 1.0 - smoothstep(0.24, 0.36, absRestNz);
  float isFace = smoothstep(0.76, 0.86, absRestNz);
  float isBevel = clamp(1.0 - isWall - isFace, 0.0, 1.0);

  // Cutting edge band (lower Y edge -> silver-lavender razor highlight matching upgrade_v5_per_shard_glow.py!)
  float edgeBand = clamp((-0.0060 - restM.y) / (0.0155 - 0.0060), 0.0, 1.0);

  // Fresnel rim factor for crystal steel face sheen (LayerWeight Facing ^ 1.55)
  float ndv = clamp(abs(dot(normalize(normalVS), normalize(viewDirVS))), 0.0, 1.0);
  float fresnel = pow(1.0 - ndv, 1.55);
  float tintVar = mix(0.55, 1.45, tint);

  // Living traveling Qi wave hilt (+X) -> tip (-X) + per-shard diamond sparkle scintillation
  float qiWave = 0.80 + 0.28 * sin(restM.x * 20.0 + uModaoTime * 5.8);
  float sparkle = pow(0.5 + 0.5 * sin(uModaoTime * 4.4 + tint * 23.0 + vShardU * 14.0), 4.0);
  float glintBoost = 1.0 + sparkle * (0.45 + uModaoShatter * 1.15 + isFloat * 0.45);

  // Exact V5.5 color palettes (deep electric royal-indigo violet + moonlit ice-silver razor edge,
  // avoiding AgX pink-white washout so individual 3D metallic crystal facets stay razor-sharp!)
  vec3 faceCol = mix(vec3(0.30, 0.12, 1.00), vec3(0.76, 0.78, 1.00), edgeBand * 0.90);
  vec3 bevelCol = mix(vec3(0.40, 0.18, 1.00), vec3(0.84, 0.84, 1.00), edgeBand * 0.82);
  vec3 wallCol = mix(vec3(0.24, 0.05, 1.00), vec3(0.50, 0.14, 1.00), tint);

  // Scale Blender linear emission tiers cleanly to Three.js AgX + Selective Bloom headroom
  float reveal = mix(0.14, 1.0, vShardExposed);
  float flash = 1.0 + uModaoSnapFlash * 0.62;

  float faceStr = uModaoFaceGlow * (0.16 + 0.72 * fresnel) * tintVar * 0.13;
  float bevelStr = uModaoBevelGlow * (0.68 + 0.42 * tintVar) * 0.18;
  float wallStr = uModaoWallGlow * (0.76 + 0.34 * tintVar) * 0.20;

  // In Pass 1 Selective Bloom, keep flat faces restrained so metallic crystal facets stay crisp & faceted,
  // while 45 deg bevel rims, 3D fracture walls, and selective star glints generate royal-violet halos!
  if (isBloomPass) {
    faceStr *= 0.34;
    bevelStr *= 0.62;
    wallStr *= 0.74;
  }

  vec3 em = (faceCol * faceStr * isFace + bevelCol * bevelStr * isBevel + wallCol * wallStr * isWall);
  em *= qiWave * glintBoost * reveal * flash * uModaoIntensity;

  // Selective diamond-facet starlight glint on ~15% of tumbling shards during shatter peak (matches frame_0224!)
  float starFlash = pow(sparkle, 3.0) * (0.18 + uModaoShatter * 1.35) * (isBevel * 0.75 + isWall * 0.55 + fresnel * 0.45) * reveal;
  em += vec3(0.72, 0.68, 1.00) * starFlash * uModaoIntensity * (isBloomPass ? 0.78 : 0.58);

  return em;
}
`;

function injectShardVertexOnly(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${GLSL_SHARD_VERT_COMMON}`)
    .replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>
      vec3 _mDisp; vec3 _mAxis; float _mAng; float _mPitchZ; float _mU; float _mExp;
      computeModaoShardTransform(aShardCenter, aShardRand, aShardMeta, _mDisp, _mAxis, _mAng, _mPitchZ, _mU, _mExp);
      objectNormal = modaoRodrigues(objectNormal, _mAxis, _mAng);
      objectNormal = modaoRodrigues(objectNormal, vec3(0.0, 0.0, 1.0), _mPitchZ);
      #ifdef USE_TANGENT
        objectTangent = modaoRodrigues(objectTangent, _mAxis, _mAng);
        objectTangent = modaoRodrigues(objectTangent, vec3(0.0, 0.0, 1.0), _mPitchZ);
      #endif`
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec3 _mLocal = transformed - aShardCenter;
      _mLocal = modaoRodrigues(_mLocal, _mAxis, _mAng);
      _mLocal = modaoRodrigues(_mLocal, vec3(0.0, 0.0, 1.0), _mPitchZ);
      transformed = aShardCenter + _mLocal + _mDisp;
      vShardRestCenter = aShardCenter;
      vShardMeta = aShardMeta;
      vShardU = _mU;
      vShardExposed = _mExp;`
    );
}

// Depth material has no <beginnormal_vertex>, so compute transform inside <begin_vertex> directly
function injectShardDepthVertex(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${GLSL_SHARD_VERT_COMMON}`)
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec3 _mDisp; vec3 _mAxis; float _mAng; float _mPitchZ; float _mU; float _mExp;
      computeModaoShardTransform(aShardCenter, aShardRand, aShardMeta, _mDisp, _mAxis, _mAng, _mPitchZ, _mU, _mExp);
      vec3 _mLocal = transformed - aShardCenter;
      _mLocal = modaoRodrigues(_mLocal, _mAxis, _mAng);
      _mLocal = modaoRodrigues(_mLocal, vec3(0.0, 0.0, 1.0), _mPitchZ);
      transformed = aShardCenter + _mLocal + _mDisp;`
    );
}

// ---------------------------------------------------------------------------
// 4. Controller Class Bound to `Modao_Thousand_Shards`
// ---------------------------------------------------------------------------
export class ModaoShatterEngine {
  constructor() {
    this.active = false;
    this.shardsMesh = null;
    this.shardCount = 0;
    this._ownedMaterials = [];
    this._reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.uniforms = {
      uModaoTime: { value: 0 },
      uModaoShatter: { value: 0 },
      uModaoWhipBend: { value: 0 },
      uModaoOrbitalSwirl: { value: 0 },
      uModaoHoverTremble: { value: 0 },
      uModaoSheathMouthX: { value: -0.96 },
      uModaoFaceGlow: { value: 1.18 },
      uModaoWallGlow: { value: 4.5 },
      uModaoBevelGlow: { value: 2.4 },
      uModaoSnapFlash: { value: 0 },
      uModaoIntensity: { value: 1.0 },
      uModaoBladeScale: { value: 1.0 }
    };

    this.lastState = evaluateModaoShatterState(0.92);
  }

  dispose() {
    for (const m of this._ownedMaterials) {
      if (m && m.dispose) m.dispose();
    }
    this._ownedMaterials = [];
    this.active = false;
    this.shardsMesh = null;
    this.shardCount = 0;
  }

  /**
   * Bind to `Modao_Thousand_Shards` mesh; returns dedicated per-shard PBR, Bloom, Clay, and WireBase materials.
   */
  bindShardsMesh(mesh, baseClayMat, baseWireMat) {
    this.dispose();
    if (!mesh || !mesh.geometry) return null;

    const { shardCount, bladeScale } = extractModaoShardAttributes(mesh.geometry);
    if (shardCount < 20) return null;

    this.active = true;
    this.shardsMesh = mesh;
    this.shardCount = shardCount;
    this.uniforms.uModaoBladeScale.value = bladeScale;
    mesh.frustumCulled = false; // Essential: shattering extends 0.62 m forward & 0.37 m upward!

    // 1. Dedicated PBR material clone (shares GPU textures, zero extra VRAM)
    const srcMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const pbrMat = srcMat.clone();
    pbrMat.userData = { ...srcMat.userData, _livingHooked: true, _modaoShardMat: true };
    pbrMat.customProgramCacheKey = () => 'modao_shards_pbr_v55';
    pbrMat.onBeforeCompile = (shader) => {
      injectShardVertexOnly(shader, this.uniforms);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${GLSL_SHARD_FRAG_COMMON}`)
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          vec3 _modaoEm = computeModaoPerShardEmission(normal, vViewPosition, false);
          totalEmissiveRadiance = max(totalEmissiveRadiance * 0.35, _modaoEm);`
        );
    };
    pbrMat.needsUpdate = true;
    this._ownedMaterials.push(pbrMat);

    // 2. Dedicated Selective Bloom Pass 1 material (identical GPU shatter + crisp per-shard violet halo!)
    const bloomMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: pbrMat.side ?? THREE.FrontSide
    });
    bloomMat.userData = { _livingHooked: true, _modaoShardMat: true };
    bloomMat.customProgramCacheKey = () => 'modao_shards_bloom_v55';
    bloomMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vShardNormalVS;
          varying vec3 vShardViewPos;
          ${GLSL_SHARD_VERT_COMMON}`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec3 _mDisp; vec3 _mAxis; float _mAng; float _mPitchZ; float _mU; float _mExp;
          computeModaoShardTransform(aShardCenter, aShardRand, aShardMeta, _mDisp, _mAxis, _mAng, _mPitchZ, _mU, _mExp);
          vec3 _mNrm = modaoRodrigues(normal, _mAxis, _mAng);
          _mNrm = modaoRodrigues(_mNrm, vec3(0.0, 0.0, 1.0), _mPitchZ);
          vShardNormalVS = normalize(normalMatrix * _mNrm);
          vec3 _mLocal = transformed - aShardCenter;
          _mLocal = modaoRodrigues(_mLocal, _mAxis, _mAng);
          _mLocal = modaoRodrigues(_mLocal, vec3(0.0, 0.0, 1.0), _mPitchZ);
          transformed = aShardCenter + _mLocal + _mDisp;
          vShardRestCenter = aShardCenter;
          vShardMeta = aShardMeta;
          vShardU = _mU;
          vShardExposed = _mExp;`
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vShardViewPos = -mvPosition.xyz;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vShardNormalVS;
          varying vec3 vShardViewPos;
          ${GLSL_SHARD_FRAG_COMMON}`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          diffuseColor.rgb = computeModaoPerShardEmission(vShardNormalVS, vShardViewPos, true);`
        );
    };
    bloomMat.needsUpdate = true;
    this._ownedMaterials.push(bloomMat);

    // 3. Shattering Clay & WireBase materials so clay/wire inspection modes also shatter cleanly!
    const clayMat = baseClayMat.clone();
    clayMat.customProgramCacheKey = () => 'modao_shards_clay_v55';
    clayMat.onBeforeCompile = (shader) => injectShardVertexOnly(shader, this.uniforms);
    clayMat.needsUpdate = true;
    this._ownedMaterials.push(clayMat);

    const wireBaseMat = baseWireMat.clone();
    wireBaseMat.customProgramCacheKey = () => 'modao_shards_wirebase_v55';
    wireBaseMat.onBeforeCompile = (shader) => injectShardVertexOnly(shader, this.uniforms);
    wireBaseMat.needsUpdate = true;
    this._ownedMaterials.push(wireBaseMat);

    // 4. Custom shadow depth material so cast ground shadows shatter into 1,249 shard shadows too!
    const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depthMat.customProgramCacheKey = () => 'modao_shards_depth_v55';
    depthMat.onBeforeCompile = (shader) => injectShardDepthVertex(shader, this.uniforms);
    depthMat.needsUpdate = true;
    mesh.customDepthMaterial = depthMat;
    this._ownedMaterials.push(depthMat);

    mesh.material = pbrMat;
    return { pbrMat, bloomMat, clayMat, wireBaseMat, shardCount };
  }

  applyState(st) {
    if (!st) return;
    this.lastState = st;
    this.uniforms.uModaoShatter.value = st.shatter;
    this.uniforms.uModaoWhipBend.value = st.whipBend;
    this.uniforms.uModaoOrbitalSwirl.value = st.orbitalSwirl;
    this.uniforms.uModaoHoverTremble.value = st.hoverTremble;
    this.uniforms.uModaoSheathMouthX.value = st.sheathMouthX;
    this.uniforms.uModaoFaceGlow.value = st.faceGlow;
    this.uniforms.uModaoWallGlow.value = st.wallGlow;
    this.uniforms.uModaoBevelGlow.value = st.bevelGlow;
    this.uniforms.uModaoSnapFlash.value = st.snapFlash;
  }

  setIntensity(val) {
    this.uniforms.uModaoIntensity.value = THREE.MathUtils.clamp(val ?? 1.0, 0.2, 2.0);
  }

  update(dt) {
    if (!this.active) return;
    if (!this._reducedMotion) {
      this.uniforms.uModaoTime.value += dt;
    }
  }
}
