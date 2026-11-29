import {
  GRID_Y,
  ISLAND_HALF,
  POIS,
  SPAWN_ISLAND_CENTER,
  SPAWN_ISLAND_RADIUS,
  WATER_LEVEL,
} from './types';

// Deterministic 2D hash & smooth value noise
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise2D(x * freq, z * freq);
    norm += amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return value / norm;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Distance from point (x,z) to line segment (ax,az)-(bx,bz) */
export function distToSegment2D(
  x: number,
  z: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(x - ax, z - az);
  let t = ((x - ax) * dx + (z - az) * dz) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const px = ax + t * dx;
  const pz = az + t * dz;
  return Math.hypot(x - px, z - pz);
}

export interface RoadOutpostDef {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  baseY: number;
}

/** 4 Highway Outposts & Supply Stops connecting the 8 named cities across the 900m island */
export const ROAD_OUTPOSTS: RoadOutpostDef[] = [
  { id: 'west_ridge_outpost', name: 'West Ridge Outpost', x: -184, z: 8, radius: 22, baseY: 9.6 },
  { id: 'north_crossing', name: 'North Crossing Station', x: 96, z: -156, radius: 22, baseY: 6.4 },
  { id: 'east_canal_watch', name: 'East Canal Watchpost', x: 96, z: 96, radius: 22, baseY: 6.4 },
  { id: 'south_pine_stop', name: 'South Pine Rest Stop', x: -96, z: 180, radius: 22, baseY: 9.6 },
];

/** Glasswater Lake scenic water basin center */
export const LOOT_LAKE_CENTER = { x: -4, z: -176, outerRadius: 92 };

/** Full 900m Island Highway Ring + Crosstown Arterials connecting all 8 POIs & 4 Outposts */
export const ROAD_SEGMENTS: Array<[number, number, number, number]> = [
  // Outer Ring Highway
  [-168, -136, -4, -176],   // NW Highway: Westhaven <-> Glasswater Lake
  [-4, -176, 96, -156],     // North Lake Causeway: Glasswater Lake <-> North Crossing
  [96, -156, 184, -132],    // NE Expressway: North Crossing <-> Granite Exchange
  [184, -132, 188, 24],     // East Freight Highway: Granite Exchange <-> Ironworks
  [188, 24, 196, 164],      // Industrial Port Road: Ironworks <-> Breakwater Port
  [196, 164, -4, 204],      // South Coast Arterial: Breakwater Port <-> Cedar Ridge
  [-4, 204, -96, 180],      // Pine Ridge Road: Cedar Ridge <-> South Pine Stop
  [-96, 180, -188, 148],    // Suburb Parkway: South Pine Stop <-> Briarwood
  [-188, 148, -184, 8],     // West Ridge Hwy: Briarwood <-> West Ridge Outpost
  [-184, 8, -168, -136],    // Tilted West Approach: West Ridge Outpost <-> Westhaven
  // Crosstown Arterials through Juniper Crossing & Outposts
  [-168, -136, -8, 16],     // Tilted <-> Salty Crosstown
  [-4, -176, -8, 16],       // Glasswater Lake South Causeway <-> Juniper Crossing
  [-8, 16, 184, -132],      // Midtown Northeast Corridor: Salty <-> Granite Exchange
  [-8, 16, 188, 24],        // Central East-West Highway: Salty <-> Ironworks
  [-8, 16, 96, 96],         // Canal Diagonal: Salty <-> East Canal Watchpost
  [96, 96, 196, 164],       // Watchpost <-> Breakwater Port
  [-8, 16, -4, 204],        // Central South Parkway: Salty <-> Cedar Ridge
  [-188, 148, -8, 16],      // Suburb Crosstown: Briarwood <-> Juniper Crossing
];

/** Scenic winding river flowing out of Glasswater Lake southward to Harbor Bay */
export function getRiverCenterX(z: number): number {
  if (z < -176) {
    // Northern inlet channel out of Glasswater Lake toward ocean
    return -4 + Math.sin(z * 0.014) * 16;
  }
  const t = Math.max(0, Math.min(1, (z + 176) / 480));
  return -4 + t * 140 + Math.sin(z * 0.012) * 26;
}

/** Steel-truss highway bridges & Glasswater Lake causeway bridges */
export const BRIDGES: Array<{ x: number; z: number; length: number; width: number; rotY: number; deckY: number }> = [
  // Glasswater Lake South Causeway Bridge (connecting Glasswater Lake Island to south shore toward Juniper Crossing)
  { x: -6, z: -116, length: 58, width: 9.5, rotY: Math.PI * 0.5, deckY: 3.6 },
  // Glasswater Lake West Causeway Bridge (connecting Glasswater Lake Island toward Westhaven)
  { x: -64, z: -162, length: 54, width: 9.5, rotY: 0.24, deckY: 3.6 },
  // Glasswater Lake East Causeway Bridge (connecting Glasswater Lake Island toward North Crossing / Granite Exchange)
  { x: 54, z: -166, length: 54, width: 9.5, rotY: -0.2, deckY: 3.6 },
  // Central River Bridge (Juniper Crossing <-> Ironworks highway)
  { x: getRiverCenterX(20), z: 20, length: 34, width: 10, rotY: 0.04, deckY: 6.4 },
  // Lower River Bridge (East Canal Watchpost <-> Breakwater Port)
  { x: getRiverCenterX(118), z: 118, length: 34, width: 10, rotY: -0.22, deckY: 5.2 },
  // South Coast River Bridge (Cedar Ridge <-> Breakwater Port)
  { x: getRiverCenterX(186), z: 186, length: 36, width: 10, rotY: 0.14, deckY: 4.4 },
];

export function isOnRoad(x: number, z: number): number {
  let minD = 999;
  for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
    const s = ROAD_SEGMENTS[i];
    const d = distToSegment2D(x, z, s[0], s[1], s[2], s[3]);
    if (d < minD) minD = d;
  }
  return 1 - smoothstep(4.6, 7.6, minD);
}

export function isOnSidewalk(x: number, z: number): boolean {
  let minD = 999;
  for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
    const s = ROAD_SEGMENTS[i];
    const d = distToSegment2D(x, z, s[0], s[1], s[2], s[3]);
    if (d < minD) minD = d;
  }
  return minD >= 4.6 && minD <= 8.2;
}

export function isOnBridge(x: number, z: number): number | null {
  for (let i = 0; i < BRIDGES.length; i++) {
    const b = BRIDGES[i];
    const dx = x - b.x;
    const dz = z - b.z;
    const c = Math.cos(-b.rotY);
    const s = Math.sin(-b.rotY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    if (Math.abs(lx) <= b.length * 0.5 && Math.abs(lz) <= b.width * 0.5) {
      return b.deckY;
    }
  }
  return null;
}

/**
 * Deterministic heightmap for the expanded 900m x 900m Battle Royale island + Spawn Island.
 * Features 8 grid-aligned named POIs, 4 roadside outposts, Glasswater Lake basin + central island,
 * winding river valley, rolling pine ridges, and Breakwater Port bay.
 */
export function getTerrainHeight(x: number, z: number): number {
  // 1. Detached Pre-Game Spawn Island
  const sdx = x - SPAWN_ISLAND_CENTER.x;
  const sdz = z - SPAWN_ISLAND_CENTER.z;
  const sDist = Math.hypot(sdx, sdz);
  if (sDist < SPAWN_ISLAND_RADIUS + 26) {
    const padBlend = 1 - smoothstep(SPAWN_ISLAND_RADIUS - 10, SPAWN_ISLAND_RADIUS + 8, sDist);
    const rimNoise = (fbm2D(x * 0.055, z * 0.055, 3) - 0.5) * 2.0;
    const rawH = -6.0 + padBlend * (GRID_Y * 2 + 6.0) + rimNoise * (1 - smoothstep(0, 18, sDist) * 0.8);
    const centerFlat = 1 - smoothstep(16, 26, sDist);
    return rawH * (1 - centerFlat) + GRID_Y * 2 * centerFlat;
  }

  // 2. Full 900m x 900m Battle Royale Island Coastline (~405-425m effective radius)
  const r = Math.hypot(x, z);
  const angle = Math.atan2(z, x);
  const coastWarp =
    Math.sin(angle * 3.0 + 0.5) * 22 +
    Math.cos(angle * 5.0 - 0.9) * 14 +
    (fbm2D(x * 0.0065 + 4, z * 0.0065 - 2, 3) - 0.5) * 32;
  const effectiveRadius = ISLAND_HALF - 34 + coastWarp;
  const islandMask = 1 - smoothstep(effectiveRadius - 36, effectiveRadius + 18, r);

  if (islandMask <= 0.001) {
    return -7.5;
  }

  // Base rolling terrain across the 900m expanse
  const baseNoise = fbm2D(x * 0.0042 + 9.2, z * 0.0042 + 3.7, 4);
  const detailNoise = fbm2D(x * 0.015 - 2.1, z * 0.015 + 6.4, 3);
  let h = 4.6 + baseNoise * 16.5 + (detailNoise - 0.5) * 3.2;

  // Scenic overlook ridges & alpine bluffs between POIs
  const nwBluff = 1 - smoothstep(32, 115, Math.hypot(x + 285, z + 245));
  const swBluff = 1 - smoothstep(32, 105, Math.hypot(x + 295, z - 235));
  const neRidge = 1 - smoothstep(28, 95, Math.hypot(x - 290, z + 235));
  const southRidge = 1 - smoothstep(30, 110, Math.hypot(x + 90, z - 295));
  h += (nwBluff + swBluff + neRidge * 0.85 + southRidge * 0.9) * 16.0;

  // Carve Breakwater Port shipping bay in the South-East edge (east of Breakwater Port pad)
  const bayDist = Math.hypot((x - 285) * 0.85, (z - 210) * 1.1);
  const bayMask = 1 - smoothstep(34, 72, bayDist);
  h = h * (1 - bayMask) + -4.4 * bayMask;

  // Carve shimmering Glasswater Lake basin around (-4, -176) BEFORE flattening the central Glasswater Lake island
  const lakeDist = Math.hypot((x - LOOT_LAKE_CENTER.x) * 0.96, (z - LOOT_LAKE_CENTER.z) * 1.05);
  const lakeMask = 1 - smoothstep(LOOT_LAKE_CENTER.outerRadius - 22, LOOT_LAKE_CENTER.outerRadius + 12, lakeDist);
  h = h * (1 - lakeMask) + -3.8 * lakeMask;

  // Carve scenic river winding southward from Glasswater Lake into Harbor Bay
  const riverX = getRiverCenterX(z);
  const riverDist = Math.abs(x - riverX);
  const riverMask = 1 - smoothstep(7.0, 16.5, riverDist);
  h = h * (1 - riverMask) + -3.4 * riverMask;

  // Smooth highway leveling (preserving water beneath bridges)
  const roadWeight = isOnRoad(x, z);
  if (roadWeight > 0.05 && riverMask < 0.25 && lakeMask < 0.25) {
    const targetRoadH = Math.max(3.6, Math.min(12.5, h * 0.55 + 8.0 * 0.45));
    h = h * (1 - roadWeight * 0.72) + targetRoadH * (roadWeight * 0.72);
  }

  // Flatten all 4 Roadside Outpost pads onto exact multiples of GRID_Y
  for (let i = 0; i < ROAD_OUTPOSTS.length; i++) {
    const op = ROAD_OUTPOSTS[i];
    const d = Math.hypot(x - op.x, z - op.z);
    const flat = 1 - smoothstep(op.radius * 0.7, op.radius * 1.15, d);
    h = h * (1 - flat) + op.baseY * flat;
  }

  // Flatten ALL 8 Named POI Pads precisely onto exact multiples of GRID_Y!
  for (let i = 0; i < POIS.length; i++) {
    const poi = POIS[i];
    const d = Math.hypot(x - poi.x, z - poi.z);
    // Glasswater Lake island uses a crisp shoreline drop into the surrounding turquoise lake
    const innerFrac = poi.id === 'loot_lake' ? 0.68 : 0.74;
    const outerFrac = poi.id === 'loot_lake' ? 0.92 : 1.12;
    const flat = 1 - smoothstep(poi.radius * innerFrac, poi.radius * outerFrac, d);
    h = h * (1 - flat) + poi.baseY * flat;
  }

  // Apply island coastal drop-off into ocean
  h = -7.5 + (h + 7.5) * islandMask;
  return h;
}

/**
 * Surface height including bridges (used by player/bot ground checks).
 */
export function getWalkableTerrainHeight(x: number, z: number): number {
  const terrainH = getTerrainHeight(x, z);
  const bridgeH = isOnBridge(x, z);
  if (bridgeH !== null && bridgeH > terrainH) {
    return bridgeH;
  }
  return terrainH;
}

/**
 * Returns biome info for vertex coloring & foliage placement.
 */
export function getBiomeSample(x: number, z: number): {
  height: number;
  slope: number;
  road: number;
  isWater: boolean;
  isBeach: boolean;
  isPoiPad: boolean;
  poiId: string | null;
} {
  const height = getTerrainHeight(x, z);
  const hx = getTerrainHeight(x + 2, z);
  const hz = getTerrainHeight(x, z + 2);
  const slope = Math.hypot(hx - height, hz - height) * 0.5;
  const road = isOnRoad(x, z);
  const isWater = height < WATER_LEVEL - 0.1;
  const isBeach = !isWater && height < 2.1;
  let isPoiPad = false;
  let poiId: string | null = null;
  for (let i = 0; i < POIS.length; i++) {
    const poi = POIS[i];
    if (Math.hypot(x - poi.x, z - poi.z) < poi.radius * 0.84) {
      isPoiPad = true;
      poiId = poi.id;
      break;
    }
  }
  if (!isPoiPad) {
    for (let i = 0; i < ROAD_OUTPOSTS.length; i++) {
      const op = ROAD_OUTPOSTS[i];
      if (Math.hypot(x - op.x, z - op.z) < op.radius * 0.95) {
        isPoiPad = true;
        poiId = op.id;
        break;
      }
    }
  }
  return { height, slope, road, isWater, isBeach, isPoiPad, poiId };
}

/** Returns nearest POI or Outpost name if within its radius */
export function getPoiAt(x: number, z: number): string | null {
  for (let i = 0; i < POIS.length; i++) {
    const poi = POIS[i];
    if (Math.hypot(x - poi.x, z - poi.z) <= poi.radius) {
      return poi.name;
    }
  }
  for (let i = 0; i < ROAD_OUTPOSTS.length; i++) {
    const op = ROAD_OUTPOSTS[i];
    if (Math.hypot(x - op.x, z - op.z) <= op.radius) {
      return op.name;
    }
  }
  if (Math.hypot(x - SPAWN_ISLAND_CENTER.x, z - SPAWN_ISLAND_CENTER.z) <= SPAWN_ISLAND_RADIUS + 10) {
    return 'Spawn Island';
  }
  return null;
}
