import * as THREE from 'three';
import { evaluateModaoShatterState } from './modao_shatter.js';

/**
 * Procedural Mechanical Inspection Timelines (0.0 -> 1.0) per weapon family.
 * Computes exact per-part world-space translation & local-centroid rotation so
 * users can either play/pause smoothly OR scrub frame-by-frame with a timeline slider.
 */

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Smooth bell curve: rises 0 -> 1 over [a, b], holds 1 over [b, c], falls 1 -> 0 over [c, d]
function pulse(t, a, b, c, d) {
  if (t <= a || t >= d) return 0;
  if (t < b) return smoothstep(a, b, t);
  if (t <= c) return 1;
  return 1 - smoothstep(c, d, t);
}

function matchName(part, keywords) {
  const n = (part.name || '').toLowerCase();
  return keywords.some((k) => n.includes(k));
}

/**
 * Evaluate procedural inspection animation at normalized progress t in [0, 1].
 * Writes `part.animOffset` (world Vector3) and `part.animQuat` (rotation around part's own centroid).
 * Returns `{ stageLabel: string, fxBoost: number }`.
 */
export function evaluateInspectTimeline(presetKey, parts, t) {
  // Reset all animation deltas first
  for (const part of parts) {
    part.animOffset.set(0, 0, 0);
    part.animQuat.identity();
  }

  let stageLabel = '待机展示';
  let fxBoost = 0;

  if (presetKey === 'thor') {
    // 1:1 port of M4A1-Thor V5 reload & 3-way cryogenic vent showcase (`m4a1_thor_v5_reload_vfx_showcase_v2.mp4`):
    //  0%–35%: Mag release tilt + seam cryo hiss
    // 35%–52%: Hard mag slam upward recoil + overload electric blue arcs
    // 52%–82%: 3-way swept cryogenic steam jets + right open-bolt chamber blast + muzzle cryo plume
    // 82%–100%: Bolt closes & reactor returns to steady combat ready
    const magPull = pulse(t, 0.03, 0.16, 0.30, 0.42);
    // Sharp upward slam recoil right when the magazine locks home at t=0.42..0.52
    const slamKick = pulse(t, 0.40, 0.44, 0.46, 0.54);
    const boltPull = pulse(t, 0.54, 0.62, 0.72, 0.84);

    const seamHiss = Math.max(pulse(t, 0.08, 0.18, 0.36, 0.48) * 0.75, pulse(t, 0.44, 0.52, 0.70, 0.82));
    const ventJets = pulse(t, 0.46, 0.54, 0.72, 0.86);
    const muzzlePlume = pulse(t, 0.56, 0.64, 0.74, 0.88);
    const arcSurge = Math.max(slamKick * 0.95, ventJets * 0.85, boltPull * 0.75);

    if (t < 0.36) stageLabel = '战术卸匣 · 弹匣井寒气泄压';
    else if (t < 0.52) stageLabel = '重击拍匣 · 高压电弧过载';
    else if (t < 0.84) stageLabel = '三向冷气喷射 · 枪机拉栓排压';
    else stageLabel = '闭锁充能 · 雷神待机';

    fxBoost = arcSurge;
    const kickY = 0.011 * slamKick;

    for (const p of parts) {
      if (matchName(p, ['curved_magazine'])) {
        p.animOffset.set(-0.022 * magPull, -0.142 * magPull + kickY, 0);
        p.animQuat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.18 * magPull);
      } else if (matchName(p, ['chamber_bolt'])) {
        // Stays 100% cleanly inside the right ejection port (45 mm travel)
        p.animOffset.set(0.045 * boltPull, kickY, 0);
      } else {
        // Rigid whole-rifle subtle slam kick (pure translation keeps all 21 parts 100% locked!)
        if (kickY > 0) p.animOffset.set(0, kickY, 0);
      }
    }
    return {
      stageLabel,
      fxBoost,
      thorState: { seamHiss, ventJets, muzzlePlume, arcSurge }
    };
  }

  if (presetKey === 'modao') {
    // 1:1 port of the 360-frame Blender showcase video (`modao_qianren_showcase_15s.mp4`):
    //  0%–25%  (F001–F090): Sheathed -> Straight -X unsheathe -> Scabbard parks horizontally below blade
    // 25%–41%  (F090–F148): Demonic Awakening -> 1,249 real shards hover-tremble & ignite violet cracks
    // 41%–69%  (F148–F248): Thousand Shards Shatter -> Extend +0.62m & sweep up into cohesive curved whip arc
    // 69%–82%  (F248–F292): Wanren Guizong -> Rapid snap-back to razor-straight blade + violet flash peak
    // 82%–100% (F292–F360): Awakened Hero Hold -> Straight crystalline sword + parked "柒" scabbard
    const st = evaluateModaoShatterState(t);
    const [sx, sy, sz] = st.scabbardOffset;

    for (const p of parts) {
      if (matchName(p, ['scabbard'])) {
        // Pure rigid translation keeps Modao_Scabbard + Koiguchi + Kojiri 100% welded with zero separation!
        p.animOffset.set(sx, sy, sz);
      }
    }
    return { stageLabel: st.stageLabel, fxBoost: st.fxBoost, modaoState: st };
  }

  if (presetKey === 'dragon') {
    // 0.00-0.42: 8-shell rotary drum spins 360° while chambering
    // 0.42-0.76: Quad barrels reciprocating recoil + DragonFlame launcher surge
    // 0.76-1.00: Rear bullpup magazine reload pull-out
    const drumAngle = smoothstep(0.02, 0.42, t) * Math.PI * 2.0;
    const flameSurge = pulse(t, 0.40, 0.52, 0.64, 0.76);
    const upperRecoil = Math.sin(smoothstep(0.42, 0.74, t) * Math.PI * 4) * flameSurge;
    const magPull = pulse(t, 0.76, 0.84, 0.90, 0.98);

    if (t < 0.42) stageLabel = '八槽旋转弹鼓供弹';
    else if (t < 0.76) stageLabel = '四联枪管连发 · 龙炎喷射';
    else stageLabel = '后置无托弹匣换弹';

    fxBoost = flameSurge;

    for (const p of parts) {
      if (matchName(p, ['rotarydrum_cage', 'rotarydrum_8shells'])) {
        // Coaxial rotary drum cylinder axis lies along X (barrel axis)
        p.animQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), drumAngle);
      } else if (matchName(p, ['quadbarrels_upper'])) {
        p.animOffset.set(0.018 * Math.max(0, upperRecoil), 0, 0);
      } else if (matchName(p, ['quadbarrels_lower'])) {
        p.animOffset.set(0.018 * Math.max(0, -upperRecoil), 0, 0);
      } else if (matchName(p, ['dragonflame_launcher'])) {
        // Tight rearward recoil into mounting bridge during flame jet (zero forward gap!)
        p.animOffset.set(0.012 * flameSurge, 0, 0);
      } else if (matchName(p, ['bullpup_magazine', 'magazine'])) {
        p.animOffset.set(0.010 * magPull, -0.115 * magPull, 0);
      }
    }
    return { stageLabel, fxBoost };
  }

  if (presetKey === 'lucia') {
    // 1:1 port of Lucia V10 showcase (`NZ_Future_Hurricane_Dragon_Lucia_Showcase_v10.mp4`):
    //  0%–38%: Coaxial 10-shell SolarCore rotary drum spins 360° inside the stationary ivory/gold chevron cage
    //          (ONLY 03d/03e/03f spin — never spin the static upper dark mounting hub 03c or outer ivory cage 03b!)
    // 38%–76%: DawnFeather golden plasma crescent slash arc ignites & sweeps outward from the underbarrel blade
    //          (01d stays seated so barrel muzzle rings NEVER detach from the barrels!)
    // 76%–100%: Solar astrolabe rings & receiver SolarCore settle into radiant showcase stance
    const drumAngle = smoothstep(0.02, 0.42, t) * Math.PI * 2.0 + smoothstep(0.42, 0.85, t) * Math.PI * 0.5;
    const slashWave = pulse(t, 0.34, 0.48, 0.66, 0.82);
    const haloSurge = pulse(t, 0.25, 0.48, 0.70, 0.90);

    if (t < 0.36) stageLabel = '日冕十弹弹鼓充能旋转';
    else if (t < 0.80) stageLabel = '拂晓炎翎 · 弧光斩击波';
    else stageLabel = '明煌耀日 · 誓焰定妆';

    fxBoost = Math.max(slashWave, haloSurge * 0.75);

    for (const p of parts) {
      if (matchName(p, ['drum_shells_silver', 'drum_shells_goldbrass', 'drum_solarcore_shellglow'])) {
        // Exact coaxial 10-shell core centered at (Y=-0.078, Z=0.000) spinning cleanly inside stationary cage!
        p.animQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), drumAngle);
      }
    }
    return {
      stageLabel,
      fxBoost,
      luciaState: { slashWave, haloSurge }
    };
  }

  if (presetKey === 'optic') {
    // 0.00-0.38: Front knurled battery cap unscrews forward
    // 0.38-0.72: Right-side windage/elevation turrets spin + QD locking lever opens
    // 0.72-1.00: Lock back into tactical zero
    const capPull = pulse(t, 0.04, 0.16, 0.24, 0.38);
    const capSpin = smoothstep(0.04, 0.16, t) * Math.PI * 2.0 - smoothstep(0.24, 0.38, t) * Math.PI * 2.0;
    const leverOpen = pulse(t, 0.38, 0.50, 0.62, 0.78);
    const turretSpin = smoothstep(0.40, 0.74, t) * Math.PI * 1.5;

    if (t < 0.38) stageLabel = '电池仓盖旋卸检视';
    else if (t < 0.76) stageLabel = '旋钮归零 · QD 快拆解锁';
    else stageLabel = '战术导轨锁紧复位';

    fxBoost = leverOpen * 0.8;

    for (const p of parts) {
      if (matchName(p, ['battery_cap'])) {
        // Forward battery cap unscrews cleanly along -X (firearms standard!)
        p.animOffset.set(-0.012 * capPull, 0, 0);
        p.animQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -capSpin);
      } else if (matchName(p, ['battery_wire_loop'])) {
        // Tether wire translates smoothly with cap without off-axis self-tumbling
        p.animOffset.set(-0.012 * capPull, 0, 0);
      } else if (matchName(p, ['qd_lever_assembly'])) {
        // Keeps hinge seated around qd_pivot_pin while swinging rear thumb lever outward toward -Z
        p.animOffset.set(-0.001 * leverOpen, 0, -0.0032 * leverOpen);
        p.animQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.34 * leverOpen);
      } else if (matchName(p, ['turret_upper_body', 'turret_lower_body'])) {
        p.animQuat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), turretSpin);
      }
    }
    return { stageLabel, fxBoost };
  }

  // Generic model fallback: gentle breathing assembly demo
  const wave = Math.sin(t * Math.PI);
  stageLabel = '结构动态检视';
  fxBoost = wave * 0.6;
  return { stageLabel, fxBoost };
}
