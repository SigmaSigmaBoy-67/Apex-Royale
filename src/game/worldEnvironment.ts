import * as THREE from 'three';
import {
  BRIDGES,
  getBiomeSample,
  getTerrainHeight,
} from './terrain';
import {
  createSkyDomeMaterial,
  createStormWallMaterial,
  createWaterShaderMaterial,
  ProceduralTexturePack,
} from './shaders';
import {
  ISLAND_SIZE,
  POIS,
  RARITY_CONFIG,
  Rarity,
  SPAWN_ISLAND_CENTER,
  SPAWN_ISLAND_RADIUS,
  WATER_LEVEL,
  WeaponKind,
} from './types';

export interface WorldEnvironment {
  terrainMesh: THREE.Mesh;
  waterMesh: THREE.Mesh;
  waterMaterial: THREE.ShaderMaterial;
  stormMesh: THREE.Mesh;
  stormMaterial: THREE.ShaderMaterial;
  skyMesh: THREE.Mesh;
  grassMesh: THREE.InstancedMesh;
  treeTrunks: THREE.InstancedMesh;
  treeCanopies: THREE.InstancedMesh;
  rocksMesh: THREE.InstancedMesh;
  update: (
    time: number,
    stormCenterX: number,
    stormCenterZ: number,
    stormRadius: number,
    camX?: number,
    camZ?: number,
    showStorm?: boolean,
    inStorm?: boolean,
    playerY?: number,
  ) => void;
  setGrassDensity: (density: 'low' | 'medium' | 'high') => void;
  dispose: () => void;
}

export interface FloorLootItem {
  id: string;
  kind: WeaponKind;
  rarity: Rarity;
  count: number;
  x: number;
  y: number;
  z: number;
  mesh: THREE.Group;
  collected: boolean;
}

function mergeSimpleGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  let offset = 0;
  for (const g of nonIndexed) {
    g.computeVertexNormals();
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    positions.set(pos.array as Float32Array, offset * 3);
    normals.set(norm.array as Float32Array, offset * 3);
    if (g.attributes.uv) uvs.set(g.attributes.uv.array as Float32Array, offset * 2);
    offset += pos.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return out;
}

function createPineCanopyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  let seed = 4393;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const colors = ['#596747', '#79825b', '#9a9c73', '#6c7951', '#404b36', '#aab08a'];

  for (let level = 0; level < 28; level++) {
    const y = 438 - level * 14.8;
    const height = level / 28;
    for (const side of [-1, 1]) {
      const length = (20 + 118 * (1 - height) ** 0.66) * (0.68 + random() * 0.32);
      for (let needle = 0; needle < 150; needle++) {
        const progress = random();
        const x = 160 + side * (progress * length + (random() - 0.5) * 10);
        const curl = Math.sin(progress * Math.PI) * 16;
        const dy = y + progress * (24 - 35 * height) - curl + (random() - 0.5) * (18 - progress * 8);
        ctx.strokeStyle = colors[Math.floor(random() * colors.length)];
        ctx.lineWidth = 1.25 + random() * 2.2;
        ctx.beginPath();
        ctx.moveTo(x, dy);
        ctx.lineTo(x + side * (4 + random() * 12), dy - 3 - random() * 7);
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds the 450m x 450m City-Heavy Battle Royale Island + Detached Spawn Island:
 * - Golden-Hour GLSL Sky Dome + drifting cumulus cloud banks
 * - Urban asphalt plazas & crosswalks across Westhaven, Granite Exchange, Juniper Crossing & Breakwater Port
 * - Iconic Landmarks: Tilted Clock Tower faces, Granite Exchange Neon Billboard, Briarwood Soccer Pitch,
 *   and Breakwater Port Industrial Gantry Cranes
 * - Custom GLSL Water (ripples, Fresnel, depth gradient, shoreline foam) & Storm Wall + Storm Rain Streaks
 */
export function createWorldEnvironment(
  scene: THREE.Scene,
  sunDir: THREE.Vector3,
  texPack: ProceduralTexturePack,
  clockTowerCenter: { x: number; y: number; z: number },
  castShadow: boolean,
): WorldEnvironment {
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Golden-Hour GLSL Sky Dome + High-Altitude Cloud Banks (scaled for 900m island)
  const skyGeo = new THREE.SphereGeometry(2250, 28, 18);
  const skyMat = createSkyDomeMaterial(sunDir);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyMesh);
  disposables.push(skyGeo, skyMat);

  // 2. Main 900m x 900m Battle Royale Island PBR Terrain Mesh (168x168 grid)
  const segs = 168;
  const terrainGeo = new THREE.PlaneGeometry(ISLAND_SIZE + 120, ISLAND_SIZE + 120, segs, segs);
  terrainGeo.rotateX(-Math.PI * 0.5);
  const pos = terrainGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cTmp = new THREE.Color();
  const uplandTint = new THREE.Color(0xa4aa86);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const sample = getBiomeSample(x, z);
    pos.setY(i, sample.height);

    if (sample.road > 0.32 && !sample.isWater) {
      cTmp.setHex(0x525860); // Paved urban highway asphalt
    } else if (sample.height < -0.5) {
      cTmp.setHex(0x9b8f78); // Submerged coastal sand
    } else if (sample.isBeach) {
      cTmp.setHex(0xe2d2b2); // Golden beach sand
    } else if (sample.slope > 0.46) {
      cTmp.setHex(0x7c8085); // Stratified cliff rock
    } else if (sample.poiId === 'pleasant_suburbs' || sample.poiId === 'paradise_pines' || sample.poiId === 'loot_lake') {
      cTmp.setHex(sample.poiId === 'paradise_pines' ? 0xb4ca92 : 0xc8dca4); // Manicured lawns & alpine pine turf
    } else if (sample.isPoiPad) {
      cTmp.setHex(0x969ca2); // Urban concrete/earth base under cities
    } else {
      const hBlend = Math.min(1, Math.max(0, (sample.height - 4) / 22));
      cTmp.setHex(0xd1d6b9).lerp(uplandTint, hBlend);
      cTmp.multiplyScalar(0.94 + 0.06 * Math.sin(x * 0.08 + z * 0.03) * Math.sin(z * 0.1));
    }

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: texPack.terrain.map,
    bumpMap: texPack.terrain.bumpMap,
    bumpScale: 0.065,
    roughnessMap: texPack.terrain.roughnessMap,
    vertexColors: true,
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // 3. Detached Spawn Island Terrain + Concrete Apron
  const spawnGeo = new THREE.PlaneGeometry(SPAWN_ISLAND_RADIUS * 2.6, SPAWN_ISLAND_RADIUS * 2.6, 36, 36);
  spawnGeo.rotateX(-Math.PI * 0.5);
  const sPos = spawnGeo.attributes.position;
  const sCols = new Float32Array(sPos.count * 3);
  for (let i = 0; i < sPos.count; i++) {
    const wx = sPos.getX(i) + SPAWN_ISLAND_CENTER.x;
    const wz = sPos.getZ(i) + SPAWN_ISLAND_CENTER.z;
    const h = getTerrainHeight(wx, wz);
    sPos.setY(i, h);
    cTmp.setHex(h < 2.2 ? 0xe0d0b0 : 0xcce0a6);
    sCols[i * 3] = cTmp.r;
    sCols[i * 3 + 1] = cTmp.g;
    sCols[i * 3 + 2] = cTmp.b;
  }
  spawnGeo.setAttribute('color', new THREE.BufferAttribute(sCols, 3));
  spawnGeo.computeVertexNormals();
  const spawnMesh = new THREE.Mesh(spawnGeo, terrainMat);
  spawnMesh.position.set(SPAWN_ISLAND_CENTER.x, 0, SPAWN_ISLAND_CENTER.z);
  spawnMesh.receiveShadow = true;
  scene.add(spawnMesh);
  disposables.push(spawnGeo);

  // Paired PBR Asphalt & Sidewalk Pavement Pads beneath ALL urban POIs
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: texPack.asphalt.map,
    bumpMap: texPack.asphalt.bumpMap,
    bumpScale: 0.08,
    roughnessMap: texPack.asphalt.roughnessMap,
    color: 0x8e959e,
    roughness: 0.88,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: texPack.asphalt.map,
    color: 0xbac2ca,
    roughness: 0.9,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const crosswalkMat = new THREE.MeshBasicMaterial({
    map: texPack.crosswalkMap,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  disposables.push(asphaltMat, concreteMat, crosswalkMat);

  const addUrbanPad = (x: number, y: number, z: number, w: number, d: number, mat: THREE.Material) => {
    const geo = new THREE.PlaneGeometry(w, d);
    geo.rotateX(-Math.PI * 0.5);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y + 0.03, z);
    m.receiveShadow = true;
    scene.add(m);
    disposables.push(geo);
  };

  const getPoi = (id: string) => POIS.find((p) => p.id === id)!;
  const tiltedPoi = getPoi('tilted_towers');
  const mallPoi = getPoi('mega_mall');
  const pleasantPoi = getPoi('pleasant_suburbs');
  const saltyPoi = getPoi('salty_town');
  const dustyPoi = getPoi('dusty_depot');
  const harborPoi = getPoi('harbor_docks');
  const lakePoi = getPoi('loot_lake');

  // Spawn Island concrete staging apron
  addUrbanPad(SPAWN_ISLAND_CENTER.x - 1, 6.4, SPAWN_ISLAND_CENTER.z - 2, 28, 26, concreteMat);
  // 1. Westhaven paved downtown street grid
  addUrbanPad(tiltedPoi.x + 2, tiltedPoi.baseY, tiltedPoi.z - 4, 72, 66, asphaltMat);
  // 2. Granite Exchange sprawling parking lot & retail plaza
  addUrbanPad(mallPoi.x + 2, mallPoi.baseY, mallPoi.z - 2, 64, 58, asphaltMat);
  // 4. Juniper Crossing brick town square & gas station forecourt
  addUrbanPad(saltyPoi.x, saltyPoi.baseY, saltyPoi.z, 54, 48, asphaltMat);
  // 5. Ironworks industrial asphalt cargo yard
  addUrbanPad(dustyPoi.x - 2, dustyPoi.baseY, dustyPoi.z, 62, 58, concreteMat);
  // 6. Breakwater Port concrete shipping container yard
  addUrbanPad(harborPoi.x - 4, harborPoi.baseY, harborPoi.z, 62, 54, concreteMat);

  // Crisp Urban Crosswalks at Westhaven, Granite Exchange, Juniper Crossing & Ironworks intersections
  const cwGeo = new THREE.PlaneGeometry(6.5, 4.2);
  cwGeo.rotateX(-Math.PI * 0.5);
  disposables.push(cwGeo);
  for (const [cx, cy, cz, rot] of [
    [tiltedPoi.x - 6, tiltedPoi.baseY + 0.06, tiltedPoi.z + 2, 0],
    [tiltedPoi.x + 6, tiltedPoi.baseY + 0.06, tiltedPoi.z - 4, Math.PI * 0.5],
    [saltyPoi.x, saltyPoi.baseY + 0.06, saltyPoi.z + 8, 0],
    [mallPoi.x - 8, mallPoi.baseY + 0.06, mallPoi.z, Math.PI * 0.5],
    [dustyPoi.x + 2, dustyPoi.baseY + 0.06, dustyPoi.z, Math.PI * 0.5],
  ]) {
    const cw = new THREE.Mesh(cwGeo, crosswalkMat);
    cw.position.set(cx, cy, cz);
    cw.rotation.y = rot;
    scene.add(cw);
  }

  // 4. Custom GLSL Water Shader Plane + Seamless Horizon Ocean Skirt (scaled for 900m island + Spawn Island)
  const waterGeo = new THREE.PlaneGeometry(2400, 2400, 144, 144);
  waterGeo.rotateX(-Math.PI * 0.5);
  const wPos = waterGeo.attributes.position;
  const wDepths = new Float32Array(wPos.count);
  for (let i = 0; i < wPos.count; i++) {
    const wx = wPos.getX(i);
    const wz = wPos.getZ(i);
    const th = getTerrainHeight(wx, wz);
    wDepths[i] = Math.max(0.0, WATER_LEVEL - th);
  }
  waterGeo.setAttribute('aDepth', new THREE.BufferAttribute(wDepths, 1));
  const waterMaterial = createWaterShaderMaterial(sunDir);
  const waterMesh = new THREE.Mesh(waterGeo, waterMaterial);
  waterMesh.position.y = WATER_LEVEL;
  scene.add(waterMesh);
  disposables.push(waterGeo, waterMaterial);

  const horizonRingGeo = new THREE.RingGeometry(1120, 3200, 64, 4);
  horizonRingGeo.rotateX(-Math.PI * 0.5);
  const hCount = horizonRingGeo.attributes.position.count;
  const hDepths = new Float32Array(hCount).fill(12.0);
  horizonRingGeo.setAttribute('aDepth', new THREE.BufferAttribute(hDepths, 1));
  const horizonRing = new THREE.Mesh(horizonRingGeo, waterMaterial);
  horizonRing.position.y = WATER_LEVEL - 0.05;
  scene.add(horizonRing);
  disposables.push(horizonRingGeo);

  // 5. Steel-Truss Urban Bridges crossing the central canal
  const bridgeDeckMat = new THREE.MeshStandardMaterial({ color: 0x454c54, roughness: 0.85, metalness: 0.16 });
  const bridgeSteelMat = new THREE.MeshStandardMaterial({ color: 0x8c3b2f, roughness: 0.48, metalness: 0.68 });
  disposables.push(bridgeDeckMat, bridgeSteelMat);
  for (const b of BRIDGES) {
    const bg = new THREE.Group();
    bg.position.set(b.x, b.deckY, b.z);
    bg.rotation.y = b.rotY;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(b.length, 0.55, b.width), bridgeDeckMat);
    deck.position.y = -0.25;
    deck.receiveShadow = true;
    const railL = new THREE.Mesh(new THREE.BoxGeometry(b.length, 1.35, 0.32), bridgeSteelMat);
    railL.position.set(0, 0.65, -b.width * 0.48);
    const railR = railL.clone();
    railR.position.z = b.width * 0.48;
    const archL = new THREE.Mesh(new THREE.BoxGeometry(b.length * 0.72, 0.36, 0.36), bridgeSteelMat);
    archL.position.set(0, 2.9, -b.width * 0.48);
    const archR = archL.clone();
    archR.position.z = b.width * 0.48;
    for (const px of [-b.length * 0.34, b.length * 0.34]) {
      for (const pz of [-b.width * 0.4, b.width * 0.4]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 11, 8), bridgeDeckMat);
        pillar.position.set(px, -5.6, pz);
        bg.add(pillar);
      }
    }
    bg.add(deck, railL, railR, archL, archR);
    scene.add(bg);
  }

  // 6. Iconic Landmarks across the 5 Named Urban POIs
  // 6a. Westhaven 4-Sided Clock Tower Faces
  const clockMat = new THREE.MeshStandardMaterial({
    map: texPack.clockFaceMap,
    emissive: 0xfff1cc,
    emissiveIntensity: 0.14,
    roughness: 0.45,
    metalness: 0.2,
  });
  const clockGeo = new THREE.PlaneGeometry(3.6, 3.6);
  disposables.push(clockMat, clockGeo);
  for (const [ox, oy, oz, ry] of [
    [0, 0, 4.18, 0],
    [0, 0, -4.18, Math.PI],
    [4.18, 0, 0, Math.PI * 0.5],
    [-4.18, 0, 0, -Math.PI * 0.5],
  ] as [number, number, number, number][]) {
    const face = new THREE.Mesh(clockGeo, clockMat);
    face.position.set(clockTowerCenter.x + ox, clockTowerCenter.y + oy, clockTowerCenter.z + oz);
    face.rotation.y = ry;
    scene.add(face);
  }

  // 6b. Granite Exchange Rooftop Neon Billboard (catches subtle UnrealBloomPass!)
  const signMat = new THREE.MeshStandardMaterial({
    map: texPack.neonSignMap,
    emissiveMap: texPack.neonSignMap,
    emissive: 0xffffff,
    emissiveIntensity: 0.72,
    roughness: 0.3,
    metalness: 0.25,
  });
  const signGeo = new THREE.BoxGeometry(10.5, 4.2, 0.45);
  const signMesh = new THREE.Mesh(signGeo, signMat);
  signMesh.position.set(mallPoi.x + 14, mallPoi.baseY + 9.4, mallPoi.z - 18);
  signMesh.rotation.y = -Math.PI * 0.5;
  scene.add(signMesh);
  disposables.push(signGeo, signMat);

  // 6c. Briarwood Soccer Field + Goalposts
  const pitchGeo = new THREE.PlaneGeometry(18, 24);
  pitchGeo.rotateX(-Math.PI * 0.5);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: texPack.soccerFieldMap,
    roughness: 0.92,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.position.set(pleasantPoi.x, pleasantPoi.baseY + 0.05, pleasantPoi.z + 2);
  pitchMesh.receiveShadow = true;
  scene.add(pitchMesh);
  disposables.push(pitchGeo, pitchMat);

  const goalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.55 });
  disposables.push(goalMat);
  for (const gzOff of [-9.5, 13.5]) {
    const goal = new THREE.Group();
    goal.position.set(pleasantPoi.x, pleasantPoi.baseY, pleasantPoi.z + gzOff);
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 8), goalMat);
    postL.position.set(-3.2, 1.3, 0);
    const postR = postL.clone();
    postR.position.x = 3.2;
    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 6.5, 8), goalMat);
    crossbar.rotation.z = Math.PI * 0.5;
    crossbar.position.set(0, 2.6, 0);
    goal.add(postL, postR, crossbar);
    scene.add(goal);
  }

  // 6d. Breakwater Port Industrial Steel Gantry Cranes (2 towering waterfront landmarks!)
  const craneYellow = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.68 });
  const craneSteel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.78 });
  disposables.push(craneYellow, craneSteel);

  for (const zOff of [-10, 10]) {
    const crane = new THREE.Group();
    crane.position.set(harborPoi.x + 14, harborPoi.baseY, harborPoi.z + zOff);
    for (const [lx, lz] of [
      [-3.5, -2.5],
      [3.5, -2.5],
      [-3.5, 2.5],
      [3.5, 2.5],
    ]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.65, 14, 0.65), craneYellow);
      leg.position.set(lx, 7, lz);
      crane.add(leg);
    }
    const boom = new THREE.Mesh(new THREE.BoxGeometry(22, 1.1, 1.4), craneYellow);
    boom.position.set(4, 14.5, 0);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 2.4), craneSteel);
    cab.position.set(0, 12.6, 0);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 7.5, 6), craneSteel);
    cable.position.set(9.5, 10.2, 0);
    crane.add(boom, cab, cable);
    scene.add(crane);
  }

  // 6e. Glasswater Lake Waterfront Pier Beacon Tower
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65, metalness: 0.1 });
  const beaconGlow = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.85,
    roughness: 0.3,
  });
  disposables.push(beaconMat, beaconGlow);
  const lakeBeacon = new THREE.Group();
  lakeBeacon.position.set(lakePoi.x - 2, lakePoi.baseY, lakePoi.z - 32);
  const bBase = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.55, 11, 10), beaconMat);
  bBase.position.y = 5.5;
  const bLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.8, 10), beaconGlow);
  bLamp.position.y = 11.8;
  const bCap = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.9, 10), craneSteel);
  bCap.position.y = 13.6;
  lakeBeacon.add(bBase, bLamp, bCap);
  scene.add(lakeBeacon);

  // 6f. Ironworks Overhead Industrial Gantry Archway
  const dustyArch = new THREE.Group();
  dustyArch.position.set(dustyPoi.x + 2, dustyPoi.baseY, dustyPoi.z);
  const legN = new THREE.Mesh(new THREE.BoxGeometry(0.8, 10.5, 0.8), craneSteel);
  legN.position.set(0, 5.25, -8.5);
  const legS = legN.clone();
  legS.position.z = 8.5;
  const span = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.6, 18.2), craneYellow);
  span.position.set(0, 10.2, 0);
  dustyArch.add(legN, legS, span);
  scene.add(dustyArch);

  // 7. InstancedMesh Swaying Pine & Hillside Conifer Trees (scaled across 900m island)
  const treePositions: { x: number; y: number; z: number; scale: number; rot: number; tint: number }[] = [];
  const forestTints = [0xb9c5a5, 0xc6d1aa, 0xa1b492, 0xcad8ae];

  for (let i = 0; i < 620; i++) {
    const t = (i + 0.5) / 620;
    const rad = Math.sqrt(t) * 405;
    const theta = i * 2.3999632;
    const x = Math.cos(theta) * rad;
    const z = Math.sin(theta) * rad;
    const sample = getBiomeSample(x, z);
    if (sample.isWater || sample.isBeach || sample.isPoiPad || sample.road > 0.14 || sample.slope > 0.55) {
      continue;
    }
    treePositions.push({
      x,
      y: sample.height,
      z,
      scale: 0.65 + (i % 9) * 0.1,
      rot: (i * 1.37) % (Math.PI * 2),
      tint: forestTints[i % forestTints.length],
    });
  }
  // Frame Spawn Island shoreline
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.22;
    const dist = 24 + (i % 3) * 3.5;
    const x = SPAWN_ISLAND_CENTER.x + Math.cos(a) * dist;
    const z = SPAWN_ISLAND_CENTER.z + Math.sin(a) * dist;
    if (Math.cos(a) < -0.35 && Math.sin(a) < -0.35) continue;
    const h = getTerrainHeight(x, z);
    if (h > 2.2) {
      treePositions.push({
        x,
        y: h,
        z,
        scale: 0.9 + (i % 4) * 0.1,
        rot: i * 0.8,
        tint: forestTints[i % 2],
      });
    }
  }

  const trunkGeo = new THREE.CylinderGeometry(0.075, 0.27, 7.8, 8);
  trunkGeo.translate(0, 3.9, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4f3826, roughness: 0.92, metalness: 0.02 });
  const treeTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
  treeTrunks.castShadow = castShadow;
  treeTrunks.receiveShadow = true;

  const canopyTex = createPineCanopyTexture();
  const canopyGeo = mergeSimpleGeometries([0, Math.PI / 3, Math.PI * 2 / 3].map((angle) => {
    const branch = new THREE.PlaneGeometry(7.4, 9.1);
    branch.rotateY(angle);
    branch.translate(0, 6.1, 0);
    return branch;
  }));
  const canopyMat = new THREE.MeshStandardMaterial({
    map: canopyTex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.96,
  });
  canopyMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    canopyMat.userData.shader = shader;
    shader.vertexShader = `uniform float uTime;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float swayH = max(0.0, (position.y - 3.0) / 7.2);
      transformed.x += sin(uTime * 1.4 + instanceMatrix[3][0] * 0.14) * 0.25 * swayH;
      transformed.z += cos(uTime * 1.2 + instanceMatrix[3][2] * 0.14) * 0.18 * swayH;
      `,
    );
  };
  const treeCanopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treePositions.length);
  treeCanopies.castShadow = castShadow;
  const canopyDepth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking, map: canopyTex, alphaTest: 0.35, side: THREE.DoubleSide,
  });
  treeCanopies.customDepthMaterial = canopyDepth;
  treeCanopies.receiveShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < treePositions.length; i++) {
    const tp = treePositions[i];
    dummy.position.set(tp.x, tp.y - 0.18, tp.z);
    dummy.rotation.set(0, tp.rot, 0);
    dummy.scale.setScalar(tp.scale);
    dummy.updateMatrix();
    treeTrunks.setMatrixAt(i, dummy.matrix);
    treeCanopies.setMatrixAt(i, dummy.matrix);
    treeCanopies.setColorAt(i, cTmp.setHex(tp.tint));
  }
  treeTrunks.instanceMatrix.needsUpdate = true;
  treeCanopies.instanceMatrix.needsUpdate = true;
  if (treeCanopies.instanceColor) treeCanopies.instanceColor.needsUpdate = true;
  treeTrunks.computeBoundingSphere();
  treeCanopies.computeBoundingSphere();
  scene.add(treeTrunks, treeCanopies);
  disposables.push(trunkGeo, trunkMat, canopyGeo, canopyMat, canopyTex, canopyDepth);

  // 8. InstancedMesh Granite Boulders (scaled across 900m island)
  const rockCount = 140;
  const rockGeo = new THREE.DodecahedronGeometry(1.5, 1);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.05 });
  const rocksMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rocksMesh.castShadow = castShadow;
  rocksMesh.receiveShadow = true;
  let rPlaced = 0;
  for (let i = 0; i < 380 && rPlaced < rockCount; i++) {
    const rad = 52 + ((i * 73) % 345);
    const theta = i * 1.91;
    const x = Math.cos(theta) * rad;
    const z = Math.sin(theta) * rad;
    const s = getBiomeSample(x, z);
    if (s.isWater || s.isPoiPad || s.road > 0.2) continue;
    dummy.position.set(x, s.height + 0.3, z);
    dummy.rotation.set(i * 0.5, i * 1.1, i * 0.3);
    dummy.scale.set(1.15 + (i % 4) * 0.3, 0.76 + (i % 3) * 0.22, 1.05 + (i % 5) * 0.2);
    dummy.updateMatrix();
    rocksMesh.setMatrixAt(rPlaced, dummy.matrix);
    rocksMesh.setColorAt(rPlaced, cTmp.setHex(i % 2 === 0 ? 0x767c82 : 0x62676d));
    rPlaced++;
  }
  rocksMesh.count = rPlaced;
  rocksMesh.instanceMatrix.needsUpdate = true;
  if (rocksMesh.instanceColor) rocksMesh.instanceColor.needsUpdate = true;
  rocksMesh.computeBoundingSphere();
  scene.add(rocksMesh);
  disposables.push(rockGeo, rockMat);

  // 9. InstancedMesh Swaying Park Grass Tufts (scaled across 900m island)
  const maxGrass = 4500;
  const b1 = new THREE.ConeGeometry(0.08, 0.56, 3);
  b1.rotateZ(0.18);
  b1.translate(-0.08, 0.28, 0);
  const b2 = new THREE.ConeGeometry(0.09, 0.66, 3);
  b2.rotateZ(-0.14);
  b2.translate(0.08, 0.33, 0.05);
  const b3 = new THREE.ConeGeometry(0.075, 0.5, 3);
  b3.rotateX(0.2);
  b3.translate(0, 0.25, -0.08);
  const bladeGeo = mergeSimpleGeometries([b1, b2, b3]);

  const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.0 });
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    grassMat.userData.shader = shader;
    shader.vertexShader = `uniform float uTime;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float tip = smoothstep(0.0, 0.65, position.y);
      transformed.x += sin(uTime * 2.2 + instanceMatrix[3][0] * 0.28 + instanceMatrix[3][2] * 0.2) * 0.16 * tip;
      `,
    );
  };
  const grassMesh = new THREE.InstancedMesh(bladeGeo, grassMat, maxGrass);
  let gPlaced = 0;
  const grassTints = [0x506e38, 0x627c42, 0x425e2f, 0x6f8748];

  for (let i = 0; i < 320 && gPlaced < 260; i++) {
    const t = (i + 0.5) / 320;
    const rad = 17 + Math.sqrt(t) * 15;
    const theta = i * 2.39996;
    const x = SPAWN_ISLAND_CENTER.x + Math.cos(theta) * rad;
    const z = SPAWN_ISLAND_CENTER.z + Math.sin(theta) * rad;
    const h = getTerrainHeight(x, z);
    if (h < 3.0) continue;
    dummy.position.set(x, h - 0.04, z);
    dummy.rotation.set(0, (i * 0.91) % (Math.PI * 2), 0);
    const sc = 0.8 + (i % 5) * 0.12;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(gPlaced, dummy.matrix);
    grassMesh.setColorAt(gPlaced, cTmp.setHex(grassTints[i % grassTints.length]));
    gPlaced++;
  }

  for (let i = 0; i < maxGrass * 2 && gPlaced < maxGrass; i++) {
    const t = ((i * 0.61803398875) % 1 + 0.01) / 1.01;
    const rad = Math.sqrt(t) * 400;
    const theta = i * 2.39996;
    const x = Math.cos(theta) * rad;
    const z = Math.sin(theta) * rad;
    const s = getBiomeSample(x, z);
    if (s.isWater || s.isBeach || s.isPoiPad || s.road > 0.2 || s.slope > 0.45) continue;
    dummy.position.set(x, s.height - 0.05, z);
    dummy.rotation.set(0, (i * 0.73) % (Math.PI * 2), 0);
    const sc = 0.52 + (i % 7) * 0.105;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(gPlaced, dummy.matrix);
    grassMesh.setColorAt(gPlaced, cTmp.setHex(grassTints[i % grassTints.length]));
    gPlaced++;
  }
  grassMesh.count = gPlaced;
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  grassMesh.computeBoundingSphere();
  scene.add(grassMesh);
  disposables.push(bladeGeo, grassMat);

  // 10. Custom GLSL Swirling Purple/Magenta Storm Wall Cylinder + Storm Rain Streaks
  const stormGeo = new THREE.CylinderGeometry(1, 1, 290, 72, 1, true);
  stormGeo.translate(0, 125, 0);
  const stormMaterial = createStormWallMaterial();
  const stormMesh = new THREE.Mesh(stormGeo, stormMaterial);
  stormMesh.frustumCulled = false;
  stormMesh.renderOrder = 8;
  scene.add(stormMesh);
  disposables.push(stormGeo, stormMaterial);

  // Storm Rain Particle Streaks (active when player is inside the Storm!)
  const rainCount = 240;
  const rainGeo = new THREE.BoxGeometry(0.03, 0.95, 0.03);
  const rainMat = new THREE.MeshBasicMaterial({ color: 0xe9d5ff, transparent: true, opacity: 0.55 });
  const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
  rainMesh.frustumCulled = false;
  rainMesh.visible = false;
  const rainOffsets = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainOffsets[i * 3] = (Math.random() - 0.5) * 32;
    rainOffsets[i * 3 + 1] = Math.random() * 18;
    rainOffsets[i * 3 + 2] = (Math.random() - 0.5) * 32;
  }
  scene.add(rainMesh);
  disposables.push(rainGeo, rainMat);

  const setGrassDensity = (density: 'low' | 'medium' | 'high') => {
    const frac = density === 'low' ? 0.35 : density === 'medium' ? 0.68 : 1.0;
    grassMesh.count = Math.floor(gPlaced * frac);
  };

  const update = (
    time: number,
    stormCenterX: number,
    stormCenterZ: number,
    stormRadius: number,
    camX = 0,
    camZ = 0,
    showStorm = true,
    inStorm = false,
    playerY = 10,
  ) => {
    waterMaterial.uniforms.uTime.value = time;
    stormMaterial.uniforms.uTime.value = time;
    skyMat.uniforms.uTime.value = time;
    skyMesh.position.set(camX, 0, camZ);
    if (canopyMat.userData.shader) {
      canopyMat.userData.shader.uniforms.uTime.value = time;
    }
    if (grassMat.userData.shader) {
      grassMat.userData.shader.uniforms.uTime.value = time;
    }
    stormMesh.visible = showStorm;
    stormMesh.position.set(stormCenterX, -10, stormCenterZ);
    const r = Math.max(0.5, stormRadius);
    stormMesh.scale.set(r, 1, r);

    rainMesh.visible = inStorm && showStorm;
    if (rainMesh.visible) {
      for (let i = 0; i < rainCount; i++) {
        const ox = rainOffsets[i * 3];
        const oy = ((rainOffsets[i * 3 + 1] - time * 24) % 18 + 18) % 18;
        const oz = rainOffsets[i * 3 + 2];
        dummy.position.set(camX + ox, playerY - 2 + oy, camZ + oz);
        dummy.rotation.set(0.12, 0, 0.06);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        rainMesh.setMatrixAt(i, dummy.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;
    }
  };

  const dispose = () => {
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    terrainMesh,
    waterMesh,
    waterMaterial,
    stormMesh,
    stormMaterial,
    skyMesh,
    grassMesh,
    treeTrunks,
    treeCanopies,
    rocksMesh,
    update,
    setGrassDensity,
    dispose,
  };
}

/**
 * Floor Loot Pickup Mesh with Glowing Rarity Beam (subtle UnrealBloomPass highlight!)
 * & spinning detailed weapon/item silhouette.
 */
export function createFloorLootMesh(kind: WeaponKind, rarity: Rarity): THREE.Group {
  const g = new THREE.Group();
  const col = RARITY_CONFIG[rarity].colorNum;

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.44, 20),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.52, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.y = 0.05;

  // Translucent Fortnite-style glowing rarity beam pillar
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.14, 1.55, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: rarity === 'legendary' || rarity === 'epic' ? 0.34 : 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  beam.position.y = 0.8;

  const gunMetal = new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.38, metalness: 0.78 });
  const isBottle = kind === 'mini_shield' || kind === 'big_pot' || kind === 'chug_splash';

  let itemMesh: THREE.Object3D;
  if (isBottle) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
      roughness: 0.28,
      metalness: 0.3,
    });
    itemMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.34, 10), mat);
  } else if (kind === 'shockwave') {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x8b5cf6,
      emissive: 0x6d28d9,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.45,
    });
    itemMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 10), mat);
  } else if (kind === 'medkit') {
    const grp = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.26, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65 }),
    );
    const cross = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.04, 0.23),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 }),
    );
    grp.add(box, cross);
    itemMesh = grp;
  } else {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.15, 0.78), gunMetal);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.45, 8), gunMetal);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.03, 0.46);
    const tag = new THREE.Mesh(
      new THREE.BoxGeometry(0.115, 0.05, 0.18),
      new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.28, roughness: 0.4 }),
    );
    tag.position.set(0, 0.04, 0.02);
    grp.add(body, barrel, tag);
    itemMesh = grp;
  }

  itemMesh.position.y = 0.36;
  itemMesh.name = 'loot_spin';

  g.add(beam, ring, itemMesh);
  return g;
}

/**
 * Zero-GC Pooled Particle Ring Buffer using a single THREE.InstancedMesh!
 */
export class ParticlePool {
  private mesh: THREE.InstancedMesh;
  private capacity: number;
  private cursor = 0;
  private active: Uint8Array;
  private px: Float32Array;
  private py: Float32Array;
  private pz: Float32Array;
  private vx: Float32Array;
  private vy: Float32Array;
  private vz: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private size: Float32Array;
  private gravity: Float32Array;
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();

  constructor(scene: THREE.Scene, capacity = 420) {
    this.capacity = capacity;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.active = new Uint8Array(capacity);
    this.px = new Float32Array(capacity);
    this.py = new Float32Array(capacity);
    this.pz = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);

    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.tmpColor.setHex(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    scene.add(this.mesh);
  }

  public spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed: number,
    size = 0.2,
    duration = 0.45,
    grav = 14,
  ): void {
    this.tmpColor.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      this.active[idx] = 1;
      this.px[idx] = x;
      this.py[idx] = y;
      this.pz[idx] = z;
      const theta = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.15) * Math.PI * 0.6;
      const sp = speed * (0.45 + Math.random() * 0.8);
      this.vx[idx] = Math.cos(theta) * Math.cos(elev) * sp;
      this.vy[idx] = Math.sin(elev) * sp + speed * 0.35;
      this.vz[idx] = Math.sin(theta) * Math.cos(elev) * sp;
      this.life[idx] = duration * (0.7 + Math.random() * 0.5);
      this.maxLife[idx] = this.life[idx];
      this.size[idx] = size * (0.65 + Math.random() * 0.7);
      this.gravity[idx] = grav;
      this.mesh.setColorAt(idx, this.tmpColor);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public update(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < this.capacity; i++) {
      if (!this.active[i]) continue;
      anyChanged = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.active[i] = 0;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      this.vy[i] -= this.gravity[i] * dt;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      const frac = Math.max(0.01, this.life[i] / this.maxLife[i]);
      const sc = this.size[i] * frac;
      this.dummy.position.set(this.px[i], this.py[i], this.pz[i]);
      this.dummy.rotation.set(this.life[i] * 6, this.life[i] * 4, 0);
      this.dummy.scale.setScalar(sc);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (anyChanged) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/**
 * Spinning 3D Brass Shell Casing Pool with Gravity & Ground Bounce!
 */
export class ShellCasingPool {
  private mesh: THREE.InstancedMesh;
  private capacity: number;
  private cursor = 0;
  private active: Uint8Array;
  private px: Float32Array;
  private py: Float32Array;
  private pz: Float32Array;
  private vx: Float32Array;
  private vy: Float32Array;
  private vz: Float32Array;
  private floorY: Float32Array;
  private life: Float32Array;
  private dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene, capacity = 64) {
    this.capacity = capacity;
    const geo = new THREE.CylinderGeometry(0.016, 0.016, 0.072, 6);
    const mat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.25, metalness: 0.9 });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.active = new Uint8Array(capacity);
    this.px = new Float32Array(capacity);
    this.py = new Float32Array(capacity);
    this.pz = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.floorY = new Float32Array(capacity);
    this.life = new Float32Array(capacity);

    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    scene.add(this.mesh);
  }

  public eject(x: number, y: number, z: number, rightX: number, rightZ: number, groundY: number): void {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.active[idx] = 1;
    this.px[idx] = x;
    this.py[idx] = y;
    this.pz[idx] = z;
    const speed = 2.4 + Math.random() * 1.6;
    this.vx[idx] = rightX * speed + (Math.random() - 0.5) * 0.8;
    this.vy[idx] = 2.2 + Math.random() * 1.1;
    this.vz[idx] = rightZ * speed + (Math.random() - 0.5) * 0.8;
    this.floorY[idx] = groundY + 0.03;
    this.life[idx] = 1.6;
  }

  public update(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < this.capacity; i++) {
      if (!this.active[i]) continue;
      anyChanged = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.active[i] = 0;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      this.vy[i] -= 15 * dt;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      if (this.py[i] < this.floorY[i]) {
        this.py[i] = this.floorY[i];
        this.vy[i] = Math.abs(this.vy[i]) * 0.36;
        this.vx[i] *= 0.65;
        this.vz[i] *= 0.65;
      }
      this.dummy.position.set(this.px[i], this.py[i], this.pz[i]);
      this.dummy.rotation.set(this.life[i] * 18, this.life[i] * 12, this.life[i] * 15);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (anyChanged) this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/**
 * Elimination Holographic Reboot-Drone & Cyan Beam rising upward when a combatant is eliminated.
 */
export class RebootDronePool {
  private scene: THREE.Scene;
  private activeDrones: Array<{ group: THREE.Group; life: number; maxLife: number }> = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public spawn(x: number, y: number, z: number): void {
    const g = new THREE.Group();
    g.position.set(x, y + 0.6, z);

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.52, 4.2, 12, 1, true), beamMat);
    beam.position.y = 1.4;

    const droneMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.8 });
    const drone = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 1), droneMat);
    drone.position.y = 2.8;

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.04, 6, 16),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc }),
    );
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 2.8;

    g.add(beam, drone, ring);
    this.scene.add(g);
    this.activeDrones.push({ group: g, life: 1.9, maxLife: 1.9 });
  }

  public update(dt: number): void {
    for (let i = this.activeDrones.length - 1; i >= 0; i--) {
      const d = this.activeDrones[i];
      d.life -= dt;
      d.group.position.y += dt * 3.8;
      d.group.rotation.y += dt * 5.2;
      const frac = Math.max(0, d.life / d.maxLife);
      d.group.scale.set(frac, 1, frac);
      if (d.life <= 0) {
        this.scene.remove(d.group);
        d.group.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry.dispose();
            (o.material as THREE.Material).dispose();
          }
        });
        this.activeDrones.splice(i, 1);
      }
    }
  }
}
