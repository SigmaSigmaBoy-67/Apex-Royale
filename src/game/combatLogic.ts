import { RARITY_CONFIG, Rarity, StormState, WEAPON_SPECS, WeaponKind } from './types';

export const MAX_OVERSHIELD = 50;
export const OVERSHIELD_DELAY = 5;
export const OVERSHIELD_REGEN_RATE = 5;

export function advanceOvershield(value: number, timeSinceHit: number, dt: number): number {
  const rechargeTime = Math.max(0, Math.min(dt, timeSinceHit - OVERSHIELD_DELAY));
  return Math.min(MAX_OVERSHIELD, value + rechargeTime * OVERSHIELD_REGEN_RATE);
}

export const SHOTGUN_SWAP_DELAY = 0.72; // Authentic anti-double-pump delay (seconds)

export interface DamageResult {
  newHp: number;
  newShield: number;
  newOvershield: number;
  overshieldDamage: number;
  shieldDamage: number;
  hpDamage: number;
  shieldCracked: boolean;
  eliminated: boolean;
}

/**
 * Computes scaled weapon damage for a given rarity and headshot/distance falloff.
 */
export function computeWeaponDamage(
  kind: WeaponKind,
  rarity: Rarity,
  isHeadshot: boolean,
  distanceMeters: number,
  pelletFraction = 1.0,
): number {
  const spec = WEAPON_SPECS[kind];
  const rCfg = RARITY_CONFIG[rarity];
  let dmg = spec.baseDamage * rCfg.damageMult * pelletFraction;

  // Distance falloff (snipers have no falloff; shotguns drop sharply beyond 14m)
  if (kind === 'shotgun') {
    if (distanceMeters > 12) {
      const falloff = Math.max(0.28, 1 - (distanceMeters - 12) / 36);
      dmg *= falloff;
    }
  } else if (kind === 'smg') {
    if (distanceMeters > 24) {
      const falloff = Math.max(0.45, 1 - (distanceMeters - 24) / 80);
      dmg *= falloff;
    }
  } else if (kind === 'ar') {
    if (distanceMeters > 55) {
      const falloff = Math.max(0.65, 1 - (distanceMeters - 55) / 140);
      dmg *= falloff;
    }
  }

  if (isHeadshot) {
    dmg *= spec.headshotMult;
  }
  return Math.max(1, Math.round(dmg));
}

/**
 * Applies damage to Shield first, overflowing to HP (unless storm/fall damage bypasses shield).
 */
export function applyDamage(
  hp: number,
  shield: number,
  amount: number,
  bypassShield = false,
  overshield = 0,
): DamageResult {
  const dmg = Math.max(0, Math.round(amount));
  if (bypassShield) {
    const newHp = Math.max(0, hp - dmg);
    return {
      newHp,
      newShield: shield,
      newOvershield: overshield,
      overshieldDamage: 0,
      shieldDamage: 0,
      hpDamage: hp - newHp,
      shieldCracked: false,
      eliminated: newHp <= 0,
    };
  }

  const overshieldDamage = Math.min(overshield, dmg);
  const newOvershield = overshield - overshieldDamage;
  const shieldDamage = Math.min(shield, dmg - overshieldDamage);
  const newShield = Math.max(0, shield - shieldDamage);
  const remaining = dmg - overshieldDamage - shieldDamage;
  const newHp = Math.max(0, hp - remaining);
  const hpDamage = hp - newHp;

  return {
    newHp,
    newShield,
    newOvershield,
    overshieldDamage,
    shieldDamage,
    hpDamage,
    shieldCracked: (overshield > 0 && newOvershield === 0) || (shield > 0 && newShield === 0),
    eliminated: newHp <= 0,
  };
}

/**
 * Computes healing/shield item effects with authentic Fortnite caps:
 * - Mini Shield: +25 shield, capped at 50 shield (cannot use if already >= 50)
 * - Big Pot: +50 shield, capped at 100 shield
 * - Chug Splash: +20 HP first, overflow into Shield up to 100
 * - Medkit: restores HP to 100
 */
export function applyConsumable(
  kind: 'mini_shield' | 'big_pot' | 'chug_splash' | 'medkit',
  hp: number,
  shield: number,
): { canUse: boolean; newHp: number; newShield: number } {
  if (kind === 'mini_shield') {
    if (shield >= 50) return { canUse: false, newHp: hp, newShield: shield };
    return { canUse: true, newHp: hp, newShield: Math.min(50, shield + 25) };
  }
  if (kind === 'big_pot') {
    if (shield >= 100) return { canUse: false, newHp: hp, newShield: shield };
    return { canUse: true, newHp: hp, newShield: Math.min(100, shield + 50) };
  }
  if (kind === 'medkit') {
    if (hp >= 100) return { canUse: false, newHp: hp, newShield: shield };
    return { canUse: true, newHp: 100, newShield: shield };
  }
  // chug_splash: heals HP first, then shield
  if (hp >= 100 && shield >= 100) return { canUse: false, newHp: hp, newShield: shield };
  const hpNeed = Math.max(0, 100 - hp);
  const hpGain = Math.min(20, hpNeed);
  const overflow = 20 - hpGain;
  const shieldGain = Math.min(overflow, Math.max(0, 100 - shield));
  return {
    canUse: true,
    newHp: Math.min(100, hp + hpGain),
    newShield: Math.min(100, shield + shieldGain),
  };
}

/**
 * Computes dynamic weapon bloom angle (radians) and whether First-Shot Accuracy (FSA) is active.
 */
export function computeWeaponSpread(
  kind: WeaponKind,
  isAds: boolean,
  isMoving: boolean,
  isCrouching: boolean,
  isAirborne: boolean,
  recentBloom: number,
  stillTime: number,
): { spread: number; firstShotAccuracy: boolean } {
  const spec = WEAPON_SPECS[kind];
  if (spec.category !== 'gun') return { spread: 0, firstShotAccuracy: false };

  // First-Shot Accuracy for AR when ADS & nearly still (or crouched & still) with settled bloom
  const fsaEligible =
    (kind === 'ar' || kind === 'sniper') &&
    isAds &&
    !isAirborne &&
    !isMoving &&
    recentBloom < 0.004 &&
    stillTime >= (isCrouching ? 0.16 : 0.3);

  if (fsaEligible) {
    return { spread: 0.0004, firstShotAccuracy: true };
  }

  let spread = isAds ? spec.adsSpread : spec.baseSpread;
  if (isMoving) spread += spec.moveSpreadPenalty;
  if (isCrouching) spread *= 0.72;
  if (isAirborne) spread *= 1.65;
  spread += recentBloom;

  return { spread, firstShotAccuracy: false };
}

/**
 * Storm phase table for the 900m x 900m Battle Royale island (radius in meters, wait/shrink seconds, DPS)
 */
export const STORM_PHASES = [
  { wait: 45, shrink: 45, radius: 360, dps: 1 },
  { wait: 38, shrink: 38, radius: 230, dps: 2 },
  { wait: 32, shrink: 32, radius: 130, dps: 5 },
  { wait: 25, shrink: 26, radius: 60, dps: 8 },
  { wait: 18, shrink: 22, radius: 22, dps: 10 },
  { wait: 12, shrink: 20, radius: 0, dps: 12 },
];

export function createInitialStorm(seed = 1): StormState {
  const angle = ((seed * 9301 + 49297) % 233280) / 233280 * Math.PI * 2;
  const dist = 75;
  return {
    phase: 0,
    centerX: 0,
    centerZ: 0,
    currentRadius: 490,
    nextCenterX: Math.cos(angle) * dist,
    nextCenterZ: Math.sin(angle) * dist,
    nextRadius: STORM_PHASES[0].radius,
    phaseTimer: STORM_PHASES[0].wait,
    isShrinking: false,
    damagePerSecond: STORM_PHASES[0].dps,
  };
}

export function advanceStorm(storm: StormState, dt: number): StormState {
  const cfg = STORM_PHASES[Math.min(storm.phase, STORM_PHASES.length - 1)];
  if (storm.currentRadius === 0) return storm;
  const timer = storm.phaseTimer - dt;

  if (!storm.isShrinking) {
    if (timer <= 0) {
      return {
        ...storm,
        isShrinking: true,
        phaseTimer: cfg.shrink,
      };
    }
    return { ...storm, phaseTimer: timer };
  }

  // Shrinking toward next circle
  const shrinkFrac = Math.min(1, dt / Math.max(0.05, storm.phaseTimer));
  const currentRadius = storm.currentRadius + (storm.nextRadius - storm.currentRadius) * shrinkFrac;
  const centerX = storm.centerX + (storm.nextCenterX - storm.centerX) * shrinkFrac;
  const centerZ = storm.centerZ + (storm.nextCenterZ - storm.centerZ) * shrinkFrac;

  if (timer <= 0) {
    const nextPhase = Math.min(storm.phase + 1, STORM_PHASES.length - 1);
    const nextCfg = STORM_PHASES[nextPhase];
    // Pick next center inside current circle
    const shiftAngle = (nextPhase * 2.13 + 0.7) % (Math.PI * 2);
    const maxShift = Math.max(0, storm.nextRadius - nextCfg.radius) * 0.55;
    return {
      phase: nextPhase,
      centerX: storm.nextCenterX,
      centerZ: storm.nextCenterZ,
      currentRadius: storm.nextRadius,
      nextCenterX: storm.nextCenterX + Math.cos(shiftAngle) * maxShift,
      nextCenterZ: storm.nextCenterZ + Math.sin(shiftAngle) * maxShift,
      nextRadius: nextCfg.radius,
      phaseTimer: nextCfg.radius === 0 && storm.nextRadius === 0 ? 0 : nextCfg.wait,
      isShrinking: false,
      damagePerSecond: nextCfg.dps,
    };
  }

  return {
    ...storm,
    centerX,
    centerZ,
    currentRadius,
    phaseTimer: timer,
  };
}

export function isPointInStorm(x: number, z: number, storm: StormState): boolean {
  return Math.hypot(x - storm.centerX, z - storm.centerZ) > storm.currentRadius;
}
