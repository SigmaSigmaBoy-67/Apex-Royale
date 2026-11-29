import { BuildPieceType, GRID_X, GRID_Y, GRID_Z, MaterialType, TrapSubType } from './types';
import { getTerrainHeight } from './terrain';

export type CardinalDir = 0 | 1 | 2 | 3; // 0: +Z (South), 1: +X (East), 2: -Z (North), 3: -X (West)

export type WallEditShape =
  | 'full'
  | 'window_center'
  | 'window_double'
  | 'door_center'
  | 'door_left'
  | 'door_right'
  | 'arch'
  | 'peanut_butter_right'
  | 'peanut_butter_left'
  | 'half_wall'
  | 'low_wall'
  | 'pillar_center'
  | 'custom';

export type FloorEditShape = 'full' | 'half' | 'three_quarter' | 'quarter' | 'custom';
export type RampEditShape = 'full' | 'half_left' | 'half_right' | 'l_ramp';
export type ConeEditShape = 'full' | 'ramp_up' | 'corner_up' | 'flat_cut';

export interface BuildPieceData {
  key: string;
  gx: number;
  gy: number;
  gz: number;
  type: BuildPieceType;
  orientation: CardinalDir; // For walls: 0=North edge (-Z), 1=East edge (+X), 2=South edge (+Z), 3=West edge (-X)
  material: MaterialType;
  ownerId: string; // 'player' | 'poi' | botId
  hp: number;
  maxHp: number;
  buildProgress: number; // 0..1
  editTiles: boolean[]; // true = removed/open tile (9 for wall, 4 for floor/ramp/cone)
  editShape: string;
  trapSubType?: TrapSubType;
  isPoiPrebuilt?: boolean;
  poiColor?: number;
}

/**
 * Canonical key for a grid build slot.
 * Walls live on cell faces: we normalize shared edges between adjacent cells so
 * cell (gx, gy, gz) South edge (+Z) === cell (gx, gy, gz+1) North edge (-Z)!
 */
export function normalizeGridSlot(
  gx: number,
  gy: number,
  gz: number,
  type: BuildPieceType,
  orientation: CardinalDir,
): { gx: number; gy: number; gz: number; orientation: CardinalDir } {
  if (type === 'wall') {
    // Canonical wall edges:
    // orientation 0 = edge at z = gz * GRID_Z (runs along X)
    // orientation 1 = edge at x = gx * GRID_X (runs along Z)
    if (orientation === 2) {
      return { gx, gy, gz: gz + 1, orientation: 0 };
    }
    if (orientation === 3) {
      return { gx: gx + 1, gy, gz, orientation: 1 };
    }
    return { gx, gy, gz, orientation };
  }
  return { gx, gy, gz, orientation };
}

export function makePieceKey(
  gx: number,
  gy: number,
  gz: number,
  type: BuildPieceType,
  orientation: CardinalDir,
): string {
  const norm = normalizeGridSlot(gx, gy, gz, type, orientation);
  if (type === 'wall') {
    return `wall:${norm.gx}:${norm.gy}:${norm.gz}:${norm.orientation}`;
  }
  // Floors, ramps, cones, and traps occupy a single cell volume (traps attach to floors)
  return `${type}:${norm.gx}:${norm.gy}:${norm.gz}`;
}

export function worldToGrid(x: number, y: number, z: number): { gx: number; gy: number; gz: number } {
  return {
    gx: Math.floor(x / GRID_X),
    gy: Math.floor(y / GRID_Y),
    gz: Math.floor(z / GRID_Z),
  };
}

/**
 * Returns the world center position of a build piece.
 * Walls sit on the canonical boundary plane; floors at bottom of cell; ramps/cones centered in cell.
 */
export function getPieceWorldCenter(piece: Pick<BuildPieceData, 'gx' | 'gy' | 'gz' | 'type' | 'orientation'>): {
  x: number;
  y: number;
  z: number;
  rotY: number;
} {
  const baseX = piece.gx * GRID_X;
  const baseY = piece.gy * GRID_Y;
  const baseZ = piece.gz * GRID_Z;

  if (piece.type === 'wall') {
    const norm = normalizeGridSlot(piece.gx, piece.gy, piece.gz, 'wall', piece.orientation);
    if (norm.orientation === 0) {
      // Runs along X at z = norm.gz * GRID_Z
      return {
        x: norm.gx * GRID_X + GRID_X * 0.5,
        y: norm.gy * GRID_Y + GRID_Y * 0.5,
        z: norm.gz * GRID_Z,
        rotY: 0,
      };
    }
    // orientation 1: runs along Z at x = norm.gx * GRID_X
    return {
      x: norm.gx * GRID_X,
      y: norm.gy * GRID_Y + GRID_Y * 0.5,
      z: norm.gz * GRID_Z + GRID_Z * 0.5,
      rotY: Math.PI * 0.5,
    };
  }

  if (piece.type === 'floor' || piece.type === 'trap') {
    return {
      x: baseX + GRID_X * 0.5,
      y: baseY + (piece.type === 'trap' ? 0.14 : 0.0),
      z: baseZ + GRID_Z * 0.5,
      rotY: piece.orientation * (Math.PI * 0.5),
    };
  }

  // Ramp or Cone centered in cell
  return {
    x: baseX + GRID_X * 0.5,
    y: baseY + GRID_Y * 0.5,
    z: baseZ + GRID_Z * 0.5,
    rotY: piece.orientation * (Math.PI * 0.5),
  };
}

/**
 * Computes the intended build placement slot based on player position and camera look direction.
 */
export function computePlacementSlot(
  px: number,
  py: number,
  pz: number,
  lookX: number,
  lookY: number,
  lookZ: number,
  pieceType: BuildPieceType,
): { gx: number; gy: number; gz: number; orientation: CardinalDir } {
  const horizLen = Math.hypot(lookX, lookZ) || 1;
  const fwdX = lookX / horizLen;
  const fwdZ = lookZ / horizLen;

  // Determine facing cardinal direction (0: -Z, 1: +X, 2: +Z, 3: -X)
  let facing: CardinalDir = 0;
  if (Math.abs(fwdZ) >= Math.abs(fwdX)) {
    facing = fwdZ < 0 ? 0 : 2;
  } else {
    facing = fwdX > 0 ? 1 : 3;
  }

  // Project a point slightly ahead of the player
  const reach = pieceType === 'wall' ? 3.1 : 3.2;
  const targetX = px + fwdX * reach;
  const targetZ = pz + fwdZ * reach;
  // Vertical aiming lets you build floors above/below or walls up high
  const targetY = py + 1.0 + Math.max(-1.6, Math.min(2.6, lookY * 3.6));

  let gx = Math.floor(targetX / GRID_X);
  let gy = Math.floor(targetY / GRID_Y);
  let gz = Math.floor(targetZ / GRID_Z);

  if (pieceType === 'wall') {
    // Place wall on the far edge of the player's current cell (or target cell) facing player
    const playerCell = worldToGrid(px, py + 0.5, pz);
    gx = playerCell.gx;
    gz = playerCell.gz;
    gy = Math.max(Math.floor(getTerrainHeight(targetX, targetZ) / GRID_Y), Math.floor((py + 0.5 + lookY * 2.4) / GRID_Y));

    // Map facing to the edge in front of the player cell
    let edgeOri: CardinalDir = 0;
    if (facing === 0) {
      // Looking -Z -> North edge of player cell
      edgeOri = 0;
    } else if (facing === 2) {
      // Looking +Z -> South edge of player cell
      edgeOri = 2;
    } else if (facing === 1) {
      // Looking +X -> East edge of player cell (gx+1, ori 1)
      edgeOri = 3;
    } else {
      // Looking -X -> West edge of player cell (gx, ori 1)
      edgeOri = 1;
    }
    return normalizeGridSlot(gx, gy, gz, 'wall', edgeOri);
  }

  if (pieceType === 'floor' || pieceType === 'trap') {
    // Floor snaps neatly below feet when looking down, or overhead when looking up
    if (lookY < -0.35) {
      gx = Math.floor((px + fwdX * 1.4) / GRID_X);
      gz = Math.floor((pz + fwdZ * 1.4) / GRID_Z);
      gy = Math.round(py / GRID_Y);
    } else if (lookY > 0.45) {
      gx = Math.floor((px + fwdX * 1.2) / GRID_X);
      gz = Math.floor((pz + fwdZ * 1.2) / GRID_Z);
      gy = Math.floor(py / GRID_Y) + 1;
    } else {
      gy = Math.round(py / GRID_Y);
    }
    return { gx, gy, gz, orientation: facing };
  }

  // Ramp or Cone
  if (pieceType === 'ramp') {
    const minGy = Math.floor(getTerrainHeight(targetX, targetZ) / GRID_Y);
    gy = Math.max(minGy, Math.floor((py + 0.4 + Math.max(0, lookY) * 2.2) / GRID_Y));
    return { gx, gy, gz, orientation: facing };
  }

  // Cone sits on current or overhead floor
  gy = lookY > 0.35 ? Math.floor(py / GRID_Y) + 1 : Math.round(py / GRID_Y);
  return { gx, gy, gz, orientation: facing };
}

/**
 * Classifies a 3x3 wall edit mask (9 booleans: true = edited out / removed).
 * Index layout:
 *   0 1 2  (top row)
 *   3 4 5  (middle row)
 *   6 7 8  (bottom row)
 */
export function classifyWallEdit(tiles: boolean[]): { valid: boolean; shape: WallEditShape } {
  if (tiles.length !== 9) return { valid: false, shape: 'full' };
  const removed = tiles.filter(Boolean).length;
  if (removed === 0) return { valid: true, shape: 'full' };
  if (removed === 9) return { valid: false, shape: 'full' };

  const t = tiles;
  // Center window (only middle tile 4)
  if (removed === 1 && t[4]) return { valid: true, shape: 'window_center' };
  // Double window (3 and 5)
  if (removed === 2 && t[3] && t[5]) return { valid: true, shape: 'window_double' };
  // Center door (4 and 7)
  if (removed === 2 && t[4] && t[7]) return { valid: true, shape: 'door_center' };
  // Left door (3 and 6)
  if (removed === 2 && t[3] && t[6]) return { valid: true, shape: 'door_left' };
  // Right door (5 and 8)
  if (removed === 2 && t[5] && t[8]) return { valid: true, shape: 'door_right' };
  // Peanut butter right corner (top-right triangle: 1, 2, 5)
  if (removed === 3 && t[1] && t[2] && t[5]) return { valid: true, shape: 'peanut_butter_right' };
  // Peanut butter left corner (top-left triangle: 0, 1, 3)
  if (removed === 3 && t[0] && t[1] && t[3]) return { valid: true, shape: 'peanut_butter_left' };
  // Arch (4, 6, 7, 8)
  if (removed === 4 && t[4] && t[6] && t[7] && t[8]) return { valid: true, shape: 'arch' };
  // Half wall (top row 0, 1, 2)
  if (removed === 3 && t[0] && t[1] && t[2]) return { valid: true, shape: 'half_wall' };
  // Low wall (top 2 rows 0..5)
  if (removed === 6 && t[0] && t[1] && t[2] && t[3] && t[4] && t[5]) return { valid: true, shape: 'low_wall' };
  // Center pillar (left & right columns removed)
  if (removed === 6 && t[0] && t[3] && t[6] && t[2] && t[5] && t[8]) return { valid: true, shape: 'pillar_center' };

  // Any other valid connected edit with at least 2 remaining tiles
  if (9 - removed >= 2) {
    return { valid: true, shape: 'custom' };
  }
  return { valid: false, shape: 'full' };
}

/**
 * Classifies a 2x2 floor/ramp/cone edit mask (4 booleans: true = removed/lifted).
 */
export function classify2x2Edit(type: 'floor' | 'ramp' | 'cone', tiles: boolean[]): { valid: boolean; shape: string } {
  if (tiles.length !== 4) return { valid: false, shape: 'full' };
  const count = tiles.filter(Boolean).length;
  if (count === 0) return { valid: true, shape: 'full' };
  if (count === 4) return { valid: false, shape: 'full' };

  if (type === 'floor') {
    if (count === 1) return { valid: true, shape: 'three_quarter' };
    if (count === 2) return { valid: true, shape: 'half' };
    if (count === 3) return { valid: true, shape: 'quarter' };
  }
  if (type === 'ramp') {
    if (count === 2 && ((tiles[0] && tiles[2]) || (tiles[1] && tiles[3]))) {
      return { valid: true, shape: tiles[0] ? 'half_left' : 'half_right' };
    }
    return { valid: true, shape: 'l_ramp' };
  }
  // Cone
  if (count === 1) return { valid: true, shape: 'corner_up' };
  if (count === 2) return { valid: true, shape: 'ramp_up' };
  return { valid: true, shape: 'flat_cut' };
}

/**
 * Checks whether a build piece is directly anchored to terrain.
 */
export function isPieceGrounded(
  piece: Pick<BuildPieceData, 'gx' | 'gy' | 'gz' | 'type' | 'orientation'>,
  heightFn: (x: number, z: number) => number = getTerrainHeight,
): boolean {
  const center = getPieceWorldCenter(piece);
  const bottomY = piece.gy * GRID_Y;
  // Sample terrain at center and corners of the piece footprint
  const hCenter = heightFn(center.x, center.z);
  if (bottomY <= hCenter + GRID_Y * 0.55) {
    return true;
  }
  const offset = 1.6;
  const h1 = heightFn(center.x + offset, center.z);
  const h2 = heightFn(center.x - offset, center.z);
  const h3 = heightFn(center.x, center.z + offset);
  const h4 = heightFn(center.x, center.z - offset);
  const maxTerrain = Math.max(hCenter, h1, h2, h3, h4);
  return bottomY <= maxTerrain + GRID_Y * 0.55;
}

/**
 * Returns whether two build pieces share a structural edge/face in the 4.0 x 3.2 x 4.0 grid.
 */
export function arePiecesConnected(a: BuildPieceData, b: BuildPieceData): boolean {
  if (a.key === b.key) return false;
  const ca = getPieceWorldCenter(a);
  const cb = getPieceWorldCenter(b);
  const dx = Math.abs(ca.x - cb.x);
  const dy = Math.abs(ca.y - cb.y);
  const dz = Math.abs(ca.z - cb.z);

  // Two pieces touch if their centers are within one grid span along X/Z and Y
  // Quick bounding reject
  if (dx > GRID_X + 0.1 || dz > GRID_Z + 0.1 || dy > GRID_Y + 0.1) return false;

  // Same cell pieces always connect (e.g. floor + ramp + cone + trap)
  if (a.gx === b.gx && a.gy === b.gy && a.gz === b.gz) return true;

  // Manhattan distance in world space using exact grid spans:
  // Adjacent floors: dx=4,dy=0,dz=0 or dx=0,dy=0,dz=4 -> touch
  // Wall stacked on wall: dx=0,dy=3.2,dz=0 -> touch
  // Wall meeting perpendicular wall at corner: dx=2,dy=0,dz=2 -> touch
  // Wall meeting floor at bottom/top edge: (dx=0,dz=2 or dx=2,dz=0) and dy=1.6 -> touch
  // Ramp meeting upper floor: dx=0..4, dy=1.6, dz=0..4 -> touch
  const normDist = Math.hypot(dx / GRID_X, dy / GRID_Y, dz / GRID_Z);
  return normDist <= 1.15;
}

/**
 * Structural Integrity Graph BFS:
 * Starting from all terrain-grounded pieces, marks every connected piece as supported.
 * Returns the keys of all unsupported floating pieces that should cascade-collapse!
 */
export function computeUnsupportedPieces(
  pieces: Map<string, BuildPieceData>,
  heightFn: (x: number, z: number) => number = getTerrainHeight,
): string[] {
  if (pieces.size === 0) return [];

  // Spatial bucket index by (gx, gy, gz) so BFS is O(N) instead of O(N^2)
  const buckets = new Map<string, BuildPieceData[]>();
  const bucketKey = (gx: number, gy: number, gz: number) => `${gx},${gy},${gz}`;

  for (const p of pieces.values()) {
    const bk = bucketKey(p.gx, p.gy, p.gz);
    let arr = buckets.get(bk);
    if (!arr) {
      arr = [];
      buckets.set(bk, arr);
    }
    arr.push(p);
  }

  const supported = new Set<string>();
  const queue: BuildPieceData[] = [];

  for (const p of pieces.values()) {
    if (isPieceGrounded(p, heightFn)) {
      supported.add(p.key);
      queue.push(p);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        for (let oz = -1; oz <= 1; oz++) {
          const neighbors = buckets.get(bucketKey(cur.gx + ox, cur.gy + oy, cur.gz + oz));
          if (!neighbors) continue;
          for (let i = 0; i < neighbors.length; i++) {
            const nb = neighbors[i];
            if (supported.has(nb.key)) continue;
            if (arePiecesConnected(cur, nb)) {
              supported.add(nb.key);
              queue.push(nb);
            }
          }
        }
      }
    }
  }

  const unsupported: string[] = [];
  for (const key of pieces.keys()) {
    if (!supported.has(key)) {
      unsupported.push(key);
    }
  }
  return unsupported;
}
