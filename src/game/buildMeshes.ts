import * as THREE from 'three';
import { BuildPieceData, getPieceWorldCenter } from './buildingLogic';
import { createBlueprintHologramMaterial } from './shaders';
import { BuildPieceType, GRID_X, GRID_Y, GRID_Z, MaterialType } from './types';

export interface BuildPieceCollider {
  type: BuildPieceType;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  // For ramps: slope direction vector in XZ
  rampDirX?: number;
  rampDirZ?: number;
  // Passable doorway / arch / floor cutout rects in local piece space
  hasDoorway?: boolean;
  doorCenterX?: number;
  doorCenterZ?: number;
  isEditedOpen?: boolean;
}

export interface BuildMeshHandle {
  group: THREE.Group;
  hitMeshes: THREE.Mesh[];
  collider: BuildPieceCollider;
  materialClone: THREE.MeshStandardMaterial;
}

const WALL_THICKNESS = 0.24;
const FLOOR_THICKNESS = 0.22;

// Shared immutable BufferGeometries so 2,000+ grid-aligned POI & player pieces use minimal GPU memory!
const SHARED_WALL_GEO = new THREE.BoxGeometry(GRID_X, GRID_Y, WALL_THICKNESS);
const SHARED_WALL_CELL_GEO = new THREE.BoxGeometry(GRID_X / 3 + 0.02, GRID_Y / 3 + 0.02, WALL_THICKNESS);
const SHARED_FLOOR_GEO = new THREE.BoxGeometry(GRID_X, FLOOR_THICKNESS, GRID_Z);
const SHARED_FLOOR_QUAD_GEO = new THREE.BoxGeometry(GRID_X * 0.5 + 0.02, FLOOR_THICKNESS, GRID_Z * 0.5 + 0.02);
const RAMP_DIAG = Math.hypot(GRID_X, GRID_Y);
const SHARED_RAMP_FULL_GEO = new THREE.BoxGeometry(GRID_X, 0.22, RAMP_DIAG);
const SHARED_RAMP_HALF_GEO = new THREE.BoxGeometry(GRID_X * 0.5, 0.22, RAMP_DIAG);
const SHARED_RAMP_RAIL_GEO = new THREE.BoxGeometry(0.14, 0.14, RAMP_DIAG);
const SHARED_CONE_GEO = (() => {
  const g = new THREE.ConeGeometry(GRID_X * Math.SQRT1_2, GRID_Y * 0.92, 4);
  g.rotateY(Math.PI * 0.25);
  return g;
})();

/**
 * Generates actual 3D geometry for any build piece including every 3x3 Wall edit
 * (windows, doors, arches, peanut-butter corners, half-walls, custom) and
 * 2x2 Floor/Ramp/Cone edits, plus Traps (Launch Pad & Cozy Campfire).
 */
export function buildPieceGeometryGroup(
  piece: BuildPieceData,
  baseMaterials: Record<MaterialType, THREE.MeshStandardMaterial>,
  castShadow: boolean,
): BuildMeshHandle {
  const group = new THREE.Group();
  const center = getPieceWorldCenter(piece);
  group.position.set(center.x, center.y, center.z);
  group.rotation.y = center.rotY;
  group.userData.pieceKey = piece.key;

  const mat = baseMaterials[piece.material].clone();
  if (piece.poiColor !== undefined) {
    mat.color.setHex(piece.poiColor);
  }
  const hitMeshes: THREE.Mesh[] = [];

  const addMesh = (geo: THREE.BufferGeometry, x: number, y: number, z: number, customMat?: THREE.Material) => {
    const mesh = new THREE.Mesh(geo, customMat ?? mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.userData.pieceKey = piece.key;
    group.add(mesh);
    hitMeshes.push(mesh);
    return mesh;
  };

  let hasDoorway = false;

  if (piece.type === 'wall') {
    const tiles = piece.editTiles.length === 9 ? piece.editTiles : Array(9).fill(false);
    const removedCount = tiles.filter(Boolean).length;

    if (removedCount === 0) {
      addMesh(SHARED_WALL_GEO, 0, 0, 0);
    } else {
      const cellW = GRID_X / 3;
      const cellH = GRID_Y / 3;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const idx = r * 3 + c;
          if (tiles[idx]) continue;
          const lx = (c - 1) * cellW;
          const ly = (1 - r) * cellH;
          addMesh(SHARED_WALL_CELL_GEO, lx, ly, 0);
        }
      }
      if ((tiles[4] && tiles[7]) || (tiles[3] && tiles[6]) || (tiles[5] && tiles[8]) || (tiles[6] && tiles[7] && tiles[8])) {
        hasDoorway = true;
      }
    }
  } else if (piece.type === 'floor') {
    const tiles = piece.editTiles.length === 4 ? piece.editTiles : [false, false, false, false];
    const removedCount = tiles.filter(Boolean).length;
    if (removedCount === 0) {
      addMesh(SHARED_FLOOR_GEO, 0, 0, 0);
    } else {
      const halfX = GRID_X * 0.5;
      const halfZ = GRID_Z * 0.5;
      const offsets: [number, number][] = [
        [-halfX * 0.5, -halfZ * 0.5],
        [halfX * 0.5, -halfZ * 0.5],
        [-halfX * 0.5, halfZ * 0.5],
        [halfX * 0.5, halfZ * 0.5],
      ];
      for (let i = 0; i < 4; i++) {
        if (tiles[i]) continue;
        addMesh(SHARED_FLOOR_QUAD_GEO, offsets[i][0], 0, offsets[i][1]);
      }
    }
  } else if (piece.type === 'ramp') {
    const slopeAngle = Math.atan2(GRID_Y, GRID_X);
    const isHalf = piece.editShape === 'half_left' || piece.editShape === 'half_right';
    const widthScale = isHalf ? 0.5 : 1.0;
    const xShift = piece.editShape === 'half_left' ? -GRID_X * 0.25 : piece.editShape === 'half_right' ? GRID_X * 0.25 : 0;

    const rampMesh = addMesh(isHalf ? SHARED_RAMP_HALF_GEO : SHARED_RAMP_FULL_GEO, xShift, 0, 0);
    rampMesh.rotation.x = slopeAngle;
    const rail = addMesh(SHARED_RAMP_RAIL_GEO, xShift - GRID_X * widthScale * 0.46, 0.14, 0);
    rail.rotation.x = slopeAngle;
    const rail2 = addMesh(SHARED_RAMP_RAIL_GEO, xShift + GRID_X * widthScale * 0.46, 0.14, 0);
    rail2.rotation.x = slopeAngle;
  } else if (piece.type === 'cone') {
    const tiles = piece.editTiles.length === 4 ? piece.editTiles : [false, false, false, false];
    const lifted = tiles.filter(Boolean).length;
    if (lifted === 2) {
      const slopeAngle = Math.atan2(GRID_Y, GRID_X);
      const rampMesh = addMesh(SHARED_RAMP_FULL_GEO, 0, 0, 0);
      rampMesh.rotation.x = slopeAngle;
    } else {
      addMesh(SHARED_CONE_GEO, 0, -GRID_Y * 0.04, 0);
    }
  } else if (piece.type === 'trap') {
    if (piece.trapSubType === 'campfire') {
      const stoneMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.92 });
      const logMat = new THREE.MeshStandardMaterial({ color: 0x634025, roughness: 0.88 });
      const fireMat = new THREE.MeshBasicMaterial({ color: 0xe67e22 });
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.22, 10), stoneMat);
      ring.position.y = 0.11;
      const log1 = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.3, 6), logMat);
      log1.rotation.z = Math.PI * 0.5;
      log1.position.y = 0.26;
      const log2 = log1.clone();
      log2.rotation.y = Math.PI * 0.5;
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.88, 7), fireMat);
      flame.position.y = 0.62;
      flame.name = 'campfire_flame';
      group.add(ring, log1, log2, flame);
      hitMeshes.push(ring);
    } else {
      // Grounded tactical hydraulic launch pad
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x262c33, roughness: 0.48, metalness: 0.68 });
      const padMat = new THREE.MeshStandardMaterial({
        color: 0x3f6e8c,
        emissive: 0x1e4a66,
        emissiveIntensity: 0.25,
        roughness: 0.42,
        metalness: 0.45,
      });
      const base = addMesh(new THREE.BoxGeometry(GRID_X * 0.88, 0.16, GRID_Z * 0.88), 0, 0.08, 0, frameMat);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.55, 0.14, 16), padMat);
      disc.position.y = 0.18;
      disc.userData.pieceKey = piece.key;
      group.add(disc);
      hitMeshes.push(base, disc);
    }
  }

  const collider = computePieceCollider(piece, hasDoorway);
  return { group, hitMeshes, collider, materialClone: mat };
}

export function computePieceCollider(piece: BuildPieceData, hasDoorway = false): BuildPieceCollider {
  const c = getPieceWorldCenter(piece);
  const halfX = GRID_X * 0.5;
  const halfY = GRID_Y * 0.5;
  const halfZ = GRID_Z * 0.5;

  if (piece.type === 'wall') {
    const isAlongX = c.rotY === 0;
    const thick = WALL_THICKNESS * 0.6;
    return {
      type: 'wall',
      minX: c.x - (isAlongX ? halfX : thick),
      maxX: c.x + (isAlongX ? halfX : thick),
      minY: c.y - halfY,
      maxY: c.y + halfY,
      minZ: c.z - (isAlongX ? thick : halfZ),
      maxZ: c.z + (isAlongX ? thick : halfZ),
      hasDoorway,
      doorCenterX: c.x,
      doorCenterZ: c.z,
      isEditedOpen: piece.editShape === 'low_wall' || piece.editShape === 'arch' || hasDoorway,
    };
  }

  if (piece.type === 'floor' || piece.type === 'trap') {
    return {
      type: piece.type,
      minX: c.x - halfX,
      maxX: c.x + halfX,
      minY: c.y - FLOOR_THICKNESS * 0.5,
      maxY: c.y + FLOOR_THICKNESS * 0.5,
      minZ: c.z - halfZ,
      maxZ: c.z + halfZ,
      isEditedOpen: piece.editTiles.some(Boolean),
    };
  }

  const dirX = -Math.sin(c.rotY);
  const dirZ = -Math.cos(c.rotY);
  return {
    type: piece.type,
    minX: c.x - halfX,
    maxX: c.x + halfX,
    minY: c.y - halfY,
    maxY: c.y + halfY,
    minZ: c.z - halfZ,
    maxZ: c.z + halfZ,
    rampDirX: dirX,
    rampDirZ: dirZ,
  };
}

/**
 * Creates the pulsing translucent GLSL Blueprint Hologram ghost mesh shown in Build Mode.
 */
export function createBlueprintPreviewGroup(): {
  group: THREE.Group;
  setPieceType: (type: BuildPieceType) => void;
  setValid: (valid: boolean) => void;
  updateTime: (time: number) => void;
} {
  const group = new THREE.Group();
  const mat = createBlueprintHologramMaterial();
  const edgeMat = new THREE.LineBasicMaterial({ color: 0xbae6fd });

  const meshes: Record<BuildPieceType, THREE.Group> = {
    wall: new THREE.Group(),
    floor: new THREE.Group(),
    ramp: new THREE.Group(),
    cone: new THREE.Group(),
    trap: new THREE.Group(),
  };

  const addPreview = (target: THREE.Group, geo: THREE.BufferGeometry, rotX = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = rotX;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
    edges.rotation.x = rotX;
    target.add(m, edges);
  };

  addPreview(meshes.wall, new THREE.BoxGeometry(GRID_X, GRID_Y, WALL_THICKNESS));
  addPreview(meshes.floor, new THREE.BoxGeometry(GRID_X, FLOOR_THICKNESS, GRID_Z));
  addPreview(meshes.ramp, new THREE.BoxGeometry(GRID_X, 0.2, Math.hypot(GRID_X, GRID_Y)), Math.atan2(GRID_Y, GRID_X));
  const coneGeo = new THREE.ConeGeometry(GRID_X * Math.SQRT1_2, GRID_Y * 0.92, 4);
  coneGeo.rotateY(Math.PI * 0.25);
  addPreview(meshes.cone, coneGeo);
  addPreview(meshes.trap, new THREE.CylinderGeometry(1.5, 1.5, 0.2, 16));

  for (const key of Object.keys(meshes) as BuildPieceType[]) {
    meshes[key].visible = key === 'wall';
    group.add(meshes[key]);
  }

  return {
    group,
    setPieceType: (type) => {
      for (const key of Object.keys(meshes) as BuildPieceType[]) {
        meshes[key].visible = key === type;
      }
    },
    setValid: (valid) => {
      mat.uniforms.uColor.value.setHex(valid ? 0x38bdf8 : 0xef4444);
      edgeMat.color.setHex(valid ? 0xbae6fd : 0xfca5a5);
    },
    updateTime: (time) => {
      mat.uniforms.uTime.value = time;
    },
  };
}

/**
 * Creates the 3D Edit Mode interactive tile grid (3x3 for walls, 2x2 for floors/ramps/cones)
 */
export function createEditGridOverlay(): {
  group: THREE.Group;
  tileMeshes: THREE.Mesh[];
  sync: (piece: BuildPieceData, tiles: boolean[], isEnemy: boolean) => void;
} {
  const group = new THREE.Group();
  group.visible = false;
  const tileMeshes: THREE.Mesh[] = [];

  const solidMat = new THREE.MeshBasicMaterial({
    color: 0x3b82a6,
    transparent: true,
    opacity: 0.58,
    side: THREE.DoubleSide,
    depthTest: false,
  });
  const selectedMat = new THREE.MeshBasicMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthTest: false,
  });
  const enemyMat = new THREE.MeshBasicMaterial({
    color: 0xb93c3c,
    transparent: true,
    opacity: 0.5,
    side: THREE.DoubleSide,
    depthTest: false,
  });

  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), solidMat);
    m.renderOrder = 20;
    m.userData.editTileIndex = i;
    group.add(m);
    tileMeshes.push(m);
  }

  const sync = (piece: BuildPieceData, tiles: boolean[], isEnemy: boolean) => {
    const c = getPieceWorldCenter(piece);
    group.position.set(c.x, c.y, c.z);
    group.rotation.set(0, c.rotY, 0);
    group.visible = true;

    if (piece.type === 'wall') {
      const cw = (GRID_X / 3) * 0.88;
      const ch = (GRID_Y / 3) * 0.88;
      for (let i = 0; i < 9; i++) {
        const m = tileMeshes[i];
        m.visible = true;
        const r = Math.floor(i / 3);
        const col = i % 3;
        m.position.set((col - 1) * (GRID_X / 3), (1 - r) * (GRID_Y / 3), 0.16);
        m.rotation.set(0, 0, 0);
        m.scale.set(cw, ch, 1);
        m.material = isEnemy ? enemyMat : tiles[i] ? selectedMat : solidMat;
      }
    } else {
      const cw = (GRID_X / 2) * 0.86;
      const cz = (GRID_Z / 2) * 0.86;
      const offsets: [number, number][] = [
        [-GRID_X * 0.25, -GRID_Z * 0.25],
        [GRID_X * 0.25, -GRID_Z * 0.25],
        [-GRID_X * 0.25, GRID_Z * 0.25],
        [GRID_X * 0.25, GRID_Z * 0.25],
      ];
      for (let i = 0; i < 9; i++) {
        const m = tileMeshes[i];
        if (i >= 4) {
          m.visible = false;
          continue;
        }
        m.visible = true;
        m.position.set(offsets[i][0], 0.24, offsets[i][1]);
        m.rotation.set(-Math.PI * 0.5, 0, 0);
        m.scale.set(cw, cz, 1);
        m.material = isEnemy ? enemyMat : tiles[i] ? selectedMat : solidMat;
      }
    }
  };

  return { group, tileMeshes, sync };
}
