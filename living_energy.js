import * as THREE from 'three';

/**
 * Living Weapon Energy Engine (Real-Time 60fps GLSL Flowing Energy & Holographic Cores)
 *
 * Brings static baked emissive zones to life to match official in-game & promo video aesthetics:
 *  1. M4A1-Thor       : Rotating dual-layer cyan plasma vortex inside the circular receiver reactor,
 *                       forward-surging electric spine strips, breathing dragon eyes.
 *  2. Modao Qianren   : Hilt-to-tip flowing neon-purple Qi across demon runes & 1,000 blade cracks,
 *                       plus translucent streaming purple blade-aura ("魔气刀罡").
 *  3. Hurricane Dragon: Coaxial 8-segment rotating molten-gold drum turbine rings (front & rear YZ faces),
 *                       forward barrel heat waves, and glowing green holographic reflex reticle.
 *  4. Lucia (明煌耀日) : Dual-sided swirling golden SolarCore vortex in receiver window,
 *                       12-node clockwise chasing solar corona ring on the rotary drum sun medallion,
 *                       flowing molten-gold DawnFeather blade ripples & crystal pulses.
 *  5. Tactical Optic  : Electronic HUD scanline sweep & tactical lock-on reticle pulse.
 */

export const KIND_MAP = {
  none: 0,
  thor: 1,
  modao: 2,
  dragon: 3,
  lucia: 4,
  optic: 5,
  tangdao: 6,
  mjolnir: 7,
  stormbreaker: 7,
  chiron: 0
};

// Shared GLSL snippet that computes living flowing energy modulation for surface emissive pixels.
// Runs identically in BOTH Pass 2 (PBR totalEmissiveRadiance) and Pass 1 (Selective Bloom diffuseColor).
const GLSL_SURFACE_FLOW_FN = `
vec3 computeLivingSurfaceFlow(vec3 baseEm, vec3 lp, float t, float boost, int kind, vec3 reactorRel) {
  float lum = max(baseEm.r, max(baseEm.g, baseEm.b));
  if (lum < 0.015 || kind == 0) return baseEm;

  if (kind == 1) {
    // M4A1-Thor: directional electric surge from rear reactor (+X) forward toward dragon head (-X)
    float spineWave = 0.5 + 0.5 * sin(lp.x * 46.0 + t * 8.2);
    float fastPulse = pow(0.5 + 0.5 * sin(lp.x * 20.0 + t * 4.4), 3.0);
    float eyeBreath = 0.78 + 0.34 * sin(t * 3.1) + 0.14 * sin(t * 17.0);
    float isEye = smoothstep(-0.18, -0.25, lp.x);

    // Circular angular sweep right on the baked reactor ring pixels
    vec2 rxy = lp.xy - reactorRel.xy;
    float rDist = length(rxy);
    float isReactor = 1.0 - smoothstep(0.018, 0.032, rDist);
    float rAng = atan(rxy.y, rxy.x);
    float ringFlow = 0.62 + 0.58 * pow(0.5 + 0.5 * sin(rAng * 3.0 - t * 5.2), 2.0);

    float modBody = mix(0.68 + 0.42 * spineWave + 0.55 * fastPulse, eyeBreath, isEye);
    float mul = mix(modBody, ringFlow, isReactor) * (1.0 + boost * 0.75);
    vec3 electricTint = vec3(0.18, 0.72, 1.0) * (fastPulse * 0.32 + boost * 0.35) * lum;
    return baseEm * mul + electricTint;
  }

  if (kind == 2) {
    // Modao Qianren: neon purple & icy cyan Qi racing hilt (+X) -> blade tip (-X) along runes & Voronoi cracks
    float mainWave = 0.5 + 0.5 * sin(lp.x * 24.0 + t * 6.4);
    float crackSurge = pow(0.5 + 0.5 * sin(lp.x * 62.0 + lp.y * 95.0 + t * 9.5), 3.0);
    float demonBreath = 0.75 + 0.35 * sin(t * 2.8 - lp.x * 12.0);
    float isBlade = smoothstep(0.08, -0.04, lp.x);
    float mul = mix(demonBreath, 0.65 + 0.50 * mainWave + 0.85 * crackSurge, isBlade) * (1.0 + boost * 0.85);
    vec3 qiHighlight = vec3(0.75, 0.28, 1.0) * (crackSurge * 0.45 + boost * 0.30) * lum;
    return baseEm * mul + qiHighlight;
  }

  if (kind == 3) {
    // Hurricane Dragon: molten-gold thermal pulses rushing from rotary drum toward quad barrels (-X)
    float heatWave = 0.5 + 0.5 * sin(lp.x * 30.0 + t * 6.0);
    float surge = pow(0.5 + 0.5 * sin(lp.x * 14.0 + t * 3.6), 3.0);
    float mul = (0.72 + 0.38 * heatWave + 0.55 * surge) * (1.0 + boost * 0.85);
    vec3 moltenTint = vec3(1.0, 0.48, 0.08) * (surge * 0.30 + boost * 0.35) * lum;
    return baseEm * mul + moltenTint;
  }

  if (kind == 4) {
    // Lucia (明煌耀日): flowing solar-gold plasma waves along DawnFeather blade, drum shells & rear crystals
    float bladeFlow = 0.5 + 0.5 * sin(lp.x * 34.0 + lp.y * 22.0 + t * 6.8);
    float solarRipple = pow(0.5 + 0.5 * sin(lp.x * 16.0 - lp.z * 26.0 + t * 4.2), 2.5);
    float crystalPulse = 0.78 + 0.36 * sin(t * 3.2 + lp.x * 18.0);
    float isBlade = smoothstep(-0.02, -0.14, lp.x);
    float mul = mix(crystalPulse + 0.35 * solarRipple, 0.70 + 0.45 * bladeFlow + 0.65 * solarRipple, isBlade) * (1.0 + boost * 0.65);
    vec3 sunTint = vec3(1.0, 0.72, 0.18) * (solarRipple * 0.25 + boost * 0.28) * lum;
    return baseEm * mul + sunTint;
  }

  if (kind == 5) {
    // Tactical Holo Sight: subtle electronic HUD refresh scanline & tactical reticle breath
    float scan = 0.88 + 0.20 * sin(lp.y * 650.0 - t * 14.0);
    float pulse = 0.92 + 0.14 * sin(t * 4.5);
    return baseEm * scan * pulse * (1.0 + boost * 0.25);
  }

  if (kind == 6) {
    // Bai Yuekui Tangdao Alaya: graceful flowing azure-cyan psionic energy along blade veil & flame plumes
    float flow = 0.72 + 0.36 * sin(lp.x * 22.0 + t * 5.2 + lp.y * 14.0);
    float breath = 0.84 + 0.24 * sin(t * 3.0);
    return baseEm * flow * breath * (1.0 + boost * 0.55);
  }

  if (kind == 7) {
    // Stormbreaker & Mjolnir: crackling Bifrost ionized rune pulses racing along Uru spine & crown
    float spineRace = pow(0.5 + 0.5 * sin(lp.y * 34.0 - t * 9.5 + lp.x * 16.0), 2.4);
    float crackle = 0.78 + 0.26 * sin(t * 23.0 + lp.y * 42.0) * sin(t * 13.7 - lp.x * 31.0);
    float surge = 1.0 + boost * 1.45;
    vec3 bifrostCyan = vec3(0.20, 0.80, 1.0) * (spineRace * 0.55 + boost * 0.72) * lum;
    return baseEm * (0.68 + 0.72 * spineRace) * crackle * surge + bifrostCyan;
  }

  return baseEm;
}
`;

export function installLivingEmissiveShader(material, sharedUniforms, isBloomMat = false) {
  if (!material) return;
  const mats = Array.isArray(material) ? material : [material];
  for (const m of mats) {
    if (!m || m.userData._livingHooked) continue;
    const hasEm = isBloomMat
      ? (m.isMeshBasicMaterial && (Boolean(m.map) || (m.color && m.color.getHex() > 0)))
      : (Boolean(m.emissiveMap) || Boolean(m.emissive && m.emissive.getHex() > 0));
    if (!hasEm) continue;

    m.userData._livingHooked = true;
    const cacheTag = isBloomMat ? 'armory_living_bloom_v1' : 'armory_living_pbr_v1';
    m.customProgramCacheKey = () => cacheTag;

    m.onBeforeCompile = (shader) => {
      shader.uniforms.uLivingTime = sharedUniforms.uLivingTime;
      shader.uniforms.uLivingBoost = sharedUniforms.uLivingBoost;
      shader.uniforms.uLivingKind = sharedUniforms.uLivingKind;
      shader.uniforms.uLivingCenter = sharedUniforms.uLivingCenter;
      shader.uniforms.uReactorRel = sharedUniforms.uReactorRel;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vLivingWorldPos;`
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
vLivingWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
uniform float uLivingTime;
uniform float uLivingBoost;
uniform int uLivingKind;
uniform vec3 uLivingCenter;
uniform vec3 uReactorRel;
varying vec3 vLivingWorldPos;
${GLSL_SURFACE_FLOW_FN}`
      );

      if (isBloomMat) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
diffuseColor.rgb = computeLivingSurfaceFlow(diffuseColor.rgb, vLivingWorldPos - uLivingCenter, uLivingTime, uLivingBoost, uLivingKind, uReactorRel);`
        );
      } else {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
totalEmissiveRadiance = computeLivingSurfaceFlow(totalEmissiveRadiance, vLivingWorldPos - uLivingCenter, uLivingTime, uLivingBoost, uLivingKind, uReactorRel);`
        );
      }
    };
    m.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// Dedicated 3D Holographic Flowing Energy Shaders (anchored to exact 3D parts)
// ---------------------------------------------------------------------------
const COMMON_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// 1. M4A1-Thor: Authentic CF Sapphire Circular Reactor ("雷神之眼") — deep cobalt glass interior + rotating electric blue arcs
const THOR_REACTOR_FRAG = `
uniform float uTime;
uniform float uBoost;
uniform float uIntensity;
varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float a = atan(p.y, p.x);

  // Crisp glowing electric-blue circular outer ring with 3 high-voltage arcs chasing clockwise
  float outerMask = exp(-pow((r - 0.83) / 0.088, 2.0));
  float arcFlow = pow(0.5 + 0.5 * sin(a * 3.0 - uTime * 4.8), 2.4);
  float arcFine = 0.65 + 0.35 * sin(a * 9.0 - uTime * 10.5 + sin(r * 16.0));

  // Deep glossy sapphire-glass inner turbine (dark blue optical center so it NEVER washes out solid white!)
  float innerMask = smoothstep(0.72, 0.44, r) * smoothstep(0.14, 0.34, r);
  float spiral = pow(0.5 + 0.5 * sin(a * 4.0 + r * 9.0 + uTime * 4.2), 2.8);

  // Subtle cobalt inner lens sheen + overdrive pulse ring
  float core = exp(-pow(r / 0.24, 2.0)) * (0.35 + 0.25 * sin(uTime * 4.8) + uBoost * 0.45);
  float rippleR = fract(uTime * 0.90);
  float ripple = exp(-pow((r - rippleR * 0.90) / 0.048, 2.0)) * (1.0 - rippleR) * (0.25 + uBoost * 0.85);

  float energy = outerMask * (0.48 + 1.05 * arcFlow * arcFine)
               + innerMask * spiral * 0.65
               + core * 0.72
               + ripple;

  vec3 royalBlue = vec3(0.02, 0.36, 1.00);
  vec3 electricCyan = vec3(0.32, 0.84, 1.00);
  vec3 col = mix(royalBlue, electricCyan, clamp(energy * 0.48, 0.0, 1.0));
  float alpha = clamp(energy * 0.82 * uIntensity * (1.0 + uBoost * 0.35), 0.0, 0.94);
  gl_FragColor = vec4(col * (1.28 + uBoost * 0.42), alpha);
}
`;

// 2. Modao Qianren: Flowing anime purple-magenta blade-energy aura ("魔气刀罡")
const MODAO_AURA_FRAG = `
uniform float uTime;
uniform float uBoost;
uniform float uIntensity;
varying vec2 vUv;

void main() {
  // vUv.x = 1 at hilt guard (+X), 0 at blade tip (-X) -> flow moves right-to-left (uv.x decreasing)
  float edgeFadeX = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
  float distY = abs(vUv.y - 0.5) * 2.0;
  float sheathY = exp(-pow(distY / (0.32 + uBoost * 0.22), 2.0));

  float w1 = sin(vUv.x * 18.0 + uTime * 6.5 + sin(vUv.y * 8.0 + uTime * 3.0) * 1.4);
  float w2 = sin(vUv.x * 36.0 + uTime * 11.2 - distY * 6.0);
  float ribbon = pow(0.5 + 0.5 * w1, 2.2) * 0.7 + pow(0.5 + 0.5 * w2, 3.0) * 0.55;

  // Crisp glowing inner razor edge along the blade spine
  float edgeLine = exp(-pow(distY / 0.16, 2.0)) * (0.55 + 0.45 * (0.5 + 0.5 * sin(vUv.x * 26.0 + uTime * 8.0)));

  float energy = (sheathY * ribbon * 0.72 + edgeLine * 0.52) * edgeFadeX;
  vec3 darkViolet = vec3(0.48, 0.10, 0.95);
  vec3 neonMagenta = vec3(0.92, 0.48, 1.0);
  vec3 col = mix(darkViolet, neonMagenta, clamp(edgeLine + ribbon * 0.4, 0.0, 1.0));
  float alpha = clamp(energy * (0.48 + uBoost * 0.55) * uIntensity, 0.0, 0.88);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col * (1.28 + uBoost * 0.45), alpha);
}
`;

// 3. Hurricane Dragon: Coaxial 8-segment rotating molten-gold/orange drum turbine energy ring
const DRAGON_DRUM_FRAG = `
uniform float uTime;
uniform float uBoost;
uniform float uIntensity;
varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0 || r < 0.25) discard;
  float a = atan(p.y, p.x);

  // Outer molten ring segmented into 8 rotating shell-synced energy arcs
  float ring = exp(-pow((r - 0.88) / 0.055, 2.0));
  float seg8 = pow(0.5 + 0.5 * cos((a - uTime * (2.4 + uBoost * 4.5)) * 8.0), 2.5);
  float sweep = 0.55 + 0.45 * sin(a * 2.0 - uTime * 4.8);

  // Inner hub warm ember ring
  float hub = exp(-pow((r - 0.42) / 0.06, 2.0)) * (0.5 + 0.5 * sin(a * 4.0 + uTime * 3.2));

  float energy = ring * (0.28 + 0.95 * seg8 * sweep) + hub * 0.45;
  vec3 lava = vec3(1.0, 0.32, 0.04);
  vec3 goldHot = vec3(1.0, 0.82, 0.28);
  vec3 col = mix(lava, goldHot, clamp(seg8 * 0.75 + uBoost * 0.25, 0.0, 1.0));
  float alpha = clamp(energy * 0.72 * uIntensity * (1.0 + uBoost * 0.5), 0.0, 0.92);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col * (1.30 + uBoost * 0.55), alpha);
}
`;

// 3b. Hurricane Dragon: Glowing green holographic reflex sight crosshair
const DRAGON_SIGHT_FRAG = `
uniform float uTime;
uniform float uIntensity;
varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 0.95) discard;

  float outerRing = exp(-pow((r - 0.62) / 0.055, 2.0));
  float centerDot = exp(-pow(r / 0.11, 2.0));
  float hTick = step(0.40, abs(p.x)) * step(abs(p.x), 0.82) * exp(-pow(p.y / 0.045, 2.0));
  float vTick = step(0.40, abs(p.y)) * step(abs(p.y), 0.82) * exp(-pow(p.x / 0.045, 2.0));

  float scan = 0.84 + 0.16 * sin(vUv.y * 42.0 - uTime * 10.0);
  float reticle = clamp(outerRing + centerDot * 1.2 + (hTick + vTick) * 0.9, 0.0, 1.4) * scan;
  if (reticle < 0.04) discard;
  vec3 col = mix(vec3(0.10, 0.95, 0.45), vec3(0.75, 1.0, 0.82), centerDot);
  gl_FragColor = vec4(col * 1.65, clamp(reticle * 0.90 * uIntensity, 0.0, 0.96));
}
`;

// 4a. Lucia: Crisp sculpted 4-blade rotating SolarCore iris accent (preserves sharp 3D turbine underneath!)
const LUCIA_CORE_FRAG = `
uniform float uTime;
uniform float uBoost;
uniform float uIntensity;
varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float a = atan(p.y, p.x);

  // Sharp 4-blade golden iris vortex (high contrast, zero milky white washout)
  float blades = pow(0.5 + 0.5 * sin(a * 4.0 - r * 7.5 - uTime * 3.8), 3.6) * smoothstep(0.92, 0.32, r) * smoothstep(0.14, 0.30, r);
  // Razor-thin inner sun-gear ring + 8 micro-notches
  float ring = exp(-pow((r - 0.82) / 0.042, 2.0)) * (0.55 + 0.45 * sin(a * 8.0 + uTime * 3.2));
  // Concentrated molten-amber heart (compact radius so dark iris gaps remain crisp!)
  float heart = exp(-pow(r / 0.22, 2.0)) * (0.72 + 0.22 * sin(uTime * 4.2));

  float energy = blades * 0.72 + ring * 0.78 + heart * 0.85;
  vec3 deepAmber = vec3(1.0, 0.38, 0.02);
  vec3 richGold  = vec3(1.0, 0.78, 0.16);
  vec3 col = mix(deepAmber, richGold, clamp(heart * 0.7 + ring * 0.4, 0.0, 1.0));
  float alpha = clamp(energy * 0.64 * uIntensity * (1.0 + uBoost * 0.28), 0.0, 0.86);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col * (1.12 + uBoost * 0.30), alpha);
}
`;

// 4b. Lucia: Crisp 12-node chasing molten-gold sun-beads along drum sunburst rim
const LUCIA_DRUM12_FRAG = `
uniform float uTime;
uniform float uBoost;
uniform float uIntensity;
varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float a = atan(p.y, p.x);

  // 12 crisp pinpoint molten-gold solar nodes chasing clockwise around the 24K sunburst medallion
  float ringR = 0.74;
  float angStep = 6.2831853 / 12.0;
  float idx = floor((a + 3.14159265) / angStep);
  float centerAng = (idx + 0.5) * angStep - 3.14159265;
  vec2 nodePos = vec2(cos(centerAng), sin(centerAng)) * ringR;
  float dNode = length(p - nodePos);
  float dotMask = exp(-pow(dNode / 0.082, 2.0));

  float chase = 0.30 + 0.85 * pow(0.5 + 0.5 * sin(centerAng - uTime * (4.4 + uBoost * 4.5)), 2.8);
  float centerGem = exp(-pow(r / 0.20, 2.0)) * (0.65 + 0.25 * sin(uTime * 4.8));

  float energy = dotMask * chase * 1.05 + centerGem * 0.72;
  vec3 lavaGold = vec3(1.0, 0.44, 0.04);
  vec3 sunGold  = vec3(1.0, 0.84, 0.24);
  vec3 col = mix(lavaGold, sunGold, clamp(energy * 0.65, 0.0, 1.0));
  float alpha = clamp(energy * 0.74 * uIntensity, 0.0, 0.88);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col * (1.16 + uBoost * 0.32), alpha);
}
`;

export class LivingWeaponEnergy {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = '__armory_living_energy__';
    this.scene.add(this.group);

    this.sharedUniforms = {
      uLivingTime: { value: 0 },
      uLivingBoost: { value: 0 },
      uLivingKind: { value: 0 },
      uLivingCenter: { value: new THREE.Vector3() },
      uReactorRel: { value: new THREE.Vector3() }
    };

    this.enabled = true;
    this.presetKey = 'thor';
    this.intensity = 1.0;
    this.parts = [];
    this._reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const makeCoreMat = (frag) => new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.sharedUniforms.uLivingTime,
        uBoost: this.sharedUniforms.uLivingBoost,
        uIntensity: { value: 1.0 }
      },
      vertexShader: COMMON_VERT,
      fragmentShader: frag,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    this._mats = [];

    // 1. M4A1-Thor flowing circular reactor vortex disc (XY plane facing +Z)
    this.thorReactorMat = makeCoreMat(THOR_REACTOR_FRAG);
    this._mats.push(this.thorReactorMat);
    this.thorReactorDisc = new THREE.Mesh(new THREE.CircleGeometry(0.0155, 48), this.thorReactorMat);
    this.thorReactorDisc.frustumCulled = false;
    this.group.add(this.thorReactorDisc);

    // 2. Modao Qianren flowing purple blade-energy aura ribbon (XY plane along blade)
    this.modaoAuraMat = makeCoreMat(MODAO_AURA_FRAG);
    this._mats.push(this.modaoAuraMat);
    this.modaoAuraPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.modaoAuraMat);
    this.modaoAuraPlane.frustumCulled = false;
    this.group.add(this.modaoAuraPlane);

    // 3. Hurricane Dragon dual coaxial 8-segment drum turbine rings (YZ plane) + reflex sight green crosshair
    this.dragonDrumMat = makeCoreMat(DRAGON_DRUM_FRAG);
    this._mats.push(this.dragonDrumMat);
    this.dragonDrumFront = new THREE.Mesh(new THREE.CircleGeometry(0.075, 48), this.dragonDrumMat);
    this.dragonDrumFront.rotation.y = Math.PI / 2;
    this.dragonDrumFront.frustumCulled = false;
    this.dragonDrumRear = new THREE.Mesh(new THREE.CircleGeometry(0.075, 48), this.dragonDrumMat);
    this.dragonDrumRear.rotation.y = Math.PI / 2;
    this.dragonDrumRear.frustumCulled = false;
    this.group.add(this.dragonDrumFront, this.dragonDrumRear);

    this.dragonSightMat = makeCoreMat(DRAGON_SIGHT_FRAG);
    this._mats.push(this.dragonSightMat);
    this.dragonSightReticle = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.018), this.dragonSightMat);
    this.dragonSightReticle.rotation.y = Math.PI / 2;
    this.dragonSightReticle.frustumCulled = false;
    this.group.add(this.dragonSightReticle);

    // 4. Lucia dual-sided receiver SolarCore vortex (XY plane) + 12-node chasing drum corona (YZ plane)
    this.luciaCoreMat = makeCoreMat(LUCIA_CORE_FRAG);
    this._mats.push(this.luciaCoreMat);
    this.luciaCoreLeft = new THREE.Mesh(new THREE.CircleGeometry(0.025, 48), this.luciaCoreMat);
    this.luciaCoreRight = new THREE.Mesh(new THREE.CircleGeometry(0.025, 48), this.luciaCoreMat);
    this.luciaCoreLeft.frustumCulled = false;
    this.luciaCoreRight.frustumCulled = false;
    this.group.add(this.luciaCoreLeft, this.luciaCoreRight);

    this.luciaDrum12Mat = makeCoreMat(LUCIA_DRUM12_FRAG);
    this._mats.push(this.luciaDrum12Mat);
    this.luciaDrum12Disc = new THREE.Mesh(new THREE.CircleGeometry(0.026, 48), this.luciaDrum12Mat);
    this.luciaDrum12Disc.rotation.y = Math.PI / 2;
    this.luciaDrum12Disc.frustumCulled = false;
    this.luciaDrumRearDisc = new THREE.Mesh(new THREE.CircleGeometry(0.032, 48), this.luciaDrum12Mat);
    this.luciaDrumRearDisc.rotation.y = Math.PI / 2;
    this.luciaDrumRearDisc.frustumCulled = false;
    this.group.add(this.luciaDrum12Disc, this.luciaDrumRearDisc);

    this._hideAllOverlays();
  }

  _hideAllOverlays() {
    this.thorReactorDisc.visible = false;
    this.modaoAuraPlane.visible = false;
    this.dragonDrumFront.visible = false;
    this.dragonDrumRear.visible = false;
    this.dragonSightReticle.visible = false;
    this.luciaCoreLeft.visible = false;
    this.luciaCoreRight.visible = false;
    this.luciaDrum12Disc.visible = false;
    this.luciaDrumRearDisc.visible = false;
  }

  bindModel(parts, modelCenter, presetKey) {
    this.parts = parts || [];
    this.presetKey = presetKey || 'none';
    this.sharedUniforms.uLivingCenter.value.copy(modelCenter);
    this.sharedUniforms.uLivingKind.value = this.enabled ? (KIND_MAP[this.presetKey] || 0) : 0;

    // Cache Thor reactor center relative to modelCenter for surface radial flow
    const rBox = this._findPartBox(['reactor_ring', 'reactor_lens']);
    if (rBox) {
      const c = new THREE.Vector3();
      rBox.getCenter(c);
      this.sharedUniforms.uReactorRel.value.copy(c).sub(modelCenter);
    } else {
      this.sharedUniforms.uReactorRel.value.set(0, 0, 0);
    }
    this._syncOverlays();
  }

  setPreset(presetKey) {
    this.presetKey = presetKey || 'none';
    this.sharedUniforms.uLivingKind.value = this.enabled ? (KIND_MAP[this.presetKey] || 0) : 0;
    this._syncOverlays();
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    this.group.visible = this.enabled;
    this.sharedUniforms.uLivingKind.value = this.enabled ? (KIND_MAP[this.presetKey] || 0) : 0;
    if (this.enabled) this._syncOverlays();
  }

  setIntensity(val) {
    this.intensity = THREE.MathUtils.clamp(val ?? 1.0, 0.1, 2.0);
    for (const m of this._mats) {
      m.uniforms.uIntensity.value = this.intensity;
    }
  }

  setAnimBoost(val) {
    this.sharedUniforms.uLivingBoost.value = THREE.MathUtils.clamp(val || 0, 0, 1);
  }

  _findPartBox(substrList) {
    const subs = substrList.map((s) => s.toLowerCase());
    for (const part of this.parts) {
      if (!part.visible) continue;
      const n = (part.name || '').toLowerCase();
      if (subs.some((s) => n.includes(s))) {
        const box = new THREE.Box3().setFromObject(part.obj);
        if (!box.isEmpty()) return box;
      }
    }
    return null;
  }

  _syncOverlays() {
    this._hideAllOverlays();
    if (!this.enabled || !this.parts.length) return;

    if (this.presetKey === 'thor') {
      const part = this.parts.find((p) => p.visible && (p.name.toLowerCase().includes('reactor_ring') || p.name.toLowerCase().includes('reactor_lens')));
      if (part) {
        const box = new THREE.Box3().setFromObject(part.obj);
        if (!box.isEmpty()) {
          const c = new THREE.Vector3();
          const sz = new THREE.Vector3();
          box.getCenter(c);
          box.getSize(sz);
          const q = new THREE.Quaternion();
          part.obj.getWorldQuaternion(q);
          const nrmZ = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
          if (!part.obj.geometry.boundingBox) part.obj.geometry.computeBoundingBox();
          const lsz = new THREE.Vector3();
          part.obj.geometry.boundingBox.getSize(lsz);
          const rad = Math.max(lsz.x, lsz.y) * 0.50;
          this.thorReactorDisc.position.copy(c).addScaledVector(nrmZ, lsz.z * 0.5 + 0.0008);
          this.thorReactorDisc.quaternion.copy(q);
          this.thorReactorDisc.scale.setScalar(rad / 0.0155);
          this.thorReactorDisc.visible = true;
          this.sharedUniforms.uReactorRel.value.copy(c).sub(this.sharedUniforms.uLivingCenter.value);
        }
      }
    } else if (this.presetKey === 'modao') {
      // V5.5 authentic per-shard luminescence ("每个碎片发光撑起来，不要外包假光罩/飘带"):
      // Keep the fake external modaoAuraPlane hidden so all 1,249 real 3D shards carry the violet aura cleanly!
      this.modaoAuraPlane.visible = false;
    } else if (this.presetKey === 'dragon') {
      const drumBox = this._findPartBox(['rotarydrum_cage', 'rotarydrum_8shells']);
      if (drumBox) {
        const c = new THREE.Vector3();
        const sz = new THREE.Vector3();
        drumBox.getCenter(c);
        drumBox.getSize(sz);
        const rad = Math.max(sz.y, sz.z) * 0.51;
        const sc = rad / 0.075;
        this.dragonDrumFront.position.set(drumBox.min.x - 0.0015, c.y, c.z);
        this.dragonDrumFront.scale.setScalar(sc);
        this.dragonDrumRear.position.set(drumBox.max.x + 0.0015, c.y, c.z);
        this.dragonDrumRear.scale.setScalar(sc);
        this.dragonDrumFront.visible = true;
        this.dragonDrumRear.visible = true;
      }
      const sightBox = this._findPartBox(['holographic_reflex_sight', 'reflex_sight']);
      if (sightBox) {
        const c = new THREE.Vector3();
        const sz = new THREE.Vector3();
        sightBox.getCenter(c);
        sightBox.getSize(sz);
        // Sight optical window sits centered in the golden A-frame aperture
        this.dragonSightReticle.position.set(sightBox.min.x + sz.x * 0.30, sightBox.min.y + sz.y * 0.64, c.z);
        this.dragonSightReticle.visible = true;
      }
    } else if (this.presetKey === 'lucia') {
      // Lucia Receiver SolarCore lower vortex (receiver window sits at lower ~26% of 02d bbox height)
      const holoBox = this._findPartBox(['solarcore_holo']);
      if (holoBox) {
        const c = new THREE.Vector3();
        const sz = new THREE.Vector3();
        holoBox.getCenter(c);
        holoBox.getSize(sz);
        const coreY = holoBox.min.y + sz.y * 0.265;
        const coreX = holoBox.min.x + sz.x * 0.53;
        this.luciaCoreLeft.position.set(coreX, coreY, holoBox.max.z + 0.0012);
        this.luciaCoreRight.position.set(coreX, coreY, holoBox.min.z - 0.0012);
        this.luciaCoreLeft.visible = true;
        this.luciaCoreRight.visible = true;
      }
      // Lucia Drum 12-node chasing solar corona ring flush on front (-X) sun medallion & rear (+X) hub
      const coronaBox = this._findPartBox(['drum_gold_coronaplate']);
      if (coronaBox) {
        const c = new THREE.Vector3();
        coronaBox.getCenter(c);
        this.luciaDrum12Disc.position.set(coronaBox.min.x - 0.0012, c.y, c.z);
        this.luciaDrum12Disc.visible = true;
        this.luciaDrumRearDisc.position.set(coronaBox.max.x + 0.0012, c.y, c.z);
        this.luciaDrumRearDisc.visible = true;
      }
    }
  }

  update(dt) {
    if (!this.enabled) return;
    if (!this._reducedMotion) {
      this.sharedUniforms.uLivingTime.value += dt;
    }
    this._syncOverlays();
  }
}
