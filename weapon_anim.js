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

  if (presetKey === 'mjolnir') {
    // MCU Thor's Mjolnir Heroic Worthiness Summon & Thunder Overcharge Choreography
    // Keeps front etched Triquetra, 3D Odin Crown Runes & bevel knotwork proudly facing viewer (NEVER spinning backside!)
    const wakeEnv = pulse(t, 0.02, 0.18, 0.84, 0.98);
    const raiseEnv = pulse(t, 0.14, 0.36, 0.74, 0.94);
    const stormSurge = Math.max(pulse(t, 0.36, 0.52, 0.72, 0.86), pulse(t, 0.08, 0.18, 0.24, 0.34) * 0.45);
    const tremor = Math.sin(t * Math.PI * 16.0) * 0.0022 * pulse(t, 0.04, 0.14, 0.22, 0.32);
    const hoverBob = Math.sin(t * Math.PI * 4.0) * 0.008 * raiseEnv;

    // -Z tilt pitches hammer head (-X) proudly UPWARD (+34°) while leather strap drapes naturally downward!
    const pitchUpZ = -0.60 * raiseEnv + Math.sin(t * Math.PI * 2.0) * 0.04 * raiseEnv;
    // Gentle heroic presentation yaw & roll so top Odin crown & bevel knotwork glint directly at camera
    const yawY = -0.26 * raiseEnv + Math.sin(smoothstep(0.32, 0.78, t) * Math.PI * 2.0) * 0.22 * raiseEnv;
    const rollX = 0.22 * raiseEnv;

    if (t < 0.22) stageLabel = '妙尔尼尔苏醒 · 雷霆共鸣';
    else if (t < 0.50) stageLabel = '神锤凌空 · 奥丁咒文觉醒';
    else if (t < 0.80) stageLabel = '阿斯加德雷暴 · 高压聚能';
    else stageLabel = '神锤落定 · 雷霆余韵';

    fxBoost = stormSurge;
    const weaponQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rollX, yawY, pitchUpZ, 'YXZ'));
    const weaponOffset = new THREE.Vector3(tremor, 0.052 * raiseEnv + 0.014 * wakeEnv + hoverBob, 0);
    return {
      stageLabel,
      fxBoost,
      weaponQuat,
      weaponOffset,
      thorState: { ventPuff: 0, chamberPuff: 0, arcSurge: stormSurge }
    };
  }

  if (presetKey === 'stormbreaker') {
    // MCU Infinity War / Endgame Stormbreaker Bifrost Summon & Uru Blade Thunder Surge
    // Heroic angled display keeping the full crescent Uru axe blade, hammer poll & Groot handle facing viewer!
    const liftEnv = pulse(t, 0.04, 0.24, 0.78, 0.96);
    const stormSurge = Math.max(pulse(t, 0.30, 0.48, 0.70, 0.86), pulse(t, 0.10, 0.20, 0.26, 0.34) * 0.40);
    const hoverBob = Math.sin(t * Math.PI * 4.0) * 0.012 * liftEnv;

    // Gentle heroic -18° upward head poise + graceful ±22° front-facing showcase sweep (never turns edge-on!)
    const pitchUpZ = -0.32 * liftEnv - 0.06 * stormSurge;
    const yawSweep = Math.sin(smoothstep(0.20, 0.82, t) * Math.PI * 2.0) * 0.36 * liftEnv;
    const rollX = 0.12 * liftEnv;

    if (t < 0.24) stageLabel = '暴风战斧苏醒 · 虹桥感召';
    else if (t < 0.56) stageLabel = '战斧凌空 · 乌鲁双刃展势';
    else if (t < 0.82) stageLabel = '阿斯加德雷暴 · 高压聚能';
    else stageLabel = '虹桥落定 · 战斧归位';

    fxBoost = stormSurge;
    const weaponQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rollX, yawSweep, pitchUpZ, 'YXZ'));
    const weaponOffset = new THREE.Vector3(0, 0.068 * liftEnv + hoverBob, 0);
    return {
      stageLabel,
      fxBoost,
      weaponQuat,
      weaponOffset,
      thorState: { ventPuff: 0, chamberPuff: 0, arcSurge: stormSurge }
    };
  }

  if (presetKey === 'chiron') {
    // Molsheim Bugatti Chiron V3 Dynamic Showroom Showcase:
    //  0%–26%: Top-Speed Track Mode active hydraulic suspension drop (-28 mm sprung chassis, tires stay planted!)
    // 26%–76%: W16 1500hp Rolling Dyno Acceleration — all 4 wheels spin smoothly forward around +Z axles while calipers stay fixed
    // 76%–100%: Smooth deceleration & air-suspension return to showroom ride height
    const dropEnv = pulse(t, 0.03, 0.22, 0.78, 0.96);
    const rollProgress = smoothstep(0.18, 0.84, t);
    const wheelAngle = rollProgress * Math.PI * 6.0; // 3 full silky forward revolutions around +Z!
    const aeroBoost = pulse(t, 0.22, 0.42, 0.68, 0.84);
    // Subtle high-speed nose-down aero downforce rake during peak speed
    const bodyDropY = -0.028 * dropEnv - 0.006 * aeroBoost;

    if (t < 0.24) stageLabel = '赛道模式 · 空气悬架低趴';
    else if (t < 0.76) stageLabel = 'W16 极速巡航 · 四轮动态滚转';
    else stageLabel = '莫尔塞姆展厅 · 悬架回弹归位';

    fxBoost = aeroBoost;

    for (const p of parts) {
      if (matchName(p, ['wheel'])) {
        // Pure forward rolling rotation around each wheel's exact +Z hub centroid!
        p.animQuat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), wheelAngle);
      } else if (matchName(p, ['caliper'])) {
        // Unsprung brake calipers & badges stay strictly stationary inside spinning rims!
      } else {
        // Sprung carbon/blue bodywork, glass, interior & engine drop cleanly into Track Mode
        p.animOffset.set(0, bodyDropY, 0);
      }
    }
    return { stageLabel, fxBoost };
  }

  if (presetKey === 'tangdao') {
    // Linglong Bai Yuekui Tangdao "Alaya" (白月魁唐刀 · 阿赖耶) Psionic Blade Showcase:
    // Rotates & elevates all sword + aura parts as ONE welded rigid body around the Tsuba guard pivot,
    // while the parked scabbard lowers gracefully underneath (zero clipping, full Damascus blade readability!).
    const liftEnv = pulse(t, 0.04, 0.24, 0.76, 0.96);
    const psionicSurge = pulse(t, 0.24, 0.44, 0.68, 0.84);
    const hoverBob = Math.sin(t * Math.PI * 4.0) * 0.007 * liftEnv;

    // Locate Tsuba guard center as the exact welded pivot for the sword assembly
    const guardPart = parts.find((p) => matchName(p, ['guard_tsuba', 'habaki', 'blade_main']));
    const pivot = guardPart ? guardPart.restCenterWorld.clone() : new THREE.Vector3(0, 0, 0);

    // Heroic blade poise: gentle upward +11° sweep & subtle rolling glint across Damascus steel
    const bladePitchZ = -0.19 * liftEnv + Math.sin(smoothstep(0.22, 0.78, t) * Math.PI * 2.0) * 0.05 * liftEnv;
    const bladeYawY = Math.sin(smoothstep(0.20, 0.80, t) * Math.PI * 2.0) * 0.26 * liftEnv;
    const bladeRollX = 0.20 * psionicSurge;
    const swordQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(bladeRollX, bladeYawY, bladePitchZ, 'YXZ'));
    const swordLift = new THREE.Vector3(0, 0.036 * liftEnv + hoverBob, 0);
    const scabbardDrop = -0.018 * liftEnv;

    if (t < 0.26) stageLabel = '阿赖耶启刃 · 源质共鸣';
    else if (t < 0.72) stageLabel = '幽蓝灵能 · 大马士革刃展势';
    else stageLabel = '归元收势 · 静谧陈列';

    fxBoost = psionicSurge;

    const rel = new THREE.Vector3();
    const rotRel = new THREE.Vector3();
    for (const p of parts) {
      if (matchName(p, ['scabbard'])) {
        // Scabbard assembly lowers subtly & stays cleanly parked below
        p.animOffset.set(0, scabbardDrop, 0);
      } else {
        // Rigidly transform Blade, Guard, Hilt, Pommel & Aura_V7_* together around guard pivot!
        rel.subVectors(p.restCenterWorld, pivot);
        rotRel.copy(rel).applyQuaternion(swordQuat);
        p.animOffset.copy(rotRel).sub(rel).add(swordLift);
        p.animQuat.copy(swordQuat);
      }
    }
    return { stageLabel, fxBoost };
  }

  if (presetKey === 'thor') {
    // Authentic CF / CFHD M4A1-雷神 Tactical Reload Choreography:
    //  0%–28%: Tactical tilt (+11° roll / +5° pitch) + brisk magazine drop out of magwell
    // 28%–48%: Fast magazine slam upward into magwell + crisp tactile lock-in recoil kick + Reactor Eye blue surge
    // 48%–76%: Right-side bolt rack & release + iconic CF side-vent pneumatic cooling gas hiss ("嘶——")
    // 76%–100%: Smooth level-out back to proud combat ready stance with contour-hugging sapphire arcs
    const tiltEnv = pulse(t, 0.02, 0.14, 0.72, 0.90);
    const magPull = pulse(t, 0.05, 0.18, 0.28, 0.40);
    // Sharp upward lock-in slam recoil right as the magazine seats home at t = 0.39..0.49
    const slamKick = pulse(t, 0.38, 0.415, 0.435, 0.51);
    const boltPull = pulse(t, 0.50, 0.57, 0.65, 0.75);
    const boltKick = pulse(t, 0.71, 0.74, 0.76, 0.82);

    // Classic CF M4A1-Thor pneumatic cooling vents fire sharply right as mag locks & bolt racks (44%–78%)
    const ventPuff = Math.max(pulse(t, 0.41, 0.46, 0.52, 0.60) * 0.55, pulse(t, 0.52, 0.58, 0.68, 0.80));
    const chamberPuff = pulse(t, 0.52, 0.58, 0.68, 0.79);
    const arcSurge = Math.max(slamKick * 0.95, ventPuff * 0.88, boltPull * 0.70);

    if (t < 0.28) stageLabel = '战术倾枪 · 快速卸匣';
    else if (t < 0.48) stageLabel = '迅疾拍匣 · 雷神之眼过载';
    else if (t < 0.78) stageLabel = '拉栓上膛 · 侧孔高压喷气';
    else stageLabel = '雷神归位 · 蓝电蓄能待机';

    fxBoost = arcSurge;

    // Whole-weapon FPS tactical reload gesture (rotates all 21 parts & decals rigidly around modelCenter!)
    const rollX = 0.19 * tiltEnv; // tilts left reactor face slightly upward toward viewer
    const pitchZ = -0.07 * tiltEnv - 0.065 * slamKick + 0.025 * boltKick; // muzzle-up slam recoil (-Z pitches -X up!)
    const yawY = -0.06 * tiltEnv;
    const weaponQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rollX, yawY, pitchZ, 'YXZ'));
    const weaponOffset = new THREE.Vector3(0.008 * boltKick, 0.011 * slamKick + 0.006 * tiltEnv, 0);

    for (const p of parts) {
      if (matchName(p, ['curved_magazine'])) {
        // Drops cleanly along tilted magwell axis & angles gently forward
        p.animOffset.set(-0.020 * magPull, -0.138 * magPull, 0);
        p.animQuat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.16 * magPull);
      } else if (matchName(p, ['chamber_bolt'])) {
        // Crisp 44 mm bolt rack staying 100% cleanly inside the right ejection port
        p.animOffset.set(0.044 * boltPull, 0, 0);
      }
    }
    return {
      stageLabel,
      fxBoost,
      weaponQuat,
      weaponOffset,
      thorState: { ventPuff, chamberPuff, arcSurge }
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
    // 1:1 port of Lucia「明煌耀日」V10 showcase + in-game【拂晓炎翎】solar katana slash choreography:
    //  0%–36%: Coaxial 10-shell SolarCore rotary drum spins 360° inside stationary ivory/gold chevron cage
    // 36%–78%: 【拂晓炎翎】fiery golden-crimson solar katana crescent sweeps dramatically across front blade
    //          while dual barrels & solar dragon core surge with molten golden heat
    // 78%–100%: Grand celestial astrolabe sanctuary rings & SolarCore iris settle into radiant hero stance
    const drumAngle = smoothstep(0.02, 0.42, t) * Math.PI * 2.0 + smoothstep(0.42, 0.85, t) * Math.PI * 0.5;
    const slashWave = pulse(t, 0.34, 0.45, 0.68, 0.82);
    const slashSweep = smoothstep(0.34, 0.78, t); // 0 -> 1 directional katana swipe across front arc!
    const solarSurge = pulse(t, 0.14, 0.36, 0.70, 0.90);

    if (t < 0.36) stageLabel = '日冕十弹弹鼓充能旋转';
    else if (t < 0.80) stageLabel = '拂晓炎翎 · 烈日弧光斩';
    else stageLabel = '明煌耀日 · 星盘圣殿定妆';

    fxBoost = Math.max(slashWave, solarSurge * 0.72);

    for (const p of parts) {
      if (matchName(p, ['drum_shells_silver', 'drum_shells_goldbrass', 'drum_solarcore_shellglow'])) {
        // Exact coaxial 10-shell core centered at (Y=-0.078, Z=0.000) spinning cleanly inside stationary cage!
        p.animQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), drumAngle);
      }
    }
    return {
      stageLabel,
      fxBoost,
      luciaState: { slashWave, slashSweep, solarSurge }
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
