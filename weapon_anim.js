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
    // MCU Thor's Mjolnir 5-Act Cinema Showcase (synced with Stormbreaker V5 visual & kinetic standard):
    //   Act 1 ( 0%–19%): 妙尔尼尔苏醒 · 奥丁符阵微颤  (Worthy Floor Tremor + Etched 9-Realm Seal)
    //   Act 2 (19%–43%): 雷神甩锤 · 飞旋电离雷涡      (Heroic Lift + High-Speed 720° Mjolnir Spin-Up + Razor Vortex)
    //   Act 3 (43%–62%): 苍穹引雷 · 奥丁神纹满载      (Overhead Anticipation Wind-Up + 3 Sky-to-Crown Thunderbolts)
    //   Act 4 (62%–84%): 神锤轰地 · 雷暴冲击波        (Explosive Snap Slam -> Exact Strike-Face Ground Plant + Plasma Slash + Impact Burst & Fissures)
    //   Act 5 (84%–100%): 神锤镇地 · 余电萦绕         (Controlled Heavy Extraction -> Clean Hero Rest + Dying Arcs)
    const wakeEnv = pulse(t, 0.015, 0.08, 0.16, 0.23);

    // Act 2: Iconic Mjolnir high-speed 720° helicopter spin-up
    const cycloneEnv = pulse(t, 0.19, 0.25, 0.39, 0.45);
    const spinU = smoothstep(0.20, 0.43, t);
    const spinYaw = spinU * Math.PI * 4.0; // Two crisp full 360° revolutions!

    // Act 3: Overhead lightning charge + brief cock-back anticipation before slam
    const windupRise = smoothstep(0.42, 0.51, t);
    const slamDropU = smoothstep(0.628, 0.668, t);
    const slamAccel = Math.pow(slamDropU, 2.40); // Heavy downward acceleration into floor contact!
    const windupEnv = windupRise * (1.0 - slamAccel);
    const anticCock = pulse(t, 0.585, 0.620, 0.630, 0.646);
    const skyStrike = pulse(t, 0.455, 0.505, 0.595, 0.642);

    // Act 4: Violent Hammer Slam planting SOCKET_Strike_Front cleanly on Y=0 at t = 0.668!
    const slamHold = slamAccel * (1.0 - smoothstep(0.795, 0.915, t));
    const slashWave = pulse(t, 0.626, 0.644, 0.668, 0.692);
    const slashSweep = Math.pow(smoothstep(0.626, 0.684, t), 1.45);

    // Strictly asymmetric post-contact impact trigger (ZERO pre-impact flash leak while hammer is mid-air!)
    const impactShock = smoothstep(0.666, 0.855, t);
    const impactPower = pulse(t, 0.665, 0.673, 0.728, 0.855);
    const impactFlash = t <= 0.665
      ? 0.0
      : smoothstep(0.665, 0.670, t) * Math.exp(-Math.pow((t - 0.670) / 0.032, 1.75));
    const slamRecoil = t <= 0.665
      ? 0.0
      : smoothstep(0.665, 0.669, t) * Math.exp(-Math.pow((t - 0.669) / 0.018, 1.8));

    // Etched Odin floor seal: wakes in Act 1, scorched pulse on slam, fades cleanly before Act 5
    const portalGlow = THREE.MathUtils.clamp(
      Math.max(
        pulse(t, 0.015, 0.08, 0.21, 0.30) * 0.78,
        pulse(t, 0.666, 0.678, 0.755, 0.865) * 0.72
      ),
      0,
      1
    );

    const stormSurge = THREE.MathUtils.clamp(
      Math.max(wakeEnv * 0.55, cycloneEnv * 0.80, skyStrike * 1.0, impactPower * 1.0, impactFlash * 1.0),
      0,
      1
    );

    // Exact Y kinematics for Mjolnir V2 (modelCenter.y ≈ 0.108, SOCKET_Strike_Front at (-0.208, -0.108)):
    //   - Wind-up (pitchZ = -0.52): liftY = +0.138 keeps strap tail ~10.5cm clear of floor & head cleanly below top HUD
    //   - Ground-plant slam (pitchZ = +0.26 rad): liftY = +0.066 seats lower front corner squarely at Y ≈ -0.003m!
    const liftY =
      0.032 * wakeEnv +
      0.135 * cycloneEnv +
      (0.138 + 0.022 * anticCock) * windupEnv +
      0.066 * slamHold +
      0.009 * slamRecoil +
      Math.sin(t * Math.PI * 10.0) * 0.006 * cycloneEnv;

    const tremorMag = 0.0028 * Math.max(wakeEnv * 0.85, skyStrike * 0.95, slamRecoil * 1.6);
    const tremorX = Math.sin(t * Math.PI * 64.0) * tremorMag;
    const tremorZ = Math.cos(t * Math.PI * 52.0) * tremorMag * 0.8;

    const pitchUpZ =
      -0.12 * wakeEnv
      - 0.20 * cycloneEnv
      - (0.52 + 0.08 * anticCock) * windupEnv
      + 0.26 * slamHold
      - 0.028 * slamRecoil;
    const yawY = spinYaw - 0.18 * windupEnv + 0.12 * slamHold;
    const rollX = 0.26 * cycloneEnv + 0.16 * windupEnv - 0.08 * slamHold;

    if (t < 0.19) stageLabel = '妙尔尼尔苏醒 · 雷霆共鸣';
    else if (t < 0.43) stageLabel = '雷神甩锤 · 飞旋电离雷涡';
    else if (t < 0.625) stageLabel = '苍穹引雷 · 奥丁咒文满载';
    else if (t < 0.84) stageLabel = '神锤轰地 · 雷暴冲击波';
    else stageLabel = '神锤镇地 · 雷霆余韵';

    fxBoost = stormSurge;
    const weaponQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rollX, yawY, pitchUpZ, 'YXZ'));
    const weaponOffset = new THREE.Vector3(tremorX, Math.max(0.0, liftY), tremorZ);
    return {
      stageLabel,
      fxBoost,
      weaponQuat,
      weaponOffset,
      thorState: { ventPuff: 0, chamberPuff: 0, arcSurge: stormSurge },
      stormState: {
        portalGlow,
        bifrostBeam: 0,
        cycloneSpin: cycloneEnv,
        skyStrike,
        slashWave,
        slashSweep,
        impactShock,
        impactPower,
        impactFlash,
        arcSurge: stormSurge,
        t
      }
    };
  }

  if (presetKey === 'stormbreaker') {
    // MCU Infinity War "Wakanda Bifrost Arrival" 5-Act Cinema Showcase (Refined v2):
    //   Act 1 ( 0%–20%): 虹桥降临 · 阿斯加德符阵展开  (Crisp Prismatic Bifrost Streams + Etched 9-Realm Seal)
    //   Act 2 (20%–44%): 战斧凌空 · 瓦坎达飞旋雷涡    (Heroic Lift + 720° Boomerang Cyclone Spin + Aligned Razor Vortex)
    //   Act 3 (44%–62%): 苍穹引雷 · 乌鲁符文满载      (High Overhead Cleave Wind-Up + Anticipation + 3 Sky Thunderbolts)
    //   Act 4 (62%–83%): 雷霆劈地 · 虹桥冲击波        (Explosive Snap Cleave -> Exact Blade Ground-Plant + Hit-Stop + Plasma Slash + Shockwave & Ground Fissures)
    //   Act 5 (83%–100%): 雷神归位 · 余电萦绕         (Controlled Heavy Extraction -> Clean Hero Rest + Dying Arcs)
    const bifrostBeam = pulse(t, 0.01, 0.075, 0.165, 0.235);
    const act1Tremor = pulse(t, 0.03, 0.09, 0.17, 0.23);

    // Act 2: Dramatic Wakanda boomerang levitation & 720° cyclone spin
    const cycloneEnv = pulse(t, 0.20, 0.255, 0.395, 0.455);
    const spinU = smoothstep(0.21, 0.435, t);
    const spinYaw = spinU * Math.PI * 4.0; // Two crisp 360° Wakanda cyclone revolutions

    // Act 3: High overhead cleave wind-up + subtle final back-cock anticipation right before strike
    const windupRise = smoothstep(0.425, 0.515, t);
    const strikeDropU = smoothstep(0.628, 0.668, t); // Explosive ~0.46s snap strike!
    const strikeAccel = Math.pow(strikeDropU, 2.35); // Heavy acceleration into impact!
    const windupEnv = windupRise * (1.0 - strikeAccel);
    // Brief anticipation cock-back right at t = 0.60..0.635 before the axe snaps downward
    const anticCock = pulse(t, 0.585, 0.620, 0.630, 0.646);
    const skyStrike = pulse(t, 0.455, 0.505, 0.595, 0.642);

    // Act 4: Explosive downward axe-cleave ("Bring Me Thanos!") planting the blade cleanly onto Y=0 at t = 0.668!
    const cleaveHold = strikeAccel * (1.0 - smoothstep(0.795, 0.915, t));
    // Crisp high-speed plasma blade slash strictly during the downward swing (t = 0.626..0.692), ZERO post-impact lingering!
    const slashWave = pulse(t, 0.626, 0.644, 0.668, 0.694);
    const slashSweep = Math.pow(smoothstep(0.626, 0.684, t), 1.45);

    // Ground impact triggers STRICTLY at blade contact t = 0.666 (ZERO pre-impact flash leak while axe is mid-air!)
    const impactShock = smoothstep(0.666, 0.855, t);
    const impactPower = pulse(t, 0.665, 0.673, 0.728, 0.855);
    // Asymmetric single-sided impact flash: strictly 0 before contact, razor-fast burst at t = 0.668, organic decay
    const impactFlash = t <= 0.665
      ? 0.0
      : smoothstep(0.665, 0.670, t) * Math.exp(-Math.pow((t - 0.670) / 0.032, 1.75));
    const slamRecoil = t <= 0.665
      ? 0.0
      : smoothstep(0.665, 0.669, t) * Math.exp(-Math.pow((t - 0.669) / 0.018, 1.8));

    // Bifrost 9-Realm floor seal: crisp during Act 1 arrival, restrained scorched pulse on impact, fades cleanly before Act 5!
    const portalGlow = THREE.MathUtils.clamp(
      Math.max(
        pulse(t, 0.015, 0.075, 0.21, 0.31) * 0.82,
        pulse(t, 0.666, 0.678, 0.755, 0.865) * 0.68
      ),
      0,
      1
    );

    const stormSurge = THREE.MathUtils.clamp(
      Math.max(bifrostBeam * 0.68, cycloneEnv * 0.78, skyStrike * 1.0, impactPower * 1.0, impactFlash * 1.0),
      0,
      1
    );

    // Exact Y kinematics for Stormbreaker V5 (modelCenter.y ≈ 0.239, SOCKET_VFX_TIP at (-0.317, -0.239)):
    //   - Overhead wind-up: liftY = +0.215m & pitchZ = -0.64 keep hammerhead cleanly below top HUD bar AND Groot tail ~15cm clear of floor!
    //   - Ground-plant cleave (pitchZ = +0.34 rad): liftY = +0.086m seats SOCKET_VFX_TIP cleanly at Y ≈ -0.004m
    const liftY =
      0.048 * bifrostBeam +
      0.165 * cycloneEnv +
      (0.212 + 0.030 * anticCock) * windupEnv +
      0.086 * cleaveHold +
      0.010 * slamRecoil +
      Math.sin(t * Math.PI * 10.0) * 0.007 * cycloneEnv;

    const tremorMag = 0.0036 * Math.max(act1Tremor * 0.7, skyStrike * 0.95, slamRecoil * 1.65);
    const tremorX = Math.sin(t * Math.PI * 64.0) * tremorMag;
    const tremorZ = Math.cos(t * Math.PI * 52.0) * tremorMag * 0.8;

    // Composite heroic weapon attitude (Three.js Y-up: -Z pitches axe head -X UP, +Z cleaves axe head DOWN!)
    const pitchZ =
      -0.16 * bifrostBeam
      - 0.22 * cycloneEnv
      - (0.63 + 0.10 * anticCock) * windupEnv
      + 0.34 * cleaveHold
      - 0.032 * slamRecoil;
    const yawY = spinYaw - 0.16 * windupEnv + 0.12 * cleaveHold;
    const rollX = 0.24 * cycloneEnv + 0.14 * windupEnv - 0.08 * cleaveHold;

    if (t < 0.21) stageLabel = '虹桥降临 · 阿斯加德符阵展开';
    else if (t < 0.44) stageLabel = '战斧凌空 · 瓦坎达飞旋雷涡';
    else if (t < 0.625) stageLabel = '苍穹引雷 · 乌鲁符文满载';
    else if (t < 0.84) stageLabel = '雷霆劈地 · 虹桥冲击波';
    else stageLabel = '雷神归位 · 余电萦绕';

    fxBoost = stormSurge;
    const weaponQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rollX, yawY, pitchZ, 'YXZ'));
    const weaponOffset = new THREE.Vector3(tremorX, Math.max(0.0, liftY), tremorZ);
    return {
      stageLabel,
      fxBoost,
      weaponQuat,
      weaponOffset,
      thorState: { ventPuff: 0, chamberPuff: 0, arcSurge: stormSurge },
      stormState: {
        portalGlow,
        bifrostBeam,
        cycloneSpin: cycloneEnv,
        skyStrike,
        slashWave,
        slashSweep,
        impactShock,
        impactPower,
        impactFlash,
        arcSurge: stormSurge,
        t
      }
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
