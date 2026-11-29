import * as THREE from 'three';
import { EmoteId, WeaponKind } from './types';
import { PropKind } from './poiGenerator';

export interface CharacterPalette {
  jacket: number;
  pants: number;
  vest: number;
  accent: number;
  skin: number;
  hair: number;
  hasHelmet?: boolean;
}

export const PLAYER_PALETTE: CharacterPalette = {
  jacket: 0x2c3c4f, // Tactical slate-navy field jacket
  pants: 0x454139,  // Khaki-olive tactical trousers
  vest: 0x262c33,   // Matte charcoal plate carrier
  accent: 0x615842, // Worn canvas webbing and pouches
  skin: 0xdca988,   // Natural skin tone
  hair: 0x261a12,   // Deep chestnut hair
  hasHelmet: true,
};

export const BOT_PALETTES: CharacterPalette[] = [
  { jacket: 0x454f3d, pants: 0x33383e, vest: 0x2a2d30, accent: 0x7c715c, skin: 0xc99674, hair: 0x1e1814, hasHelmet: true },
  { jacket: 0x2b3a4a, pants: 0x423e36, vest: 0x2d3238, accent: 0x5d574b, skin: 0xe2b89b, hair: 0x4a3525, hasHelmet: false },
  { jacket: 0x5c4b3c, pants: 0x2f353b, vest: 0x3c4237, accent: 0x6b604e, skin: 0x9b6b4d, hair: 0x171412, hasHelmet: true },
  { jacket: 0x5b3532, pants: 0x31363c, vest: 0x2a2e33, accent: 0x756c5d, skin: 0xd7a485, hair: 0x3b2618, hasHelmet: false },
  { jacket: 0x38413a, pants: 0x524b3e, vest: 0x2c302e, accent: 0x695e4b, skin: 0xb6815e, hair: 0x1c1816, hasHelmet: true },
  { jacket: 0x47494e, pants: 0x383c42, vest: 0x4b4539, accent: 0x615948, skin: 0xdeb294, hair: 0x684b31, hasHelmet: false },
];

export interface WeaponRigParts {
  group: THREE.Group;
  magMesh?: THREE.Object3D;
  magRestPos?: THREE.Vector3;
  boltOrPumpMesh?: THREE.Object3D;
  boltRestPos?: THREE.Vector3;
  muzzlePoint: THREE.Vector3;
  trailMesh?: THREE.Mesh;
}

export interface CharacterAnimationParams {
  dt: number;
  time: number;
  speed: number;
  isAirborne: boolean;
  isSprinting: boolean;
  isSliding: boolean;
  isCrouching: boolean;
  isMantling?: boolean;
  mantleProgress?: number; // 0..1
  landingSquash?: number; // 0..1
  isSkydiving: boolean;
  isGliding: boolean;
  isAds: boolean;
  aimPitch: number;
  swingPhase: number;
  recoilKick?: number; // 0..1
  cyclePhase?: number; // 0..1 pump/bolt cycle
  equipProgress?: number; // 0..1 (1 = fully equipped)
  reloadProgress?: number; // 0..1 (0 = not reloading)
  healProgress?: number; // 0..1 (0 = not healing)
  healKind?: WeaponKind | null;
  inspectProgress?: number; // 0..1 (0 = not inspecting)
  koProgress?: number; // 0..1 ragdoll tumble collapse
  emote: EmoteId | null;
  distWalked: number;
}

export interface ArticulatedCharacter {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  gliderGroup: THREE.Group;
  weaponMount: THREE.Group;
  weaponMeshes: Partial<Record<WeaponKind, THREE.Group>>;
  contactShadow: THREE.Mesh;
  hitFlashMaterials: THREE.MeshStandardMaterial[];
  setWeapon: (kind: WeaponKind) => void;
  setGliderVisible: (v: boolean) => void;
  setHitFlash: (amount: number) => void;
  getMuzzleWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  updateAnimation: (params: CharacterAnimationParams) => void;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  const f = 1 - Math.exp(-lambda * Math.min(0.08, Math.max(0.001, dt)));
  return current + (target - current) * f;
}

/**
 * Detailed Multi-Part 3D Weapon & Consumable Models:
 * Each firearm has receiver, barrel, handguard, stock, detachable magazineMesh, sliding pump / boltMesh,
 * and iron sights/scope for authentic reload, equip rack, blowback & inspect animations.
 */
function buildWeaponRig(kind: WeaponKind): WeaponRigParts {
  const g = new THREE.Group();
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.36, metalness: 0.82 });
  const receiverSteel = new THREE.MeshStandardMaterial({ color: 0x363d46, roughness: 0.42, metalness: 0.72 });
  const polymer = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.7, metalness: 0.16 });
  const woodStock = new THREE.MeshStandardMaterial({ color: 0x624026, roughness: 0.8, metalness: 0.05 });
  const forgedBlade = new THREE.MeshStandardMaterial({ color: 0x8ea0b2, roughness: 0.32, metalness: 0.85 });
  const accentAmber = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.35, roughness: 0.3 });

  if (kind === 'pickaxe') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.04, 10), woodStock);
    shaft.position.set(0, 0.36, 0);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.25, 10), polymer);
    grip.position.set(0, -0.02, 0);
    const headCollar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.12), darkMetal);
    headCollar.position.set(0, 0.85, 0);
    const pickSpike = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.34, 6), forgedBlade);
    pickSpike.rotation.x = Math.PI * 0.5;
    pickSpike.position.set(0, 0.86, 0.21);
    const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.15, 0.26), forgedBlade);
    axeBlade.position.set(0, 0.85, -0.16);
    const edgeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.15, 0.03), accentAmber);
    edgeGlow.position.set(0, 0.85, -0.28);

    // Subtle swing trail ribbon mesh (fades in during swing)
    const trailMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const trailMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.65), trailMat);
    trailMesh.position.set(0, 0.72, -0.16);
    trailMesh.rotation.y = Math.PI * 0.5;

    g.add(shaft, grip, headCollar, pickSpike, axeBlade, edgeGlow, trailMesh);
    g.rotation.x = Math.PI * 0.42;
    return { group: g, muzzlePoint: new THREE.Vector3(0, 0.85, 0.35), trailMesh };
  }

  if (kind === 'shotgun') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.3), woodStock);
    stock.position.set(0, -0.02, -0.24);
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.115, 0.32), receiverSteel);
    const barrelTop = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.64, 10), darkMetal);
    barrelTop.rotation.x = Math.PI * 0.5;
    barrelTop.position.set(0, 0.038, 0.36);
    const magTube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.52, 8), darkMetal);
    magTube.rotation.x = Math.PI * 0.5;
    magTube.position.set(0, -0.004, 0.31);
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.22, 10), woodStock);
    pump.rotation.x = Math.PI * 0.5;
    pump.position.set(0, -0.01, 0.27);
    const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.024, 0.024), accentAmber);
    frontSight.position.set(0, 0.064, 0.64);
    g.add(stock, receiver, barrelTop, magTube, pump, frontSight);
    return {
      group: g,
      boltOrPumpMesh: pump,
      boltRestPos: pump.position.clone(),
      muzzlePoint: new THREE.Vector3(0, 0.038, 0.72),
    };
  }

  if (kind === 'sniper') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.115, 0.34), polymer);
    stock.position.set(0, -0.02, -0.32);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.112, 0.52), receiverSteel);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.022, 0.84, 10), darkMetal);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.025, 0.58);
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.12, 8), darkMetal);
    muzzle.rotation.x = Math.PI * 0.5;
    muzzle.position.set(0, 0.025, 0.98);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.36, 12), darkMetal);
    scope.rotation.x = Math.PI * 0.5;
    scope.position.set(0, 0.115, 0.04);
    const boltHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.1, 8), forgedBlade);
    boltHandle.rotation.z = Math.PI * 0.5;
    boltHandle.position.set(0.06, 0.03, -0.05);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.16, 0.095), polymer);
    mag.position.set(0, -0.1, 0.08);
    g.add(stock, body, barrel, muzzle, scope, boltHandle, mag);
    return {
      group: g,
      magMesh: mag,
      magRestPos: mag.position.clone(),
      boltOrPumpMesh: boltHandle,
      boltRestPos: boltHandle.position.clone(),
      muzzlePoint: new THREE.Vector3(0, 0.025, 1.06),
    };
  }

  if (kind === 'smg') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.085, 0.18), polymer);
    stock.position.set(0, -0.01, -0.22);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.105, 0.36), receiverSteel);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.24, 10), darkMetal);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.016, 0.26);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.22, 0.052), darkMetal);
    mag.position.set(0, -0.13, 0.08);
    mag.rotation.x = 0.18;
    const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 0.07), forgedBlade);
    bolt.position.set(0.04, 0.03, 0.02);
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.044, 0.08), darkMetal);
    optic.position.set(0, 0.076, 0.02);
    g.add(stock, body, barrel, mag, bolt, optic);
    return {
      group: g,
      magMesh: mag,
      magRestPos: mag.position.clone(),
      boltOrPumpMesh: bolt,
      boltRestPos: bolt.position.clone(),
      muzzlePoint: new THREE.Vector3(0, 0.016, 0.4),
    };
  }

  if (kind === 'ar') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.26), polymer);
    stock.position.set(0, -0.01, -0.25);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.112, 0.42), receiverSteel);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.019, 0.44, 10), darkMetal);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.022, 0.36);
    const handguard = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.24, 8), polymer);
    handguard.rotation.x = Math.PI * 0.5;
    handguard.position.set(0, 0.018, 0.23);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.2, 0.068), polymer);
    mag.position.set(0, -0.125, 0.08);
    mag.rotation.x = 0.2;
    const chargingHandle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.02, 0.065), forgedBlade);
    chargingHandle.position.set(0.042, 0.035, -0.06);
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.05, 0.095), darkMetal);
    sight.position.set(0, 0.084, -0.01);
    g.add(stock, body, barrel, handguard, mag, chargingHandle, sight);
    return {
      group: g,
      magMesh: mag,
      magRestPos: mag.position.clone(),
      boltOrPumpMesh: chargingHandle,
      boltRestPos: chargingHandle.position.clone(),
      muzzlePoint: new THREE.Vector3(0, 0.022, 0.62),
    };
  }

  // Sculpted Medkit Case
  if (kind === 'medkit') {
    const caseMat = new THREE.MeshStandardMaterial({ color: 0xf0f2ee, roughness: 0.6, metalness: 0.08 });
    const crossMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.11), caseMat);
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.032, 0.12), crossMat);
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.095, 0.12), crossMat);
    box.position.set(0, 0.02, 0.08);
    c1.position.copy(box.position);
    c2.position.copy(box.position);
    g.add(box, c1, c2);
    return { group: g, muzzlePoint: new THREE.Vector3(0, 0.02, 0.18) };
  }

  // Lathe-sculpted Shield Flasks / Shockwave Canister
  const isShield = kind === 'mini_shield' || kind === 'big_pot' || kind === 'chug_splash';
  const flaskMat = new THREE.MeshStandardMaterial({
    color: isShield ? 0x38bdf8 : 0x7c3aed,
    emissive: isShield ? 0x0284c7 : 0x4c1d95,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.28,
  });
  const flaskPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.072, 0.01),
    new THREE.Vector2(0.078, 0.08),
    new THREE.Vector2(0.048, 0.14),
    new THREE.Vector2(0.032, 0.17),
    new THREE.Vector2(0.038, 0.2),
    new THREE.Vector2(0.0, 0.2),
  ];
  const flaskMesh = new THREE.Mesh(new THREE.LatheGeometry(flaskPts, 14), flaskMat);
  flaskMesh.position.set(0, -0.06, 0.08);
  g.add(flaskMesh);
  return { group: g, muzzlePoint: new THREE.Vector3(0, 0.06, 0.15) };
}

/**
 * Anti-".io" Realism — Sculpted Humanoid Rig & Damped Animation Engine:
 * - Sculpted with CapsuleGeometry, LatheGeometry (contoured helmet/boots/shoulders), and beveled ExtrudeGeometry (vest plates & glider).
 * - Full articulated joint chain: hips -> torso -> head + swaying back-bling pack;
 *   left/right shoulder -> elbow -> forearm/hand; left/right hip -> knee -> shin/boot!
 * - Exponential damped pose interpolation (ZERO instant pose snapping!), stride-synced gait,
 *   tactical sprint, crouch, downhill slide, auto-mantle, landing compression, multi-stage reload,
 *   drinking/medkit heal animation, weapon inspect, and ragdoll-style KO tumble collapse!
 */
export function createArticulatedCharacter(
  palette: CharacterPalette,
  contactShadowTex: THREE.Texture,
  castShadow = true,
): ArticulatedCharacter {
  const root = new THREE.Group();

  const jacketMat = new THREE.MeshStandardMaterial({ color: palette.jacket, roughness: 0.82, metalness: 0.06 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: palette.pants, roughness: 0.86, metalness: 0.04 });
  const vestMat = new THREE.MeshStandardMaterial({ color: palette.vest, roughness: 0.72, metalness: 0.14 });
  const accentMat = new THREE.MeshStandardMaterial({ color: palette.accent, roughness: 0.74, metalness: 0.12 });
  const skinMat = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.68, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: palette.hair, roughness: 0.88, metalness: 0.04 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1b1918, roughness: 0.2, metalness: 0.15 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x201e1c, roughness: 0.72, metalness: 0.12 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0x333c34, roughness: 0.64, metalness: 0.18 });

  const hitFlashMaterials = [jacketMat, vestMat, pantsMat];

  // Ground contact shadow
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.58, 18),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
    }),
  );
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.position.y = 0.075;
  root.add(contactShadow);

  // Hips / pelvis pivot at y = 0.94m
  const hips = new THREE.Group();
  hips.position.y = 0.94;
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.08, 6, 12), pantsMat);
  pelvisMesh.rotation.z = Math.PI * 0.5;
  pelvisMesh.scale.set(1.0, 1.08, 0.78);
  pelvisMesh.castShadow = castShadow;
  hips.add(pelvisMesh);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.055, 14), bootMat);
  belt.scale.set(1.12, 1, 0.78);
  belt.position.y = 0.068;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.05, 0.03), accentMat);
  buckle.position.set(0, 0.068, 0.135);
  hips.add(belt, buckle);

  // Sculpted Torso + Beveled ExtrudeGeometry Ballistic Plate Carrier
  const torso = new THREE.Group();
  torso.position.y = 0.09;
  hips.add(torso);

  // Tapered athletic torso via LatheGeometry
  const torsoPts = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.155, 0.02),
    new THREE.Vector2(0.165, 0.16),
    new THREE.Vector2(0.205, 0.38),
    new THREE.Vector2(0.215, 0.48),
    new THREE.Vector2(0.11, 0.54),
    new THREE.Vector2(0.01, 0.55),
  ];
  const chestMesh = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 14), jacketMat);
  chestMesh.scale.set(1.08, 1.0, 0.68);
  chestMesh.castShadow = castShadow;
  torso.add(chestMesh);

  // Beveled tactical armor plate via ExtrudeGeometry
  const vestShape = new THREE.Shape();
  vestShape.moveTo(-0.14, -0.15);
  vestShape.lineTo(0.14, -0.15);
  vestShape.lineTo(0.16, 0.08);
  vestShape.lineTo(0.1, 0.16);
  vestShape.lineTo(-0.1, 0.16);
  vestShape.lineTo(-0.16, 0.08);
  vestShape.closePath();
  const vestGeo = new THREE.ExtrudeGeometry(vestShape, {
    depth: 0.23,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  vestGeo.center();
  const vestPlate = new THREE.Mesh(vestGeo, vestMat);
  vestPlate.position.set(0, 0.31, 0);
  vestPlate.castShadow = castShadow;
  torso.add(vestPlate);

  // Tactical mag pouches on chest
  for (const px of [-0.09, 0, 0.09]) {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.12, 0.052), accentMat);
    pouch.position.set(px, 0.22, 0.145);
    torso.add(pouch);
  }

  // Swaying Back-Bling Tactical Pack (pivoted cleanly so it lags behind movement!)
  const backBling = new THREE.Group();
  backBling.position.set(0, 0.34, -0.17);
  const packSilhouette = new THREE.Shape();
  packSilhouette.moveTo(-0.12, -0.16);
  packSilhouette.quadraticCurveTo(-0.15, -0.16, -0.15, -0.11);
  packSilhouette.lineTo(-0.14, 0.09);
  packSilhouette.quadraticCurveTo(-0.13, 0.16, 0, 0.16);
  packSilhouette.quadraticCurveTo(0.13, 0.16, 0.14, 0.09);
  packSilhouette.lineTo(0.15, -0.11);
  packSilhouette.quadraticCurveTo(0.15, -0.16, 0.12, -0.16);
  packSilhouette.closePath();
  const packGeo = new THREE.ExtrudeGeometry(packSilhouette, {
    depth: 0.105, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 5,
  }).center();
  const packMain = new THREE.Mesh(packGeo, accentMat);
  packMain.position.y = -0.03;
  packMain.castShadow = castShadow;
  const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.225, 0.055, 0.018), vestMat);
  packFlap.position.set(0, 0.055, -0.069);
  for (const x of [-0.078, 0.078]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.24, 0.009), bootMat);
    strap.position.set(x, -0.045, -0.075);
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.024, 0.013), helmetMat);
    clip.position.set(x, -0.042, -0.083);
    backBling.add(strap, clip);
  }
  for (let row = 0; row < 3; row++) {
    const webbing = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.008), vestMat);
    webbing.position.set(0, -0.08 - row * 0.028, -0.071);
    backBling.add(webbing);
  }
  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.31, 10), jacketMat);
  bedroll.rotation.z = Math.PI * 0.5;
  bedroll.position.set(0, -0.22, -0.01);
  backBling.add(packMain, packFlap, bedroll);
  torso.add(backBling);

  // Sculpted Head + Jaw + Hair/Helmet
  const head = new THREE.Group();
  head.position.y = 0.53;
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.11, 10), skinMat);
  neck.position.y = 0.045;
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 14), skinMat);
  cranium.scale.set(0.9, 1.08, 0.98);
  cranium.position.y = 0.185;
  cranium.castShadow = castShadow;
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), skinMat);
  jaw.scale.set(0.92, 0.95, 0.95);
  jaw.position.set(0, 0.125, 0.022);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.045, 5), skinMat);
  nose.rotation.x = Math.PI * 0.42;
  nose.position.set(0, 0.17, 0.116);
  for (const sx of [-0.038, 0.038]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), eyeMat);
    eye.position.set(sx, 0.19, 0.102);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.009, 0.012), hairMat);
    brow.position.set(sx, 0.212, 0.104);
    head.add(eye, brow);
  }
  head.add(neck, cranium, jaw, nose);

  if (palette.hasHelmet) {
    const helmetPts = [
      new THREE.Vector2(0.132, 0.0),
      new THREE.Vector2(0.136, 0.04),
      new THREE.Vector2(0.126, 0.095),
      new THREE.Vector2(0.09, 0.135),
      new THREE.Vector2(0.01, 0.148),
    ];
    const helmet = new THREE.Mesh(new THREE.LatheGeometry(helmetPts, 16), helmetMat);
    helmet.position.set(0, 0.18, -0.008);
    helmet.rotation.x = -0.1;
    helmet.castShadow = castShadow;
    head.add(helmet);
  } else {
    const hairTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.124, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat,
    );
    hairTop.scale.set(0.92, 1.06, 1.02);
    hairTop.position.set(0, 0.195, -0.012);
    hairTop.rotation.x = -0.16;
    hairTop.castShadow = castShadow;
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.114, 12, 10), hairMat);
    hairBack.scale.set(0.92, 0.9, 0.75);
    hairBack.position.set(0, 0.175, -0.042);
    head.add(hairTop, hairBack);
  }

  // Articulated 2-Segment Arms (Shoulder -> Upper Arm -> Elbow Joint -> Forearm -> Hand)
  const makeArticulatedArm = (side: -1 | 1) => {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * 0.245, 0.46, 0);

    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), jacketMat);
    shoulderCap.castShadow = castShadow;
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.22, 6, 10), jacketMat);
    upper.position.y = -0.145;
    upper.castShadow = castShadow;

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.285, 0);
    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), jacketMat);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.2, 6, 10), jacketMat);
    forearm.position.y = -0.14;
    const glove = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.04, 4, 8), bootMat);
    glove.position.y = -0.285;
    elbowPivot.add(elbowCap, forearm, glove);

    shoulderPivot.add(shoulderCap, upper, elbowPivot);
    torso.add(shoulderPivot);
    return { shoulderPivot, elbowPivot };
  };

  const leftArmRig = makeArticulatedArm(-1);
  const rightArmRig = makeArticulatedArm(1);
  const leftArm = leftArmRig.shoulderPivot;
  const rightArm = rightArmRig.shoulderPivot;

  // Weapon mount attached to Right Hand (inside right elbow pivot!)
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.28, 0.055);
  weaponMount.rotation.x = Math.PI * 0.45;
  rightArmRig.elbowPivot.add(weaponMount);

  const weaponRigs: Partial<Record<WeaponKind, WeaponRigParts>> = {};
  const weaponMeshes: Partial<Record<WeaponKind, THREE.Group>> = {};
  const allKinds: WeaponKind[] = [
    'pickaxe',
    'ar',
    'shotgun',
    'smg',
    'sniper',
    'mini_shield',
    'big_pot',
    'chug_splash',
    'medkit',
    'shockwave',
  ];
  for (const k of allKinds) {
    const rig = buildWeaponRig(k);
    rig.group.visible = k === 'pickaxe';
    weaponMount.add(rig.group);
    weaponRigs[k] = rig;
    weaponMeshes[k] = rig.group;
  }

  // Articulated 2-Segment Legs (Hip -> Thigh -> Knee Joint -> Shin -> Sculpted Boot)
  const makeArticulatedLeg = (xOff: number) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(xOff, -0.04, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.074, 0.29, 6, 10), pantsMat);
    thigh.position.y = -0.2;
    thigh.castShadow = castShadow;

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.41, 0);
    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.1, 0.055), vestMat);
    kneePad.position.set(0, 0, 0.05);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.27, 6, 10), pantsMat);
    shin.position.y = -0.2;
    shin.castShadow = castShadow;

    const bootAnkle = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.14, 10), bootMat);
    bootAnkle.position.set(0, -0.37, 0.01);
    const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.105, 0.24), bootMat);
    bootFoot.position.set(0, -0.44, 0.05);
    const bootToe = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), bootMat);
    bootToe.scale.set(1.0, 0.78, 1.12);
    bootToe.position.set(0, -0.445, 0.155);

    kneePivot.add(kneePad, shin, bootAnkle, bootFoot, bootToe);
    hipPivot.add(thigh, kneePivot);
    hips.add(hipPivot);
    return { hipPivot, kneePivot };
  };

  const leftLegRig = makeArticulatedLeg(-0.105);
  const rightLegRig = makeArticulatedLeg(0.105);
  const leftLeg = leftLegRig.hipPivot;
  const rightLeg = rightLegRig.hipPivot;

  // Beveled ExtrudeGeometry Tactical Glider
  const gliderGroup = new THREE.Group();
  gliderGroup.position.set(0, 2.34, 0);
  gliderGroup.visible = false;
  const wingCanvasMat = new THREE.MeshStandardMaterial({ color: 0x2c4257, roughness: 0.72, metalness: 0.14 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.42, metalness: 0.72 });

  const keelBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.38, 8), frameMat);
  keelBeam.rotation.x = Math.PI * 0.5;
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.56);
  wingShape.lineTo(1.78, -0.14);
  wingShape.lineTo(1.64, -0.58);
  wingShape.lineTo(0, -0.35);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  wingGeo.rotateX(Math.PI * 0.5);

  const rightWing = new THREE.Mesh(wingGeo, wingCanvasMat);
  rightWing.position.set(0.04, 0.02, 0);
  rightWing.rotation.z = -0.1;
  const leftWing = new THREE.Mesh(wingGeo, wingCanvasMat);
  leftWing.scale.x = -1;
  leftWing.position.set(-0.04, 0.02, 0);
  leftWing.rotation.z = 0.1;

  for (const sx of [-0.36, 0.36]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.9, 6), frameMat);
    strut.position.set(sx, -0.45, 0);
    strut.rotation.z = sx > 0 ? 0.16 : -0.16;
    gliderGroup.add(strut);
  }
  const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.88, 8), frameMat);
  handleBar.rotation.z = Math.PI * 0.5;
  handleBar.position.set(0, -0.86, 0);

  gliderGroup.add(keelBeam, leftWing, rightWing, handleBar);
  root.add(gliderGroup);

  let currentWeapon: WeaponKind = 'pickaxe';
  const baseEmissives = hitFlashMaterials.map((m) => m.emissive.clone());

  // Persistent damped pose state — eliminates stiff snapping between states!
  const pose = {
    hipsX: 0,
    hipsY: 0.94,
    hipsRx: 0,
    hipsRy: 0,
    hipsRz: 0,
    torsoRx: 0,
    torsoRy: 0,
    headRx: 0,
    lArmRx: -0.15,
    lArmRy: 0,
    lArmRz: -0.08,
    lElbowRx: -0.2,
    rArmRx: -0.5,
    rArmRy: 0,
    rArmRz: 0.08,
    rElbowRx: -0.35,
    lLegRx: 0,
    lLegRz: 0,
    lKneeRx: 0,
    rLegRx: 0,
    rLegRz: 0,
    rKneeRx: 0,
    wpnRx: Math.PI * 0.45,
    wpnRy: 0,
    wpnRz: 0,
    wpnZ: 0.055,
    packRx: 0,
  };

  const setWeapon = (kind: WeaponKind) => {
    if (currentWeapon === kind) return;
    const prev = weaponMeshes[currentWeapon];
    if (prev) prev.visible = false;
    const next = weaponMeshes[kind];
    if (next) next.visible = true;
    currentWeapon = kind;
  };

  const setGliderVisible = (v: boolean) => {
    gliderGroup.visible = v;
  };

  const setHitFlash = (amount: number) => {
    for (let i = 0; i < hitFlashMaterials.length; i++) {
      const m = hitFlashMaterials[i];
      if (amount > 0.01) {
        m.emissive.setRGB(amount * 0.85, amount * 0.78, amount * 0.72);
        m.emissiveIntensity = 0.85 * amount;
      } else {
        m.emissive.copy(baseEmissives[i]);
        m.emissiveIntensity = 0;
      }
    }
  };

  const getMuzzleWorldPos = (out: THREE.Vector3): THREE.Vector3 => {
    const rig = weaponRigs[currentWeapon];
    if (rig) {
      out.copy(rig.muzzlePoint);
      rig.group.localToWorld(out);
    } else {
      root.getWorldPosition(out);
      out.y += 1.45;
    }
    return out;
  };

  const updateAnimation: ArticulatedCharacter['updateAnimation'] = (p) => {
    const dt = p.dt || 0.016;
    contactShadow.visible = !p.isSkydiving && !p.isGliding && !(p.koProgress && p.koProgress > 0.4);

    // Target pose defaults (relaxed breathing stance)
    const breathe = Math.sin(p.time * 2.4) * 0.018;
    let tHipsX = 0;
    let tHipsY = 0.94 + breathe * 0.45;
    let tHipsRx = 0;
    let tHipsRy = 0;
    let tHipsRz = 0;
    let tTorsoRx = breathe;
    let tTorsoRy = 0;
    let tHeadRx = -breathe * 0.5;
    let tLArmRx = -0.14;
    let tLArmRy = 0;
    let tLArmRz = -0.08;
    let tLElbowRx = -0.22;
    let tRArmRx = -0.5;
    let tRArmRy = 0;
    let tRArmRz = 0.08;
    let tRElbowRx = -0.35;
    let tLLegRx = 0;
    let tLLegRz = 0;
    let tLKneeRx = 0.04;
    let tRLegRx = 0;
    let tRLegRz = 0;
    let tRKneeRx = 0.04;
    let tWpnRx = Math.PI * 0.45;
    let tWpnRy = 0;
    let tWpnRz = 0;
    let tWpnZ = 0.055;
    let tPackRx = 0;
    let dampSpeed = 14;

    const clampedPitch = Math.max(-0.85, Math.min(0.85, p.aimPitch));
    const moveFactor = Math.min(1, p.speed / (p.isSprinting ? 8.5 : p.isCrouching ? 2.45 : 4.25));
    const gaitAngle = p.distWalked * 2.75;

    // 0. Elimination Ragdoll-Style Tumble Collapse
    if (p.koProgress && p.koProgress > 0) {
      const k = Math.min(1, p.koProgress);
      tHipsY = 0.94 - k * 0.72;
      tHipsRx = -k * 1.48;
      tHipsRz = k * 0.62;
      tLArmRx = -0.8 * k;
      tLArmRz = -1.1 * k;
      tRArmRx = -0.5 * k;
      tRArmRz = 1.2 * k;
      tLLegRx = 0.45 * k;
      tLKneeRx = 0.65 * k;
      tRLegRx = -0.3 * k;
      tRKneeRx = 0.4 * k;
      dampSpeed = 18;
    } else if (p.isSkydiving) {
      tHipsRx = Math.PI * 0.44 + clampedPitch * 0.32;
      tLArmRx = -0.35;
      tLArmRz = -1.05;
      tLElbowRx = -0.45;
      tRArmRx = -0.35;
      tRArmRz = 1.05;
      tRElbowRx = -0.45;
      tLLegRx = 0.25 + Math.sin(p.time * 12) * 0.14;
      tLKneeRx = 0.45;
      tLLegRz = -0.18;
      tRLegRx = 0.25 - Math.sin(p.time * 12) * 0.14;
      tRKneeRx = 0.45;
      tRLegRz = 0.18;
      tPackRx = -0.25;
      dampSpeed = 10;
    } else if (p.isGliding) {
      tHipsY = 0.86;
      tHipsRx = 0.22;
      tLArmRx = -Math.PI * 0.92;
      tLArmRz = -0.18;
      tLElbowRx = -0.15;
      tRArmRx = -Math.PI * 0.92;
      tRArmRz = 0.18;
      tRElbowRx = -0.15;
      tLLegRx = 0.34 + Math.sin(p.time * 3.5) * 0.1;
      tLKneeRx = 0.35;
      tRLegRx = 0.18 - Math.sin(p.time * 3.5) * 0.1;
      tRKneeRx = 0.48;
      gliderGroup.rotation.z = Math.sin(p.time * 2.1) * 0.045;
      dampSpeed = 11;
    } else if (p.isMantling) {
      // Auto-Mantle Ledge Climb Pose: hands grab top edge & haul torso upward
      const mp = Math.min(1, Math.max(0, p.mantleProgress ?? 0.5));
      tHipsY = 0.84 + mp * 0.16;
      tTorsoRx = 0.55 * (1 - mp);
      tLArmRx = -2.2 + mp * 1.4;
      tLElbowRx = -0.8 + mp * 0.5;
      tRArmRx = -2.2 + mp * 1.4;
      tRElbowRx = -0.8 + mp * 0.5;
      tLLegRx = -0.95 * (1 - mp);
      tLKneeRx = 1.25 * (1 - mp);
      tRLegRx = 0.35 * (1 - mp);
      tRKneeRx = 0.65 * (1 - mp);
      dampSpeed = 20;
    } else if (p.emote) {
      const t = p.time;
      if (p.emote === 'floss') {
        const beat = Math.sin(t * 10.5);
        tHipsX = beat * 0.14;
        tHipsRz = -beat * 0.12;
        tTorsoRy = -beat * 0.32;
        tLArmRx = -0.25;
        tLArmRz = -0.5 - beat * 0.8;
        tRArmRx = -0.25;
        tRArmRz = 0.5 - beat * 0.8;
        tLLegRz = beat * 0.12;
        tRLegRz = beat * 0.12;
      } else if (p.emote === 'electro_shuffle') {
        const step = Math.sin(t * 9.0);
        const hop = Math.abs(Math.cos(t * 9.0));
        tHipsY = 0.94 + hop * 0.12;
        tTorsoRy = step * 0.4;
        tLLegRx = step * 0.6;
        tLKneeRx = Math.max(0, -step) * 0.6;
        tRLegRx = -step * 0.6;
        tRKneeRx = Math.max(0, step) * 0.6;
        tLArmRx = -1.3 + step * 0.45;
        tLArmRz = -0.45;
        tLElbowRx = -0.6;
        tRArmRx = -1.3 - step * 0.45;
        tRArmRz = 0.45;
        tRElbowRx = -0.6;
      } else {
        tHipsRy = t * 5.0;
        tHipsY = 0.97 + Math.abs(Math.sin(t * 6.5)) * 0.18;
        tLArmRx = -2.5;
        tLArmRz = -0.32;
        tRArmRx = -2.5;
        tRArmRz = 0.32;
        tLLegRx = Math.sin(t * 6.5) * 0.42;
        tRLegRx = -Math.sin(t * 6.5) * 0.42;
      }
      dampSpeed = 16;
    } else if (p.isSliding) {
      // Low reclined downhill slide with extended front leg & tucked back knee
      tHipsY = 0.46;
      tHipsRx = -0.52;
      tTorsoRx = 0.32 + clampedPitch * 0.48;
      tLLegRx = -1.18;
      tLKneeRx = 0.22;
      tLLegRz = -0.14;
      tRLegRx = 0.58;
      tRKneeRx = 1.28;
      tRLegRz = 0.14;
      tRArmRx = -1.18 + clampedPitch * 0.55;
      tRElbowRx = -0.25;
      tLArmRx = -0.88 + clampedPitch * 0.5;
      tLArmRy = 0.38;
      tLElbowRx = -0.45;
      tPackRx = -0.2;
      dampSpeed = 14;
    } else {
      // Landing compression squash
      const squash = p.landingSquash ?? 0;
      if (squash > 0.01) {
        tHipsY -= squash * 0.18;
        tTorsoRx += squash * 0.18;
        tLKneeRx += squash * 0.65;
        tRKneeRx += squash * 0.65;
        tLLegRx -= squash * 0.32;
        tRLegRx -= squash * 0.32;
      }

      if (p.isCrouching) {
        tHipsY = 0.68 - squash * 0.08;
        tTorsoRx = 0.26;
        tLLegRx = -0.52;
        tLKneeRx = 0.95;
        tRLegRx = 0.22;
        tRKneeRx = 0.85;
      }

      // Stride-synced locomotion locked to distWalked (zero ice-skating!)
      if (p.isAirborne) {
        tLLegRx = -0.48;
        tLKneeRx = 0.85;
        tRLegRx = 0.24;
        tRKneeRx = 0.58;
        tPackRx = 0.14;
      } else if (moveFactor > 0.04) {
        const amp = (p.isSprinting ? 0.92 : p.isCrouching ? 0.3 : 0.47) * moveFactor;
        const sL = Math.sin(gaitAngle);
        const sR = -sL;
        tLLegRx += sL * amp;
        tRLegRx += sR * amp;
        const kneeLift = p.isSprinting ? 0.9 : 0.48;
        tLKneeRx += Math.max(0, -Math.cos(gaitAngle)) * kneeLift * moveFactor;
        tRKneeRx += Math.max(0, Math.cos(gaitAngle)) * kneeLift * moveFactor;
        tHipsY += Math.abs(Math.cos(gaitAngle)) * (p.isSprinting ? 0.065 : 0.025) * moveFactor;
        tHipsX += sL * (p.isSprinting ? 0.008 : 0.022) * moveFactor;
        tTorsoRy = Math.sin(gaitAngle) * 0.1 * moveFactor;
        tPackRx = (p.isSprinting ? 0.24 : 0.09) * moveFactor + Math.abs(Math.sin(gaitAngle)) * 0.06;
      }

      // Upper-body posture: Tactical Sprint vs Aim IK vs Healing vs Reload vs Inspect
      const equipFrac = p.equipProgress ?? 1.0;
      const reloadP = p.reloadProgress ?? 0;
      const healP = p.healProgress ?? 0;
      const inspectP = p.inspectProgress ?? 0;

      if (healP > 0 && p.healKind) {
        // Shield Drinking or Medkit Bandage-Wrap Animation
        tTorsoRx += 0.12;
        tHeadRx = -0.22 + Math.sin(p.time * 5) * 0.05;
        if (p.healKind === 'medkit') {
          // Wrap bandage rhythmically around left forearm
          const wrap = Math.sin(healP * Math.PI * 6);
          tLArmRx = -1.15;
          tLArmRy = 0.55;
          tLElbowRx = -1.0;
          tRArmRx = -1.05 + wrap * 0.18;
          tRArmRy = -0.45;
          tRElbowRx = -1.15 + wrap * 0.25;
        } else {
          // Tilt flask/shield potion up to mouth
          const tilt = Math.sin(Math.min(1, healP * 2.5) * Math.PI * 0.5);
          tRArmRx = -1.95 * tilt - 0.5 * (1 - tilt);
          tRArmRy = -0.32 * tilt;
          tRElbowRx = -1.15 * tilt;
          tLArmRx = -0.85;
          tLArmRy = 0.25;
          tLElbowRx = -0.65;
          tWpnRx = Math.PI * 0.45 - 0.75 * tilt;
        }
      } else if (reloadP > 0) {
        // Multi-stage reload: 0..0.28 detach mag, 0.28..0.58 reach hip pouch, 0.58..0.82 slap mag in, 0.82..1.0 rack bolt
        tTorsoRx += clampedPitch * 0.35 + 0.08;
        tHeadRx = clampedPitch * 0.3 + 0.12;
        tRArmRx = -1.25 + clampedPitch * 0.4;
        tRArmRy = -0.18;
        tRElbowRx = -0.42;
        tWpnRz = -0.35; // Tilt rifle left so left hand accesses mag well

        if (reloadP < 0.28) {
          const s = reloadP / 0.28;
          tLArmRx = -1.1 + s * 0.55;
          tLArmRy = 0.45 - s * 0.2;
          tLElbowRx = -0.55 + s * 0.25;
        } else if (reloadP < 0.58) {
          const s = (reloadP - 0.28) / 0.3;
          tLArmRx = -0.35 - s * 0.55;
          tLArmRy = 0.12 + s * 0.28;
          tLElbowRx = -0.35 - s * 0.35;
        } else if (reloadP < 0.82) {
          const s = (reloadP - 0.58) / 0.24;
          tLArmRx = -1.25 + Math.sin(s * Math.PI) * 0.12;
          tLArmRy = 0.48;
          tLElbowRx = -0.62;
        } else {
          // Stage 4: Rack bolt / charging handle!
          const s = (reloadP - 0.82) / 0.18;
          const pull = Math.sin(s * Math.PI);
          tLArmRx = -1.35 + pull * 0.22;
          tLArmRy = 0.36;
          tLElbowRx = -0.78 - pull * 0.25;
        }
      } else if (inspectP > 0) {
        // Weapon Inspect ('I' key): raise & tilt weapon side-to-side to admire steel/sight details
        const spin = Math.sin(inspectP * Math.PI * 2);
        const lift = Math.sin(inspectP * Math.PI);
        tRArmRx = -1.32 - lift * 0.22;
        tRArmRy = -0.25 + spin * 0.18;
        tRElbowRx = -0.52;
        tLArmRx = -1.15;
        tLArmRy = 0.42;
        tLElbowRx = -0.65;
        tWpnRy = spin * 0.65;
        tWpnRz = lift * 0.48;
      } else if (p.isSprinting && !p.isAds) {
        // Tactical Sprint: torso leaned forward, weapon tucked across chest
        tTorsoRx += 0.24;
        tRArmRx = -0.82;
        tRArmRy = -0.56;
        tRArmRz = 0.22;
        tRElbowRx = -0.72;
        tLArmRx = Math.sin(gaitAngle) * 0.72 - 0.25;
        tLArmRz = -0.14;
        tLElbowRx = -0.55;
      } else {
        // Upper-Body Aim IK (spine, chest, shoulders, head track aim pitch!)
        tTorsoRx += clampedPitch * 0.42;
        tHeadRx = clampedPitch * 0.36;

        if (currentWeapon === 'pickaxe') {
          // Two-handed diagonal pickaxe combo swing
          const swing = p.swingPhase > 0 ? Math.sin(p.swingPhase * Math.PI) : 0;
          tTorsoRy += swing * 0.48;
          tRArmRx = -0.72 - swing * 1.65 + clampedPitch * 0.45;
          tRArmRy = -0.15 + swing * 0.42;
          tRElbowRx = -0.35 - swing * 0.4;
          tLArmRx = -0.62 - swing * 1.15 + Math.sin(gaitAngle) * 0.22 * moveFactor;
          tLArmRy = 0.35 + swing * 0.3;
          tLElbowRx = -0.45;
        } else {
          const adsTighten = p.isAds ? 0.16 : 0;
          const recoil = p.recoilKick ?? 0;
          // Equip pull-out raises weapon from hip
          const equipDrop = (1 - Math.min(1, equipFrac)) * 0.78;
          tRArmRx = -1.32 + clampedPitch * 0.55 + equipDrop - recoil * 0.22;
          tRArmRy = -0.08 - adsTighten;
          tRArmRz = 0.04;
          tRElbowRx = -0.18 - recoil * 0.16;
          tLArmRx = -1.24 + clampedPitch * 0.55 + equipDrop * 0.5 - recoil * 0.12;
          tLArmRy = 0.44 + adsTighten;
          tLArmRz = -0.12;
          tLElbowRx = -0.32;
          tWpnZ = 0.055 - recoil * 0.075;
        }
      }
    }

    // Apply smooth exponential damping to EVERY joint!
    pose.hipsX = damp(pose.hipsX, tHipsX, dampSpeed, dt);
    pose.hipsY = damp(pose.hipsY, tHipsY, dampSpeed, dt);
    pose.hipsRx = damp(pose.hipsRx, tHipsRx, dampSpeed, dt);
    pose.hipsRy = damp(pose.hipsRy, tHipsRy, dampSpeed, dt);
    pose.hipsRz = damp(pose.hipsRz, tHipsRz, dampSpeed, dt);
    pose.torsoRx = damp(pose.torsoRx, tTorsoRx, dampSpeed, dt);
    pose.torsoRy = damp(pose.torsoRy, tTorsoRy, dampSpeed, dt);
    pose.headRx = damp(pose.headRx, tHeadRx, dampSpeed, dt);
    pose.lArmRx = damp(pose.lArmRx, tLArmRx, dampSpeed, dt);
    pose.lArmRy = damp(pose.lArmRy, tLArmRy, dampSpeed, dt);
    pose.lArmRz = damp(pose.lArmRz, tLArmRz, dampSpeed, dt);
    pose.lElbowRx = damp(pose.lElbowRx, tLElbowRx, dampSpeed, dt);
    pose.rArmRx = damp(pose.rArmRx, tRArmRx, dampSpeed, dt);
    pose.rArmRy = damp(pose.rArmRy, tRArmRy, dampSpeed, dt);
    pose.rArmRz = damp(pose.rArmRz, tRArmRz, dampSpeed, dt);
    pose.rElbowRx = damp(pose.rElbowRx, tRElbowRx, dampSpeed, dt);
    pose.lLegRx = damp(pose.lLegRx, tLLegRx, dampSpeed, dt);
    pose.lLegRz = damp(pose.lLegRz, tLLegRz, dampSpeed, dt);
    pose.lKneeRx = damp(pose.lKneeRx, tLKneeRx, dampSpeed, dt);
    pose.rLegRx = damp(pose.rLegRx, tRLegRx, dampSpeed, dt);
    pose.rLegRz = damp(pose.rLegRz, tRLegRz, dampSpeed, dt);
    pose.rKneeRx = damp(pose.rKneeRx, tRKneeRx, dampSpeed, dt);
    pose.wpnRx = damp(pose.wpnRx, tWpnRx, dampSpeed, dt);
    pose.wpnRy = damp(pose.wpnRy, tWpnRy, dampSpeed, dt);
    pose.wpnRz = damp(pose.wpnRz, tWpnRz, dampSpeed, dt);
    pose.wpnZ = damp(pose.wpnZ, tWpnZ, 24, dt);
    pose.packRx = damp(pose.packRx, tPackRx, 9, dt);

    hips.position.set(pose.hipsX, pose.hipsY, 0);
    hips.rotation.set(pose.hipsRx, pose.hipsRy, pose.hipsRz);
    torso.rotation.set(pose.torsoRx, pose.torsoRy, 0);
    head.rotation.set(pose.headRx, 0, 0);
    backBling.rotation.x = pose.packRx;

    leftArm.rotation.set(pose.lArmRx, pose.lArmRy, pose.lArmRz);
    leftArmRig.elbowPivot.rotation.x = pose.lElbowRx;
    rightArm.rotation.set(pose.rArmRx, pose.rArmRy, pose.rArmRz);
    rightArmRig.elbowPivot.rotation.x = pose.rElbowRx;

    leftLeg.rotation.set(pose.lLegRx, 0, pose.lLegRz);
    leftLegRig.kneePivot.rotation.x = pose.lKneeRx;
    rightLeg.rotation.set(pose.rLegRx, 0, pose.rLegRz);
    rightLegRig.kneePivot.rotation.x = pose.rKneeRx;

    weaponMount.position.z = pose.wpnZ;
    weaponMount.rotation.set(pose.wpnRx, pose.wpnRy, pose.wpnRz);

    // Animate firearm sub-parts (detachable magazine drop/insert, pump slide, bolt pull, pickaxe trail ribbon)
    const activeRig = weaponRigs[currentWeapon];
    if (activeRig) {
      if (activeRig.trailMesh) {
        const tm = activeRig.trailMesh.material as THREE.MeshBasicMaterial;
        tm.opacity = p.swingPhase > 0.08 && p.swingPhase < 0.88 ? Math.sin(p.swingPhase * Math.PI) * 0.55 : 0;
      }
      if (activeRig.magMesh && activeRig.magRestPos) {
        const rp = p.reloadProgress ?? 0;
        if (rp > 0.05 && rp < 0.78) {
          if (rp < 0.35) {
            const drop = (rp - 0.05) / 0.3;
            activeRig.magMesh.position.set(
              activeRig.magRestPos.x,
              activeRig.magRestPos.y - drop * 0.28,
              activeRig.magRestPos.z,
            );
            activeRig.magMesh.visible = true;
          } else if (rp < 0.58) {
            activeRig.magMesh.visible = false;
          } else {
            const insert = (rp - 0.58) / 0.2;
            activeRig.magMesh.visible = true;
            activeRig.magMesh.position.set(
              activeRig.magRestPos.x,
              activeRig.magRestPos.y - (1 - insert) * 0.22,
              activeRig.magRestPos.z,
            );
          }
        } else {
          activeRig.magMesh.visible = true;
          activeRig.magMesh.position.copy(activeRig.magRestPos);
        }
      }
      if (activeRig.boltOrPumpMesh && activeRig.boltRestPos) {
        const rp = p.reloadProgress ?? 0;
        const cyc = p.cyclePhase ?? 0;
        const eq = p.equipProgress ?? 1;
        let pull = 0;
        if (cyc > 0) pull = Math.sin(cyc * Math.PI) * 0.11;
        else if (rp > 0.82) pull = Math.sin(((rp - 0.82) / 0.18) * Math.PI) * 0.09;
        else if (eq > 0.45 && eq < 0.92) pull = Math.sin(((eq - 0.45) / 0.47) * Math.PI) * 0.08;
        activeRig.boltOrPumpMesh.position.set(
          activeRig.boltRestPos.x,
          activeRig.boltRestPos.y,
          activeRig.boltRestPos.z - pull,
        );
      }
    }
  };

  return {
    root,
    hips,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    gliderGroup,
    weaponMount,
    weaponMeshes,
    contactShadow,
    hitFlashMaterials,
    setWeapon,
    setGliderVisible,
    setHitFlash,
    getMuzzleWorldPos,
    updateAnimation,
  };
}

/**
 * Iconic Tactical Battle Bus Mesh with Hot-Air Balloon, Steel Rigging & Warm Burner Flame.
 */
export function createBattleBusMesh(): THREE.Group {
  const g = new THREE.Group();
  const busBodyMat = new THREE.MeshStandardMaterial({ color: 0x22558c, roughness: 0.48, metalness: 0.45 });
  const trimSteel = new THREE.MeshStandardMaterial({ color: 0x222830, roughness: 0.5, metalness: 0.72 });
  const dullChrome = new THREE.MeshStandardMaterial({ color: 0xadb8c4, roughness: 0.3, metalness: 0.82 });
  const goldTrim = new THREE.MeshStandardMaterial({ color: 0xd9a136, roughness: 0.42, metalness: 0.45 });
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x162230, roughness: 0.12, metalness: 0.82 });
  const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff3d1 });
  const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
  const balloonMain = new THREE.MeshStandardMaterial({ color: 0x1e4a7a, roughness: 0.74, metalness: 0.08 });
  const balloonRib = new THREE.MeshStandardMaterial({ color: 0x153558, roughness: 0.78, metalness: 0.1 });
  const flameOuter = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  const flameInner = new THREE.MeshBasicMaterial({ color: 0xfef08a });

  const body = new THREE.Mesh(new THREE.BoxGeometry(3.15, 2.45, 9.7), busBodyMat);
  const roofCrown = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.56, 9.5, 12, 1, false, 0, Math.PI), busBodyMat);
  roofCrown.rotation.z = Math.PI * 0.5;
  roofCrown.rotation.y = Math.PI * 0.5;
  roofCrown.scale.set(1, 0.34, 1);
  roofCrown.position.y = 1.22;

  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.6, 2.25), busBodyMat);
  hood.position.set(0, -0.42, 5.75);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.9, 0.16), dullChrome);
  grille.position.set(0, -0.5, 6.9);
  const stripeL = new THREE.Mesh(new THREE.BoxGeometry(3.22, 0.22, 9.5), goldTrim);
  stripeL.position.set(0, -0.25, 0);
  const winStrip = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.82, 8.1), windowMat);
  winStrip.position.set(0, 0.45, -0.1);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.92, 0.16), windowMat);
  windshield.position.set(0, 0.55, 4.88);
  windshield.rotation.x = -0.18;

  const bumperF = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.38, 0.42), trimSteel);
  bumperF.position.set(0, -1.1, 7.0);
  const bumperR = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.38, 0.42), trimSteel);
  bumperR.position.set(0, -1.1, -5.0);
  for (const sx of [-1.05, 1.05]) {
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 10), headLightMat);
    hl.rotation.x = Math.PI * 0.5;
    hl.position.set(sx, -0.45, 6.93);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.12), tailLightMat);
    tl.position.set(sx, -0.45, -4.88);
    g.add(hl, tl);
  }

  const wheelGeo = new THREE.CylinderGeometry(0.64, 0.64, 0.44, 14);
  wheelGeo.rotateZ(Math.PI * 0.5);
  const hubGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.48, 10);
  hubGeo.rotateZ(Math.PI * 0.5);
  for (const [wx, wy, wz] of [
    [-1.62, -1.24, 3.7],
    [1.62, -1.24, 3.7],
    [-1.62, -1.24, -3.1],
    [1.62, -1.24, -3.1],
  ]) {
    const tire = new THREE.Mesh(wheelGeo, trimSteel);
    tire.position.set(wx, wy, wz);
    const hub = new THREE.Mesh(hubGeo, dullChrome);
    hub.position.set(wx, wy, wz);
    g.add(tire, hub);
  }

  for (const sx of [-0.72, 0.72]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.46, 0.85, 12), trimSteel);
    nozzle.rotation.x = Math.PI * 0.5;
    nozzle.position.set(sx, 0.05, -5.2);
    const exhaustCore = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 1.35, 8),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78 }),
    );
    exhaustCore.rotation.x = -Math.PI * 0.5;
    exhaustCore.position.set(sx, 0.05, -6.15);
    g.add(nozzle, exhaustCore);
  }

  const balloonPts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(1.4, 0.4),
    new THREE.Vector2(2.6, 1.7),
    new THREE.Vector2(4.2, 3.8),
    new THREE.Vector2(5.1, 6.1),
    new THREE.Vector2(4.8, 8.3),
    new THREE.Vector2(3.3, 10.1),
    new THREE.Vector2(1.4, 11.1),
    new THREE.Vector2(0.01, 11.4),
  ];
  const balloonGeo = new THREE.LatheGeometry(balloonPts, 24);
  const balloon = new THREE.Mesh(balloonGeo, balloonMain);
  balloon.position.set(0, 4.6, -0.3);

  for (let i = 0; i < 6; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(5.0, 0.14, 6, 24), balloonRib);
    rib.position.set(0, 10.7, -0.3);
    rib.rotation.y = (i / 6) * Math.PI;
    rib.scale.set(1.0, 1.05, 1.0);
    g.add(rib);
  }

  const eqBand = new THREE.Mesh(new THREE.TorusGeometry(5.12, 0.32, 10, 28), goldTrim);
  eqBand.rotation.x = Math.PI * 0.5;
  eqBand.position.set(0, 10.6, -0.3);

  const burnerRing = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.32, 0.5, 14), trimSteel);
  burnerRing.position.set(0, 4.7, -0.3);

  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.8, 10), flameOuter);
  flame.position.set(0, 3.65, -0.3);
  const flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.1, 8), flameInner);
  flameCore.position.set(0, 3.45, -0.3);

  const cableGeo = new THREE.CylinderGeometry(0.05, 0.05, 3.6, 6);
  for (const [cx, cz] of [
    [-1.25, 1.4],
    [1.25, 1.4],
    [-1.25, -2.0],
    [1.25, -2.0],
  ]) {
    const c = new THREE.Mesh(cableGeo, trimSteel);
    c.position.set(cx, 3.1, cz);
    g.add(c);
  }

  g.add(body, roofCrown, hood, grille, stripeL, winStrip, windshield, bumperF, bumperR, balloon, eqBand, burnerRing, flame, flameCore);
  return g;
}

/**
 * 3D Interactive & Destructible Urban World Props:
 * - Golden Arched Loot Chest with hinged 'chest_lid' for opening animation + warm bloom shimmer
 * - Explosive Gas Pump ('gas_pump') for Juniper Crossing gas station
 * - Urban Streetlight ('streetlight'), Stacked Shipping Container ('container'), Rooftop AC Unit ('ac_unit')
 * - Ammo Boxes, Slurp Barrels, Parked Cars, Supply Crates, Furniture & Shooting Targets
 */
export function createWorldPropMesh(kind: PropKind): THREE.Group {
  const g = new THREE.Group();

  if (kind === 'chest') {
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd49b2a,
      emissive: 0xa16207,
      emissiveIntensity: 0.35,
      roughness: 0.32,
      metalness: 0.78,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x5c3c16, roughness: 0.68, metalness: 0.35 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.48, 0.72), trimMat);
    base.position.y = 0.24;

    // Hinged lid pivot at rear edge (z = -0.36, y = 0.48) so it swings smoothly open when looted!
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.48, -0.36);
    lidPivot.name = 'chest_lid';
    const lidArc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 1.18, 12, 1, false, 0, Math.PI),
      goldMat,
    );
    lidArc.rotation.z = Math.PI * 0.5;
    lidArc.position.set(0, 0, 0.36);
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.08), goldMat);
    clasp.position.set(0, 0.02, 0.73);
    lidPivot.add(lidArc, clasp);

    const glowRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.74, 22),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.42, side: THREE.DoubleSide }),
    );
    glowRing.rotation.x = -Math.PI * 0.5;
    glowRing.position.y = 0.05;
    glowRing.name = 'chest_glow';

    g.add(base, lidPivot, glowRing);
    return g;
  }

  if (kind === 'gas_pump') {
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.36, metalness: 0.42 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.55, metalness: 0.18 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.45, metalness: 0.65 });
    const warnMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.32,
      roughness: 0.4,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.68), darkMat);
    base.position.y = 0.08;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.52, 0.5), redMat);
    body.position.y = 0.92;
    const meterPanel = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, 0.54), creamMat);
    meterPanel.position.y = 1.24;
    const hazardBand = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.14, 0.52), warnMat);
    hazardBand.position.y = 0.58;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 14), creamMat);
    cap.rotation.x = Math.PI * 0.5;
    cap.position.y = 1.84;
    const hose = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.032, 6, 12, Math.PI * 1.1), darkMat);
    hose.position.set(0.42, 1.0, 0);
    g.add(base, body, meterPanel, hazardBand, cap, hose);
    return g;
  }

  if (kind === 'streetlight') {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2d353e, roughness: 0.44, metalness: 0.78 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 5.4, 8), poleMat);
    pole.position.y = 2.7;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.5), poleMat);
    arm.position.set(0, 5.35, 0.65);
    const lampHead = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.56), poleMat);
    lampHead.position.set(0, 5.28, 1.3);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.42), bulbMat);
    bulb.position.set(0, 5.21, 1.3);
    g.add(pole, arm, lampHead, bulb);
    return g;
  }

  if (kind === 'container') {
    const colors = [0x1e4e79, 0x8c2d25, 0x2a5c3d, 0xb86f24];
    const col = colors[Math.floor(Math.random() * colors.length)];
    const steelMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.52, metalness: 0.58 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x222830, roughness: 0.5, metalness: 0.7 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.95, 6.2), steelMat);
    box.position.y = 1.48;
    const frameF = new THREE.Mesh(new THREE.BoxGeometry(2.68, 3.0, 0.18), trimMat);
    frameF.position.set(0, 1.5, 3.06);
    const frameR = frameF.clone();
    frameR.position.z = -3.06;
    g.add(box, frameF, frameR);
    return g;
  }

  if (kind === 'ac_unit') {
    const unitMat = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.48, metalness: 0.62 });
    const grilleMat = new THREE.MeshStandardMaterial({ color: 0x20262c, roughness: 0.6, metalness: 0.5 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.92, 1.35), unitMat);
    box.position.y = 0.46;
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 14), grilleMat);
    fan.position.y = 0.94;
    g.add(box, fan);
    return g;
  }

  if (kind === 'llama') {
    const crateWood = new THREE.MeshStandardMaterial({ color: 0x735b3d, roughness: 0.86, metalness: 0.05 });
    const steelBand = new THREE.MeshStandardMaterial({ color: 0x2c3238, roughness: 0.52, metalness: 0.68 });
    const canvasMat = new THREE.MeshStandardMaterial({ color: 0x4c5842, roughness: 0.88, metalness: 0.02 });
    const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.14, 1.35), crateWood);
    pallet.position.y = 0.07;
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.05, 1.18), crateWood);
    crate.position.y = 0.66;
    const band1 = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 1.22), steelBand);
    band1.position.y = 0.42;
    const band2 = band1.clone();
    band2.position.y = 0.92;
    const chutePack = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.42, 10), canvasMat);
    chutePack.position.set(0, 1.36, 0);
    g.add(pallet, crate, band1, band2, chutePack);
    return g;
  }

  if (kind === 'target') {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x5c432c, roughness: 0.9 });
    const paperMat = new THREE.MeshStandardMaterial({ color: 0xddd7c8, roughness: 0.88 });
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.72 });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.55, 0.1), postMat);
    post.position.y = 0.78;
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.18, 0.08), postMat);
    board.position.set(0, 1.52, -0.02);
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.04, 20), ringMat);
    outer.rotation.x = Math.PI * 0.5;
    outer.position.set(0, 1.52, 0.03);
    const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 18), paperMat);
    mid.rotation.x = Math.PI * 0.5;
    mid.position.set(0, 1.52, 0.035);
    const bull = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 14), ringMat);
    bull.rotation.x = Math.PI * 0.5;
    bull.position.set(0, 1.52, 0.04);
    g.add(post, board, outer, mid, bull);
    return g;
  }

  if (kind === 'ammo_box') {
    const olive = new THREE.MeshStandardMaterial({ color: 0x3b4d2b, roughness: 0.64, metalness: 0.38 });
    const stencil = new THREE.MeshStandardMaterial({ color: 0xd4b24c, roughness: 0.58, metalness: 0.22 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.38, 0.42), olive);
    box.position.y = 0.19;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.07, 0.45), olive);
    lid.position.y = 0.4;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.43), stencil);
    band.position.y = 0.24;
    g.add(box, lid, band);
    return g;
  }

  if (kind === 'slurp_barrel') {
    const drumBlue = new THREE.MeshStandardMaterial({
      color: 0x1d84b5,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.18,
      roughness: 0.44,
      metalness: 0.48,
    });
    const hoop = new THREE.MeshStandardMaterial({ color: 0x262c33, roughness: 0.52, metalness: 0.68 });
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.43, 1.1, 14), drumBlue);
    drum.position.y = 0.55;
    const h1 = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.028, 6, 16), hoop);
    h1.rotation.x = Math.PI * 0.5;
    h1.position.y = 0.28;
    const h2 = h1.clone();
    h2.position.y = 0.82;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8), hoop);
    cap.position.set(0.18, 1.11, 0.08);
    g.add(drum, h1, h2, cap);
    return g;
  }

  if (kind === 'car') {
    const colors = [0x334155, 0x991b1b, 0x1e4d3b, 0x94a3b8, 0xb45309, 0x1d4ed8];
    const paintColor = colors[Math.floor(Math.random() * colors.length)];
    const paint = new THREE.MeshStandardMaterial({ color: paintColor, roughness: 0.28, metalness: 0.68 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x121922, roughness: 0.1, metalness: 0.88 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x181b1f, roughness: 0.88, metalness: 0.06 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x2c3238, roughness: 0.48, metalness: 0.6 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.7, 4.15), paint);
    chassis.position.y = 0.64;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.62, 2.0), glass);
    cabin.position.set(0, 1.24, -0.18);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.09, 1.88), paint);
    roof.position.set(0, 1.58, -0.18);
    const bumperF = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.22, 0.22), trim);
    bumperF.position.set(0, 0.4, 2.1);
    const bumperR = bumperF.clone();
    bumperR.position.z = -2.1;
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12);
    wheelGeo.rotateZ(Math.PI * 0.5);
    for (const [wx, wz] of [
      [-0.94, 1.3],
      [0.94, 1.3],
      [-0.94, -1.3],
      [0.94, -1.3],
    ]) {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.position.set(wx, 0.36, wz);
      g.add(w);
    }
    g.add(chassis, cabin, roof, bumperF, bumperR);
    return g;
  }

  if (kind === 'bed') {
    const frame = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.85 });
    const sheet = new THREE.MeshStandardMaterial({ color: 0xdedbd2, roughness: 0.92 });
    const blanket = new THREE.MeshStandardMaterial({ color: 0x3b4f63, roughness: 0.9 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.34, 2.15), frame);
    base.position.y = 0.2;
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.24, 2.05), sheet);
    mattress.position.y = 0.48;
    const quilt = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.26, 1.3), blanket);
    quilt.position.set(0, 0.5, 0.38);
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.36), sheet);
    pillow.position.set(0, 0.65, -0.72);
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.96, 0.14), frame);
    headboard.position.set(0, 0.48, -1.04);
    g.add(base, mattress, quilt, pillow, headboard);
    return g;
  }

  if (kind === 'couch') {
    const fabric = new THREE.MeshStandardMaterial({ color: 0x5c4a3e, roughness: 0.9 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.42, 0.88), fabric);
    seat.position.y = 0.26;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.68, 0.24), fabric);
    back.position.set(0, 0.62, -0.32);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.56, 0.88), fabric);
    armL.position.set(-0.92, 0.42, 0);
    const armR = armL.clone();
    armR.position.x = 0.92;
    g.add(seat, back, armL, armR);
    return g;
  }

  const crateMat = new THREE.MeshStandardMaterial({ color: 0x7b5f3d, roughness: 0.88 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x56412a, roughness: 0.92 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.12, 1.12), crateMat);
  box.position.y = 0.56;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.16, 1.16), trimMat);
  trim.position.y = 0.56;
  g.add(box, trim);
  return g;
}
