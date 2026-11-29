import {
  BuildPieceData,
  CardinalDir,
  makePieceKey,
  normalizeGridSlot,
} from './buildingLogic';
import {
  GRID_X,
  GRID_Y,
  GRID_Z,
  MATERIAL_STATS,
  MaterialType,
  POIS,
  SPAWN_ISLAND_CENTER,
} from './types';
import { ROAD_OUTPOSTS } from './terrain';

export type PropKind =
  | 'chest'
  | 'ammo_box'
  | 'slurp_barrel'
  | 'car'
  | 'bed'
  | 'couch'
  | 'crate'
  | 'llama'
  | 'target'
  | 'gas_pump'
  | 'streetlight'
  | 'container'
  | 'ac_unit';

export interface WorldPropSeed {
  id: string;
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  rotY: number;
  hp: number;
  maxHp: number;
  yieldMat: MaterialType;
  yieldAmount: number;
  opened?: boolean;
}

export interface PoiGenerationResult {
  pieces: BuildPieceData[];
  props: WorldPropSeed[];
  clockTowerCenter: { x: number; y: number; z: number };
}

/**
 * Generates all 5 Named Dense Urban POIs on the 450m x 450m island + Spawn Island:
 * 1. Westhaven (7-story Clock Tower, 6-story Central Office Tower, 5/4-story apartments, AC units, cars, streetlights)
 * 2. Granite Exchange (Two-story shopping strip, loading docks, neon sign frame, car-packed parking lot)
 * 3. Briarwood (6 suburban multi-story houses with garages/yards & central park)
 * 4. Juniper Crossing (Tight brick town surrounding a central Gas Station with 3 EXPLOSIVE gas pumps!)
 * 5. Breakwater Port (Steel/brick warehouses, stacked shipping containers, waterfront piers & cranes)
 *
 * Every wall, floor, ramp, and roof sits on the EXACT 4.0m x 3.2m x 4.0m global building grid!
 */
export function generateAllPois(): PoiGenerationResult {
  const pieceMap = new Map<string, BuildPieceData>();
  const props: WorldPropSeed[] = [];
  let propIdCounter = 1;

  const addPiece = (
    gx: number,
    gy: number,
    gz: number,
    type: 'wall' | 'floor' | 'ramp' | 'cone',
    orientation: CardinalDir,
    material: MaterialType,
    editTiles?: boolean[],
    editShape = 'full',
    poiColor?: number,
  ) => {
    const norm = normalizeGridSlot(gx, gy, gz, type, orientation);
    const key = makePieceKey(norm.gx, norm.gy, norm.gz, type, norm.orientation);
    if (pieceMap.has(key)) return;
    const stats = MATERIAL_STATS[material];
    pieceMap.set(key, {
      key,
      gx: norm.gx,
      gy: norm.gy,
      gz: norm.gz,
      type,
      orientation: norm.orientation,
      material,
      ownerId: 'poi',
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      buildProgress: 1.0,
      editTiles: editTiles ?? Array(type === 'wall' ? 9 : 4).fill(false),
      editShape,
      isPoiPrebuilt: true,
      poiColor,
    });
  };

  const addProp = (
    kind: PropKind,
    gx: number,
    gy: number,
    gz: number,
    offX = 0.5,
    offZ = 0.5,
    rotY = 0,
  ) => {
    const matMap: Record<PropKind, { hp: number; mat: MaterialType; amt: number }> = {
      chest: { hp: 100, mat: 'wood', amt: 25 },
      ammo_box: { hp: 60, mat: 'metal', amt: 12 },
      slurp_barrel: { hp: 60, mat: 'wood', amt: 18 },
      car: { hp: 220, mat: 'metal', amt: 75 },
      bed: { hp: 90, mat: 'wood', amt: 32 },
      couch: { hp: 80, mat: 'wood', amt: 26 },
      crate: { hp: 85, mat: 'wood', amt: 30 },
      llama: { hp: 140, mat: 'wood', amt: 150 },
      target: { hp: 160, mat: 'wood', amt: 20 },
      gas_pump: { hp: 75, mat: 'metal', amt: 20 },
      streetlight: { hp: 110, mat: 'metal', amt: 35 },
      container: { hp: 320, mat: 'metal', amt: 95 },
      ac_unit: { hp: 100, mat: 'metal', amt: 40 },
    };
    const cfg = matMap[kind];
    props.push({
      id: `prop_${propIdCounter++}`,
      kind,
      x: (gx + offX) * GRID_X,
      y: gy * GRID_Y + 0.05,
      z: (gz + offZ) * GRID_Z,
      rotY,
      hp: cfg.hp,
      maxHp: cfg.hp,
      yieldMat: cfg.mat,
      yieldAmount: cfg.amt,
      opened: false,
    });
  };

  const doorTiles = [false, false, false, false, true, false, false, true, false];
  const windowTiles = [false, false, false, false, true, false, false, false, false];
  const archTiles = [false, false, false, false, true, false, true, true, true];
  const lowWallTiles = [true, true, true, true, true, true, false, false, false];

  const buildStructure = (opts: {
    gx0: number;
    gy0: number;
    gz0: number;
    w: number;
    d: number;
    floors: number;
    wallMat: MaterialType;
    floorMat: MaterialType;
    roofType: 'flat' | 'cones' | 'clock_spire';
    tint?: number;
    roofTint?: number;
    parapet?: boolean;
    garageBay?: boolean;
    rooftopAc?: boolean;
    sparseProps?: boolean;
  }) => {
    const {
      gx0,
      gy0,
      gz0,
      w,
      d,
      floors,
      wallMat,
      floorMat,
      roofType,
      tint = 0xf4f1ec,
      roofTint = 0x8a929b,
      parapet = false,
      garageBay = false,
      rooftopAc = false,
      sparseProps = false,
    } = opts;

    for (let fl = 0; fl < floors; fl++) {
      const gy = gy0 + fl;
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < d; z++) {
          const isStairHole = fl > 0 && w >= 2 && d >= 2 && x === w - 1 && z === d - 1;
          if (!isStairHole) {
            addPiece(gx0 + x, gy, gz0 + z, 'floor', 0, floorMat, undefined, 'full', 0xeae6de);
          }
        }
      }

      for (let x = 0; x < w; x++) {
        const isFrontDoor = fl === 0 && x === Math.floor(w / 2);
        const isBay = garageBay && fl === 0 && x === 0;
        const isWin = fl > 0 && x % 2 === 0;
        addPiece(
          gx0 + x,
          gy,
          gz0,
          'wall',
          0,
          wallMat,
          isBay ? archTiles : isFrontDoor ? doorTiles : isWin ? windowTiles : undefined,
          isBay ? 'arch' : isFrontDoor ? 'door_center' : isWin ? 'window_center' : 'full',
          tint,
        );
        const isBackDoor = fl === 0 && x === Math.floor(w / 2);
        addPiece(
          gx0 + x,
          gy,
          gz0 + d - 1,
          'wall',
          2,
          wallMat,
          isBackDoor ? doorTiles : isWin ? windowTiles : undefined,
          isBackDoor ? 'door_center' : isWin ? 'window_center' : 'full',
          tint,
        );
      }

      for (let z = 0; z < d; z++) {
        const isWin = fl > 0 && z % 2 === 0;
        addPiece(
          gx0,
          gy,
          gz0 + z,
          'wall',
          1,
          wallMat,
          isWin ? windowTiles : undefined,
          isWin ? 'window_center' : 'full',
          tint,
        );
        addPiece(
          gx0 + w - 1,
          gy,
          gz0 + z,
          'wall',
          3,
          wallMat,
          isWin ? windowTiles : undefined,
          isWin ? 'window_center' : 'full',
          tint,
        );
      }

      if (fl < floors - 1 && w >= 2 && d >= 2) {
        addPiece(gx0 + w - 1, gy, gz0 + d - 1, 'ramp', 0, 'wood', undefined, 'full', 0xe8e2d8);
      }

      if (fl === 0) {
        if (!sparseProps) {
          addProp('couch', gx0, gy, gz0, 0.35, 0.35, 0);
          addProp('slurp_barrel', gx0, gy, gz0 + d - 1, 0.32, 0.72, 0);
        }
        addProp('ammo_box', gx0 + w - 1, gy, gz0, 0.72, 0.3, 1.2);
      } else if (fl === floors - 1) {
        if (!sparseProps) {
          addProp('bed', gx0, gy, gz0, 0.45, 0.4, Math.PI * 0.5);
        }
        addProp('chest', gx0, gy, gz0 + d - 1, 0.45, 0.55, 0.5);
      }
    }

    const roofGy = gy0 + floors;
    for (let x = 0; x < w; x++) {
      for (let z = 0; z < d; z++) {
        if (roofType === 'flat') {
          addPiece(gx0 + x, roofGy, gz0 + z, 'floor', 0, 'metal', undefined, 'full', 0xcfd4d9);
        } else if (roofType === 'cones') {
          addPiece(gx0 + x, roofGy, gz0 + z, 'floor', 0, 'wood', undefined, 'full', 0xe2dcd2);
          addPiece(gx0 + x, roofGy, gz0 + z, 'cone', 0, 'brick', undefined, 'full', roofTint);
        } else {
          addPiece(gx0 + x, roofGy, gz0 + z, 'floor', 0, 'metal', undefined, 'full', 0xbec5cc);
          addPiece(gx0 + x, roofGy, gz0 + z, 'cone', 0, 'metal', undefined, 'full', 0x6f7982);
        }
      }
    }

    if (roofType === 'flat' && parapet) {
      for (let x = 0; x < w; x++) {
        addPiece(gx0 + x, roofGy, gz0, 'wall', 0, wallMat, lowWallTiles, 'low_wall', tint);
        addPiece(gx0 + x, roofGy, gz0 + d - 1, 'wall', 2, wallMat, lowWallTiles, 'low_wall', tint);
      }
      for (let z = 0; z < d; z++) {
        addPiece(gx0, roofGy, gz0 + z, 'wall', 1, wallMat, lowWallTiles, 'low_wall', tint);
        addPiece(gx0 + w - 1, roofGy, gz0 + z, 'wall', 3, wallMat, lowWallTiles, 'low_wall', tint);
      }
    }

    if (roofType === 'flat' && rooftopAc) {
      addProp('ac_unit', gx0, roofGy, gz0, 0.4, 0.4, 0);
      if (w >= 3) addProp('ac_unit', gx0 + w - 1, roofGy, gz0 + d - 1, 0.6, 0.6, Math.PI * 0.5);
    }

    if (roofType === 'flat' && !sparseProps) {
      addProp('chest', gx0 + Math.floor(w / 2), roofGy, gz0 + Math.floor(d / 2), 0.5, 0.5, 0);
    }
  };

  const getPoi = (id: string) => POIS.find((p) => p.id === id)!;

  // =========================================================================
  // 1. TILTED TOWERS (-168, -136) -> 5-7 Story Urban Skyline + Clock Tower + Garage + Rooftop AC
  // =========================================================================
  const tilted = getPoi('tilted_towers');
  const tgx = Math.round(tilted.x / GRID_X);
  const tgy = Math.round(tilted.baseY / GRID_Y);
  const tgz = Math.round(tilted.z / GRID_Z);

  // 1a. Iconic 7-Story Red-Brick Clock Tower
  buildStructure({
    gx0: tgx - 7,
    gy0: tgy,
    gz0: tgz - 5,
    w: 2,
    d: 2,
    floors: 7,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'clock_spire',
    tint: 0xf0e0d4,
  });
  const clockTowerCenter = {
    x: (tgx - 6) * GRID_X,
    y: (tgy + 6) * GRID_Y + GRID_Y * 0.5,
    z: (tgz - 4) * GRID_Z,
  };

  // 1b. 6-Story Central Office Tower (garage bay + rooftop AC units)
  buildStructure({
    gx0: tgx - 2,
    gy0: tgy,
    gz0: tgz - 4,
    w: 4,
    d: 3,
    floors: 6,
    wallMat: 'metal',
    floorMat: 'metal',
    roofType: 'flat',
    tint: 0xdce4ec,
    parapet: true,
    garageBay: true,
    rooftopAc: true,
  });

  // 1c. 5-Story East High-Rise Apartments (warm brick)
  buildStructure({
    gx0: tgx + 4,
    gy0: tgy,
    gz0: tgz - 4,
    w: 3,
    d: 3,
    floors: 5,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'flat',
    tint: 0xf4e6da,
    parapet: true,
    rooftopAc: true,
  });

  // 1d. 5-Story North-West Brick Apartments
  buildStructure({
    gx0: tgx - 7,
    gy0: tgy,
    gz0: tgz - 10,
    w: 3,
    d: 3,
    floors: 5,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'flat',
    tint: 0xe6d6c8,
    parapet: true,
    rooftopAc: true,
    sparseProps: true,
  });

  // 1e. 4-Story North-East Steel Offices
  buildStructure({
    gx0: tgx + 4,
    gy0: tgy,
    gz0: tgz - 9,
    w: 3,
    d: 3,
    floors: 4,
    wallMat: 'metal',
    floorMat: 'metal',
    roofType: 'flat',
    tint: 0xcad6e2,
    parapet: true,
    rooftopAc: true,
    sparseProps: true,
  });

  // 1f. 4-Story South Twin Apartments
  buildStructure({
    gx0: tgx - 3,
    gy0: tgy,
    gz0: tgz + 2,
    w: 3,
    d: 2,
    floors: 4,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'flat',
    tint: 0xe8ded3,
    parapet: true,
    rooftopAc: true,
  });

  // 1g. 3-Story South-West Corner Lofts
  buildStructure({
    gx0: tgx - 8,
    gy0: tgy,
    gz0: tgz + 2,
    w: 3,
    d: 3,
    floors: 3,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'flat',
    tint: 0xdccac0,
    parapet: true,
    sparseProps: true,
  });

  // 1h. 3-Story Corner Pawn & Market
  buildStructure({
    gx0: tgx + 3,
    gy0: tgy,
    gz0: tgz + 2,
    w: 2,
    d: 2,
    floors: 3,
    wallMat: 'wood',
    floorMat: 'wood',
    roofType: 'flat',
    tint: 0xefe7da,
    parapet: true,
  });

  // 1i. 2-Story Parking & Service Garage (arched bay)
  buildStructure({
    gx0: tgx + 6,
    gy0: tgy,
    gz0: tgz + 2,
    w: 3,
    d: 2,
    floors: 2,
    wallMat: 'metal',
    floorMat: 'metal',
    roofType: 'flat',
    tint: 0xd0d8e0,
    garageBay: true,
    sparseProps: true,
  });

  // Tilted Streetlights, Parked Cars & Supply Drums
  addProp('car', tgx - 3, tgy, tgz, 0.5, 0.5, 0.05);
  addProp('car', tgx + 2, tgy, tgz + 1, 0.5, 0.5, Math.PI * 0.5);
  addProp('car', tgx + 3, tgy, tgz - 5, 0.5, 0.5, 0);
  addProp('car', tgx - 4, tgy, tgz - 7, 0.5, 0.5, Math.PI * 0.5);
  addProp('car', tgx + 1, tgy, tgz + 5, 0.5, 0.5, 0.14);
  addProp('streetlight', tgx - 4, tgy, tgz - 1, 0.2, 0.2, 0);
  addProp('streetlight', tgx + 2, tgy, tgz - 1, 0.8, 0.2, Math.PI);
  addProp('streetlight', tgx - 4, tgy, tgz + 1, 0.2, 0.8, 0);
  addProp('streetlight', tgx + 2, tgy, tgz + 5, 0.8, 0.5, Math.PI);
  addProp('slurp_barrel', tgx + 2, tgy, tgz - 1, 0.35, 0.4, 0);
  addProp('slurp_barrel', tgx + 2, tgy, tgz - 1, 0.72, 0.4, 0);
  addProp('llama', tgx - 5, tgy, tgz + 1, 0.5, 0.5, 0.6);

  // =========================================================================
  // 2. MEGA MALL (184, -132) -> Wide 2-Story Shopping Strip, Loading Docks & Car-Filled Parking Lot
  // =========================================================================
  const mall = getPoi('mega_mall');
  const mgx = Math.round(mall.x / GRID_X);
  const mgy = Math.round(mall.baseY / GRID_Y);
  const mgz = Math.round(mall.z / GRID_Z);

  // 2a. Wide 2-Story Main Granite Exchange Anchor Store (North-East)
  buildStructure({
    gx0: mgx + 1,
    gy0: mgy,
    gz0: mgz - 6,
    w: 6,
    d: 3,
    floors: 2,
    wallMat: 'metal',
    floorMat: 'metal',
    roofType: 'flat',
    tint: 0xe6edf4,
    parapet: true,
    rooftopAc: true,
  });

  // 2b. 2-Story South Retail Strip & Arcade
  buildStructure({
    gx0: mgx + 1,
    gy0: mgy,
    gz0: mgz + 1,
    w: 5,
    d: 3,
    floors: 2,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'flat',
    tint: 0xefe0d2,
    parapet: true,
    rooftopAc: true,
  });

  // 2c. Loading Dock Warehouse (Rear East)
  buildStructure({
    gx0: mgx - 6,
    gy0: mgy,
    gz0: mgz - 6,
    w: 4,
    d: 2,
    floors: 2,
    wallMat: 'brick',
    floorMat: 'metal',
    roofType: 'flat',
    tint: 0xd9e0e6,
    garageBay: true,
    parapet: true,
    sparseProps: true,
  });

  // 2d. Burger & Diner Strip Shop (South-West)
  buildStructure({
    gx0: mgx - 6,
    gy0: mgy,
    gz0: mgz + 2,
    w: 4,
    d: 2,
    floors: 2,
    wallMat: 'wood',
    floorMat: 'wood',
    roofType: 'flat',
    tint: 0xf0e4d4,
    parapet: true,
  });

  // Car-Packed Granite Exchange Parking Lot + Loading Dock Crates & Streetlights
  addProp('car', mgx - 1, mgy, mgz - 3, 0.5, 0.5, 0);
  addProp('car', mgx - 1, mgy, mgz - 1, 0.5, 0.5, 0);
  addProp('car', mgx - 1, mgy, mgz + 1, 0.5, 0.5, 0.08);
  addProp('car', mgx - 3, mgy, mgz - 3, 0.5, 0.5, Math.PI);
  addProp('car', mgx - 3, mgy, mgz - 1, 0.5, 0.5, Math.PI);
  addProp('car', mgx - 3, mgy, mgz + 1, 0.5, 0.5, Math.PI + 0.1);
  addProp('car', mgx - 5, mgy, mgz - 1, 0.5, 0.5, Math.PI * 0.5);
  addProp('streetlight', mgx - 2, mgy, mgz - 2, 0.5, 0.5, 0);
  addProp('streetlight', mgx - 2, mgy, mgz + 2, 0.5, 0.5, Math.PI);
  addProp('crate', mgx + 6, mgy, mgz - 2, 0.4, 0.5, 0.1);
  addProp('crate', mgx + 6, mgy, mgz - 1, 0.6, 0.5, -0.2);
  addProp('slurp_barrel', mgx, mgy, mgz + 3, 0.35, 0.4, 0);
  addProp('slurp_barrel', mgx, mgy, mgz + 3, 0.72, 0.4, 0);

  // =========================================================================
  // 3. PLEASANT SUBURBS (-188, 148) -> 6 Suburban Multi-Story Homes, Garages, Fences & Central Park
  // =========================================================================
  const pleasant = getPoi('pleasant_suburbs');
  const pgx = Math.round(pleasant.x / GRID_X);
  const pgy = Math.round(pleasant.baseY / GRID_Y);
  const pgz = Math.round(pleasant.z / GRID_Z);

  buildStructure({
    gx0: pgx - 7,
    gy0: pgy,
    gz0: pgz - 6,
    w: 3,
    d: 3,
    floors: 2,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xf0e4da,
    roofTint: 0x6f767e,
    garageBay: true,
  });
  buildStructure({
    gx0: pgx + 4,
    gy0: pgy,
    gz0: pgz - 6,
    w: 3,
    d: 2,
    floors: 2,
    wallMat: 'wood',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xdce6ee,
    roofTint: 0x646c74,
    garageBay: true,
  });
  buildStructure({
    gx0: pgx - 8,
    gy0: pgy,
    gz0: pgz - 1,
    w: 3,
    d: 2,
    floors: 2,
    wallMat: 'wood',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xeee8dc,
    roofTint: 0x7b6a5e,
    sparseProps: true,
  });
  buildStructure({
    gx0: pgx + 5,
    gy0: pgy,
    gz0: pgz - 1,
    w: 3,
    d: 2,
    floors: 2,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xe6dcd2,
    roofTint: 0x6a7078,
    sparseProps: true,
  });
  buildStructure({
    gx0: pgx - 7,
    gy0: pgy,
    gz0: pgz + 4,
    w: 3,
    d: 2,
    floors: 2,
    wallMat: 'wood',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xebe2d0,
    roofTint: 0x746c62,
    garageBay: true,
  });
  buildStructure({
    gx0: pgx + 4,
    gy0: pgy,
    gz0: pgz + 4,
    w: 3,
    d: 3,
    floors: 2,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xeae0d6,
    roofTint: 0x666e76,
  });

  // Low suburban yard fences around park perimeter
  for (let fx = -3; fx <= 2; fx++) {
    addPiece(pgx + fx, pgy, pgz - 4, 'wall', 0, 'wood', lowWallTiles, 'low_wall', 0xe5dfd4);
  }
  addProp('chest', pgx, pgy, pgz - 5, 0.5, 0.5, 0);
  addProp('car', pgx - 3, pgy, pgz - 5, 0.5, 0.5, 0);
  addProp('car', pgx + 2, pgy, pgz + 5, 0.5, 0.5, Math.PI * 0.5);
  addProp('car', pgx - 4, pgy, pgz + 2, 0.5, 0.5, 0.08);
  addProp('streetlight', pgx - 3, pgy, pgz - 2, 0.5, 0.5, 0);
  addProp('streetlight', pgx + 3, pgy, pgz + 2, 0.5, 0.5, Math.PI);

  // =========================================================================
  // 4. SALTY TOWN (-8, 16) -> Tight Brick Town + Central Gas Station with 3 EXPLOSIVE Gas Pumps!
  // =========================================================================
  const salty = getPoi('salty_town');
  const stgx = Math.round(salty.x / GRID_X);
  const stgy = Math.round(salty.baseY / GRID_Y);
  const stgz = Math.round(salty.z / GRID_Z);

  // 4a. Central Gas Station Canopy (Open steel roof supported by corner pillars + 3 explosive fuel pumps!)
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 0; z++) {
      addPiece(stgx + x, stgy + 1, stgz + z, 'floor', 0, 'metal', undefined, 'full', 0xd6453b);
    }
  }
  // Gas station convenience store behind canopy
  buildStructure({
    gx0: stgx - 1,
    gy0: stgy,
    gz0: stgz - 3,
    w: 3,
    d: 2,
    floors: 1,
    wallMat: 'brick',
    floorMat: 'metal',
    roofType: 'flat',
    tint: 0xede5dc,
    parapet: true,
    garageBay: true,
  });

  // 3 EXPLOSIVE GAS PUMPS under the canopy! Shooting or pickaxing detonates them with AoE fireball!
  addProp('gas_pump', stgx - 1, stgy, stgz, 0.5, 0.5, 0);
  addProp('gas_pump', stgx, stgy, stgz, 0.5, 0.5, 0);
  addProp('gas_pump', stgx + 1, stgy, stgz, 0.5, 0.5, 0);
  addProp('car', stgx - 1, stgy, stgz + 1, 0.5, 0.5, Math.PI * 0.5);
  addProp('car', stgx + 1, stgy, stgz + 1, 0.5, 0.5, Math.PI * 0.5);

  // 4b. West Brick Townhouse (2-story)
  buildStructure({
    gx0: stgx - 6,
    gy0: stgy,
    gz0: stgz - 2,
    w: 3,
    d: 3,
    floors: 2,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xebdcd0,
    roofTint: 0x6f747b,
  });

  // 4c. East Brick Townhouse (2-story)
  buildStructure({
    gx0: stgx + 4,
    gy0: stgy,
    gz0: stgz - 2,
    w: 3,
    d: 3,
    floors: 2,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xe3d5c8,
    roofTint: 0x697078,
  });

  // 4d. South Brick Corner Pub (2-story)
  buildStructure({
    gx0: stgx - 2,
    gy0: stgy,
    gz0: stgz + 3,
    w: 4,
    d: 2,
    floors: 2,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'flat',
    tint: 0xdfd3c6,
    parapet: true,
    rooftopAc: true,
  });

  addProp('streetlight', stgx - 2, stgy, stgz + 2, 0.5, 0.5, 0);
  addProp('streetlight', stgx + 2, stgy, stgz + 2, 0.5, 0.5, Math.PI);
  addProp('slurp_barrel', stgx + 3, stgy, stgz - 2, 0.35, 0.5, 0);

  // =========================================================================
  // 5. HARBOR DOCKS (196, 164) -> Steel Warehouses, Stacked Shipping Containers, Waterfront Boardwalks
  // =========================================================================
  const harbor = getPoi('harbor_docks');
  const hgx = Math.round(harbor.x / GRID_X);
  const hgy = Math.round(harbor.baseY / GRID_Y);
  const hgz = Math.round(harbor.z / GRID_Z);

  // 5a. North Industrial Freight Warehouse (Steel & Brick)
  buildStructure({
    gx0: hgx - 5,
    gy0: hgy,
    gz0: hgz - 6,
    w: 5,
    d: 3,
    floors: 2,
    wallMat: 'metal',
    floorMat: 'metal',
    roofType: 'flat',
    tint: 0xd2dce6,
    garageBay: true,
    parapet: true,
    rooftopAc: true,
  });

  // 5b. West Customs & Port Office (Brick)
  buildStructure({
    gx0: hgx - 6,
    gy0: hgy,
    gz0: hgz + 1,
    w: 4,
    d: 3,
    floors: 3,
    wallMat: 'brick',
    floorMat: 'metal',
    roofType: 'flat',
    tint: 0xe6dbd2,
    parapet: true,
    rooftopAc: true,
  });

  // 5c. South Dockside Storage Shed
  buildStructure({
    gx0: hgx - 1,
    gy0: hgy,
    gz0: hgz + 3,
    w: 4,
    d: 2,
    floors: 1,
    wallMat: 'metal',
    floorMat: 'metal',
    roofType: 'flat',
    tint: 0xcbd5df,
    garageBay: true,
    sparseProps: true,
  });

  // Waterfront Wooden Boardwalk Piers extending east into the Harbor Bay!
  for (let px = 4; px <= 9; px++) {
    addPiece(hgx + px, hgy, hgz - 2, 'floor', 0, 'wood', undefined, 'full', 0xdacfb9);
    addPiece(hgx + px, hgy, hgz - 1, 'floor', 0, 'wood', undefined, 'full', 0xdacfb9);
    addPiece(hgx + px, hgy, hgz + 3, 'floor', 0, 'wood', undefined, 'full', 0xdacfb9);
  }
  addProp('chest', hgx + 9, hgy, hgz - 1, 0.5, 0.5, Math.PI);
  addProp('chest', hgx + 8, hgy, hgz + 3, 0.5, 0.5, Math.PI);

  // Stacked Shipping Containers across the container yard
  addProp('container', hgx + 1, hgy, hgz - 2, 0.5, 0.5, 0);
  addProp('container', hgx + 2, hgy, hgz - 2, 0.5, 0.5, 0);
  addProp('container', hgx + 1, hgy + 1, hgz - 2, 0.5, 0.5, 0.04); // Stacked upper container!
  addProp('container', hgx + 1, hgy, hgz + 0, 0.5, 0.5, Math.PI * 0.5);
  addProp('container', hgx + 3, hgy, hgz + 0, 0.5, 0.5, Math.PI * 0.5);
  addProp('container', hgx + 3, hgy + 1, hgz + 0, 0.5, 0.5, Math.PI * 0.5);
  addProp('car', hgx - 1, hgy, hgz - 1, 0.5, 0.5, 0.12);
  addProp('crate', hgx + 4, hgy, hgz - 1, 0.4, 0.5, 0);
  addProp('slurp_barrel', hgx + 4, hgy, hgz + 2, 0.4, 0.4, 0);
  addProp('slurp_barrel', hgx + 4, hgy, hgz + 2, 0.7, 0.4, 0);
  addProp('streetlight', hgx, hgy, hgz - 3, 0.5, 0.5, 0);
  addProp('streetlight', hgx + 3, hgy, hgz + 2, 0.5, 0.5, Math.PI);

  // =========================================================================
  // 6. LOOT LAKE (-4, -176) -> Central Island Manor, Boathouses & Wooden Piers Over Turquoise Water
  // =========================================================================
  const lake = getPoi('loot_lake');
  const lgx = Math.round(lake.x / GRID_X);
  const lgy = Math.round(lake.baseY / GRID_Y);
  const lgz = Math.round(lake.z / GRID_Z);

  // 6a. Iconic 3-Story Lake Island Manor
  buildStructure({
    gx0: lgx - 2,
    gy0: lgy,
    gz0: lgz - 2,
    w: 4,
    d: 4,
    floors: 3,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xf2ece2,
    roofTint: 0x4c5e72,
  });

  // 6b. East Lakeside Boathouse
  buildStructure({
    gx0: lgx + 4,
    gy0: lgy,
    gz0: lgz - 1,
    w: 2,
    d: 2,
    floors: 1,
    wallMat: 'wood',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xdccbb2,
    roofTint: 0x5c6874,
    garageBay: true,
  });

  // 6c. West Dockside Caretaker Cabin
  buildStructure({
    gx0: lgx - 6,
    gy0: lgy,
    gz0: lgz - 1,
    w: 2,
    d: 2,
    floors: 2,
    wallMat: 'wood',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xe6dac4,
    roofTint: 0x62584c,
    sparseProps: true,
  });

  // Wooden Boardwalk Piers radiating into Glasswater Lake (North & South boat landings)
  for (let pz = 3; pz <= 7; pz++) {
    addPiece(lgx - 1, lgy, lgz + pz, 'floor', 0, 'wood', undefined, 'full', 0xd6c3a4);
    addPiece(lgx, lgy, lgz + pz, 'floor', 0, 'wood', undefined, 'full', 0xd6c3a4);
  }
  for (let pz = -8; pz <= -4; pz++) {
    addPiece(lgx - 1, lgy, lgz + pz, 'floor', 0, 'wood', undefined, 'full', 0xd6c3a4);
    addPiece(lgx, lgy, lgz + pz, 'floor', 0, 'wood', undefined, 'full', 0xd6c3a4);
  }
  addProp('chest', lgx, lgy, lgz + 7, 0.5, 0.5, Math.PI);
  addProp('chest', lgx - 1, lgy, lgz - 8, 0.5, 0.5, 0);
  addProp('ammo_box', lgx + 3, lgy, lgz + 2, 0.5, 0.5, 0.4);
  addProp('slurp_barrel', lgx - 3, lgy, lgz + 2, 0.4, 0.4, 0);
  addProp('slurp_barrel', lgx - 3, lgy, lgz + 2, 0.72, 0.4, 0);
  addProp('crate', lgx + 2, lgy, lgz - 3, 0.5, 0.5, 0.2);
  addProp('streetlight', lgx - 2, lgy, lgz + 3, 0.5, 0.5, 0);
  addProp('streetlight', lgx + 2, lgy, lgz - 3, 0.5, 0.5, Math.PI);
  addProp('llama', lgx + 4, lgy, lgz + 3, 0.5, 0.5, 1.1);

  // =========================================================================
  // 7. DUSTY DEPOT (188, 24) -> Twin Industrial Steel Hangars, Freight Office & Cargo Yard
  // =========================================================================
  const dusty = getPoi('dusty_depot');
  const dgx = Math.round(dusty.x / GRID_X);
  const dgy = Math.round(dusty.baseY / GRID_Y);
  const dgz = Math.round(dusty.z / GRID_Z);

  // 7a. North Red Industrial Steel Hangar
  buildStructure({
    gx0: dgx - 6,
    gy0: dgy,
    gz0: dgz - 6,
    w: 5,
    d: 3,
    floors: 2,
    wallMat: 'metal',
    floorMat: 'metal',
    roofType: 'flat',
    tint: 0xd98a7c,
    garageBay: true,
    parapet: true,
    rooftopAc: true,
  });

  // 7b. Center Slate-Blue Industrial Steel Hangar
  buildStructure({
    gx0: dgx - 6,
    gy0: dgy,
    gz0: dgz - 1,
    w: 5,
    d: 3,
    floors: 2,
    wallMat: 'metal',
    floorMat: 'metal',
    roofType: 'flat',
    tint: 0x9eb4c8,
    garageBay: true,
    parapet: true,
    rooftopAc: true,
  });

  // 7c. South Ocher Warehouse Hangar
  buildStructure({
    gx0: dgx - 6,
    gy0: dgy,
    gz0: dgz + 4,
    w: 5,
    d: 3,
    floors: 2,
    wallMat: 'metal',
    floorMat: 'metal',
    roofType: 'flat',
    tint: 0xdac69e,
    garageBay: true,
    parapet: true,
    sparseProps: true,
  });

  // 7d. East 3-Story Freight Control Tower
  buildStructure({
    gx0: dgx + 3,
    gy0: dgy,
    gz0: dgz - 2,
    w: 3,
    d: 3,
    floors: 3,
    wallMat: 'brick',
    floorMat: 'metal',
    roofType: 'flat',
    tint: 0xe2dad0,
    parapet: true,
    rooftopAc: true,
  });

  // Cargo yard containers, crates, parked trucks & fuel pump
  addProp('container', dgx + 1, dgy, dgz - 5, 0.5, 0.5, 0);
  addProp('container', dgx + 1, dgy + 1, dgz - 5, 0.5, 0.5, 0.05);
  addProp('container', dgx + 1, dgy, dgz + 4, 0.5, 0.5, Math.PI * 0.5);
  addProp('container', dgx + 3, dgy, dgz + 4, 0.5, 0.5, Math.PI * 0.5);
  addProp('car', dgx + 1, dgy, dgz + 1, 0.5, 0.5, 0.12);
  addProp('car', dgx + 2, dgy, dgz - 3, 0.5, 0.5, Math.PI * 0.5);
  addProp('gas_pump', dgx + 4, dgy, dgz + 2, 0.5, 0.5, 0);
  addProp('crate', dgx, dgy, dgz - 2, 0.4, 0.5, 0);
  addProp('crate', dgx, dgy, dgz + 2, 0.6, 0.5, 0.3);
  addProp('slurp_barrel', dgx + 2, dgy, dgz + 2, 0.35, 0.5, 0);
  addProp('slurp_barrel', dgx + 2, dgy, dgz + 2, 0.72, 0.5, 0);
  addProp('chest', dgx + 1, dgy + 2, dgz - 5, 0.5, 0.5, 0);
  addProp('streetlight', dgx + 1, dgy, dgz - 1, 0.5, 0.5, 0);
  addProp('streetlight', dgx + 1, dgy, dgz + 3, 0.5, 0.5, Math.PI);

  // =========================================================================
  // 8. PARADISE PINES (-4, 204) -> Alpine Timber Lodge, 5-Story Ranger Tower & Forest Cabins
  // =========================================================================
  const pines = getPoi('paradise_pines');
  const ppgx = Math.round(pines.x / GRID_X);
  const ppgy = Math.round(pines.baseY / GRID_Y);
  const ppgz = Math.round(pines.z / GRID_Z);

  // 8a. Grand 3-Story Alpine Timber Lodge
  buildStructure({
    gx0: ppgx - 2,
    gy0: ppgy,
    gz0: ppgz - 5,
    w: 5,
    d: 3,
    floors: 3,
    wallMat: 'wood',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xdcc4a4,
    roofTint: 0x4b5c49,
  });

  // 8b. 5-Story Ranger Lookout Watchtower
  buildStructure({
    gx0: ppgx + 5,
    gy0: ppgy,
    gz0: ppgz - 4,
    w: 2,
    d: 2,
    floors: 5,
    wallMat: 'wood',
    floorMat: 'wood',
    roofType: 'flat',
    tint: 0xcfb492,
    parapet: true,
  });

  // 8c. West Pine Cabin
  buildStructure({
    gx0: ppgx - 7,
    gy0: ppgy,
    gz0: ppgz - 2,
    w: 3,
    d: 2,
    floors: 2,
    wallMat: 'wood',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xe2ccb0,
    roofTint: 0x556452,
  });

  // 8d. South-West Timber Cabin
  buildStructure({
    gx0: ppgx - 6,
    gy0: ppgy,
    gz0: ppgz + 3,
    w: 3,
    d: 2,
    floors: 2,
    wallMat: 'wood',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xd8c0a2,
    roofTint: 0x5d5248,
    sparseProps: true,
  });

  // 8e. South-East Gear & Outfitter Cabin
  buildStructure({
    gx0: ppgx + 3,
    gy0: ppgy,
    gz0: ppgz + 3,
    w: 3,
    d: 2,
    floors: 2,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'cones',
    tint: 0xe6ddd0,
    roofTint: 0x4f5e4e,
  });

  addProp('car', ppgx - 1, ppgy, ppgz + 1, 0.5, 0.5, 0.2);
  addProp('car', ppgx + 2, ppgy, ppgz + 1, 0.5, 0.5, Math.PI * 0.5);
  addProp('crate', ppgx, ppgy, ppgz + 3, 0.4, 0.5, 0.1);
  addProp('slurp_barrel', ppgx + 1, ppgy, ppgz + 3, 0.35, 0.4, 0);
  addProp('slurp_barrel', ppgx + 1, ppgy, ppgz + 3, 0.72, 0.4, 0);
  addProp('chest', ppgx, ppgy, ppgz + 5, 0.5, 0.5, 0);
  addProp('ammo_box', ppgx - 3, ppgy, ppgz + 2, 0.5, 0.5, 0.8);
  addProp('streetlight', ppgx - 2, ppgy, ppgz + 1, 0.5, 0.5, 0);
  addProp('streetlight', ppgx + 3, ppgy, ppgz, 0.5, 0.5, Math.PI);
  addProp('llama', ppgx - 4, ppgy, ppgz + 1, 0.5, 0.5, 0.35);

  // =========================================================================
  // 9. 4 ROADSIDE HIGHWAY OUTPOSTS & SUPPLY STOPS
  // =========================================================================
  for (let idx = 0; idx < ROAD_OUTPOSTS.length; idx++) {
    const op = ROAD_OUTPOSTS[idx];
    const ogx = Math.round(op.x / GRID_X);
    const ogy = Math.round(op.baseY / GRID_Y);
    const ogz = Math.round(op.z / GRID_Z);
    const isWatchtower = idx % 2 === 0;

    buildStructure({
      gx0: ogx - 1,
      gy0: ogy,
      gz0: ogz - 1,
      w: 2,
      d: 2,
      floors: isWatchtower ? 3 : 2,
      wallMat: isWatchtower ? 'wood' : 'brick',
      floorMat: 'wood',
      roofType: 'flat',
      tint: isWatchtower ? 0xdcc5a8 : 0xe8ded2,
      parapet: true,
      garageBay: !isWatchtower,
      sparseProps: true,
    });
    addProp('chest', ogx + 2, ogy, ogz, 0.5, 0.5, 0.5);
    addProp('ammo_box', ogx - 2, ogy, ogz, 0.5, 0.5, 0);
    addProp('car', ogx, ogy, ogz + 2, 0.5, 0.5, idx * 0.4);
    addProp(isWatchtower ? 'slurp_barrel' : 'gas_pump', ogx + 2, ogy, ogz + 2, 0.5, 0.5, 0);
    addProp('crate', ogx - 2, ogy, ogz + 1, 0.5, 0.5, 0.2);
  }

  // =========================================================================
  // 10. SPAWN ISLAND TACTICAL STAGING BASE (540, 540) -> baseY=6.4 (gy=2)
  // =========================================================================
  const sgx = Math.round(SPAWN_ISLAND_CENTER.x / GRID_X);
  const sgy = 2;
  const sgz = Math.round(SPAWN_ISLAND_CENTER.z / GRID_Z);

  buildStructure({
    gx0: sgx - 6,
    gy0: sgy,
    gz0: sgz - 4,
    w: 3,
    d: 2,
    floors: 2,
    wallMat: 'brick',
    floorMat: 'wood',
    roofType: 'flat',
    tint: 0xe5dfd6,
    parapet: true,
    sparseProps: true,
  });

  // Practice Ramp & Build Tower
  addPiece(sgx + 2, sgy, sgz - 3, 'floor', 0, 'wood', undefined, 'full', 0xe8e2d8);
  addPiece(sgx + 2, sgy, sgz - 3, 'ramp', 0, 'wood', undefined, 'full', 0xe8e2d8);
  addPiece(sgx + 2, sgy + 1, sgz - 4, 'floor', 0, 'wood', undefined, 'full', 0xe8e2d8);
  addPiece(sgx + 2, sgy + 1, sgz - 4, 'wall', 0, 'brick', windowTiles, 'window_center', 0xe8dfd6);
  addPiece(sgx + 3, sgy + 1, sgz - 4, 'floor', 0, 'metal', undefined, 'full', 0xd4dae0);
  addPiece(sgx + 3, sgy + 1, sgz - 4, 'ramp', 1, 'wood', undefined, 'full', 0xe8e2d8);
  addPiece(sgx + 3, sgy, sgz - 4, 'wall', 0, 'brick', doorTiles, 'door_center', 0xe8dfd6);
  addPiece(sgx + 3, sgy, sgz - 4, 'wall', 3, 'brick', undefined, 'full', 0xe8dfd6);

  addProp('llama', sgx - 2, sgy, sgz - 4, 0.5, 0.5, 0.45);
  addProp('target', sgx - 1, sgy, sgz - 5, 0.5, 0.5, 0.16);
  addProp('target', sgx + 1, sgy, sgz - 5, 0.5, 0.5, -0.14);
  addProp('chest', sgx - 2, sgy, sgz - 2, 0.5, 0.5, 0.35);
  addProp('gas_pump', sgx + 4, sgy, sgz - 2, 0.5, 0.5, -0.4);
  addProp('slurp_barrel', sgx - 3, sgy, sgz - 1, 0.35, 0.5, 0);
  addProp('car', sgx + 4, sgy, sgz + 1, 0.5, 0.5, 0.45);

  return {
    pieces: Array.from(pieceMap.values()),
    props,
    clockTowerCenter,
  };
}
