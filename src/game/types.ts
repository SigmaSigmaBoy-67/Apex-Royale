export const ISLAND_SIZE = 900;
export const ISLAND_HALF = ISLAND_SIZE / 2; // 450m radius
export const WATER_LEVEL = 0.0;

// Exact Fortnite global building grid dimensions
export const GRID_X = 4.0;
export const GRID_Y = 3.2;
export const GRID_Z = 4.0;

// Separate Pre-Game Spawn Island coordinates (far SE corner, detached from main 900m island)
export const SPAWN_ISLAND_CENTER = { x: 540, z: 540 };
export const SPAWN_ISLAND_RADIUS = 38;

export type AppScreenState = 'title' | 'playing' | 'paused' | 'gameover';
export type MatchMode = 'build' | 'zero_build';

export type MatchPhase = 'spawn_island' | 'battle_bus' | 'skydiving' | 'gliding' | 'ground';

export type MaterialType = 'wood' | 'brick' | 'metal';
export type BuildPieceType = 'wall' | 'floor' | 'ramp' | 'cone' | 'trap';
export type TrapSubType = 'launch_pad' | 'campfire';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export type WeaponKind =
  | 'pickaxe'
  | 'ar'
  | 'shotgun'
  | 'smg'
  | 'sniper'
  | 'mini_shield'
  | 'big_pot'
  | 'chug_splash'
  | 'medkit'
  | 'shockwave';

export type EmoteId = 'floss' | 'electro_shuffle' | 'victory_spin';

export interface RarityStyle {
  label: string;
  hex: string;
  colorNum: number;
  damageMult: number;
  reloadMult: number;
}

export const RARITY_CONFIG: Record<Rarity, RarityStyle> = {
  common: { label: 'Common', hex: '#9ca3af', colorNum: 0x9ca3af, damageMult: 1.0, reloadMult: 1.0 },
  uncommon: { label: 'Uncommon', hex: '#22c55e', colorNum: 0x22c55e, damageMult: 1.08, reloadMult: 0.94 },
  rare: { label: 'Rare', hex: '#38bdf8', colorNum: 0x38bdf8, damageMult: 1.16, reloadMult: 0.88 },
  epic: { label: 'Epic', hex: '#c084fc', colorNum: 0xc084fc, damageMult: 1.25, reloadMult: 0.82 },
  legendary: { label: 'Legendary', hex: '#f59e0b', colorNum: 0xf59e0b, damageMult: 1.36, reloadMult: 0.76 },
};

export interface MaterialStats {
  label: string;
  maxHp: number;
  startHpRatio: number;
  buildDuration: number;
  color: number;
  hex: string;
}

export const MATERIAL_STATS: Record<MaterialType, MaterialStats> = {
  wood: {
    label: 'Wood',
    maxHp: 150,
    startHpRatio: 0.45,
    buildDuration: 1.2,
    color: 0xb6814c,
    hex: '#d99b5e',
  },
  brick: {
    label: 'Brick',
    maxHp: 300,
    startHpRatio: 0.4,
    buildDuration: 1.5,
    color: 0xb05a46,
    hex: '#d4735e',
  },
  metal: {
    label: 'Metal',
    maxHp: 500,
    startHpRatio: 0.38,
    buildDuration: 1.8,
    color: 0x6b7c93,
    hex: '#94a3b8',
  },
};

export interface WeaponSpec {
  kind: WeaponKind;
  name: string;
  shortName: string;
  category: 'harvest' | 'gun' | 'heal' | 'utility';
  baseDamage: number;
  structureDamage: number;
  headshotMult: number;
  fireRate: number; // shots per second
  magSize: number;
  reloadTime: number;
  pellets: number;
  baseSpread: number; // radians
  adsSpread: number;
  moveSpreadPenalty: number;
  maxRange: number;
  isProjectile: boolean;
  projectileSpeed: number;
  projectileGravity: number;
  automatic: boolean;
  useTime: number; // for consumables (seconds)
  maxStack: number;
  ammoType: 'none' | 'medium' | 'shells' | 'light' | 'heavy';
}

export const WEAPON_SPECS: Record<WeaponKind, WeaponSpec> = {
  pickaxe: {
    kind: 'pickaxe',
    name: 'Tactical Pickaxe',
    shortName: 'Pickaxe',
    category: 'harvest',
    baseDamage: 20,
    structureDamage: 50,
    headshotMult: 1.0,
    fireRate: 1.8,
    magSize: 0,
    reloadTime: 0,
    pellets: 1,
    baseSpread: 0,
    adsSpread: 0,
    moveSpreadPenalty: 0,
    maxRange: 3.6,
    isProjectile: false,
    projectileSpeed: 0,
    projectileGravity: 0,
    automatic: true,
    useTime: 0,
    maxStack: 1,
    ammoType: 'none',
  },
  ar: {
    kind: 'ar',
    name: 'Assault Rifle',
    shortName: 'AR',
    category: 'gun',
    baseDamage: 30,
    structureDamage: 32,
    headshotMult: 1.5,
    fireRate: 5.5,
    magSize: 30,
    reloadTime: 2.2,
    pellets: 1,
    baseSpread: 0.026,
    adsSpread: 0.008,
    moveSpreadPenalty: 0.022,
    maxRange: 260,
    isProjectile: false,
    projectileSpeed: 0,
    projectileGravity: 0,
    automatic: true,
    useTime: 0,
    maxStack: 1,
    ammoType: 'medium',
  },
  shotgun: {
    kind: 'shotgun',
    name: 'Pump Shotgun',
    shortName: 'Pump',
    category: 'gun',
    baseDamage: 92, // total across 10 pellets
    structureDamage: 65,
    headshotMult: 1.85,
    fireRate: 0.85,
    magSize: 5,
    reloadTime: 3.6,
    pellets: 10,
    baseSpread: 0.052,
    adsSpread: 0.036,
    moveSpreadPenalty: 0.008,
    maxRange: 48,
    isProjectile: false,
    projectileSpeed: 0,
    projectileGravity: 0,
    automatic: false,
    useTime: 0,
    maxStack: 1,
    ammoType: 'shells',
  },
  smg: {
    kind: 'smg',
    name: 'Tactical SMG',
    shortName: 'SMG',
    category: 'gun',
    baseDamage: 18,
    structureDamage: 24,
    headshotMult: 1.5,
    fireRate: 11.5,
    magSize: 35,
    reloadTime: 1.9,
    pellets: 1,
    baseSpread: 0.044,
    adsSpread: 0.024,
    moveSpreadPenalty: 0.015,
    maxRange: 130,
    isProjectile: false,
    projectileSpeed: 0,
    projectileGravity: 0,
    automatic: true,
    useTime: 0,
    maxStack: 1,
    ammoType: 'light',
  },
  sniper: {
    kind: 'sniper',
    name: 'Heavy Bolt Sniper',
    shortName: 'Sniper',
    category: 'gun',
    baseDamage: 105, // Legendary = 105 * 1.36 = 143 body, * 2.5 = 357 headshot (250+)
    structureDamage: 150,
    headshotMult: 2.5,
    fireRate: 0.45,
    magSize: 1,
    reloadTime: 2.7,
    pellets: 1,
    baseSpread: 0.055,
    adsSpread: 0.0005,
    moveSpreadPenalty: 0.03,
    maxRange: 420,
    isProjectile: true,
    projectileSpeed: 215,
    projectileGravity: 14.5,
    automatic: false,
    useTime: 0,
    maxStack: 1,
    ammoType: 'heavy',
  },
  mini_shield: {
    kind: 'mini_shield',
    name: 'Mini Shield Potion',
    shortName: 'Minis',
    category: 'heal',
    baseDamage: 0,
    structureDamage: 0,
    headshotMult: 1,
    fireRate: 1,
    magSize: 0,
    reloadTime: 0,
    pellets: 0,
    baseSpread: 0,
    adsSpread: 0,
    moveSpreadPenalty: 0,
    maxRange: 0,
    isProjectile: false,
    projectileSpeed: 0,
    projectileGravity: 0,
    automatic: false,
    useTime: 1.8,
    maxStack: 6,
    ammoType: 'none',
  },
  big_pot: {
    kind: 'big_pot',
    name: 'Shield Potion',
    shortName: 'Big Pot',
    category: 'heal',
    baseDamage: 0,
    structureDamage: 0,
    headshotMult: 1,
    fireRate: 1,
    magSize: 0,
    reloadTime: 0,
    pellets: 0,
    baseSpread: 0,
    adsSpread: 0,
    moveSpreadPenalty: 0,
    maxRange: 0,
    isProjectile: false,
    projectileSpeed: 0,
    projectileGravity: 0,
    automatic: false,
    useTime: 3.8,
    maxStack: 3,
    ammoType: 'none',
  },
  chug_splash: {
    kind: 'chug_splash',
    name: 'Chug Splash',
    shortName: 'Splash',
    category: 'heal',
    baseDamage: 0,
    structureDamage: 0,
    headshotMult: 1,
    fireRate: 2.2,
    magSize: 0,
    reloadTime: 0,
    pellets: 0,
    baseSpread: 0,
    adsSpread: 0,
    moveSpreadPenalty: 0,
    maxRange: 18,
    isProjectile: true,
    projectileSpeed: 24,
    projectileGravity: 18,
    automatic: false,
    useTime: 0.35,
    maxStack: 6,
    ammoType: 'none',
  },
  medkit: {
    kind: 'medkit',
    name: 'Medkit',
    shortName: 'Medkit',
    category: 'heal',
    baseDamage: 0,
    structureDamage: 0,
    headshotMult: 1,
    fireRate: 1,
    magSize: 0,
    reloadTime: 0,
    pellets: 0,
    baseSpread: 0,
    adsSpread: 0,
    moveSpreadPenalty: 0,
    maxRange: 0,
    isProjectile: false,
    projectileSpeed: 0,
    projectileGravity: 0,
    automatic: false,
    useTime: 5.0,
    maxStack: 3,
    ammoType: 'none',
  },
  shockwave: {
    kind: 'shockwave',
    name: 'Shockwave Grenade',
    shortName: 'Shock',
    category: 'utility',
    baseDamage: 0,
    structureDamage: 999,
    headshotMult: 1,
    fireRate: 1.5,
    magSize: 0,
    reloadTime: 0,
    pellets: 0,
    baseSpread: 0,
    adsSpread: 0,
    moveSpreadPenalty: 0,
    maxRange: 30,
    isProjectile: true,
    projectileSpeed: 28,
    projectileGravity: 19,
    automatic: false,
    useTime: 0.25,
    maxStack: 6,
    ammoType: 'none',
  },
};

export interface InventoryItem {
  id: string;
  kind: WeaponKind;
  rarity: Rarity;
  ammoInMag: number;
  count: number; // for stackable consumables
}

export interface PoiDefinition {
  id: string;
  name: string;
  x: number; // snapped to GRID_X
  z: number; // snapped to GRID_Z
  radius: number;
  baseY: number; // snapped to GRID_Y
  description: string;
}

export const POIS: PoiDefinition[] = [
  {
    id: 'tilted_towers',
    name: 'Westhaven',
    x: -168,
    z: -136,
    radius: 56,
    baseY: 9.6, // 3 * GRID_Y
    description: 'High-rise clock tower, offices & urban apartments',
  },
  {
    id: 'loot_lake',
    name: 'Glasswater Lake',
    x: -4,
    z: -176,
    radius: 44,
    baseY: 3.2, // 1 * GRID_Y
    description: 'Lake island manor, wooden piers & boathouse docks',
  },
  {
    id: 'mega_mall',
    name: 'Granite Exchange',
    x: 184,
    z: -132,
    radius: 52,
    baseY: 9.6, // 3 * GRID_Y
    description: 'Two-story retail strip, neon sign & car parking lot',
  },
  {
    id: 'salty_town',
    name: 'Juniper Crossing',
    x: -8,
    z: 16,
    radius: 46,
    baseY: 6.4, // 2 * GRID_Y
    description: 'Crossroads brick town & gas station with explosive pumps',
  },
  {
    id: 'dusty_depot',
    name: 'Ironworks',
    x: 188,
    z: 24,
    radius: 48,
    baseY: 6.4, // 2 * GRID_Y
    description: 'Twin industrial steel hangars, cargo yards & crates',
  },
  {
    id: 'pleasant_suburbs',
    name: 'Briarwood',
    x: -188,
    z: 148,
    radius: 54,
    baseY: 9.6, // 3 * GRID_Y
    description: 'Suburban homes, garages, yards & central soccer park',
  },
  {
    id: 'paradise_pines',
    name: 'Cedar Ridge',
    x: -4,
    z: 204,
    radius: 48,
    baseY: 9.6, // 3 * GRID_Y
    description: 'Alpine timber lodge, ranger watchtower & forest cabins',
  },
  {
    id: 'harbor_docks',
    name: 'Breakwater Port',
    x: 196,
    z: 164,
    radius: 52,
    baseY: 3.2, // 1 * GRID_Y
    description: 'Shipping containers, steel warehouses, gantry cranes & piers',
  },
];

export type BotDifficulty = 'casual' | 'standard' | 'aggressive';

export interface GameSettings {
  matchMode: MatchMode;
  lookSensitivity: number; // 0.3 - 2.0
  adsMultiplier: number; // 0.3 - 1.2
  buildMultiplier: number; // 0.6 - 2.0
  editMultiplier: number; // 0.6 - 2.0
  editOnRelease: boolean;
  shadowsEnabled: boolean;
  grassDensity: 'low' | 'medium' | 'high';
  botDifficulty: BotDifficulty;
  masterVolume: number; // 0 - 1
  muted: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  matchMode: 'build',
  lookSensitivity: 1.0,
  adsMultiplier: 0.65,
  buildMultiplier: 1.15,
  editMultiplier: 1.15,
  editOnRelease: true,
  shadowsEnabled: true,
  grassDensity: 'medium',
  botDifficulty: 'casual',
  masterVolume: 0.7,
  muted: false,
};

export interface DamageNumberUI {
  id: number;
  amount: number;
  x: number; // screen %
  y: number; // screen %
  type: 'hp' | 'shield' | 'headshot' | 'structure';
  createdAt: number;
}

export interface KillFeedEntry {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  isPlayerKiller: boolean;
  isPlayerVictim: boolean;
  createdAt: number;
}

export interface AudioCueUI {
  id: number;
  x: number; // world x
  z: number; // world z
  type: 'gunfire' | 'chest' | 'footstep';
  angle: number; // radians relative to player forward
  dist: number;
}

export interface MatchStats {
  placement: number;
  totalPlayers: number;
  elims: number;
  damageDealt: number;
  buildsPlaced: number;
  shotsFired: number;
  shotsHit: number;
  survivalTime: number;
  victory: boolean;
}

export interface StormState {
  phase: number;
  centerX: number;
  centerZ: number;
  currentRadius: number;
  nextCenterX: number;
  nextCenterZ: number;
  nextRadius: number;
  phaseTimer: number;
  isShrinking: boolean;
  damagePerSecond: number;
}

export interface EditModeState {
  active: boolean;
  pieceKey: string | null;
  pieceType: BuildPieceType | null;
  gridSize: 2 | 3;
  tiles: boolean[]; // true = removed/selected, false = solid
  isEnemyLocked: boolean;
}

export interface HudSnapshot {
  screen: AppScreenState;
  phase: MatchPhase;
  matchMode: MatchMode;
  overshield: number;
  warmupTimer: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  stamina: number;
  isSprinting: boolean;
  isSliding: boolean;
  isCrouching: boolean;
  isMantling?: boolean;
  isInspecting?: boolean;
  isAds: boolean;
  isScopedSniper: boolean;
  isInStorm: boolean;
  aliveCount: number;
  totalPlayers: number;
  elims: number;
  mats: Record<MaterialType, number>;
  activeMaterial: MaterialType;
  buildMode: boolean;
  selectedBuildPiece: BuildPieceType;
  selectedTrap: TrapSubType;
  trapCounts: Record<TrapSubType, number>;
  activeSlot: number; // 0 = pickaxe, 1..5 = inventory slots
  inventory: (InventoryItem | null)[];
  ammoReserve: Record<'medium' | 'shells' | 'light' | 'heavy', number>;
  reloadProgress: number; // 0..1, 0 when not reloading
  healProgress: number; // 0..1, 0 when not healing
  healLabel: string;
  shotgunDelay: number; // seconds remaining
  firstShotAccuracy: boolean;
  crosshairBloom: number; // pixels radius
  hitmarker: 'none' | 'normal' | 'headshot' | 'shield_break';
  damageIndicatorAngle: number | null; // radians relative to player look
  damageIndicatorAlpha: number;
  interactPrompt: string | null;
  weakPointActive: boolean;
  editMode: EditModeState;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  altitude: number;
  canDeployGlider: boolean;
  busStart: { x: number; z: number };
  busEnd: { x: number; z: number };
  busPos: { x: number; z: number };
  busActive: boolean;
  storm: StormState;
  killFeed: KillFeedEntry[];
  damageNumbers: DamageNumberUI[];
  audioCues: AudioCueUI[];
  activeEmote: EmoteId | null;
  pointerLocked: boolean;
  matchStats: MatchStats | null;
  currentPoiName: string | null;
  bannerText: string | null;
}
