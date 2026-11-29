import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOT_DIFFICULTY_PROFILES,
  BotEntity,
  getBotActiveGunSlot,
  giveBotLootItem,
  startBotReload,
} from './botAI';
import { getTerrainHeight, getPoiAt, ROAD_OUTPOSTS } from './terrain';
import {
  BuildPieceData,
  classify2x2Edit,
  classifyWallEdit,
  computeUnsupportedPieces,
  makePieceKey,
  normalizeGridSlot,
} from './buildingLogic';
import {
  advanceOvershield,
  advanceStorm,
  applyConsumable,
  applyDamage,
  computeWeaponDamage,
  computeWeaponSpread,
  createInitialStorm,
  isPointInStorm,
} from './combatLogic';
import { initialSprintState, updateSprint } from './movement';
import { generateAllPois } from './poiGenerator';
import { GRID_Y, ISLAND_SIZE, POIS } from './types';

test('All 8 named POIs and 4 roadside outposts sit flat on exact multiples of GRID_Y within the 900m island', () => {
  assert.equal(ISLAND_SIZE, 900);
  assert.equal(POIS.length, 8);
  assert.equal(ROAD_OUTPOSTS.length, 4);
  const names = POIS.map((p) => p.name);
  assert.deepEqual(names, [
    'Westhaven',
    'Glasswater Lake',
    'Granite Exchange',
    'Juniper Crossing',
    'Ironworks',
    'Briarwood',
    'Cedar Ridge',
    'Breakwater Port',
  ]);

  for (const poi of POIS) {
    const h = getTerrainHeight(poi.x, poi.z);
    assert.ok(
      Math.abs(h - poi.baseY) < 0.08,
      `POI ${poi.name} expected height ${poi.baseY}, got ${h}`,
    );
    assert.ok(Math.abs(Math.round(poi.baseY / GRID_Y) * GRID_Y - poi.baseY) < 1e-6);
    assert.equal(getPoiAt(poi.x, poi.z), poi.name);
  }

  for (const op of ROAD_OUTPOSTS) {
    const h = getTerrainHeight(op.x, op.z);
    assert.ok(
      Math.abs(h - op.baseY) < 0.08,
      `Outpost ${op.name} expected height ${op.baseY}, got ${h}`,
    );
    assert.equal(getPoiAt(op.x, op.z), op.name);
  }

  const world = generateAllPois();
  assert.ok(world.pieces.length > 750, `Expected expanded 8-POI builds (>750 pieces), got ${world.pieces.length}`);
  const gasPumps = world.props.filter((p) => p.kind === 'gas_pump');
  assert.ok(gasPumps.length >= 5, `Expected at least 5 explosive gas pumps across POIs & outposts, got ${gasPumps.length}`);
});

test('Shared wall edges canonicalize to identical grid keys', () => {
  const southOfCell = makePieceKey(2, 3, 5, 'wall', 2);
  const northOfNextCell = makePieceKey(2, 3, 6, 'wall', 0);
  assert.equal(southOfCell, northOfNextCell);

  const eastOfCell = makePieceKey(2, 3, 5, 'wall', 3);
  const westOfNextCell = makePieceKey(3, 3, 5, 'wall', 1);
  assert.equal(eastOfCell, westOfNextCell);
});

test('Wall and 2x2 piece edit classification covers pro edits', () => {
  const windowTiles = [false, false, false, false, true, false, false, false, false];
  assert.equal(classifyWallEdit(windowTiles).shape, 'window_center');

  const doorTiles = [false, false, false, false, true, false, false, true, false];
  assert.equal(classifyWallEdit(doorTiles).shape, 'door_center');

  const pbRight = [false, true, true, false, false, true, false, false, false];
  assert.equal(classifyWallEdit(pbRight).shape, 'peanut_butter_right');

  const arch = [false, false, false, false, true, false, true, true, true];
  assert.equal(classifyWallEdit(arch).shape, 'arch');

  const allRemoved = Array(9).fill(true);
  assert.equal(classifyWallEdit(allRemoved).valid, false);

  assert.equal(classify2x2Edit('floor', [true, false, false, false]).shape, 'three_quarter');
  assert.equal(classify2x2Edit('ramp', [true, false, true, false]).shape, 'half_left');
});

test('Structural integrity BFS detects unsupported upper tower pieces after base break', () => {
  const flatGround = () => 0;
  const pieces = new Map<string, BuildPieceData>();
  const addPiece = (gx: number, gy: number, gz: number, type: 'wall' | 'floor' | 'ramp', ori: 0 | 1 | 2 | 3 = 0) => {
    const norm = normalizeGridSlot(gx, gy, gz, type, ori);
    const key = makePieceKey(norm.gx, norm.gy, norm.gz, type, norm.orientation);
    pieces.set(key, {
      key,
      gx: norm.gx,
      gy: norm.gy,
      gz: norm.gz,
      type,
      orientation: norm.orientation,
      material: 'wood',
      ownerId: 'player',
      hp: 150,
      maxHp: 150,
      buildProgress: 1,
      editTiles: Array(type === 'wall' ? 9 : 4).fill(false),
      editShape: 'full',
    });
    return key;
  };

  const baseWall = addPiece(0, 0, 0, 'wall', 0);
  const midWall = addPiece(0, 1, 0, 'wall', 0);
  const topFloor = addPiece(0, 2, 0, 'floor', 0);
  const topRamp = addPiece(0, 2, 0, 'ramp', 0);

  // While baseWall exists, everything is supported
  assert.deepEqual(computeUnsupportedPieces(pieces, flatGround), []);

  // Remove baseWall -> midWall, topFloor, and topRamp must collapse
  pieces.delete(baseWall);
  const unsupported = computeUnsupportedPieces(pieces, flatGround).sort();
  assert.deepEqual(unsupported, [midWall, topFloor, topRamp].sort());
});

test('Damage distribution triggers shield crack and legendary sniper headshot exceeds 250', () => {
  const hit1 = applyDamage(100, 50, 65, false);
  assert.equal(hit1.shieldDamage, 50);
  assert.equal(hit1.hpDamage, 15);
  assert.equal(hit1.newShield, 0);
  assert.equal(hit1.newHp, 85);
  assert.equal(hit1.shieldCracked, true);
  assert.equal(hit1.eliminated, false);

  const stormTick = applyDamage(100, 100, 5, true);
  assert.equal(stormTick.newShield, 100);
  assert.equal(stormTick.newHp, 95);

  const legSniperHeadshot = computeWeaponDamage('sniper', 'legendary', true, 120);
  assert.ok(legSniperHeadshot >= 250, `Expected >=250, got ${legSniperHeadshot}`);

  const pumpHeadshot = computeWeaponDamage('shotgun', 'epic', true, 6);
  assert.ok(pumpHeadshot >= 180, `Expected strong pump headshot, got ${pumpHeadshot}`);
});

test('Healing item caps follow Fortnite shield economy', () => {
  const miniAt0 = applyConsumable('mini_shield', 100, 0);
  assert.equal(miniAt0.canUse, true);
  assert.equal(miniAt0.newShield, 25);

  const miniAt40 = applyConsumable('mini_shield', 100, 40);
  assert.equal(miniAt40.newShield, 50);

  const miniAt50 = applyConsumable('mini_shield', 100, 50);
  assert.equal(miniAt50.canUse, false);

  const bigPotAt50 = applyConsumable('big_pot', 100, 50);
  assert.equal(bigPotAt50.canUse, true);
  assert.equal(bigPotAt50.newShield, 100);

  const chugOverflow = applyConsumable('chug_splash', 90, 10);
  assert.equal(chugOverflow.newHp, 100);
  assert.equal(chugOverflow.newShield, 20);
});

test('First-Shot Accuracy activates when crouched and still with AR ADS', () => {
  const fsa = computeWeaponSpread('ar', true, false, true, false, 0, 0.25);
  assert.equal(fsa.firstShotAccuracy, true);
  assert.ok(fsa.spread < 0.001);

  const moving = computeWeaponSpread('ar', false, true, false, false, 0.02, 0);
  assert.equal(moving.firstShotAccuracy, false);
  assert.ok(moving.spread > 0.04);
});

test('Storm shrinks radius across phases and detects out-of-zone points', () => {
  let storm = createInitialStorm(42);
  assert.equal(isPointInStorm(0, 0, storm), false);
  assert.equal(isPointInStorm(520, 0, storm), true);

  // Advance past 45s wait timer into shrink phase
  storm = advanceStorm(storm, 50);
  assert.equal(storm.isShrinking, true);
  const startR = storm.currentRadius;
  storm = advanceStorm(storm, 10);
  assert.ok(storm.currentRadius < startR);
});

test('Bots obey strict player-parity looting, ammo/reload economy, and fair Casual difficulty profiles', () => {
  const mockBot = {
    hp: 100,
    shield: 0,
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
  } as unknown as BotEntity;

  // Before scavenging any world loot, bot has zero firearms and cannot engage with a gun
  assert.equal(getBotActiveGunSlot(mockBot, 25), null);
  assert.equal(mockBot.hasLooted, false);

  // Picking up a real floor AR grants the firearm + starter medium reserve ammo
  const pickedAr = giveBotLootItem(mockBot, 'ar', 'rare', 1);
  assert.equal(pickedAr, true);
  assert.equal(mockBot.hasLooted, true);
  assert.equal(mockBot.primaryGun?.kind, 'ar');
  assert.equal(mockBot.primaryGun?.rarity, 'rare');
  assert.equal(mockBot.primaryGun?.ammoInMag, 30);
  assert.equal(mockBot.ammoReserve.medium, 30);

  // Active gun selection picks the owned AR and supports genuine reload cycles
  const activeMid = getBotActiveGunSlot(mockBot, 32);
  assert.equal(activeMid?.key, 'primary');
  assert.equal(activeMid?.slot.kind, 'ar');

  mockBot.primaryGun!.ammoInMag = 0;
  const startedReload = startBotReload(mockBot, 'primary');
  assert.equal(startedReload, true);
  assert.equal(mockBot.isReloading, true);
  assert.ok(mockBot.reloadTimer > 1.0);

  // Picking up a shotgun equips close-range slot and prefers it under 18m
  giveBotLootItem(mockBot, 'shotgun', 'epic', 1);
  const activeClose = getBotActiveGunSlot(mockBot, 10);
  assert.equal(activeClose?.key, 'close');
  assert.equal(activeClose?.slot.kind, 'shotgun');

  // Verify Casual difficulty guarantees fair combat pacing and zero instant-kill headshots
  const casual = BOT_DIFFICULTY_PROFILES.casual;
  const standard = BOT_DIFFICULTY_PROFILES.standard;
  const aggressive = BOT_DIFFICULTY_PROFILES.aggressive;
  assert.equal(casual.headshotChance, 0);
  assert.equal(casual.maxAttackersOnPlayer, 1);
  assert.ok(casual.peakAccuracy < standard.peakAccuracy && standard.peakAccuracy < aggressive.peakAccuracy);
  assert.ok(casual.playerDamageMult < standard.playerDamageMult && standard.playerDamageMult < aggressive.playerDamageMult);
  assert.ok(casual.burstPauseMin > standard.burstPauseMin);
});


test('Holding sprint through exhaustion leaves the player walking until sprint is rearmed', () => {
  const sprint = initialSprintState();
  for (let i = 0; i < 100; i++) updateSprint(sprint, true, true, 0.05);
  assert.equal(sprint.active, false);
  assert.equal(sprint.exhausted, true);
  assert.equal(sprint.stamina, 0);

  for (let i = 0; i < 150; i++) {
    updateSprint(sprint, true, true, 0.05);
    assert.equal(sprint.active, false);
  }
  assert.equal(sprint.stamina, 100);
  updateSprint(sprint, false, true, 0.05);
  updateSprint(sprint, true, true, 0.05);
  assert.equal(sprint.active, true);

  updateSprint(sprint, true, false, 0.05);
  assert.equal(sprint.active, false);
  assert.ok(sprint.stamina < 100);
});

test('Zero Build overshield absorbs damage first, recharges after a delay, and is bypassed by storm damage', () => {
  const combat = applyDamage(100, 30, 60, false, 50);
  assert.deepEqual(
    [combat.newOvershield, combat.newShield, combat.newHp, combat.shieldCracked],
    [0, 20, 100, true],
  );
  const storm = applyDamage(100, 30, 15, true, 50);
  assert.deepEqual([storm.newOvershield, storm.newShield, storm.newHp], [50, 30, 85]);
  assert.equal(advanceOvershield(0, 4.9, 0.1), 0);
  assert.ok(Math.abs(advanceOvershield(0, 5.05, 0.1) - 0.25) < 1e-8);
  assert.equal(advanceOvershield(49, 9, 1), 50);
});
