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
    // 0.00-0.36: Magazine reload pull-out & re-insert
    // 0.36-0.66: Chamber bolt rack back & slam forward
    // 0.66-1.00: Suppressor unscrew forward + reactor overdrive surge
    const magPull = pulse(t, 0.03, 0.14, 0.22, 0.35);
    const boltPull = pulse(t, 0.38, 0.48, 0.54, 0.64);
    const suppPull = pulse(t, 0.68, 0.80, 0.88, 0.98);
    const suppSpin = smoothstep(0.68, 0.80, t) * Math.PI * 2.5 - smoothstep(0.88, 0.98, t) * Math.PI * 2.5;

    if (t < 0.36) stageLabel = '战术弹匣拔插';
    else if (t < 0.66) stageLabel = '枪机后拉抛壳';
    else stageLabel = '消音器旋卸 · 反应堆充能';

    fxBoost = Math.max(boltPull * 0.5, suppPull * 0.95);

    for (const p of parts) {
      if (matchName(p, ['curved_magazine', 'magazine'])) {
        p.animOffset.set(-0.025 * magPull, -0.145 * magPull, 0);
        p.animQuat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.18 * magPull);
      } else if (matchName(p, ['chamber_bolt'])) {
        p.animOffset.set(0.068 * boltPull, 0, 0);
      } else if (matchName(p, ['suppressor'])) {
        p.animOffset.set(-0.125 * suppPull, 0, 0);
        p.animQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), suppSpin);
      }
    }
    return { stageLabel, fxBoost };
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
        p.animOffset.set(0.026 * Math.max(0, upperRecoil), 0, 0);
      } else if (matchName(p, ['quadbarrels_lower'])) {
        p.animOffset.set(0.026 * Math.max(0, -upperRecoil), 0, 0);
      } else if (matchName(p, ['dragonflame_launcher'])) {
        p.animOffset.set(-0.032 * flameSurge, 0, 0);
      } else if (matchName(p, ['bullpup_magazine', 'magazine'])) {
        p.animOffset.set(0.015 * magPull, -0.115 * magPull, 0);
      }
    }
    return { stageLabel, fxBoost };
  }

  if (presetKey === 'lucia') {
    // 0.00-0.38: Radiant Solar Drum spins 360° charging
    // 0.38-0.78: DawnFeather Plasma Blade glides forward into combat slash stance + solar halo expands
    // 0.78-1.00: Blade retracts & double barrels settle
    const drumAngle = smoothstep(0.02, 0.38, t) * Math.PI * 2.0;
    const bladeDeploy = pulse(t, 0.34, 0.48, 0.66, 0.84);
    const wingBreath = pulse(t, 0.30, 0.50, 0.65, 0.88);

    if (t < 0.38) stageLabel = '日冕弹鼓充能旋转';
    else if (t < 0.82) stageLabel = '拂晓炎翎光刃展开';
    else stageLabel = '誓焰羽翼收刃归位';

    fxBoost = Math.max(bladeDeploy, wingBreath * 0.8);

    for (const p of parts) {
      if (matchName(p, ['drum_gold', 'drum_ivory', 'drum_dark', 'drum_shells', 'drum_solarcore'])) {
        // Coaxial solar rotary drum axis lies along X (barrel axis)
        p.animQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), drumAngle);
      } else if (matchName(p, ['plasmablade', 'dawnfeather'])) {
        p.animOffset.set(-0.11 * bladeDeploy, -0.028 * bladeDeploy, 0);
        p.animQuat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.14 * bladeDeploy);
      } else if (matchName(p, ['double_barrels_gold'])) {
        p.animOffset.set(-0.022 * bladeDeploy, 0.008 * bladeDeploy, 0);
      } else if (matchName(p, ['stock_gold_wings', 'stock_solar_crystals'])) {
        p.animOffset.set(0.018 * wingBreath, 0.012 * wingBreath, 0);
      }
    }
    return { stageLabel, fxBoost };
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
      if (matchName(p, ['battery_cap', 'battery_wire_loop'])) {
        // Forward lens & battery cap now aligned along -X (firearms standard!)
        p.animOffset.set(-0.014 * capPull, 0, 0);
        p.animQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -capSpin);
      } else if (matchName(p, ['qd_lever'])) {
        p.animOffset.set(0, 0, -0.006 * leverOpen);
        p.animQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.45 * leverOpen);
      } else if (matchName(p, ['turret_upper', 'turret_lower'])) {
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
