import * as THREE from 'three';
import { ArticulatedCharacter, BOT_PALETTES, createArticulatedCharacter } from './characterMesh';
import { advanceOvershield, MAX_OVERSHIELD, applyConsumable, applyDamage, computeWeaponDamage } from './combatLogic';
import { getWalkableTerrainHeight, ROAD_OUTPOSTS } from './terrain';
import {
  BotDifficulty,
  BuildPieceType,
  GRID_X,
  GRID_Y,
  GRID_Z,
  ISLAND_HALF,
  MaterialType,
  POIS,
  RARITY_CONFIG,
  Rarity,
  StormState,
  WEAPON_SPECS,
  WeaponKind,
} from './types';
import { CardinalDir } from './buildingLogic';

export type BotAIState =
  | 'on_bus'
  | 'skydiving'
  | 'gliding'
  | 'scavenging'
  | 'harvesting'
  | 'roaming'
  | 'storm_rotate'
  | 'combat_engage'
  | 'box_defend'
  | 'ramp_rush'
  | 'box_heal';

export interface BotWeaponSlot {
  kind: WeaponKind;
  rarity: Rarity;
  ammoInMag: number;
}

export interface BotDifficultyConfig {
  label: string;
  reactionMin: number;
  reactionMax: number;
  burstMin: number;
  burstMax: number;
  burstPauseMin: number;
  burstPauseMax: number;
  peakAccuracy: number;
  distanceDecay: number;
  headshotChance: number;
  playerDamageMult: number;
  maxAttackersOnPlayer: number;
  fireIntervalMult: number;
  engageRange: number;
}

export const BOT_DIFFICULTY_PROFILES: Record<BotDifficulty, BotDifficultyConfig> = {
  casual: {
    label: 'Casual',
    reactionMin: 0.7,
    reactionMax: 1.15,
    burstMin: 2,
    burstMax: 3,
    burstPauseMin: 1.2,
    burstPauseMax: 1.85,
    peakAccuracy: 0.22,
    distanceDecay: 0.0038,
    headshotChance: 0.0,
    playerDamageMult: 0.4,
    maxAttackersOnPlayer: 1,
    fireIntervalMult: 2.15,
    engageRange: 64,
  },
  standard: {
    label: 'Standard',
    reactionMin: 0.42,
    reactionMax: 0.72,
    burstMin: 3,
    burstMax: 5,
    burstPauseMin: 0.75,
    burstPauseMax: 1.2,
    peakAccuracy: 0.34,
    distanceDecay: 0.0044,
    headshotChance: 0.06,
    playerDamageMult: 0.7,
    maxAttackersOnPlayer: 2,
    fireIntervalMult: 1.75,
    engageRange: 76,
  },
  aggressive: {
    label: 'Aggressive',
    reactionMin: 0.24,
    reactionMax: 0.44,
    burstMin: 4,
    burstMax: 7,
    burstPauseMin: 0.45,
    burstPauseMax: 0.8,
    peakAccuracy: 0.46,
    distanceDecay: 0.0048,
    headshotChance: 0.12,
    playerDamageMult: 0.95,
    maxAttackersOnPlayer: 3,
    fireIntervalMult: 1.4,
    engageRange: 88,
  },
};

export interface BotEntity {
  id: string;
  name: string;
  alive: boolean;
  koTimer: number; // Ragdoll-style tumble collapse timer (1.15s)
  koVx: number;
  koVz: number;
  state: BotAIState;
  stateTimer: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  hp: number;
  shield: number;
  overshield: number;
  canBuild: boolean;
  stormDamage: number;
  mats: number;
  // Real collected consumables (never synthesized out of thin air!)
  minis: number;
  bigPots: number;
  medkits: number;
  launchPads: number;
  // Real collected weapons & reserve ammo (exact player parity!)
  primaryGun: BotWeaponSlot | null; // AR or Sniper
  closeGun: BotWeaponSlot | null; // Shotgun or SMG
  ammoReserve: Record<'medium' | 'shells' | 'light' | 'heavy', number>;
  // Currently equipped weapon kind & rarity for rendering & HUD feeds
  weapon: WeaponKind;
  rarity: Rarity;
  hasLooted: boolean; // true once bot has actually collected at least one real firearm!
  // Reload & human burst cadence state
  isReloading: boolean;
  reloadTimer: number;
  reloadingSlot: 'primary' | 'close' | null;
  fireCooldown: number;
  reactionTimer: number;
  burstShotsLeft: number;
  burstPauseTimer: number;
  shotsAtCurrentTarget: number;
  buildCooldown: number;
  healTimer: number;
  activeHealKind: 'mini_shield' | 'big_pot' | 'medkit' | null;
  swingPhase: number;
  harvestTargetId: string | null;
  lootTargetId: string | null;
  lootTargetType: 'floor' | 'container' | null;
  targetPoiX: number;
  targetPoiZ: number;
  busJumpT: number;
  threatId: string | null;
  threatX: number;
  threatY: number;
  threatZ: number;
  hitFlash: number;
  distWalked: number;
  mesh: ArticulatedCharacter;
  lastShotAtMeTime: number;
  archetype: 'box_fighter' | 'ramp_rusher' | 'sniper_flanker';
}

export interface WorldLootTarget {
  id: string;
  targetType: 'floor' | 'container';
  x: number;
  y: number;
  z: number;
  isWeapon: boolean;
}

export interface WorldHarvestTarget {
  id: string;
  x: number;
  y: number;
  z: number;
}

const BOT_NAMES = [
  'BughaBot', 'NinjaX99', 'ClixClone', 'TiltedKing', 'CrankMaster',
  'BoxFightPro', 'PumpLegend', 'StormChaser', 'LootGoblin', 'EditDemon',
  'Vortex90s', 'SkyBaseAce', 'GliderSniper', 'SuburbScout', 'MallRaider',
  'ZeroPingAI', 'SlurpBandit', 'TurboBuilder', 'ConePiece', 'FullBoxed',
  'SaltySniper', 'HarborKing', 'RiftWalker', 'ShieldCracker', 'DuneRook',
  'DriftNova', 'AmberForge', 'FerryScout', 'RavenStrike', 'OmegaPulse',
  'LakeRanger', 'DustyHauler', 'PineScout', 'RidgeRunner', 'BridgeGuard',
];

export interface BotCallbacks {
  placeBotBuild: (
    botId: string,
    gx: number,
    gy: number,
    gz: number,
    type: BuildPieceType,
    ori: CardinalDir,
    mat: MaterialType,
  ) => void;
  onBotShootPlayer: (bot: BotEntity, damage: number, isHeadshot: boolean, weaponKind: WeaponKind) => void;
  onBotShootStructure: (bot: BotEntity, tx: number, ty: number, tz: number, dmg: number) => void;
  onBotFireVisual: (bot: BotEntity, tx: number, ty: number, tz: number, weaponKind: WeaponKind) => void;
  onBotEliminated: (victim: BotEntity, killerName: string, weaponName: string, isPlayerKiller: boolean) => void;
  onBotPlaceLaunchPad: (bot: BotEntity) => void;
  resolveGroundMove: (bot: BotEntity, x: number, z: number) => { x: number; z: number };
  floorHeight: (x: number, y: number, z: number) => number;
  // Player-parity world interaction hooks
  findNearestWorldLoot: (
    x: number,
    z: number,
    maxRadius: number,
    needWeapon: boolean,
    needHeal: boolean,
  ) => WorldLootTarget | null;
  botPickupFloorLoot: (bot: BotEntity, lootId: string) => boolean;
  botOpenContainer: (bot: BotEntity, propId: string) => boolean;
  findNearestHarvestableProp: (x: number, z: number, maxRadius: number) => WorldHarvestTarget | null;
  botHarvestProp: (bot: BotEntity, propId: string, dmg: number) => number;
  hasLineOfSight: (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => boolean;
}

const RARITY_RANK: Record<Rarity, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
};

/**
 * Equips a genuinely looted floor item into a bot's real inventory (exact same economy as player).
 */
export function giveBotLootItem(bot: BotEntity, kind: WeaponKind, rarity: Rarity, count: number): boolean {
  const spec = WEAPON_SPECS[kind];
  if (spec.category === 'gun') {
    // Starter reserve ammo matching player pickupFloorLoot
    if (spec.ammoType !== 'none') {
      const bonus = spec.ammoType === 'shells' ? 8 : spec.ammoType === 'heavy' ? 6 : 30;
      bot.ammoReserve[spec.ammoType] += bonus;
    }

    const isClose = kind === 'shotgun' || kind === 'smg';
    const current = isClose ? bot.closeGun : bot.primaryGun;
    const isUpgrade = !current || RARITY_RANK[rarity] > RARITY_RANK[current.rarity];
    if (isUpgrade) {
      const slot: BotWeaponSlot = { kind, rarity, ammoInMag: spec.magSize };
      if (isClose) bot.closeGun = slot;
      else bot.primaryGun = slot;
      bot.hasLooted = true;
      bot.weapon = kind;
      bot.rarity = rarity;
      return true;
    }
    // Even if not a rarity upgrade, picking up duplicate gun still gives reserve ammo if needed
    return true;
  }

  if (kind === 'mini_shield') {
    bot.minis = Math.min(6, bot.minis + count);
    return true;
  }
  if (kind === 'big_pot') {
    bot.bigPots = Math.min(3, bot.bigPots + count);
    return true;
  }
  if (kind === 'medkit') {
    bot.medkits = Math.min(3, bot.medkits + count);
    return true;
  }
  if (kind === 'chug_splash') {
    // Bots splash chug immediately if missing health or shield, otherwise treat like a mini
    if (bot.hp < 100 || bot.shield < 100) {
      const res = applyConsumable('chug_splash', bot.hp, bot.shield);
      bot.hp = res.newHp;
      bot.shield = res.newShield;
    } else {
      bot.minis = Math.min(6, bot.minis + Math.min(2, count));
    }
    return true;
  }
  return false;
}

/**
 * Selects the best genuinely-owned firearm for the given engagement distance, or null if unarmed / out of ammo.
 */
export function getBotActiveGunSlot(
  bot: BotEntity,
  dist: number,
): { slot: BotWeaponSlot; key: 'primary' | 'close' } | null {
  const hasUsableAmmo = (s: BotWeaponSlot | null): s is BotWeaponSlot => {
    if (!s) return false;
    const spec = WEAPON_SPECS[s.kind];
    if (s.ammoInMag > 0) return true;
    return spec.ammoType !== 'none' && bot.ammoReserve[spec.ammoType] > 0;
  };

  const pOk = hasUsableAmmo(bot.primaryGun);
  const cOk = hasUsableAmmo(bot.closeGun);

  if (dist < 18) {
    if (cOk) return { slot: bot.closeGun!, key: 'close' };
    if (pOk) return { slot: bot.primaryGun!, key: 'primary' };
  } else {
    if (pOk) return { slot: bot.primaryGun!, key: 'primary' };
    if (cOk) return { slot: bot.closeGun!, key: 'close' };
  }
  return null;
}

/** Starts a genuine timed reload cycle on a bot's empty firearm */
export function startBotReload(bot: BotEntity, slotKey: 'primary' | 'close'): boolean {
  const slot = slotKey === 'primary' ? bot.primaryGun : bot.closeGun;
  if (!slot) return false;
  const spec = WEAPON_SPECS[slot.kind];
  if (spec.ammoType === 'none' || bot.ammoReserve[spec.ammoType] <= 0) return false;
  if (slot.ammoInMag >= spec.magSize) return false;

  bot.isReloading = true;
  bot.reloadingSlot = slotKey;
  bot.reloadTimer = spec.reloadTime * RARITY_CONFIG[slot.rarity].reloadMult;
  return true;
}

function completeBotReload(bot: BotEntity): void {
  const slot = bot.reloadingSlot === 'primary' ? bot.primaryGun : bot.closeGun;
  if (slot) {
    const spec = WEAPON_SPECS[slot.kind];
    if (spec.ammoType !== 'none') {
      const needed = spec.magSize - slot.ammoInMag;
      const take = Math.min(needed, bot.ammoReserve[spec.ammoType]);
      slot.ammoInMag += take;
      bot.ammoReserve[spec.ammoType] -= take;
    }
  }
  bot.isReloading = false;
  bot.reloadTimer = 0;
  bot.reloadingSlot = null;
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/**
 * Spawns Fair Player-Parity Bots distributed across all 8 named POIs + 4 roadside outposts.
 * Every bot drops with ZERO GEAR (Pickaxe only, 0 guns, 0 ammo, 0 mats, 0 shield, 0 heals)
 * and must physically collect real world weapons, chests, and harvested materials!
 */
export function createBots(
  count: number,
  scene: THREE.Scene,
  contactShadowTex: THREE.Texture,
  castShadow: boolean,
  canBuild = true,
): BotEntity[] {
  const bots: BotEntity[] = [];
  const archetypes: BotEntity['archetype'][] = ['box_fighter', 'ramp_rusher', 'sniper_flanker'];
  const dropZones = [
    ...POIS.map((p) => ({ x: p.x, z: p.z, r: Math.min(28, p.radius * 0.52) })),
    ...ROAD_OUTPOSTS.map((o) => ({ x: o.x, z: o.z, r: 12 })),
  ];

  for (let i = 0; i < count; i++) {
    const palette = BOT_PALETTES[i % BOT_PALETTES.length];
    const mesh = createArticulatedCharacter(palette, contactShadowTex, castShadow);
    mesh.root.visible = false;
    mesh.setWeapon('pickaxe');
    scene.add(mesh.root);

    // Weight drops primarily across the 8 named POIs with some bots landing at roadside outposts
    const zone = i < count - 4 ? dropZones[i % POIS.length] : dropZones[POIS.length + (i % ROAD_OUTPOSTS.length)];
    const angle = i * 1.618 * Math.PI * 2;
    const spread = 5 + (i % 4) * (zone.r * 0.25);
    const archetype = archetypes[i % 3];

    const bot: BotEntity = {
      id: `bot_${i + 1}`,
      name: BOT_NAMES[i % BOT_NAMES.length],
      alive: true,
      koTimer: 0,
      koVx: 0,
      koVz: 0,
      state: 'on_bus',
      stateTimer: 0,
      x: 0,
      y: 190,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      hp: 100,
      // Strict player parity: 0 shield, 0 mats, 0 heals, 0 guns, 0 ammo — Pickaxe ONLY!
      shield: 0,
      overshield: canBuild ? 0 : MAX_OVERSHIELD,
      canBuild,
      stormDamage: 0,
      mats: 0,
      minis: 0,
      bigPots: 0,
      medkits: 0,
      launchPads: 0,
      primaryGun: null,
      closeGun: null,
      ammoReserve: { medium: 0, shells: 0, light: 0, heavy: 0 },
      weapon: 'pickaxe',
      rarity: 'common',
      hasLooted: false,
      isReloading: false,
      reloadTimer: 0,
      reloadingSlot: null,
      fireCooldown: 0.5,
      reactionTimer: 0.85,
      burstShotsLeft: 2,
      burstPauseTimer: 0,
      shotsAtCurrentTarget: 0,
      buildCooldown: 0,
      healTimer: 0,
      activeHealKind: null,
      swingPhase: 0,
      harvestTargetId: null,
      lootTargetId: null,
      lootTargetType: null,
      targetPoiX: zone.x + Math.cos(angle) * spread,
      targetPoiZ: zone.z + Math.sin(angle) * spread,
      busJumpT: 0.08 + (i / count) * 0.8,
      threatId: null,
      threatX: 0,
      threatY: 0,
      threatZ: 0,
      hitFlash: 0,
      distWalked: 0,
      mesh,
      lastShotAtMeTime: -99,
      archetype,
    };
    bots.push(bot);
  }
  return bots;
}

export function triggerBotKnockout(bot: BotEntity, fromX: number, fromZ: number): void {
  bot.alive = false;
  bot.koTimer = 1.15;
  const dx = bot.x - fromX;
  const dz = bot.z - fromZ;
  const d = Math.hypot(dx, dz) || 1;
  bot.koVx = (dx / d) * 4.5;
  bot.koVz = (dz / d) * 4.5;
}

export function notifyBotDamaged(
  bot: BotEntity,
  attackerId: string,
  ax: number,
  ay: number,
  az: number,
  time: number,
  shieldCracked: boolean,
  cb: Pick<BotCallbacks, 'placeBotBuild'>,
  difficulty: BotDifficulty = 'casual',
): void {
  if (!bot.alive) return;
  const diff = BOT_DIFFICULTY_PROFILES[difficulty];
  if (bot.threatId !== attackerId) {
    bot.reactionTimer = randRange(diff.reactionMin, diff.reactionMax);
    bot.shotsAtCurrentTarget = 0;
    bot.burstShotsLeft = Math.floor(randRange(diff.burstMin, diff.burstMax + 0.99));
    bot.burstPauseTimer = 0;
  }
  bot.threatId = attackerId;
  bot.threatX = ax;
  bot.threatY = ay;
  bot.threatZ = az;
  bot.hitFlash = 1.0;
  bot.lastShotAtMeTime = time;

  if (bot.state === 'on_bus' || bot.state === 'skydiving' || bot.state === 'gliding') return;

  // Bots can ONLY build cover if they genuinely harvested >= 40 materials!
  if (bot.canBuild && bot.mats >= 40 && bot.buildCooldown <= 0) {
    buildDefensiveBox(bot, ax, az, cb);
    bot.buildCooldown = 3.4;
  }

  // Bots can ONLY heal if they genuinely looted a shield potion or medkit!
  const canMini = bot.minis > 0 && bot.shield < 50;
  const canBig = bot.bigPots > 0 && bot.shield < 100;
  const canMed = bot.medkits > 0 && bot.hp < 70;
  if ((shieldCracked || bot.hp < 55) && (canMini || canBig || canMed)) {
    const kind = canMini ? 'mini_shield' : canBig ? 'big_pot' : 'medkit';
    bot.state = 'box_heal';
    bot.activeHealKind = kind;
    bot.healTimer = WEAPON_SPECS[kind].useTime;
    bot.stateTimer = bot.healTimer + 0.4;
    return;
  }

  // If unarmed when shot, keep scavenging for a real weapon!
  const activeGun = getBotActiveGunSlot(bot, Math.hypot(ax - bot.x, az - bot.z));
  if (!activeGun) {
    bot.state = 'scavenging';
    return;
  }

  bot.state = bot.canBuild && bot.archetype === 'ramp_rusher' && bot.mats >= 30 ? 'ramp_rush' : 'box_defend';
  bot.stateTimer = 3.0;
}

function buildDefensiveBox(
  bot: BotEntity,
  threatX: number,
  threatZ: number,
  cb: Pick<BotCallbacks, 'placeBotBuild'>,
): void {
  const gx = Math.floor(bot.x / GRID_X);
  const gy = Math.floor((bot.y + 0.3) / GRID_Y);
  const gz = Math.floor(bot.z / GRID_Z);
  const mat: MaterialType = bot.mats > 220 ? 'brick' : 'wood';

  // Place walls facing threat + sides (capped by real harvested mats)
  const dx = threatX - bot.x;
  const dz = threatZ - bot.z;
  let frontOri: CardinalDir = 0;
  if (Math.abs(dz) >= Math.abs(dx)) {
    frontOri = dz < 0 ? 0 : 2;
  } else {
    frontOri = dx > 0 ? 1 : 3;
  }
  const wallsToBuild: CardinalDir[] = [frontOri, ((frontOri + 1) % 4) as CardinalDir, ((frontOri + 3) % 4) as CardinalDir];
  for (const ori of wallsToBuild) {
    if (bot.mats < 10) break;
    cb.placeBotBuild(bot.id, gx, gy, gz, 'wall', ori, mat);
    bot.mats -= 10;
  }
  if (bot.mats >= 10) {
    cb.placeBotBuild(bot.id, gx, gy, gz, 'ramp', frontOri, mat);
    bot.mats -= 10;
  }
}

export function updateBots(
  bots: BotEntity[],
  dt: number,
  time: number,
  busProgress: number,
  busPos: { x: number; y: number; z: number },
  matchStarted: boolean,
  player: {
    alive: boolean;
    x: number;
    y: number;
    z: number;
    speed?: number;
    isSliding?: boolean;
    isAirborne?: boolean;
    onGroundPhase: boolean;
  },
  storm: StormState,
  difficulty: BotDifficulty,
  cb: BotCallbacks,
): void {
  const maxIslandR = ISLAND_HALF - 32;
  const diff = BOT_DIFFICULTY_PROFILES[difficulty];
  let activePlayerAttackers = 0;

  for (let i = 0; i < bots.length; i++) {
    const bot = bots[i];

    // Ragdoll-style knockback tumble collapse on elimination
    if (!bot.alive) {
      if (bot.koTimer > 0) {
        bot.koTimer = Math.max(0, bot.koTimer - dt);
        const koProgress = 1 - bot.koTimer / 1.15;
        bot.x += bot.koVx * dt * (1 - koProgress);
        bot.z += bot.koVz * dt * (1 - koProgress);
        const gh = getWalkableTerrainHeight(bot.x, bot.z);
        bot.y = Math.max(gh, bot.y - dt * 2.2);
        bot.mesh.root.position.set(bot.x, bot.y, bot.z);
        bot.mesh.updateAnimation({
          dt,
          time,
          speed: 0,
          isAirborne: false,
          isSprinting: false,
          isSliding: false,
          isCrouching: false,
          isSkydiving: false,
          isGliding: false,
          isAds: false,
          aimPitch: 0,
          swingPhase: 0,
          koProgress,
          emote: null,
          distWalked: bot.distWalked,
        });
        if (bot.koTimer <= 0) {
          bot.mesh.root.visible = false;
        }
      }
      continue;
    }

    if (bot.hitFlash > 0) {
      bot.hitFlash = Math.max(0, bot.hitFlash - dt * 6);
      bot.mesh.setHitFlash(bot.hitFlash);
    }

    bot.fireCooldown = Math.max(0, bot.fireCooldown - dt);
    bot.buildCooldown = Math.max(0, bot.buildCooldown - dt);
    bot.stateTimer = Math.max(0, bot.stateTimer - dt);
    bot.burstPauseTimer = Math.max(0, bot.burstPauseTimer - dt);
    bot.swingPhase = Math.max(0, bot.swingPhase - dt * 2.4);

    // Advance genuine weapon reload cycle
    if (bot.isReloading) {
      bot.reloadTimer -= dt;
      if (bot.reloadTimer <= 0) {
        completeBotReload(bot);
      }
    }

    // 1. Waiting on Battle Bus
    if (bot.state === 'on_bus') {
      if (matchStarted && busProgress >= bot.busJumpT) {
        bot.state = 'skydiving';
        bot.x = busPos.x + (Math.random() - 0.5) * 8;
        bot.y = busPos.y - 3;
        bot.z = busPos.z + (Math.random() - 0.5) * 8;
        bot.vy = -18;
        bot.mesh.root.visible = true;
      }
      continue;
    }

    const groundH = getWalkableTerrainHeight(bot.x, bot.z);

    // 2. Skydiving & Gliding toward POI / Outpost
    if (bot.state === 'skydiving' || bot.state === 'gliding') {
      const dx = bot.targetPoiX - bot.x;
      const dz = bot.targetPoiZ - bot.z;
      const dist = Math.hypot(dx, dz) || 1;
      const horizSpeed = bot.state === 'skydiving' ? 28 : 20;
      bot.vx = (dx / dist) * Math.min(horizSpeed, dist * 1.4);
      bot.vz = (dz / dist) * Math.min(horizSpeed, dist * 1.4);
      bot.vy = bot.state === 'skydiving' ? -34 : -9.5;
      bot.yaw = Math.atan2(bot.vx, bot.vz);

      bot.x += bot.vx * dt;
      bot.y += bot.vy * dt;
      bot.z += bot.vz * dt;

      const alt = bot.y - groundH;
      if (bot.state === 'skydiving' && alt < 48) {
        bot.state = 'gliding';
        bot.mesh.setGliderVisible(true);
      }
      if (bot.y <= groundH + 0.1) {
        bot.y = groundH;
        bot.vy = 0;
        bot.mesh.setGliderVisible(false);
        // Landed with Pickaxe ONLY -> immediately search for real floor weapons & chests!
        bot.state = 'scavenging';
        bot.stateTimer = 8.0;
        bot.weapon = 'pickaxe';
        bot.mesh.setWeapon('pickaxe');
      }
      syncBotTransform(bot, dt, time);
      continue;
    }

    // 3. Storm damage check
    const distToStormCenter = Math.hypot(bot.x - storm.centerX, bot.z - storm.centerZ);
    const inStorm = distToStormCenter > storm.currentRadius;
    if (!bot.canBuild) bot.overshield = advanceOvershield(bot.overshield, time - bot.lastShotAtMeTime, dt);
    if (inStorm) {
      bot.stormDamage += storm.damagePerSecond * dt;
      const damage = Math.floor(bot.stormDamage);
      bot.stormDamage -= damage;
      const res = applyDamage(bot.hp, bot.shield, damage, true);
      bot.hp = res.newHp;
      if (res.eliminated) {
        triggerBotKnockout(bot, storm.centerX, storm.centerZ);
        cb.onBotEliminated(bot, 'The Storm', 'Storm', false);
        continue;
      }
    }

    // 4. Consuming genuine looted shields / medkits
    if (bot.state === 'box_heal' && bot.activeHealKind) {
      bot.vx *= 0.8;
      bot.vz *= 0.8;
      bot.mesh.setWeapon(bot.activeHealKind);
      bot.healTimer -= dt;
      if (bot.healTimer <= 0) {
        const hk = bot.activeHealKind;
        const healed = applyConsumable(hk, bot.hp, bot.shield);
        if (healed.canUse) {
          bot.hp = healed.newHp;
          bot.shield = healed.newShield;
          if (hk === 'mini_shield') bot.minis = Math.max(0, bot.minis - 1);
          else if (hk === 'big_pot') bot.bigPots = Math.max(0, bot.bigPots - 1);
          else if (hk === 'medkit') bot.medkits = Math.max(0, bot.medkits - 1);
        }
        bot.activeHealKind = null;
        bot.state = bot.hasLooted ? 'roaming' : 'scavenging';
        bot.stateTimer = 3.0;
      }
      applyBotGravity(bot, groundH, dt);
      syncBotTransform(bot, dt, time);
      continue;
    }

    // Opportunistic safe healing when holding real shields/medkits out of immediate combat
    const recentlyShot = time - bot.lastShotAtMeTime < 4.5;
    if (!recentlyShot && !inStorm) {
      if (bot.minis > 0 && bot.shield < 50) {
        bot.state = 'box_heal';
        bot.activeHealKind = 'mini_shield';
        bot.healTimer = WEAPON_SPECS.mini_shield.useTime;
        syncBotTransform(bot, dt, time);
        continue;
      } else if (bot.bigPots > 0 && bot.shield < 100) {
        bot.state = 'box_heal';
        bot.activeHealKind = 'big_pot';
        bot.healTimer = WEAPON_SPECS.big_pot.useTime;
        syncBotTransform(bot, dt, time);
        continue;
      } else if (bot.medkits > 0 && bot.hp < 75) {
        bot.state = 'box_heal';
        bot.activeHealKind = 'medkit';
        bot.healTimer = WEAPON_SPECS.medkit.useTime;
        syncBotTransform(bot, dt, time);
        continue;
      }
    }

    // Check current real firearm readiness (unarmed if neither gun has usable ammo!)
    const anyUsableGun = getBotActiveGunSlot(bot, 22);
    const isArmed = anyUsableGun !== null;
    bot.hasLooted = isArmed;

    // Storm rotation priority when far outside next zone
    const distToNext = Math.hypot(bot.x - storm.nextCenterX, bot.z - storm.nextCenterZ);
    if (distToNext > storm.nextRadius * 0.94 && (isArmed || inStorm)) {
      bot.state = 'storm_rotate';
      if (bot.canBuild && distToNext > storm.nextRadius + 65 && bot.launchPads > 0 && bot.buildCooldown <= 0) {
        bot.launchPads--;
        bot.buildCooldown = 7;
        cb.onBotPlaceLaunchPad(bot);
        bot.state = 'gliding';
        bot.y += 42;
        bot.targetPoiX = storm.nextCenterX + (Math.random() - 0.5) * 45;
        bot.targetPoiZ = storm.nextCenterZ + (Math.random() - 0.5) * 45;
        bot.mesh.setGliderVisible(true);
        syncBotTransform(bot, dt, time);
        continue;
      }
    }

    // 5. TRUE PLAYER-PARITY WORLD SCAVENGING (Physically seek & collect real floor loot & unopened chests!)
    const needWeapon = !isArmed || (!bot.primaryGun && !bot.closeGun);
    const needSecondGun = !bot.primaryGun || !bot.closeGun;
    const needHeal = bot.shield < 75 && bot.minis === 0 && bot.bigPots === 0;
    const searchRadius = needWeapon ? 95 : needSecondGun || needHeal ? 28 : 0;

    if (searchRadius > 0 && bot.state !== 'storm_rotate' && (!recentlyShot || needWeapon)) {
      const lootTarget = cb.findNearestWorldLoot(bot.x, bot.z, searchRadius, needWeapon || needSecondGun, needHeal);
      if (lootTarget) {
        bot.state = 'scavenging';
        bot.lootTargetId = lootTarget.id;
        bot.lootTargetType = lootTarget.targetType;
        const dx = lootTarget.x - bot.x;
        const dz = lootTarget.z - bot.z;
        const dist = Math.hypot(dx, dz) || 1;
        bot.yaw = Math.atan2(dx, dz);

        if (dist <= 2.9) {
          bot.vx *= 0.6;
          bot.vz *= 0.6;
          if (lootTarget.targetType === 'container') {
            cb.botOpenContainer(bot, lootTarget.id);
          } else {
            cb.botPickupFloorLoot(bot, lootTarget.id);
          }
          bot.lootTargetId = null;
          bot.lootTargetType = null;
        } else {
          const speed = needWeapon ? 7.6 : 6.2;
          bot.vx = (dx / dist) * speed;
          bot.vz = (dz / dist) * speed;
        }

        bot.mesh.setWeapon(isArmed ? bot.weapon : 'pickaxe');
        moveAndSyncBot(bot, maxIslandR, dt, time, cb);
        continue;
      }
    }

    // 6. TRUE PLAYER-PARITY PICKAXE HARVESTING (Gather real wood/brick/metal from world props!)
    if (bot.canBuild && isArmed && bot.mats < 70 && !recentlyShot && bot.state !== 'storm_rotate') {
      const propTarget = cb.findNearestHarvestableProp(bot.x, bot.z, 24);
      if (propTarget) {
        bot.state = 'harvesting';
        bot.harvestTargetId = propTarget.id;
        const dx = propTarget.x - bot.x;
        const dz = propTarget.z - bot.z;
        const dist = Math.hypot(dx, dz) || 1;
        bot.yaw = Math.atan2(dx, dz);
        bot.mesh.setWeapon('pickaxe');

        if (dist <= 3.1) {
          bot.vx *= 0.5;
          bot.vz *= 0.5;
          if (bot.fireCooldown <= 0) {
            bot.fireCooldown = 1 / WEAPON_SPECS.pickaxe.fireRate;
            bot.swingPhase = 1.0;
            const gained = cb.botHarvestProp(bot, propTarget.id, 55);
            bot.mats = Math.min(500, bot.mats + gained);
          }
        } else {
          bot.vx = (dx / dist) * 6.0;
          bot.vz = (dz / dist) * 6.0;
        }
        moveAndSyncBot(bot, maxIslandR, dt, time, cb);
        continue;
      }
    }

    // 7. Find nearest visible combat target (Player or another Bot)
    let targetKind: 'player' | 'bot' | null = null;
    let targetId: string | null = null;
    let targetBot: BotEntity | null = null;
    let tx = storm.nextCenterX;
    let ty = groundH;
    let tz = storm.nextCenterZ;
    let nearestDist = isArmed ? diff.engageRange : 3.4; // Unarmed bots only melee if right next to someone!

    // Check other bots FIRST so bots naturally skirmish each other across the 900m island
    for (let j = 0; j < bots.length; j++) {
      if (i === j) continue;
      const other = bots[j];
      if (!other.alive || other.state === 'on_bus' || other.state === 'skydiving' || other.state === 'gliding') {
        continue;
      }
      const bd = Math.hypot(other.x - bot.x, other.z - bot.z);
      if (bd < nearestDist) {
        if (cb.hasLineOfSight(bot.x, bot.y + 1.45, bot.z, other.x, other.y + 1.25, other.z)) {
          nearestDist = bd;
          targetKind = 'bot';
          targetId = other.id;
          targetBot = other;
          tx = other.x;
          ty = other.y;
          tz = other.z;
        }
      }
    }

    // Check player ONLY if under the simultaneous attacker cap (or if player just shot this bot)
    if (player.alive && player.onGroundPhase) {
      const pd = Math.hypot(player.x - bot.x, player.z - bot.z);
      const canEngagePlayer =
        activePlayerAttackers < diff.maxAttackersOnPlayer ||
        (bot.threatId === 'player' && time - bot.lastShotAtMeTime < 4.0);

      if (pd < nearestDist && canEngagePlayer) {
        if (cb.hasLineOfSight(bot.x, bot.y + 1.45, bot.z, player.x, player.y + 1.25, player.z)) {
          nearestDist = pd;
          targetKind = 'player';
          targetId = 'player';
          targetBot = null;
          tx = player.x;
          ty = player.y;
          tz = player.z;
        }
      }
    }

    // 8. Execute Fair, Human-Paced Combat AI (strictly using genuinely collected weapons + LOS + reloads + bursts!)
    if (targetKind !== null && bot.state !== 'storm_rotate') {
      if (targetKind === 'player') {
        activePlayerAttackers++;
      }

      if (bot.threatId !== targetId) {
        bot.threatId = targetId;
        bot.reactionTimer = randRange(diff.reactionMin, diff.reactionMax);
        bot.shotsAtCurrentTarget = 0;
        bot.burstShotsLeft = Math.floor(randRange(diff.burstMin, diff.burstMax + 0.99));
        bot.burstPauseTimer = 0;
      }

      const dx = tx - bot.x;
      const dz = tz - bot.z;
      const dist = Math.hypot(dx, dz) || 1;
      bot.yaw = Math.atan2(dx, dz);

      const chosen = getBotActiveGunSlot(bot, dist);

      // Unarmed melee fallback (only if within 3.4m)
      if (!chosen) {
        bot.weapon = 'pickaxe';
        bot.mesh.setWeapon('pickaxe');
        bot.vx = (dx / dist) * 5.8;
        bot.vz = (dz / dist) * 5.8;
        if (dist <= 3.0 && bot.fireCooldown <= 0 && bot.reactionTimer <= 0) {
          bot.fireCooldown = 1 / WEAPON_SPECS.pickaxe.fireRate;
          bot.swingPhase = 1.0;
          const meleeDmg = targetKind === 'player' ? Math.max(8, Math.round(20 * diff.playerDamageMult)) : 20;
          if (targetKind === 'player') {
            cb.onBotShootPlayer(bot, meleeDmg, false, 'pickaxe');
          } else if (targetBot) {
            const res = applyDamage(targetBot.hp, targetBot.shield, meleeDmg, false, targetBot.overshield);
            targetBot.hp = res.newHp;
            targetBot.shield = res.newShield;
            targetBot.overshield = res.newOvershield;
            if (res.eliminated) {
              triggerBotKnockout(targetBot, bot.x, bot.z);
              cb.onBotEliminated(targetBot, bot.name, 'Pickaxe', false);
            }
          }
        }
        bot.reactionTimer = Math.max(0, bot.reactionTimer - dt);
        moveAndSyncBot(bot, maxIslandR, dt, time, cb);
        continue;
      }

      const { slot, key: slotKey } = chosen;
      bot.weapon = slot.kind;
      bot.rarity = slot.rarity;
      bot.mesh.setWeapon(slot.kind);

      // Trigger genuine reload if current magazine is empty
      if (slot.ammoInMag <= 0 && !bot.isReloading) {
        startBotReload(bot, slotKey);
      }

      // Movement & positioning (only ramp-rush if bot genuinely harvested mats!)
      if (bot.canBuild && bot.state === 'ramp_rush' && dist > 11 && dist < 38 && bot.mats >= 20) {
        const speed = 6.8;
        bot.vx = (dx / dist) * speed;
        bot.vz = (dz / dist) * speed;
        if (bot.buildCooldown <= 0 && bot.mats >= 20) {
          const gx = Math.floor((bot.x + (dx / dist) * 2.5) / GRID_X);
          const gy = Math.floor((bot.y + 0.3) / GRID_Y);
          const gz = Math.floor((bot.z + (dz / dist) * 2.5) / GRID_Z);
          let ori: CardinalDir = 0;
          if (Math.abs(dz) >= Math.abs(dx)) ori = dz < 0 ? 0 : 2;
          else ori = dx > 0 ? 1 : 3;
          cb.placeBotBuild(bot.id, gx, gy, gz, 'ramp', ori, 'wood');
          bot.mats -= 10;
          bot.buildCooldown = 2.0;
          bot.vy = Math.max(bot.vy, 5.8);
        }
      } else if (bot.state === 'box_defend') {
        const strafe = Math.sin(time * 2.4 + i) * 3.2;
        bot.vx = (-dz / dist) * strafe;
        bot.vz = (dx / dist) * strafe;
        if (bot.stateTimer <= 0) {
          bot.state = 'combat_engage';
        }
      } else {
        const desiredDist = slot.kind === 'shotgun' ? 11 : slot.kind === 'sniper' ? 46 : 26;
        const radial = dist > desiredDist + 5 ? 0.85 : dist < desiredDist - 5 ? -0.55 : 0;
        const strafeSign = Math.sin(time * 1.6 + i * 1.7) > 0 ? 1 : -1;
        const speed = bot.isReloading ? 4.4 : 5.4;
        bot.vx = ((dx / dist) * radial + (-dz / dist) * strafeSign * 0.65) * speed;
        bot.vz = ((dz / dist) * radial + (dx / dist) * strafeSign * 0.65) * speed;
      }

      // Firing logic: requires sighting reaction complete, not reloading, not in burst pause, and clear LOS!
      if (bot.reactionTimer > 0) {
        bot.reactionTimer = Math.max(0, bot.reactionTimer - dt);
      } else if (!bot.isReloading && bot.burstPauseTimer <= 0 && bot.fireCooldown <= 0 && slot.ammoInMag > 0) {
        const spec = WEAPON_SPECS[slot.kind];
        slot.ammoInMag--;
        bot.fireCooldown = Math.max(0.28, (1 / spec.fireRate) * diff.fireIntervalMult);
        bot.shotsAtCurrentTarget++;
        bot.burstShotsLeft--;

        if (bot.burstShotsLeft <= 0) {
          bot.burstPauseTimer = randRange(diff.burstPauseMin, diff.burstPauseMax);
          bot.burstShotsLeft = Math.floor(randRange(diff.burstMin, diff.burstMax + 0.99));
        }

        // First shot against player is always an intentional grazing warning shot
        const isFirstWarning = targetKind === 'player' && bot.shotsAtCurrentTarget === 1;
        const scatter = isFirstWarning ? (Math.random() < 0.5 ? 1.8 : -1.8) : (Math.random() - 0.5) * 1.4;
        cb.onBotFireVisual(bot, tx + scatter, ty + 1.25, tz, slot.kind);

        // Realistic bloom & tracking penalty against moving/jumping/sliding players
        let evasionPenalty = 0;
        if (targetKind === 'player') {
          if (player.isSliding) evasionPenalty += 0.14;
          if (player.isAirborne) evasionPenalty += 0.11;
          if ((player.speed ?? 0) > 4.2) evasionPenalty += 0.08;
        }

        const hitChance = Math.max(
          0.04,
          diff.peakAccuracy - dist * diff.distanceDecay - evasionPenalty,
        );

        if (!isFirstWarning && Math.random() < hitChance) {
          const isHead = Math.random() < diff.headshotChance;
          const rawDmg = computeWeaponDamage(slot.kind, slot.rarity, isHead, dist, 0.45);
          const dmg =
            targetKind === 'player'
              ? Math.max(3, Math.round(rawDmg * diff.playerDamageMult))
              : Math.max(6, Math.round(rawDmg * 0.85));

          if (targetKind === 'player') {
            cb.onBotShootPlayer(bot, dmg, isHead, slot.kind);
          } else if (targetBot) {
            const res = applyDamage(targetBot.hp, targetBot.shield, dmg, false, targetBot.overshield);
            targetBot.hp = res.newHp;
            targetBot.shield = res.newShield;
            targetBot.overshield = res.newOvershield;
            notifyBotDamaged(targetBot, bot.id, bot.x, bot.y, bot.z, time, res.shieldCracked, cb, difficulty);
            if (res.eliminated) {
              triggerBotKnockout(targetBot, bot.x, bot.z);
              cb.onBotEliminated(targetBot, bot.name, spec.shortName, false);
            }
          }
        } else if (slot.kind === 'smg' || slot.kind === 'ar') {
          cb.onBotShootStructure(bot, tx, ty + 1.0, tz, Math.round(spec.structureDamage * 0.65));
        }

        if (slot.ammoInMag <= 0) {
          startBotReload(bot, slotKey);
        }
      }
    } else {
      // 9. Roaming / Storm Rotation across the 900m island (ZERO passive shield or mat generation!)
      bot.threatId = null;
      const goalX = bot.state === 'storm_rotate' ? storm.nextCenterX : bot.targetPoiX;
      const goalZ = bot.state === 'storm_rotate' ? storm.nextCenterZ : bot.targetPoiZ;
      const dx = goalX - bot.x;
      const dz = goalZ - bot.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 8 || bot.stateTimer <= 0) {
        if (!isArmed) {
          // Unarmed bot navigates toward a nearby POI or outpost to find real weapons!
          const nextPoi = POIS[(i + Math.floor(time * 0.1)) % POIS.length];
          const a = Math.random() * Math.PI * 2;
          bot.targetPoiX = nextPoi.x + Math.cos(a) * 18;
          bot.targetPoiZ = nextPoi.z + Math.sin(a) * 18;
          bot.state = 'scavenging';
          bot.stateTimer = 7 + Math.random() * 5;
        } else {
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * Math.max(24, storm.nextRadius * 0.72);
          bot.targetPoiX = storm.nextCenterX + Math.cos(a) * r;
          bot.targetPoiZ = storm.nextCenterZ + Math.sin(a) * r;
          bot.state = 'roaming';
          bot.stateTimer = 6 + Math.random() * 6;
        }
      } else {
        const speed = bot.state === 'storm_rotate' ? 7.8 : 5.4;
        bot.vx = (dx / dist) * speed;
        bot.vz = (dz / dist) * speed;
        bot.yaw = Math.atan2(dx, dz);
      }
      bot.mesh.setWeapon(isArmed ? bot.weapon : 'pickaxe');
    }

    moveAndSyncBot(bot, maxIslandR, dt, time, cb);
  }
}

function moveAndSyncBot(bot: BotEntity, maxIslandR: number, dt: number, time: number, cb: BotCallbacks): void {
  const x = bot.x;
  const z = bot.z;
  let resolved = cb.resolveGroundMove(bot, x + bot.vx * dt, z + bot.vz * dt);
  if (Math.hypot(resolved.x - x, resolved.z - z) < Math.hypot(bot.vx, bot.vz) * dt * 0.25) {
    const side = Math.floor(time / 2 + bot.busJumpT * 6) % 2 ? 1 : -1;
    resolved = cb.resolveGroundMove(bot, x + bot.vz * dt * side, z - bot.vx * dt * side);
  }
  bot.x = resolved.x;
  bot.z = resolved.z;
  const rFromOrigin = Math.hypot(bot.x, bot.z);
  if (rFromOrigin > maxIslandR) {
    bot.x *= maxIslandR / rFromOrigin;
    bot.z *= maxIslandR / rFromOrigin;
  }

  const newGroundH = cb.floorHeight(bot.x, bot.y, bot.z);
  applyBotGravity(bot, newGroundH, dt);
  syncBotTransform(bot, dt, time, Math.hypot(bot.x - x, bot.z - z) / dt);
}

function applyBotGravity(bot: BotEntity, groundH: number, dt: number): void {
  bot.vy -= 22 * dt;
  bot.y += bot.vy * dt;
  if (bot.y <= groundH) {
    bot.y = groundH;
    bot.vy = 0;
  }
}

function syncBotTransform(bot: BotEntity, dt: number, time: number, horizSpeed = Math.hypot(bot.vx, bot.vz)): void {
  bot.distWalked += horizSpeed * dt;
  bot.mesh.root.position.set(bot.x, bot.y, bot.z);
  bot.mesh.root.rotation.set(0, bot.yaw, 0);
  const healDur = bot.activeHealKind ? WEAPON_SPECS[bot.activeHealKind].useTime : 1.8;
  bot.mesh.updateAnimation({
    dt,
    time,
    speed: horizSpeed,
    isAirborne: bot.vy > 0.5 || bot.vy < -2.0,
    isSprinting: horizSpeed > 6.5 && (bot.state === 'storm_rotate' || bot.state === 'ramp_rush' || bot.state === 'scavenging'),
    isSliding: false,
    isCrouching: bot.state === 'box_heal',
    isSkydiving: bot.state === 'skydiving',
    isGliding: bot.state === 'gliding',
    isAds: bot.state === 'combat_engage' || bot.state === 'box_defend',
    aimPitch: 0,
    swingPhase: bot.swingPhase,
    healProgress: bot.state === 'box_heal' ? Math.max(0.05, 1 - bot.healTimer / healDur) : 0,
    healKind: bot.state === 'box_heal' ? bot.activeHealKind : null,
    emote: null,
    distWalked: bot.distWalked,
  });
}
