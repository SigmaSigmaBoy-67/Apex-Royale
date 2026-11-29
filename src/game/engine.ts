import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SoundEngine } from './audio';
import {
  BotEntity,
  createBots,
  giveBotLootItem,
  notifyBotDamaged,
  triggerBotKnockout,
  updateBots,
  WorldHarvestTarget,
  WorldLootTarget,
} from './botAI';
import {
  BuildPieceData,
  CardinalDir,
  classify2x2Edit,
  classifyWallEdit,
  computePlacementSlot,
  computeUnsupportedPieces,
  getPieceWorldCenter,
  makePieceKey,
  normalizeGridSlot,
} from './buildingLogic';
import {
  BuildMeshHandle,
  buildPieceGeometryGroup,
  createBlueprintPreviewGroup,
  createEditGridOverlay,
} from './buildMeshes';
import {
  ArticulatedCharacter,
  createArticulatedCharacter,
  createBattleBusMesh,
  createWorldPropMesh,
  PLAYER_PALETTE,
} from './characterMesh';
import {
  advanceOvershield,
  advanceStorm,
  MAX_OVERSHIELD,
  applyConsumable,
  applyDamage,
  computeWeaponDamage,
  computeWeaponSpread,
  createInitialStorm,
  isPointInStorm,
  SHOTGUN_SWAP_DELAY,
} from './combatLogic';
import { initialSprintState, updateSprint } from './movement';
import { generateAllPois, WorldPropSeed } from './poiGenerator';
import {
  createBuildMaterials,
  createProceduralTextures,
  ProceduralTexturePack,
} from './shaders';
import {
  getPoiAt,
  getTerrainHeight,
  getWalkableTerrainHeight,
  ROAD_OUTPOSTS,
} from './terrain';
import {
  AppScreenState,
  AudioCueUI,
  BuildPieceType,
  DamageNumberUI,
  DEFAULT_SETTINGS,
  EditModeState,
  EmoteId,
  GameSettings,
  GRID_X,
  GRID_Y,
  GRID_Z,
  HudSnapshot,
  InventoryItem,
  ISLAND_HALF,
  KillFeedEntry,
  MATERIAL_STATS,
  MatchMode,
  MatchPhase,
  MatchStats,
  MaterialType,
  POIS,
  RARITY_CONFIG,
  Rarity,
  SPAWN_ISLAND_CENTER,
  StormState,
  TrapSubType,
  WEAPON_SPECS,
  WeaponKind,
} from './types';
import {
  createFloorLootMesh,
  createWorldEnvironment,
  FloorLootItem,
  ParticlePool,
  RebootDronePool,
  ShellCasingPool,
  WorldEnvironment,
} from './worldEnvironment';

interface ActiveProp {
  seed: WorldPropSeed;
  mesh: THREE.Group;
  alive: boolean;
}

interface ActiveProjectile {
  kind: 'sniper' | 'shockwave' | 'chug_splash';
  ownerId: string;
  rarity: Rarity;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  life: number;
  mesh: THREE.Mesh;
}

interface ActiveTracer {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

const TOTAL_BOTS = 32;
const COLLISION_CELL_SIZE = 16;

function disposeObject(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Line)) return;
    geometries.add(object.geometry);
    for (const material of [object.material].flat()) materials.add(material);
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

export class ApexRoyaleEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onToggleMap: () => void;
  private onToggleEmoteWheel: () => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private sunDirection = new THREE.Vector3(-0.66, 0.54, 0.52).normalize();
  private environmentTarget: THREE.WebGLRenderTarget;
  private muzzleLight: THREE.PointLight;
  private texPack: ProceduralTexturePack;
  private buildMaterials: Record<MaterialType, THREE.MeshStandardMaterial>;
  private worldEnv: WorldEnvironment;
  private particles: ParticlePool;
  private shellCasings: ShellCasingPool;
  private rebootDrones: RebootDronePool;
  private sound = new SoundEngine();

  // Player & Actors
  private playerMesh: ArticulatedCharacter;
  private busMesh: THREE.Group;
  private bots: BotEntity[] = [];

  // Building System
  private pieces = new Map<string, BuildPieceData>();
  private pieceMeshes = new Map<string, BuildMeshHandle>();
  private collisionCells = new Map<string, Set<BuildMeshHandle>>();
  private buildGroup = new THREE.Group();
  private blueprintPreview = createBlueprintPreviewGroup();
  private editOverlay = createEditGridOverlay();
  private weakPointRing: THREE.Mesh;

  // Props, Loot, Projectiles & Tracers
  private props: ActiveProp[] = [];
  private openingChests: Array<{ lid: THREE.Object3D; progress: number }> = [];
  private floorLoot: FloorLootItem[] = [];
  private projectiles: ActiveProjectile[] = [];
  private tracers: ActiveTracer[] = [];
  private lootIdCounter = 1;

  // Game Loop State
  private disposed = false;
  private frameId = 0;
  private drawFence: WebGLSync | null = null;
  private lastNow = performance.now();
  private simTime = 0;
  private realTime = 0;
  private timeScale = 1.0;
  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private hudThrottleAcc = 0;

  // Screen & Match State
  private screen: AppScreenState = 'title';
  private phase: MatchPhase = 'spawn_island';
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private warmupTimer = 15.0;
  private matchTime = 0;
  private pointerLocked = false;
  private overlay: 'map' | 'emotes' | null = null;
  private matchMode: MatchMode = DEFAULT_SETTINGS.matchMode;

  private get canBuild(): boolean {
    return this.matchMode === 'build';
  }

  private get canUseGroundActions(): boolean {
    return this.screen === 'playing' && !this.overlay && (this.phase === 'ground' || this.phase === 'spawn_island');
  }

  // Battle Bus Path (scaled for 900m island)
  private busStart = { x: -435, z: -260 };
  private busEnd = { x: 435, z: 260 };
  private busPos = { x: -435, y: 185, z: -260 };
  private busProgress = 0;
  private busActive = false;

  // Player Physics & Combat State
  private px = SPAWN_ISLAND_CENTER.x;
  private py = 6.4;
  private pz = SPAWN_ISLAND_CENTER.z;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private yaw = Math.PI * 0.75; // Facing Westhaven / open arena
  private pitch = -0.06;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private distWalked = 0;
  private sprint = initialSprintState();
  private overshield = 0;
  private lastCombatHit = -Infinity;
  private isSliding = false;
  private slideTimer = 0;
  private slideDirX = 0;
  private slideDirZ = 1;
  private isCrouching = false;
  private isAds = false;
  private stillTime = 0;
  private shockwaveNoFall = false;

  private hp = 100;
  private shield = 50;
  private playerAlive = true;
  private elims = 0;
  private damageDealt = 0;
  private buildsPlaced = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private activeEmote: EmoteId | null = null;

  // Inventory & Building State
  private mats: Record<MaterialType, number> = { wood: 999, brick: 999, metal: 999 };
  private activeMaterial: MaterialType = 'wood';
  private buildMode = false;
  private selectedBuildPiece: BuildPieceType = 'wall';
  private selectedTrap: TrapSubType = 'launch_pad';
  private trapCounts: Record<TrapSubType, number> = { launch_pad: 2, campfire: 2 };
  private activeSlot = 1; // 0 = pickaxe, 1..5 = weapons/items
  private inventory: (InventoryItem | null)[] = [null, null, null, null, null];
  private ammoReserve: Record<'medium' | 'shells' | 'light' | 'heavy', number> = {
    medium: 180,
    shells: 40,
    light: 240,
    heavy: 24,
  };

  private fireCooldown = 0;
  private turboBuildCooldown = 0;
  private shotgunDelay = 0;
  private reloadTimer = 0;
  private reloadDuration = 0;
  private lastReloadStage = 0;
  private healTimer = 0;
  private healDuration = 0;
  private healSlotIndex = -1;
  private recentBloom = 0;
  private pickaxeSwingTimer = 0;
  private recoilKick = 0;
  private cycleTimer = 0;
  private cycleDuration = 0;
  private equipTimer = 0;
  private weaponInspectTimer = 0;
  private mantleTimer = 0;
  private landingSquash = 0;
  private muzzleFlashTimer = 0;
  private weakPointStreak = 0;
  private weakPointPos = new THREE.Vector3();
  private weakPointTargetKey: string | null = null;
  private weakPointActive = false;

  // Edit Mode State
  private editMode: EditModeState = {
    active: false,
    pieceKey: null,
    pieceType: null,
    gridSize: 3,
    tiles: [],
    isEnemyLocked: false,
  };
  private editDragging = false;
  private editDragValue = true;

  // Camera & Juice
  private camPos = new THREE.Vector3(0, 60, 120);
  private camLook = new THREE.Vector3(0, 12, 0);
  private trauma = 0;
  private hitmarker: HudSnapshot['hitmarker'] = 'none';
  private hitmarkerTimer = 0;
  private damageIndicatorAngle: number | null = null;
  private damageIndicatorAlpha = 0;
  private bannerText: string | null = null;
  private bannerTimer = 0;
  private matchStats: MatchStats | null = null;

  // Storm & Feeds
  private storm: StormState = createInitialStorm(1);
  private stormDamageAcc = 0;
  private killFeed: KillFeedEntry[] = [];
  private damageNumbers: (DamageNumberUI & { worldX: number; worldY: number; worldZ: number })[] = [];
  private audioCues: (AudioCueUI & { expiresAt: number })[] = [];
  private nextEventId = 1;

  // Unified Input State
  private keys = new Set<string>();
  private mouseLeft = false;
  private mouseRight = false;
  private lastInteractPrompt: string | null = null;

  // Pre-allocated scratch vectors (Zero-GC render loop!)
  private _v1 = new THREE.Vector3();
  private _v2 = new THREE.Vector3();
  private _v3 = new THREE.Vector3();
  private _raycaster = new THREE.Raycaster();
  private _ndcCenter = new THREE.Vector2(0, 0);
  private _projVec = new THREE.Vector3();
  private _clockTowerCenter = { x: -112, y: 27, z: -64 };

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onToggleMap: () => void,
    onToggleEmoteWheel: () => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onToggleMap = onToggleMap;
    this.onToggleEmoteWheel = onToggleEmoteWheel;

    // Detect Software WebGL (SwiftShader / llvmpipe / WARP) via GPU renderer string only
    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setPixelRatio(this.isSoftwareGl ? Math.min(0.8, 740 / window.innerWidth) : Math.min(window.devicePixelRatio, 1.6));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;
    this.renderer.setSize(initW, initH);

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // WebGL context loss safety
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd6d2cc);
    this.scene.fog = new THREE.FogExp2(0xc2c8c7, 0.00145);

    this.camera = new THREE.PerspectiveCamera(68, initW / initH, 0.2, 2800);

    // Post-processing UnrealBloomPass + OutputPass on hardware GPU (cleanly bypassed on SwiftShader)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.12, 0.36, 1.05);
      this.composer.addPass(bloom);
      this.composer.addPass(new OutputPass());
    }

    // Mandatory RoomEnvironment PMREM for realistic metallic PBR reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environmentTarget = pmrem.fromScene(room, 0.08, 0.1, 100, { size: this.isSoftwareGl ? 64 : 256 });
    this.scene.environment = this.environmentTarget.texture;
    this.scene.environmentIntensity = 0.42;
    room.dispose();
    pmrem.dispose();

    // Golden-Hour Unreal Daylight Key + Sky/Earth Bounce Hemisphere Fill
    const sunDir = this.sunDirection;
    this.sunLight = new THREE.DirectionalLight(0xffe8c2, 2.05);
    this.sunLight.position.copy(sunDir).multiplyScalar(160);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(this.isSoftwareGl ? 512 : 2048, this.isSoftwareGl ? 512 : 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 380;
    const d = 95;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const hemi = new THREE.HemisphereLight(0xb4c6d2, 0x756a52, 1.15);
    this.scene.add(hemi);

    // Dynamic Muzzle Flash PointLight
    this.muzzleLight = new THREE.PointLight(0xffcb66, 0, 11, 1.8);
    this.scene.add(this.muzzleLight);

    // Procedural Textures & Build Materials
    this.texPack = createProceduralTextures(this.renderer);
    this.buildMaterials = createBuildMaterials(this.texPack);

    // Generate POIs first to obtain Clock Tower coordinates
    const poiData = generateAllPois();
    this._clockTowerCenter = poiData.clockTowerCenter;

    // Build stylized world, GLSL Water, GLSL Storm, InstancedMesh grass & trees
    this.worldEnv = createWorldEnvironment(
      this.scene,
      sunDir,
      this.texPack,
      this._clockTowerCenter,
      !this.isSoftwareGl,
    );
    this.worldEnv.setGrassDensity(this.settings.grassDensity);
    this.particles = new ParticlePool(this.scene, 360);
    this.shellCasings = new ShellCasingPool(this.scene, 64);
    this.rebootDrones = new RebootDronePool(this.scene);

    // Add build group, blueprint preview, edit overlay, and weak-point crit ring
    this.scene.add(this.buildGroup);
    this.blueprintPreview.group.visible = false;
    this.scene.add(this.blueprintPreview.group);
    this.scene.add(this.editOverlay.group);

    this.weakPointRing = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.34, 20),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, depthTest: false }),
    );
    this.weakPointRing.renderOrder = 25;
    this.weakPointRing.visible = false;
    this.scene.add(this.weakPointRing);

    // Create Player Character & Battle Bus
    this.playerMesh = createArticulatedCharacter(PLAYER_PALETTE, this.texPack.contactShadowMap, !this.isSoftwareGl);
    this.scene.add(this.playerMesh.root);

    this.busMesh = createBattleBusMesh();
    this.busMesh.position.set(-120, 105, -75);
    this.scene.add(this.busMesh);

    // Populate POIs, Props, Floor Loot, and 28 Human-Like Bots
    this.populateWorldFromSeed(poiData);

    // Pre-warm shaders on hardware GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.syncDocumentState();
    this.emitHud();
    this.startLoop();
  }

  private populateWorldFromSeed(poiData: ReturnType<typeof generateAllPois>): void {
    // Clear previous match objects
    for (const key of this.pieceMeshes.keys()) this.removeBuildMesh(key);
    this.pieces.clear();

    for (const pr of this.props) {
      this.scene.remove(pr.mesh);
      disposeObject(pr.mesh);
    }
    this.props = [];
    this.openingChests = [];

    for (const fl of this.floorLoot) {
      this.scene.remove(fl.mesh);
      disposeObject(fl.mesh);
    }
    this.floorLoot = [];

    for (const b of this.bots) {
      this.scene.remove(b.mesh.root);
      disposeObject(b.mesh.root);
    }

    // Spawn all grid-aligned POI pieces
    for (const p of poiData.pieces) {
      if (!this.canBuild && p.ownerId === 'poi' && p.type === 'trap') continue;
      this.pieces.set(p.key, { ...p, editTiles: [...p.editTiles] });
      const handle = buildPieceGeometryGroup(p, this.buildMaterials, !this.isSoftwareGl);
      this.addBuildMesh(p.key, handle);
    }

    // Spawn destructible interior & exterior props
    for (const seed of poiData.props) {
      const mesh = createWorldPropMesh(seed.kind);
      mesh.position.set(seed.x, seed.y, seed.z);
      mesh.rotation.y = seed.rotY;
      this.scene.add(mesh);
      this.props.push({ seed: { ...seed }, mesh, alive: true });
    }

    // Scatter abundant glowing floor loot across all 8 Named POIs & 4 Roadside Outposts so player & bots all scavenge real gear!
    const lootKinds: WeaponKind[] = ['ar', 'shotgun', 'smg', 'mini_shield', 'ar', 'shotgun', 'big_pot', 'medkit', 'sniper', 'smg', 'chug_splash', 'shockwave', 'ar', 'shotgun'];
    const rarities: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

    for (const poi of POIS) {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + 0.25;
        const r = 6 + (i % 4) * 8.2;
        const lx = poi.x + Math.cos(a) * r;
        const lz = poi.z + Math.sin(a) * r;
        const ly = getWalkableTerrainHeight(lx, lz);
        const kind = lootKinds[(i + poi.name.length) % lootKinds.length];
        const rarity = rarities[Math.min(4, Math.floor((i * 1.15) % 5))];
        this.spawnFloorLoot(kind, rarity, lx, ly, lz);
      }
    }

    for (const op of ROAD_OUTPOSTS) {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        const lx = op.x + Math.cos(a) * 8.5;
        const lz = op.z + Math.sin(a) * 8.5;
        const ly = getWalkableTerrainHeight(lx, lz);
        const kind = lootKinds[(i * 2 + op.name.length) % lootKinds.length];
        const rarity = rarities[Math.min(3, (i + 1) % 4)];
        this.spawnFloorLoot(kind, rarity, lx, ly, lz);
      }
    }

    // Practice weapons on Spawn Island
    const sx = SPAWN_ISLAND_CENTER.x;
    const sz = SPAWN_ISLAND_CENTER.z;
    this.spawnFloorLoot('sniper', 'legendary', sx - 5, 6.4, sz - 5);
    this.spawnFloorLoot('shockwave', 'epic', sx + 4, 6.4, sz - 5);
    this.spawnFloorLoot('chug_splash', 'rare', sx, 6.4, sz - 6);

    // Spawn 32 Player-Parity Bots distributed across all 8 POIs & 4 Outposts
    this.bots = createBots(TOTAL_BOTS, this.scene, this.texPack.contactShadowMap, !this.isSoftwareGl, this.canBuild);
  }

  private spawnFloorLoot(kind: WeaponKind, rarity: Rarity, x: number, y: number, z: number, countOverride?: number): void {
    const spec = WEAPON_SPECS[kind];
    const count = countOverride ?? (spec.category === 'heal' || spec.category === 'utility' ? Math.min(3, spec.maxStack) : 1);
    const mesh = createFloorLootMesh(kind, rarity);
    mesh.position.set(x, y + 0.04, z);
    this.scene.add(mesh);
    this.floorLoot.push({
      id: `loot_${this.lootIdCounter++}`,
      kind,
      rarity,
      count,
      x,
      y,
      z,
      mesh,
      collected: false,
    });
  }

  // =========================================================================
  // PUBLIC API FOR REACT SHELL
  // =========================================================================

  public startNewMatch(skipWarmup = false, fromUserGesture = true): void {
    if (fromUserGesture) {
      this.sound.unlock();
    }
    this.matchMode = this.settings.matchMode;
    this.overlay = null;
    this.resetMatchState();
    this.screen = 'playing';
    this.phase = skipWarmup ? 'battle_bus' : 'spawn_island';
    if (skipWarmup) {
      this.launchBattleBus();
    } else {
      this.bannerText = this.canBuild ? 'Build warm-up' : 'Zero Build warm-up';
      this.bannerTimer = 4.0;
      this.snapCameraImmediate();
    }
    this.clearInput();
    this.syncDocumentState();
    this.emitHud();
  }

  public launchBusNow(): void {
    if (this.screen !== 'playing' || this.phase !== 'spawn_island') return;
    this.sound.unlock();
    this.launchBattleBus();
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    if (this.screen !== 'playing' && this.screen !== 'paused') return;
    this.screen = paused ? 'paused' : 'playing';
    if (paused) {
      this.clearInput();
      document.exitPointerLock?.();
    }
    this.syncDocumentState();
    this.emitHud();
  }

  public returnToTitle(): void {
    this.screen = 'title';
    this.overlay = null;
    this.clearInput();
    document.exitPointerLock?.();
    this.syncDocumentState();
    this.emitHud();
  }

  public setOverlay(overlay: 'map' | 'emotes' | null): void {
    this.overlay = overlay;
    this.clearInput();
    if (overlay) document.exitPointerLock?.();
    this.emitHud();
  }

  public updateSettings(next: GameSettings): void {
    this.settings = { ...next };
    this.sound.setVolume(next.masterVolume, next.muted);
    this.worldEnv.setGrassDensity(next.grassDensity);
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.enabled = next.shadowsEnabled;
      this.sunLight.castShadow = next.shadowsEnabled;
    }
  }

  public triggerEmote(emote: EmoteId): void {
    if (this.phase !== 'ground' && this.phase !== 'spawn_island') return;
    this.activeEmote = emote;
    this.buildMode = false;
    this.cancelEditMode();
    this.emitHud();
  }

  public requestPointerLock(): void {
    if (this.screen === 'playing' && !this.overlay && this.renderer.domElement.requestPointerLock) {
      try {
        const pending = this.renderer.domElement.requestPointerLock();
        pending?.catch(() => undefined);
      } catch {
        // Ignore headless / sandbox lock rejections
      }
    }
  }

  public selectSlot(slot: number): void {
    if (!this.canUseGroundActions) return;
    if (slot < 0 || slot > 5) return;
    this.cancelReload();
    this.cancelHeal();
    this.cancelEditMode();
    this.weaponInspectTimer = 0;
    this.buildMode = false;
    this.activeSlot = slot;
    const item = slot === 0 ? null : this.inventory[slot - 1];
    if (item && item.kind === 'shotgun') {
      this.shotgunDelay = Math.max(this.shotgunDelay, SHOTGUN_SWAP_DELAY * 0.65);
    }
    this.equipTimer = 0.35;
    this.sound.playEquipRack();
    this.playerMesh.setWeapon(item ? item.kind : 'pickaxe');
    this.emitHud();
  }

  public selectBuildPiece(piece: BuildPieceType): void {
    if (!this.canBuild || !this.canUseGroundActions) return;
    this.cancelReload();
    this.cancelHeal();
    this.cancelEditMode();
    this.weaponInspectTimer = 0;
    this.activeEmote = null;
    this.buildMode = true;
    this.selectedBuildPiece = piece;
    this.blueprintPreview.setPieceType(piece);
    this.emitHud();
  }

  public cycleMaterial(): void {
    if (!this.canBuild || !this.canUseGroundActions) return;
    const order: MaterialType[] = ['wood', 'brick', 'metal'];
    const idx = order.indexOf(this.activeMaterial);
    this.activeMaterial = order[(idx + 1) % order.length];
    this.sound.playEditClick(false);
    this.emitHud();
  }

  public toggleEditTile(index: number): void {
    if (!this.editMode.active || this.editMode.isEnemyLocked) return;
    if (index < 0 || index >= this.editMode.tiles.length) return;
    this.editMode.tiles[index] = !this.editMode.tiles[index];
    this.sound.playEditClick(false);
    const piece = this.editMode.pieceKey ? this.pieces.get(this.editMode.pieceKey) : null;
    if (piece) {
      this.editOverlay.sync(piece, this.editMode.tiles, false);
    }
    this.emitHud();
  }

  public confirmEdit(): void {
    if (!this.editMode.active || !this.editMode.pieceKey || this.editMode.isEnemyLocked) {
      this.cancelEditMode();
      return;
    }
    const piece = this.pieces.get(this.editMode.pieceKey);
    if (!piece) {
      this.cancelEditMode();
      return;
    }

    const res =
      piece.type === 'wall'
        ? classifyWallEdit(this.editMode.tiles)
        : piece.type === 'floor' || piece.type === 'ramp' || piece.type === 'cone'
          ? classify2x2Edit(piece.type, this.editMode.tiles)
          : { valid: false, shape: 'full' };

    if (res.valid) {
      piece.editTiles = [...this.editMode.tiles];
      piece.editShape = res.shape;
      this.rebuildPieceMesh(piece);
      this.sound.playEditClick(true);
    }
    this.cancelEditMode();
    this.emitHud();
  }

  public resetEditPiece(): void {
    if (!this.editMode.active || !this.editMode.pieceKey || this.editMode.isEnemyLocked) return;
    const piece = this.pieces.get(this.editMode.pieceKey);
    if (!piece) return;
    piece.editTiles = Array(piece.type === 'wall' ? 9 : 4).fill(false);
    piece.editShape = 'full';
    this.rebuildPieceMesh(piece);
    this.sound.playEditClick(true);
    this.cancelEditMode();
    this.emitHud();
  }

  private resetMatchState(): void {
    const poiData = generateAllPois();
    this._clockTowerCenter = poiData.clockTowerCenter;
    this.populateWorldFromSeed(poiData);

    // Clear active projectiles / tracers
    for (const pr of this.projectiles) { this.scene.remove(pr.mesh); disposeObject(pr.mesh); }
    this.projectiles = [];
    for (const tr of this.tracers) { this.scene.remove(tr.line); disposeObject(tr.line); }
    this.tracers = [];

    // Spawn player on Spawn Island facing open practice ramp, chest, and distant main island
    this.px = SPAWN_ISLAND_CENTER.x + 2;
    this.py = 6.4;
    this.pz = SPAWN_ISLAND_CENTER.z + 6;
    this.pvx = 0;
    this.pvy = 0;
    this.pvz = 0;
    this.yaw = 0.28; // Looking North-West across practice builds toward main island!
    this.pitch = -0.06;
    this.grounded = true;
    this.sprint = initialSprintState();
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.distWalked = 0;
    this.stillTime = 0;
    this.shockwaveNoFall = false;
    this.stormDamageAcc = 0;
    this.fireCooldown = 0;
    this.shotgunDelay = 0;
    this.turboBuildCooldown = 0;
    this.recentBloom = 0;
    this.pickaxeSwingTimer = 0;
    this.hitstopTimer = 0;
    this.muzzleFlashTimer = 0;
    this.trauma = 0;
    this.hitmarker = 'none';
    this.hitmarkerTimer = 0;
    this.damageIndicatorAlpha = 0;
    this.damageIndicatorAngle = null;
    this.weakPointActive = false;
    this.weakPointTargetKey = null;
    this.weakPointStreak = 0;
    this.lastInteractPrompt = null;
    this.cancelReload();
    this.cancelHeal();
    this.isSliding = false;
    this.isCrouching = false;
    this.isAds = false;
    this.activeEmote = null;

    this.hp = 100;
    this.shield = 50;
    this.resetOvershield();
    this.playerAlive = true;
    this.elims = 0;
    this.damageDealt = 0;
    this.buildsPlaced = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.matchTime = 0;
    this.warmupTimer = 15.0;
    this.timeScale = 1.0;
    this.slowMoTimer = 0;
    this.matchStats = null;
    this.killFeed = [];
    this.damageNumbers = [];
    this.audioCues = [];

    // Infinite mats + sample weapons on Spawn Island
    this.mats = this.canBuild ? { wood: 999, brick: 999, metal: 999 } : { wood: 0, brick: 0, metal: 0 };
    this.trapCounts = this.canBuild ? { launch_pad: 2, campfire: 2 } : { launch_pad: 0, campfire: 0 };
    this.inventory = [
      { id: 'starter_ar', kind: 'ar', rarity: 'rare', ammoInMag: 30, count: 1 },
      { id: 'starter_pump', kind: 'shotgun', rarity: 'epic', ammoInMag: 5, count: 1 },
      { id: 'starter_smg', kind: 'smg', rarity: 'rare', ammoInMag: 35, count: 1 },
      { id: 'starter_minis', kind: 'mini_shield', rarity: 'uncommon', ammoInMag: 0, count: 4 },
      { id: 'starter_shock', kind: 'shockwave', rarity: 'epic', ammoInMag: 0, count: 3 },
    ];
    // Practice ammo reserve on Spawn Island
    this.ammoReserve = { medium: 180, shells: 40, light: 240, heavy: 24 };
    this.activeSlot = 1;
    this.buildMode = false;
    this.equipTimer = 0;
    this.weaponInspectTimer = 0;
    this.recoilKick = 0;
    this.cycleTimer = 0;
    this.mantleTimer = 0;
    this.landingSquash = 0;
    this.playerMesh.setWeapon('ar');
    this.playerMesh.setGliderVisible(false);
    this.playerMesh.root.visible = true;
    this.cancelEditMode();

    // Randomized diagonal Battle Bus route across the 900m island
    const angle = Math.random() * Math.PI * 2;
    this.busStart = { x: Math.cos(angle) * 440, z: Math.sin(angle) * 440 };
    this.busEnd = { x: -this.busStart.x, z: -this.busStart.z };
    this.busPos = { x: this.busStart.x, y: 185, z: this.busStart.z };
    this.busProgress = 0;
    this.busActive = false;

    this.storm = createInitialStorm(Math.floor(Math.random() * 1000) + 1);
  }

  private resetOvershield(): void {
    this.overshield = this.canBuild ? 0 : MAX_OVERSHIELD;
    this.lastCombatHit = -Infinity;
  }

  private launchBattleBus(): void {
    this.phase = 'battle_bus';
    this.busActive = true;
    this.busProgress = 0;
    this.busPos = { x: this.busStart.x, y: 185, z: this.busStart.z };
    this.busMesh.position.set(this.busPos.x, this.busPos.y, this.busPos.z);
    this.busMesh.visible = true;
    // Aim camera cleanly behind the Battle Bus looking over the urban skyline!
    const dirX = this.busEnd.x - this.busStart.x;
    const dirZ = this.busEnd.z - this.busStart.z;
    this.yaw = Math.atan2(-dirX, -dirZ);
    this.pitch = -0.28;
    this.playerMesh.root.visible = false;
    this.buildMode = false;
    this.cancelEditMode();
    this.cancelReload();
    this.cancelHeal();
    this.activeEmote = null;
    this.weaponInspectTimer = 0;

    // TRUE ZERO-GEAR BATTLE ROYALE DROP: 0 guns, 0 mats, 0 shields, 0 heals — Pickaxe ONLY!
    this.mats = { wood: 0, brick: 0, metal: 0 };
    this.trapCounts = { launch_pad: 0, campfire: 0 };
    this.ammoReserve = { medium: 0, shells: 0, light: 0, heavy: 0 };
    this.hp = 100;
    this.shield = 0;
    this.resetOvershield();
    this.sprint = initialSprintState();
    this.isSliding = false;
    this.isCrouching = false;
    this.isAds = false;
    this.grounded = false;
    this.jumpBufferTimer = 0;
    this.coyoteTimer = 0;
    this.lastInteractPrompt = null;
    this.weakPointActive = false;
    this.weakPointTargetKey = null;
    this.blueprintPreview.group.visible = false;
    this.weakPointRing.visible = false;
    this.inventory = [null, null, null, null, null];
    this.activeSlot = 0;
    this.playerMesh.setWeapon('pickaxe');
    this.sound.playBusHorn();
    this.bannerText = null;
    this.bannerTimer = 4.5;
    this.snapCameraImmediate();
    this.syncDocumentState();
  }

  private snapCameraImmediate(): void {
    if (this.phase === 'battle_bus') {
      const dirX = this.busEnd.x - this.busStart.x;
      const dirZ = this.busEnd.z - this.busStart.z;
      const len = Math.hypot(dirX, dirZ) || 1;
      this.camPos.set(
        this.busPos.x - (dirX / len) * 26,
        this.busPos.y + 13,
        this.busPos.z - (dirZ / len) * 26,
      );
      this.camLook.set(this.busPos.x + (dirX / len) * 30, this.busPos.y - 12, this.busPos.z + (dirZ / len) * 30);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }
    const look = this.getLookDirection();
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const anchorX = this.px + rightX * 0.95;
    const anchorY = this.py + 1.62;
    const anchorZ = this.pz + rightZ * 0.95;
    this.camPos.set(anchorX - look.x * 4.2, anchorY - look.y * 4.2, anchorZ - look.z * 4.2);
    this.camLook.set(anchorX + look.x * 35, anchorY + look.y * 35, anchorZ + look.z * 35);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  // =========================================================================
  // INPUT HANDLING
  // =========================================================================

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
  };

  private clearInput(): void {
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.isAds = false;
    this.sprint.active = false;
    this.editDragging = false;
    this.jumpBufferTimer = 0;
  }

  private handleBlur = (): void => {
    this.clearInput();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) this.clearInput();
    this.lastNow = performance.now();
  };

  private handlePointerLockChange = (): void => {
    const wasLocked = this.pointerLocked;
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (wasLocked && !this.pointerLocked) this.clearInput();
    this.emitHud();
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.screen === 'playing') {
      e.preventDefault();
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (!this.canUseGroundActions || !e.deltaY || (e.target as HTMLElement | null)?.closest?.('[data-ui-modal]')) return;
    const dir = e.deltaY > 0 ? 1 : -1;
    const next = (this.activeSlot + dir + 6) % 6;
    this.selectSlot(next);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (e.repeat) return;

    if (this.overlay) {
      if (code === 'Escape' || (this.overlay === 'map' && code === 'KeyM') || (this.overlay === 'emotes' && code === 'KeyB')) {
        e.preventDefault();
        if (this.overlay === 'map') this.onToggleMap();
        else this.onToggleEmoteWheel();
      }
      return;
    }

    const target = e.target as HTMLElement | null;
    if (this.screen === 'title' && document.querySelector('[data-ui-modal]')) return;
    if ((code === 'Enter' || code === 'Space') && target?.closest?.('button, select, input, [data-ui-modal]')) return;

    // Title screen Enter/Space start handshake
    if (this.screen === 'title' && (code === 'Enter' || code === 'Space')) {
      e.preventDefault();
      this.startNewMatch(false);
      return;
    }

    // Escape / P toggles Settings Pause modal
    if (code === 'Escape' || code === 'KeyP') {
      if (this.screen === 'playing') {
        if (this.editMode.active) {
          this.cancelEditMode();
          this.emitHud();
          return;
        }
        this.setPaused(true);
      } else if (this.screen === 'paused') {
        this.setPaused(false);
      }
      return;
    }

    if (this.screen !== 'playing') return;

    const firstPress = !this.keys.has(code);
    this.keys.add(code);

    if (!firstPress) return;

    // Map & Emote Wheel overlays
    if (code === 'KeyM') {
      this.onToggleMap();
      return;
    }
    if (code === 'KeyB' && this.canUseGroundActions) {
      this.onToggleEmoteWheel();
      return;
    }

    // Space: Jump from Bus / Toggle Glider / Ground Jump & Mantle
    if (code === 'Space') {
      e.preventDefault();
      if (this.phase === 'battle_bus') {
        this.jumpFromBattleBus();
      } else if (this.phase === 'skydiving') {
        this.deployGlider();
      } else if (this.phase === 'gliding') {
        const alt = this.py - getWalkableTerrainHeight(this.px, this.pz);
        if (alt > 46) {
          this.phase = 'skydiving';
          this.playerMesh.setGliderVisible(false);
          this.syncDocumentState();
          this.emitHud();
        }
      } else {
        this.jumpBufferTimer = 0.14;
        this.activeEmote = null;
      }
      return;
    }

    if (this.phase !== 'ground' && this.phase !== 'spawn_island') return;

    // Weapon / Pickaxe slots
    if (code === 'KeyF' || code === 'Backquote') this.selectSlot(0);
    if (code === 'Digit1') this.selectSlot(1);
    if (code === 'Digit2') this.selectSlot(2);
    if (code === 'Digit3') this.selectSlot(3);
    if (code === 'Digit4') this.selectSlot(4);
    if (code === 'Digit5') this.selectSlot(5);

    // Quick Build Piece Keys: Z Wall, X Floor, C Ramp (or Slide if sprinting outside build mode), V Cone, T Trap
    if (code === 'KeyZ') this.selectBuildPiece('wall');
    if (code === 'KeyX') this.selectBuildPiece('floor');
    if (code === 'KeyV') this.selectBuildPiece('cone');
    if (code === 'KeyT' && this.canBuild) {
      if (this.buildMode && this.selectedBuildPiece === 'trap') {
        this.selectedTrap = this.selectedTrap === 'launch_pad' ? 'campfire' : 'launch_pad';
        this.emitHud();
      } else {
        this.selectBuildPiece('trap');
      }
    }
    if (code === 'KeyQ' && this.canBuild) {
      if (this.buildMode) {
        this.buildMode = false;
        this.emitHud();
      } else {
        this.selectBuildPiece(this.selectedBuildPiece);
      }
    }

    // C key: Slide if sprinting in combat mode, else Ramp/Stairs!
    if (code === 'KeyC') {
      if (this.sprint.active && !this.buildMode && this.grounded) {
        this.startSlide();
      } else {
        this.selectBuildPiece('ramp');
      }
    }

    // Left Ctrl: Slide if sprinting, else toggle crouch
    if (code === 'ControlLeft' || code === 'ControlRight') {
      if (this.sprint.active && this.grounded) {
        this.startSlide();
      } else {
        this.isCrouching = !this.isCrouching;
        this.emitHud();
      }
    }

    // G Key: Enter / Confirm Piece Edit Mode
    if (code === 'KeyG' && this.canBuild) {
      if (this.editMode.active) {
        this.confirmEdit();
      } else {
        this.tryEnterEditMode();
      }
    }

    // R Key: Manual Reload or Rotate Ramp in build mode
    if (code === 'KeyR') {
      if (!this.buildMode) {
        this.startReload();
      }
    }

    // E Key: Interact (Open Chest / Ammo Box / Pick up Floor Loot)
    if (code === 'KeyE') {
      this.tryInteract();
    }

    // I Key: Weapon Inspect animation
    if (code === 'KeyI' && !this.buildMode && this.reloadTimer <= 0 && this.healTimer <= 0) {
      this.weaponInspectTimer = 1.85;
      this.sound.playEquipRack();
      this.emitHud();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'Space' && this.pvy > 4.5 && (this.phase === 'ground' || this.phase === 'spawn_island')) {
      this.pvy *= 0.55; // Responsive variable jump height
    }
    if ((e.code === 'ControlLeft' || e.code === 'ControlRight' || e.code === 'KeyC') && this.isSliding) {
      this.isSliding = false;
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.screen !== 'playing' || this.overlay) return;
    // Ignore clicks on interactive HTML buttons/overlays
    const target = e.target as HTMLElement | null;
    if (target && target !== this.renderer.domElement && target.closest('button, input, select, [data-ui-modal]')) {
      return;
    }

    this.sound.unlock();
    if (!this.pointerLocked && this.phase !== 'battle_bus') {
      this.requestPointerLock();
    }
    if (!this.canUseGroundActions) return;

    if (e.button === 0) {
      this.mouseLeft = true;
      this.activeEmote = null;

      if (this.editMode.active) {
        this.editDragging = true;
        this.pickEditTileAtCrosshair(true);
        return;
      }

      if (this.buildMode) {
        this.tryPlaceCurrentBuild();
        this.turboBuildCooldown = 0.05;
      } else {
        this.tryFireOrUse();
      }
    } else if (e.button === 2) {
      this.mouseRight = true;
      if (this.editMode.active) {
        // Right-click instantly resets piece back to unedited full state!
        this.resetEditPiece();
      } else if (this.buildMode) {
        // Right-click switches Wood -> Brick -> Metal
        this.cycleMaterial();
      } else {
        this.isAds = true;
        this.emitHud();
      }
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeft = false;
      if (this.editMode.active && this.editDragging) {
        this.editDragging = false;
        if (this.settings.editOnRelease) {
          this.confirmEdit();
        }
      }
    } else if (e.button === 2) {
      this.mouseRight = false;
      if (this.isAds) {
        this.isAds = false;
        this.emitHud();
      }
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.screen !== 'playing' || this.overlay) return;
    // Rotate camera when pointer locked OR while holding right/left drag if pointer lock unavailable
    if (!this.pointerLocked && !this.mouseRight && !this.editDragging) return;

    let sens = 0.0023 * this.settings.lookSensitivity;
    if (this.editMode.active) sens *= this.settings.editMultiplier;
    else if (this.buildMode) sens *= this.settings.buildMultiplier;
    else if (this.isAds) sens *= this.settings.adsMultiplier;

    // Clamp large synthetic pointer-lock jumps so camera never snaps wildly
    const mx = Math.max(-75, Math.min(75, e.movementX));
    const my = Math.max(-75, Math.min(75, e.movementY));

    this.yaw -= mx * sens;
    this.pitch = Math.max(-1.28, Math.min(1.18, this.pitch - my * sens));

    if (this.editMode.active && this.editDragging) {
      this.pickEditTileAtCrosshair(false);
    }
  };

  // =========================================================================
  // MAIN SIMULATION & SOFTWARE-WEBGL PACED LOOP
  // =========================================================================

  private startLoop(): void {
    this.lastNow = performance.now();
    this.tick();
  }

  private canDraw(): boolean {
    if (!this.drawFence) return true;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl.getSyncParameter(this.drawFence, gl.SYNC_STATUS) === gl.UNSIGNALED) return false;
    gl.deleteSync(this.drawFence);
    this.drawFence = null;
    return true;
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const elapsed = Math.min(0.24, Math.max(0.001, (now - this.lastNow) / 1000));
    this.lastNow = now;
    this.realTime += elapsed;

    if (this.screen === 'title') {
      this.updateTitleFlyover(elapsed);
    } else if (this.screen === 'playing') {
      const steps = Math.ceil(elapsed / (1 / 30));
      for (let step = 0; step < steps && this.screen === 'playing'; step++) {
        this.updatePlaying(elapsed / steps);
      }
    } else if (this.screen === 'gameover') {
      this.updateVictoryOrbit(elapsed);
    }

    if (this.canDraw()) {
      if (this.composer) this.composer.render();
      else this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        const gl = this.renderer.getContext() as WebGL2RenderingContext;
        this.drawFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
      }
    }

    this.frameId = requestAnimationFrame(this.tick);
  };

  private updateTitleFlyover(dt: number): void {
    this.simTime += dt;
    const angle = this.simTime * 0.035 + 0.72;
    const tilted = POIS[0];
    const targetX = tilted.x + 28;
    const targetZ = tilted.z + 24;
    const radius = 134;
    this.camPos.set(
      targetX + Math.cos(angle) * radius,
      54 + Math.sin(this.simTime * 0.35) * 6,
      targetZ + Math.sin(angle) * radius,
    );
    this.camLook.set(tilted.x - 9, 16, tilted.z + 5);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Ambient Battle Bus cruising over Westhaven & Glasswater Lake skyline
    const busA = this.simTime * 0.09 + 1.25;
    this.busMesh.position.set(tilted.x + 40 + Math.cos(busA) * 120, 78, tilted.z + 30 + Math.sin(busA) * 120);
    this.busMesh.rotation.y = -busA;

    this.worldEnv.update(this.simTime, 0, 0, 490, this.camera.position.x, this.camera.position.z, false, false, 54);
    this.sunLight.target.position.set(targetX, 10, targetZ);
    this.sunLight.position.copy(this.sunLight.target.position).addScaledVector(this.sunDirection, 165);
  }

  private updateVictoryOrbit(dt: number): void {
    this.simTime += dt * 0.35;
    const a = this.realTime * 0.65;
    this.camera.position.set(this.px + Math.cos(a) * 6.5, this.py + 3.1, this.pz + Math.sin(a) * 6.5);
    this.camera.lookAt(this.px, this.py + 1.3, this.pz);
    this.playerMesh.updateAnimation({
      dt,
      time: this.realTime,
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
      emote: this.activeEmote ?? 'victory_spin',
      distWalked: this.distWalked,
    });
    this.worldEnv.update(
      this.simTime,
      this.storm.centerX,
      this.storm.centerZ,
      this.storm.currentRadius,
      this.camera.position.x,
      this.camera.position.z,
      true,
    );
    this.particles.update(dt * 0.4);
  }

  private updatePlaying(rawDt: number): void {
    // Hitstop & Slow-Mo Victory Royale pacing
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
    }
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= rawDt;
      this.timeScale = 0.24;
      if (this.slowMoTimer <= 0) {
        this.timeScale = 1.0;
        this.finalizeMatchEnd(true);
        return;
      }
    }

    const dt = this.hitstopTimer > 0 ? rawDt * 0.08 : rawDt * this.timeScale;
    this.simTime += dt;

    // Banner & UI timers
    if (this.bannerTimer > 0) {
      this.bannerTimer -= rawDt;
      if (this.bannerTimer <= 0) this.bannerText = null;
    }
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= rawDt;
      if (this.hitmarkerTimer <= 0) this.hitmarker = 'none';
    }
    if (this.damageIndicatorAlpha > 0) {
      this.damageIndicatorAlpha = Math.max(0, this.damageIndicatorAlpha - rawDt * 1.4);
    }
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - rawDt * 2.6);
    }

    // Phase progression: Spawn Island -> Battle Bus
    if (this.phase === 'spawn_island') {
      this.warmupTimer -= rawDt;
      if (this.warmupTimer <= 0) {
        this.launchBattleBus();
      }
    } else {
      this.matchTime += dt;
      // Advance Battle Bus diagonal path across 900m island
      if (this.busActive) {
        this.busProgress += dt * 0.032; // ~31s flight across entire 900m island
        const t = Math.min(1, this.busProgress);
        this.busPos.x = this.busStart.x + (this.busEnd.x - this.busStart.x) * t;
        this.busPos.z = this.busStart.z + (this.busEnd.z - this.busStart.z) * t;
        this.busMesh.position.set(this.busPos.x, this.busPos.y, this.busPos.z);
        this.busMesh.rotation.y = Math.atan2(this.busEnd.x - this.busStart.x, this.busEnd.z - this.busStart.z);

        if (this.phase === 'battle_bus') {
          this.px = this.busPos.x;
          this.py = this.busPos.y - 3;
          this.pz = this.busPos.z;
          if (this.busProgress >= 0.94) {
            this.jumpFromBattleBus();
          }
        }
        if (this.busProgress >= 1.0) {
          this.busActive = false;
          this.busMesh.visible = false;
        }
      }

      // Advance Storm Shrink & Apply Storm Damage to Player
      this.storm = advanceStorm(this.storm, dt);
      if (this.phase === 'ground' && this.playerAlive && isPointInStorm(this.px, this.pz, this.storm)) {
        this.stormDamageAcc += this.storm.damagePerSecond * dt;
        // Storm rain particles around player
        if (Math.random() < 0.45) {
          this.particles.spawnBurst(
            this.px + (Math.random() - 0.5) * 14,
            this.py + 8,
            this.pz + (Math.random() - 0.5) * 14,
            2,
            0xc084fc,
            4,
            0.09,
            0.55,
            26,
          );
        }
        if (this.stormDamageAcc >= 1.0) {
          const dmg = Math.floor(this.stormDamageAcc);
          this.stormDamageAcc -= dmg;
          this.damagePlayer(dmg, true, null, 'The Storm', 'Storm');
        }
      }
    }

    if (this.screen !== 'playing') return;
    if (!this.canBuild && this.phase === 'ground') {
      this.overshield = advanceOvershield(this.overshield, this.simTime - this.lastCombatHit, dt);
    }

    // Update Player Movement & Actions
    if (this.phase === 'skydiving' || this.phase === 'gliding') {
      this.updateAirborneDrop(dt);
    } else if (this.phase === 'ground' || this.phase === 'spawn_island') {
      this.updateGroundPlayer(dt);
    }

    if (this.screen !== 'playing') return;

    // Update Build Solidify Animations & Cozy Campfires
    this.updateBuildAnimationsAndTraps(dt);

    // Update Floor Loot Spin & Chest Shimmer
    this.updateLootAndProps(dt);

    // Update Projectiles & Bullet Tracers
    this.updateProjectiles(dt);
    this.updateTracers(dt);

    // Update Player-Parity Bots (active once bus departs)
    if (this.phase !== 'spawn_island') {
      updateBots(
        this.bots,
        dt,
        this.simTime,
        this.busProgress,
        this.busPos,
        this.busActive || this.busProgress > 0,
        {
          alive: this.playerAlive,
          x: this.px,
          y: this.py,
          z: this.pz,
          speed: Math.hypot(this.pvx, this.pvz),
          isSliding: this.isSliding,
          isAirborne: !this.grounded,
          onGroundPhase: this.phase === 'ground',
        },
        this.storm,
        this.settings.botDifficulty,
        {
          placeBotBuild: (botId, gx, gy, gz, type, ori, mat) => {
            this.placePieceInternal(botId, gx, gy, gz, type, ori, mat);
          },
          onBotShootPlayer: (bot, dmg, isHead, weaponKind) => {
            if (!this.playerAlive || this.phase !== 'ground') return;
            this.damagePlayer(dmg, false, { x: bot.x, z: bot.z }, bot.name, WEAPON_SPECS[weaponKind].shortName);
            if (isHead) this.trauma = Math.min(1, this.trauma + 0.35);
          },
          onBotShootStructure: (_bot, tx, ty, tz, dmg) => {
            this.damageNearbyStructure(tx, ty, tz, dmg);
          },
          onBotFireVisual: (bot, tx, ty, tz, weaponKind) => {
            const dist = Math.hypot(bot.x - this.px, bot.z - this.pz);
            if (dist < 160) {
              this.spawnTracer(bot.x, bot.y + 1.4, bot.z, tx, ty, tz, 0xfbbf24);
              this.sound.playGunshot(weaponKind, Math.max(0.04, 1 - dist / 160));
              this.pushAudioCue(bot.x, bot.z, 'gunfire');
            }
          },
          onBotEliminated: (victim, killerName, weaponName, isPlayerKiller) => {
            this.handleBotEliminated(victim, killerName, weaponName, isPlayerKiller);
          },
          onBotPlaceLaunchPad: (bot) => {
            const gx = Math.floor(bot.x / GRID_X);
            const gy = Math.floor((bot.y + 0.2) / GRID_Y);
            const gz = Math.floor(bot.z / GRID_Z);
            this.placePieceInternal(bot.id, gx, gy, gz, 'floor', 0, 'wood');
            this.placePieceInternal(bot.id, gx, gy, gz, 'trap', 0, 'metal', 'launch_pad');
          },
          findNearestWorldLoot: (x, z, maxRadius, needWeapon, needHeal) =>
            this.findNearestWorldLootForBot(x, z, maxRadius, needWeapon, needHeal),
          botPickupFloorLoot: (bot, lootId) => this.botPickupFloorLoot(bot, lootId),
          botOpenContainer: (bot, propId) => this.botOpenContainer(bot, propId),
          findNearestHarvestableProp: (x, z, maxRadius) => this.findNearestHarvestablePropForBot(x, z, maxRadius),
          botHarvestProp: (bot, propId, dmg) => this.botHarvestWorldProp(bot, propId, dmg),
          hasLineOfSight: (x1, y1, z1, x2, y2, z2) => this.checkLineOfSight(x1, y1, z1, x2, y2, z2),
          resolveGroundMove: (bot, x, z) => this.resolveWallCollisions(bot.x, bot.z, x, bot.y, z),
          floorHeight: (x, y, z) => this.getFloorSupportHeight(x, y, z),
        },
      );
    }

    if (this.screen !== 'playing') return;

    // Update Camera Rig
    this.updateCamera(rawDt);

    // Follow player with directional Sun shadow frustum for razor-sharp 2048x2048 shadows everywhere
    this.sunLight.target.position.set(this.px, this.py, this.pz);
    this.sunLight.position.copy(this.sunLight.target.position).addScaledVector(this.sunDirection, 165);

    // Muzzle flash light decay
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - rawDt);
      this.muzzleLight.intensity = (this.muzzleFlashTimer / 0.065) * 4.5;
    } else {
      this.muzzleLight.intensity = 0;
    }

    // Update Shaders, Storm Rain, Shell Casings, Reboot Drones & Particles
    const inStorm = this.phase === 'ground' && isPointInStorm(this.px, this.pz, this.storm);
    this.worldEnv.update(
      this.simTime,
      this.storm.centerX,
      this.storm.centerZ,
      this.storm.currentRadius,
      this.camera.position.x,
      this.camera.position.z,
      this.phase !== 'spawn_island',
      inStorm,
      this.py,
    );
    this.particles.update(dt);
    this.shellCasings.update(dt);
    this.rebootDrones.update(dt);

    // Check Victory Royale (Player is last survivor!)
    if (this.phase !== 'spawn_island' && this.playerAlive && this.slowMoTimer <= 0) {
      const aliveBots = this.bots.reduce((acc, b) => acc + (b.alive ? 1 : 0), 0);
      if (aliveBots === 0) {
        this.slowMoTimer = 2.0; // 2-second Slow-Mo Victory Royale orbit!
        this.activeEmote = 'victory_spin';
        this.sound.playVictoryFanfare();
        this.bannerText = 'Last survivor';
        this.bannerTimer = 4.0;
        this.emitHud();
      }
    }

    // Throttle HUD state pushes to <= 12Hz
    this.hudThrottleAcc += rawDt;
    if (this.hudThrottleAcc >= 0.085) {
      this.hudThrottleAcc = 0;
      this.emitHud();
    }
  }

  // =========================================================================
  // SKYDIVING, GLIDING & CHAPTER 4/5 THIRD-PERSON MOVEMENT
  // =========================================================================

  private jumpFromBattleBus(): void {
    this.phase = 'skydiving';
    this.px = this.busPos.x;
    this.py = this.busPos.y - 3.5;
    this.grounded = false;
    this.pz = this.busPos.z;
    this.pvx = 0;
    this.pvy = -16;
    this.pvz = 0;
    this.playerMesh.root.visible = true;
    this.playerMesh.setGliderVisible(false);
    this.sound.playGliderDeploy();
    this.bannerText = 'SKYDIVING — PITCH DOWN TO DIVE FASTER · SPACE TO GLIDE';
    this.bannerTimer = 3.5;
    this.syncDocumentState();
    this.emitHud();
  }

  private deployGlider(): void {
    if (this.phase === 'gliding') return;
    this.phase = 'gliding';
    this.playerMesh.setGliderVisible(true);
    this.sound.playGliderDeploy();
    this.syncDocumentState();
    this.emitHud();
  }

  private updateAirborneDrop(dt: number): void {
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const moveF = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const moveR = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    const isGliding = this.phase === 'gliding';
    // Pitching straight down accelerates skydive to terminal velocity with wind streak VFX!
    const diveFactor = Math.max(0, Math.min(1, -this.pitch / 1.1));
    const targetFallSpeed = isGliding ? -9.5 : -24 - diveFactor * 32;
    const horizSpeed = isGliding ? 21 : 29 - diveFactor * 10;

    const dirX = fwdX * moveF + rightX * moveR;
    const dirZ = fwdZ * moveF + rightZ * moveR;
    const len = Math.hypot(dirX, dirZ);

    const targetVx = len > 0.01 ? (dirX / len) * horizSpeed : fwdX * (isGliding ? 8 : 6);
    const targetVz = len > 0.01 ? (dirZ / len) * horizSpeed : fwdZ * (isGliding ? 8 : 6);

    const damp = 1 - Math.exp(-4.5 * dt);
    this.pvx += (targetVx - this.pvx) * damp;
    this.pvz += (targetVz - this.pvz) * damp;
    this.pvy += (targetFallSpeed - this.pvy) * damp;

    this.px += this.pvx * dt;
    this.py += this.pvy * dt;
    this.pz += this.pvz * dt;

    // Wind streak VFX when diving fast
    if (!isGliding && diveFactor > 0.35 && Math.random() < 0.5) {
      this.particles.spawnBurst(
        this.px + (Math.random() - 0.5) * 3.5,
        this.py - 2.0,
        this.pz + (Math.random() - 0.5) * 3.5,
        1,
        0xe0f2fe,
        4,
        0.12,
        0.25,
        -25,
      );
    }

    const groundH = this.getFloorSupportHeight(this.px, this.py, this.pz);
    const alt = this.py - groundH;

    // Auto-deploy 3D Glider at 45m above terrain!
    if (!isGliding && alt <= 45) {
      this.deployGlider();
    }

    if (this.py <= groundH + 0.1) {
      this.py = groundH;
      this.pvy = 0;
      this.grounded = true;
      this.landingSquash = 0.85;
      this.phase = 'ground';
      this.playerMesh.setGliderVisible(false);
      // Keep Pickaxe equipped if dropping zero-gear (slot 1 empty)
      this.selectSlot(this.inventory[0] ? 1 : 0);
      this.particles.spawnBurst(this.px, this.py + 0.2, this.pz, 10, 0xd6d3d1, 5, 0.2, 0.35, 10);
      this.syncDocumentState();
      this.emitHud();
    }

    this.playerMesh.root.position.set(this.px, this.py, this.pz);
    this.playerMesh.root.rotation.set(0, this.yaw + Math.PI, 0);
    this.playerMesh.updateAnimation({
      dt,
      time: this.simTime,
      speed: Math.hypot(this.pvx, this.pvz),
      isAirborne: true,
      isSprinting: false,
      isSliding: false,
      isCrouching: false,
      isSkydiving: !isGliding,
      isGliding,
      isAds: false,
      aimPitch: this.pitch,
      swingPhase: 0,
      emote: null,
      distWalked: this.distWalked,
    });
  }

  private startSlide(): void {
    this.isSliding = true;
    this.sprint.active = false;
    this.slideTimer = 1.35;
    const sp = Math.hypot(this.pvx, this.pvz);
    if (sp > 0.5) {
      this.slideDirX = this.pvx / sp;
      this.slideDirZ = this.pvz / sp;
    } else {
      this.slideDirX = -Math.sin(this.yaw);
      this.slideDirZ = -Math.cos(this.yaw);
    }
    // Initial momentum boost
    this.pvx = this.slideDirX * 12.8;
    this.pvz = this.slideDirZ * 12.8;
    this.emitHud();
  }

  private updateGroundPlayer(dt: number): void {
    // Timers & procedural animation decay
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.turboBuildCooldown = Math.max(0, this.turboBuildCooldown - dt);
    this.shotgunDelay = Math.max(0, this.shotgunDelay - dt);
    this.recentBloom = Math.max(0, this.recentBloom - dt * 0.065);
    this.pickaxeSwingTimer = Math.max(0, this.pickaxeSwingTimer - dt * 2.4);
    this.recoilKick = Math.max(0, this.recoilKick - dt * 7.5);
    this.cycleTimer = Math.max(0, this.cycleTimer - dt);
    this.equipTimer = Math.max(0, this.equipTimer - dt);
    this.weaponInspectTimer = Math.max(0, this.weaponInspectTimer - dt);
    this.mantleTimer = Math.max(0, this.mantleTimer - dt);
    this.landingSquash = Math.max(0, this.landingSquash - dt * 4.5);
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    // Multi-stage Reload timer + procedural mechanical audio ticks
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      const prog = this.reloadDuration > 0 ? Math.min(1, 1 - this.reloadTimer / this.reloadDuration) : 1;
      if (prog >= 0.15 && this.lastReloadStage < 1) {
        this.lastReloadStage = 1;
        this.sound.playReloadClick('mag_out');
      } else if (prog >= 0.62 && this.lastReloadStage < 2) {
        this.lastReloadStage = 2;
        this.sound.playReloadClick('mag_in');
      } else if (prog >= 0.85 && this.lastReloadStage < 3) {
        this.lastReloadStage = 3;
        this.sound.playReloadClick('bolt_rack');
      }
      if (this.reloadTimer <= 0) {
        this.completeReload();
      }
    }

    // Heal / Shield consumable timer
    if (this.healTimer > 0) {
      this.healTimer -= dt;
      if (this.healTimer <= 0) {
        this.completeHeal();
      }
    }

    // Compute movement wish vector
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const inF = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const inR = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    let wishX = fwdX * inF + rightX * inR;
    let wishZ = fwdZ * inF + rightZ * inR;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0.01) {
      wishX /= wishLen;
      wishZ /= wishLen;
      this.activeEmote = null;
      this.stillTime = 0;
      if (this.healTimer > 0) this.cancelHeal();
    } else {
      this.stillTime += dt;
    }

    // Tactical Sprint & Stamina
    const shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const canSprint = inF > 0 && this.grounded && !this.isAds && !this.isCrouching && !this.isSliding
      && !this.buildMode && !this.editMode.active && !this.mouseLeft && this.reloadTimer <= 0 && this.healTimer <= 0;
    updateSprint(this.sprint, shiftHeld, canSprint, dt);

    // Sliding physics (momentum preserving + downhill acceleration + dust VFX!)
    if (this.isSliding) {
      this.slideTimer -= dt;
      const hNow = getWalkableTerrainHeight(this.px, this.pz);
      const hAhead = getWalkableTerrainHeight(this.px + this.slideDirX * 1.2, this.pz + this.slideDirZ * 1.2);
      const slopeDelta = hNow - hAhead; // positive when sliding downhill!
      const curSp = Math.hypot(this.pvx, this.pvz);
      const nextSp = Math.max(0, Math.min(17.5, curSp + (slopeDelta * 14 - 4.8) * dt));
      this.pvx = this.slideDirX * nextSp;
      this.pvz = this.slideDirZ * nextSp;

      if (Math.random() < 0.4) {
        this.particles.spawnBurst(this.px, this.py + 0.12, this.pz, 2, 0xd6d3d1, 2.5, 0.16, 0.3, 4);
      }
      if (nextSp < 4.5 || (this.slideTimer <= 0 && slopeDelta < 0.15)) {
        this.isSliding = false;
      }
    } else {
      const targetSpeed = this.sprint.active ? 10.6 : this.isCrouching ? 2.45 : this.isAds ? 3.0 : 4.25;
      const accel = this.grounded ? 14 : 4.5;
      const damp = 1 - Math.exp(-accel * dt);
      this.pvx += (wishX * targetSpeed - this.pvx) * damp;
      this.pvz += (wishZ * targetSpeed - this.pvz) * damp;
    }

    // Jump + Coyote Time + Mantling!
    if (this.grounded) {
      this.coyoteTimer = 0.1;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (this.jumpBufferTimer > 0) {
      if (this.coyoteTimer > 0) {
        this.pvy = 9.8;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.isSliding = false;
        this.isCrouching = false;
      } else if (this.tryMantleLedge(fwdX, fwdZ)) {
        this.jumpBufferTimer = 0;
      }
    }

    // Gravity
    this.pvy -= 24.5 * dt;

    // Horizontal Move + Wall Collision Resolution
    const nextX = this.px + this.pvx * dt;
    const nextZ = this.pz + this.pvz * dt;
    const resolved = this.resolveWallCollisions(this.px, this.pz, nextX, this.py, nextZ);
    const previousX = this.px;
    const previousZ = this.pz;
    this.px = resolved.x;
    this.pz = resolved.z;

    // Keep player inside 450m island bounds (or Spawn Island pad during warm-up)
    if (this.phase === 'spawn_island') {
      const sdx = this.px - SPAWN_ISLAND_CENTER.x;
      const sdz = this.pz - SPAWN_ISLAND_CENTER.z;
      const sDist = Math.hypot(sdx, sdz);
      if (sDist > 34) {
        this.px = SPAWN_ISLAND_CENTER.x + (sdx / sDist) * 34;
        this.pz = SPAWN_ISLAND_CENTER.z + (sdz / sDist) * 34;
      }
    } else {
      const maxR = ISLAND_HALF - 13;
      const r = Math.hypot(this.px, this.pz);
      if (r > maxR) {
        this.px *= maxR / r;
        this.pz *= maxR / r;
      }
    }

    // Vertical integration & floor/ramp support check
    const wasGrounded = this.grounded;
    const prevVy = this.pvy;
    this.py += this.pvy * dt;
    const supportY = this.getFloorSupportHeight(this.px, this.py, this.pz);

    if (this.py <= supportY) {
      // Landing compression & dust puff!
      if (!wasGrounded && prevVy < -5.5) {
        this.landingSquash = Math.min(1, Math.abs(prevVy) / 14);
        this.particles.spawnBurst(this.px, supportY + 0.1, this.pz, 6, 0xd6d3d1, 3.2, 0.14, 0.3, 8);
      }
      // Fall damage check (if falling fast & not protected by shockwave/water)
      if (!wasGrounded && prevVy < -17.5 && !this.shockwaveNoFall && supportY > 0.2 && this.phase === 'ground') {
        const fallDmg = Math.min(85, Math.round((-prevVy - 16.5) * 4.2));
        this.damagePlayer(fallDmg, true, null, 'Gravity', 'Fall Damage');
      }
      this.py = supportY;
      this.pvy = 0;
      this.grounded = true;
      this.shockwaveNoFall = false;
    } else {
      this.grounded = false;
    }

    // Check Launch Pad step-on trigger!
    this.checkLaunchPadTrigger();

    // Footsteps & distance walked
    const horizSpeed = Math.hypot(this.px - previousX, this.pz - previousZ) / dt;
    if (this.grounded && !this.isSliding && horizSpeed > 1.2) {
      this.distWalked += horizSpeed * dt;
      this.sound.playFootstep(this.sprint.active);
    }

    // Held Left-Click actions: Turbo-Building OR Automatic Gunfire / Pickaxe
    if (this.mouseLeft && !this.editMode.active) {
      if (this.buildMode) {
        if (this.turboBuildCooldown <= 0) {
          this.tryPlaceCurrentBuild();
          this.turboBuildCooldown = 0.05; // Exact 0.05s Turbo-Build cadence!
        }
      } else {
        const curItem = this.getActiveItem();
        const spec = WEAPON_SPECS[curItem ? curItem.kind : 'pickaxe'];
        if (spec.automatic && this.fireCooldown <= 0) {
          this.tryFireOrUse();
        }
      }
    }

    // Blueprint ghost preview positioning
    if (this.buildMode && !this.editMode.active) {
      const look = this.getLookDirection();
      const slot = computePlacementSlot(this.px, this.py, this.pz, look.x, look.y, look.z, this.selectedBuildPiece);
      const key = makePieceKey(slot.gx, slot.gy, slot.gz, this.selectedBuildPiece, slot.orientation);
      const center = getPieceWorldCenter({ ...slot, type: this.selectedBuildPiece });
      this.blueprintPreview.group.visible = true;
      this.blueprintPreview.group.position.set(center.x, center.y, center.z);
      this.blueprintPreview.group.rotation.set(0, center.rotY, 0);
      const canAfford =
        this.selectedBuildPiece === 'trap'
          ? this.trapCounts[this.selectedTrap] > 0
          : this.mats[this.activeMaterial] >= 10;
      const occupied = this.pieces.has(key);
      this.blueprintPreview.setValid(canAfford && !occupied);
      this.blueprintPreview.updateTime(this.simTime);
    } else {
      this.blueprintPreview.group.visible = false;
    }

    // Weak-point crit ring pulse
    if (this.weakPointActive) {
      this.weakPointRing.visible = true;
      this.weakPointRing.position.copy(this.weakPointPos);
      this.weakPointRing.lookAt(this.camera.position);
      const pulse = 1 + Math.sin(this.simTime * 10) * 0.14;
      this.weakPointRing.scale.setScalar(pulse);
    } else {
      this.weakPointRing.visible = false;
    }

    // Interaction prompt scan
    this.updateInteractPrompt();

    // Update Player Articulated Mesh with full damped animation & weapon kinematics
    const reloadProg = this.reloadDuration > 0 ? Math.min(1, 1 - this.reloadTimer / this.reloadDuration) : 0;
    const healProg = this.healDuration > 0 ? Math.min(1, 1 - this.healTimer / this.healDuration) : 0;
    const healItem = this.healSlotIndex >= 0 ? this.inventory[this.healSlotIndex] : null;
    const cyclePhase = this.cycleDuration > 0 && this.cycleTimer > 0 ? 1 - this.cycleTimer / this.cycleDuration : 0;
    const equipProg = this.equipTimer > 0 ? Math.max(0, 1 - this.equipTimer / 0.35) : 1;
    const inspectProg = this.weaponInspectTimer > 0 ? Math.max(0, 1 - this.weaponInspectTimer / 1.85) : 0;
    const mantleProg = this.mantleTimer > 0 ? Math.max(0, 1 - this.mantleTimer / 0.38) : 0;

    this.playerMesh.root.position.set(this.px, this.py, this.pz);
    this.playerMesh.root.rotation.set(0, this.yaw + Math.PI, 0);
    this.playerMesh.updateAnimation({
      dt,
      time: this.simTime,
      speed: horizSpeed,
      isAirborne: !this.grounded,
      isSprinting: this.sprint.active && this.grounded && horizSpeed > 4.5,
      isSliding: this.isSliding,
      isCrouching: this.isCrouching,
      isMantling: this.mantleTimer > 0,
      mantleProgress: mantleProg,
      landingSquash: this.landingSquash,
      isSkydiving: false,
      isGliding: false,
      isAds: this.isAds,
      aimPitch: this.pitch,
      swingPhase: this.pickaxeSwingTimer,
      recoilKick: this.recoilKick,
      cyclePhase,
      equipProgress: equipProg,
      reloadProgress: reloadProg,
      healProgress: healProg,
      healKind: healItem ? healItem.kind : null,
      inspectProgress: inspectProg,
      emote: this.activeEmote,
      distWalked: this.distWalked,
    });
  }

  /**
   * Chapter 4/5 Mantling: Jumping near the top edge of a wall or ledge vaults the player smoothly up onto it!
   */
  private tryMantleLedge(fwdX: number, fwdZ: number): boolean {
    const checkX = this.px + fwdX * 1.15;
    const checkZ = this.pz + fwdZ * 1.15;
    for (const handle of this.pieceMeshes.values()) {
      const col = handle.collider;
      if (col.type !== 'wall' && col.type !== 'floor') continue;
      if (checkX >= col.minX - 0.5 && checkX <= col.maxX + 0.5 && checkZ >= col.minZ - 0.5 && checkZ <= col.maxZ + 0.5) {
        const ledgeTop = col.maxY;
        const dy = ledgeTop - this.py;
        if (dy > 0.6 && dy <= 2.95) {
          this.py = ledgeTop + 0.15;
          this.px += fwdX * 0.85;
          this.pz += fwdZ * 0.85;
          this.pvy = 4.2;
          this.mantleTimer = 0.38;
          this.sound.playFootstep(true);
          this.particles.spawnBurst(this.px, ledgeTop, this.pz, 5, 0xe2e8f0, 3, 0.12, 0.25, 8);
          return true;
        }
      }
    }
    return false;
  }

  private getFloorSupportHeight(x: number, currentY: number, z: number): number {
    let bestY = getWalkableTerrainHeight(x, z);
    // Walk smoothly on water surface if shallow / swim float
    if (bestY < -0.5) bestY = -0.5;

    for (const handle of this.nearbyPieces(x - 0.25, x + 0.25, z - 0.25, z + 0.25)) {
      const c = handle.collider;
      if (x < c.minX - 0.25 || x > c.maxX + 0.25 || z < c.minZ - 0.25 || z > c.maxZ + 0.25) continue;

      if (c.type === 'floor' || c.type === 'trap') {
        if (c.type === 'floor' && c.isEditedOpen) {
          const localX = x - handle.group.position.x;
          const localZ = z - handle.group.position.z;
          const angle = handle.group.rotation.y;
          const col = localX * Math.cos(angle) - localZ * Math.sin(angle) >= 0 ? 1 : 0;
          const row = localX * Math.sin(angle) + localZ * Math.cos(angle) >= 0 ? 2 : 0;
          const piece = this.pieces.get(handle.group.userData.pieceKey);
          if (piece?.editTiles[row + col]) continue;
        }
        if (c.maxY <= currentY + 0.95 && c.maxY > bestY) {
          bestY = c.maxY;
        }
      } else if (c.type === 'ramp') {
        // Compute exact sloped ramp surface height!
        const cx = (c.minX + c.maxX) * 0.5;
        const cz = (c.minZ + c.maxZ) * 0.5;
        const dx = x - cx;
        const dz = z - cz;
        const along = dx * (c.rampDirX ?? 0) + dz * (c.rampDirZ ?? -1);
        const t = Math.max(0, Math.min(1, along / GRID_X + 0.5));
        const rampY = c.minY + t * GRID_Y + 0.12;
        if (rampY <= currentY + 1.35 && rampY > bestY) {
          bestY = rampY;
        }
      } else if (c.type === 'cone') {
        const cx = (c.minX + c.maxX) * 0.5;
        const cz = (c.minZ + c.maxZ) * 0.5;
        const distNorm = Math.max(Math.abs(x - cx), Math.abs(z - cz)) / (GRID_X * 0.5);
        const coneY = c.minY + Math.max(0, 1 - distNorm) * GRID_Y * 0.9;
        if (coneY <= currentY + 1.25 && coneY > bestY) {
          bestY = coneY;
        }
      }
    }
    return bestY;
  }

  private resolveWallCollisions(fromX: number, fromZ: number, nextX: number, y: number, nextZ: number): { x: number; z: number } {
    let x = fromX;
    let z = fromZ;
    const radius = 0.36;
    const steps = Math.max(1, Math.ceil(Math.hypot(nextX - fromX, nextZ - fromZ) / 0.24));
    const stepX = (nextX - fromX) / steps;
    const stepZ = (nextZ - fromZ) / steps;
    const nearby = this.nearbyPieces(
      Math.min(fromX, nextX) - radius, Math.max(fromX, nextX) + radius,
      Math.min(fromZ, nextZ) - radius, Math.max(fromZ, nextZ) + radius,
    );

    for (let step = 0; step < steps; step++) {
      const previousX = x;
      const previousZ = z;
      x += stepX;
      z += stepZ;
      for (const handle of nearby) {
        const c = handle.collider;
        if (c.type !== 'wall' || y + 1.62 <= c.minY + 0.1 || y >= c.maxY - 0.1) continue;
        if (x < c.minX - radius || x > c.maxX + radius || z < c.minZ - radius || z > c.maxZ + radius) continue;
        const alongX = c.maxX - c.minX > c.maxZ - c.minZ;
        if (c.hasDoorway && c.doorCenterX !== undefined && c.doorCenterZ !== undefined) {
          const offset = alongX ? x - c.doorCenterX : c.doorCenterZ - z;
          const col = Math.round(offset / (GRID_X / 3)) + 1;
          const piece = this.pieces.get(handle.group.userData.pieceKey);
          if (col >= 0 && col < 3 && piece?.editTiles[6 + col] && piece.editTiles[3 + col]) {
            const openingHalfWidth = GRID_X / 6 - radius;
            if (Math.abs(offset - (col - 1) * GRID_X / 3) <= openingHalfWidth) continue;
          }
        }

        if (alongX) {
          const side = previousZ < (c.minZ + c.maxZ) * 0.5;
          z = side ? c.minZ - radius : c.maxZ + radius;
        } else {
          const side = previousX < (c.minX + c.maxX) * 0.5;
          x = side ? c.minX - radius : c.maxX + radius;
        }
      }
    }
    return { x, z };
  }

  private checkLaunchPadTrigger(): void {
    for (const p of this.pieces.values()) {
      if (p.type !== 'trap' || p.trapSubType !== 'launch_pad') continue;
      const c = getPieceWorldCenter(p);
      if (Math.hypot(this.px - c.x, this.pz - c.z) < 1.65 && Math.abs(this.py - c.y) < 1.1) {
        this.py += 3.0;
        this.pvy = 26;
        this.phase = 'gliding';
        this.playerMesh.setGliderVisible(true);
        this.sound.playImpulseLaunch();
        this.particles.spawnBurst(c.x, c.y + 0.5, c.z, 18, 0x38bdf8, 9, 0.25, 0.5, 4);
        this.syncDocumentState();
        this.emitHud();
        return;
      }
    }
  }

  // =========================================================================
  // BUILDING, EDITING & STRUCTURAL INTEGRITY CASCADE
  // =========================================================================

  private tryPlaceCurrentBuild(): void {
    if (!this.canBuild || !this.canUseGroundActions) return;
    const look = this.getLookDirection();
    const slot = computePlacementSlot(this.px, this.py, this.pz, look.x, look.y, look.z, this.selectedBuildPiece);

    if (this.selectedBuildPiece === 'trap') {
      if (this.trapCounts[this.selectedTrap] <= 0) return;
      // Ensure a floor exists beneath the trap
      this.placePieceInternal('player', slot.gx, slot.gy, slot.gz, 'floor', 0, this.activeMaterial);
      const placed = this.placePieceInternal('player', slot.gx, slot.gy, slot.gz, 'trap', 0, 'metal', this.selectedTrap);
      if (placed) {
        this.trapCounts[this.selectedTrap]--;
        this.buildsPlaced++;
        this.sound.playBuildPlace('metal', 1.0);
        this.emitHud();
      }
      return;
    }

    if (this.mats[this.activeMaterial] < 10) return;

    const placed = this.placePieceInternal(
      'player',
      slot.gx,
      slot.gy,
      slot.gz,
      this.selectedBuildPiece,
      slot.orientation,
      this.activeMaterial,
    );
    if (placed) {
      if (this.phase !== 'spawn_island') {
        this.mats[this.activeMaterial] = Math.max(0, this.mats[this.activeMaterial] - 10);
      }
      this.buildsPlaced++;
      this.sound.playBuildPlace(this.activeMaterial, 1.0);
      this.emitHud();
    }
  }

  private placePieceInternal(
    ownerId: string,
    gx: number,
    gy: number,
    gz: number,
    type: BuildPieceType,
    ori: CardinalDir,
    mat: MaterialType,
    trapSubType?: TrapSubType,
  ): boolean {
    if (!this.canBuild) return false;
    const norm = normalizeGridSlot(gx, gy, gz, type, ori);
    const key = makePieceKey(norm.gx, norm.gy, norm.gz, type, norm.orientation);
    if (this.pieces.has(key)) return false;

    const stats = MATERIAL_STATS[mat];
    const data: BuildPieceData = {
      key,
      gx: norm.gx,
      gy: norm.gy,
      gz: norm.gz,
      type,
      orientation: norm.orientation,
      material: mat,
      ownerId,
      hp: Math.round(stats.maxHp * stats.startHpRatio),
      maxHp: stats.maxHp,
      buildProgress: 0.0,
      editTiles: Array(type === 'wall' ? 9 : 4).fill(false),
      editShape: 'full',
      trapSubType,
    };
    this.pieces.set(key, data);

    const handle = buildPieceGeometryGroup(data, this.buildMaterials, !this.isSoftwareGl);
    handle.group.scale.setScalar(0.35);
    this.addBuildMesh(key, handle);
    return true;
  }

  private *cellsInBounds(minX: number, maxX: number, minZ: number, maxZ: number): IterableIterator<string> {
    for (let x = Math.floor(minX / COLLISION_CELL_SIZE); x <= Math.floor(maxX / COLLISION_CELL_SIZE); x++) {
      for (let z = Math.floor(minZ / COLLISION_CELL_SIZE); z <= Math.floor(maxZ / COLLISION_CELL_SIZE); z++) {
        yield `${x}:${z}`;
      }
    }
  }

  private nearbyPieces(minX: number, maxX: number, minZ: number, maxZ: number): Set<BuildMeshHandle> {
    const pieces = new Set<BuildMeshHandle>();
    for (const cell of this.cellsInBounds(minX, maxX, minZ, maxZ)) {
      for (const handle of this.collisionCells.get(cell) ?? []) pieces.add(handle);
    }
    return pieces;
  }

  private addBuildMesh(key: string, handle: BuildMeshHandle): void {
    this.pieceMeshes.set(key, handle);
    this.buildGroup.add(handle.group);
    handle.group.updateMatrixWorld(true);
    const { minX, maxX, minZ, maxZ } = handle.collider;
    for (const cell of this.cellsInBounds(minX, maxX, minZ, maxZ)) {
      let handles = this.collisionCells.get(cell);
      if (!handles) {
        handles = new Set();
        this.collisionCells.set(cell, handles);
      }
      handles.add(handle);
    }
  }

  private removeBuildMesh(key: string): void {
    const handle = this.pieceMeshes.get(key);
    if (!handle) return;
    const { minX, maxX, minZ, maxZ } = handle.collider;
    for (const cell of this.cellsInBounds(minX, maxX, minZ, maxZ)) {
      const handles = this.collisionCells.get(cell);
      handles?.delete(handle);
      if (!handles?.size) this.collisionCells.delete(cell);
    }
    this.pieceMeshes.delete(key);
    this.buildGroup.remove(handle.group);
    if (handle.collider.type === 'trap') disposeObject(handle.group);
    handle.materialClone.dispose();
  }

  private rebuildPieceMesh(piece: BuildPieceData): void {
    this.removeBuildMesh(piece.key);
    const handle = buildPieceGeometryGroup(piece, this.buildMaterials, !this.isSoftwareGl);
    this.addBuildMesh(piece.key, handle);
  }

  private tryEnterEditMode(): void {
    if (!this.canBuild || !this.canUseGroundActions) return;
    const hitPiece = this.raycastBuildPiece(9.5);
    if (!hitPiece || hitPiece.type === 'trap') return;

    const isEnemy = hitPiece.ownerId !== 'player' && hitPiece.ownerId !== 'poi';
    this.editMode = {
      active: true,
      pieceKey: hitPiece.key,
      pieceType: hitPiece.type,
      gridSize: hitPiece.type === 'wall' ? 3 : 2,
      tiles: [...hitPiece.editTiles],
      isEnemyLocked: isEnemy,
    };
    this.editOverlay.sync(hitPiece, this.editMode.tiles, isEnemy);
    this.sound.playEditClick(false);
    this.emitHud();
  }

  private cancelEditMode(): void {
    this.editMode = {
      active: false,
      pieceKey: null,
      pieceType: null,
      gridSize: 3,
      tiles: [],
      isEnemyLocked: false,
    };
    this.editDragging = false;
    this.editOverlay.group.visible = false;
  }

  private pickEditTileAtCrosshair(isFirstClick: boolean): void {
    if (!this.editMode.active || this.editMode.isEnemyLocked) return;
    this._raycaster.setFromCamera(this._ndcCenter, this.camera);
    this._raycaster.far = 14;
    this.editOverlay.group.updateMatrixWorld(true);
    const hits = this._raycaster.intersectObjects(this.editOverlay.tileMeshes, false);
    if (hits.length === 0) return;
    const idx = hits[0].object.userData.editTileIndex as number;
    if (idx === undefined || idx >= this.editMode.tiles.length) return;

    if (isFirstClick) {
      this.editDragValue = !this.editMode.tiles[idx];
    }
    if (this.editMode.tiles[idx] !== this.editDragValue) {
      this.editMode.tiles[idx] = this.editDragValue;
      this.sound.playEditClick(false);
      const piece = this.editMode.pieceKey ? this.pieces.get(this.editMode.pieceKey) : null;
      if (piece) {
        this.editOverlay.sync(piece, this.editMode.tiles, false);
      }
      this.emitHud();
    }
  }

  private damagePiece(key: string, dmg: number, isPlayerHarvester = false): void {
    const piece = this.pieces.get(key);
    if (!piece) return;
    piece.hp -= dmg;
    const handle = this.pieceMeshes.get(key);
    const c = getPieceWorldCenter(piece);

    if (isPlayerHarvester && this.canBuild) {
      // Award harvesting materials
      const gain = Math.max(4, Math.round(dmg * 0.18));
      this.mats[piece.material] = Math.min(999, this.mats[piece.material] + gain);
    }

    if (piece.hp <= 0) {
      this.destroyPieceAndCollapse(key);
    } else if (handle) {
      // Visual damage tinting & subtle shake
      const hpRatio = Math.max(0.15, piece.hp / piece.maxHp);
      handle.materialClone.color.setRGB(
        0.55 + hpRatio * 0.45,
        0.45 + hpRatio * 0.55,
        0.45 + hpRatio * 0.55,
      );
      this.particles.spawnBurst(c.x, c.y, c.z, 5, MATERIAL_STATS[piece.material].color, 5, 0.16, 0.35, 16);
    }
  }

  private destroyPieceAndCollapse(rootKey: string): void {
    const removeOne = (k: string) => {
      const p = this.pieces.get(k);
      if (p) {
        const c = getPieceWorldCenter(p);
        this.particles.spawnBurst(c.x, c.y, c.z, 12, MATERIAL_STATS[p.material].color, 7.5, 0.24, 0.55, 18);
        this.pieces.delete(k);
      }
      this.removeBuildMesh(k);
      if (this.editMode.pieceKey === k) {
        this.cancelEditMode();
      }
      if (this.weakPointTargetKey === k) {
        this.weakPointActive = false;
        this.weakPointTargetKey = null;
      }
    };

    removeOne(rootKey);

    // Run Structural Integrity Graph BFS -> cascade-collapse all unsupported upper pieces!
    const unsupported = computeUnsupportedPieces(this.pieces);
    if (unsupported.length > 0) {
      for (const uk of unsupported) {
        removeOne(uk);
      }
      this.sound.playBuildPlace('wood', 0.8);
    }
  }

  private updateBuildAnimationsAndTraps(dt: number): void {
    for (const [key, piece] of this.pieces) {
      const handle = this.pieceMeshes.get(key);
      if (!handle) continue;

      // Solidify & scale-in over 1.2-1.8s while regenerating HP from ~40% to 100%
      if (piece.buildProgress < 1.0) {
        const stats = MATERIAL_STATS[piece.material];
        const prev = piece.buildProgress;
        piece.buildProgress = Math.min(1.0, piece.buildProgress + dt / stats.buildDuration);
        const dp = piece.buildProgress - prev;
        piece.hp = Math.min(piece.maxHp, piece.hp + dp * stats.maxHp * (1 - stats.startHpRatio));
        const sc = 0.35 + 0.65 * Math.min(1, piece.buildProgress * 3.5);
        handle.group.scale.setScalar(sc);
      }

      // Cozy Campfire healing AoE
      if (piece.type === 'trap' && piece.trapSubType === 'campfire') {
        const c = getPieceWorldCenter(piece);
        if (Math.hypot(this.px - c.x, this.pz - c.z) < 5.5 && Math.abs(this.py - c.y) < 3.0) {
          if (this.hp < 100 && this.playerAlive) {
            this.hp = Math.min(100, this.hp + 4.5 * dt);
          }
        }
        const flame = handle.group.getObjectByName('campfire_flame');
        if (flame) {
          flame.scale.y = 0.85 + Math.sin(this.simTime * 14) * 0.22;
        }
      }
    }
  }

  // =========================================================================
  // WEAPONS, BALLISTICS, HARVESTING & CONSUMABLES
  // =========================================================================

  private getActiveItem(): InventoryItem | null {
    if (this.activeSlot === 0) return null;
    return this.inventory[this.activeSlot - 1];
  }

  private tryFireOrUse(): void {
    if (!this.canUseGroundActions || this.fireCooldown > 0 || this.healTimer > 0 || this.reloadTimer > 0 || this.equipTimer > 0) return;
    this.sprint.active = false;
    const item = this.getActiveItem();
    const kind: WeaponKind = item ? item.kind : 'pickaxe';
    const spec = WEAPON_SPECS[kind];

    // 1. Pickaxe swing & weak-point harvesting
    if (kind === 'pickaxe') {
      this.fireCooldown = 1 / spec.fireRate;
      this.pickaxeSwingTimer = 1.0;
      this.sound.playPickaxeSwing();
      this.performPickaxeStrike();
      return;
    }

    if (!item) return;

    // 2. Healing / Shield Consumables
    if (spec.category === 'heal') {
      if (kind === 'chug_splash') {
        // Throw Chug Splash projectile!
        this.fireCooldown = 1 / spec.fireRate;
        this.launchProjectile('chug_splash', item.rarity, spec.projectileSpeed, spec.projectileGravity);
        this.consumeInventoryStack(this.activeSlot - 1);
        return;
      }
      const check = applyConsumable(kind as 'mini_shield' | 'big_pot' | 'medkit', this.hp, this.shield);
      if (!check.canUse) {
        this.bannerText = kind === 'mini_shield' ? 'MINI SHIELDS MAX OUT AT 50 SHIELD' : 'ALREADY AT FULL HEALTH/SHIELD';
        this.bannerTimer = 2.0;
        this.emitHud();
        return;
      }
      this.healTimer = spec.useTime;
      this.healDuration = spec.useTime;
      this.healSlotIndex = this.activeSlot - 1;
      this.emitHud();
      return;
    }

    // 3. Shockwave Grenade Utility
    if (kind === 'shockwave') {
      this.fireCooldown = 1 / spec.fireRate;
      this.launchProjectile('shockwave', item.rarity, spec.projectileSpeed, spec.projectileGravity);
      this.consumeInventoryStack(this.activeSlot - 1);
      return;
    }

    // 4. Firearms (AR, Pump Shotgun, Tactical SMG, Heavy Bolt Sniper)
    if (kind === 'shotgun' && this.shotgunDelay > 0) return;

    if (item.ammoInMag <= 0) {
      this.startReload();
      return;
    }

    this.cancelReload();
    this.cancelHeal();
    this.weaponInspectTimer = 0;
    item.ammoInMag--;
    this.fireCooldown = 1 / spec.fireRate;
    this.recoilKick = 1.0;
    if (kind === 'shotgun') {
      this.shotgunDelay = SHOTGUN_SWAP_DELAY;
      this.cycleDuration = 0.48;
      this.cycleTimer = 0.48;
    } else if (kind === 'sniper') {
      this.cycleDuration = 0.62;
      this.cycleTimer = 0.62;
    }

    this.shotsFired++;
    this.sound.playGunshot(kind, 1.0);
    this.trauma = Math.min(1, this.trauma + (kind === 'shotgun' || kind === 'sniper' ? 0.32 : 0.1));

    // Muzzle flash PointLight, particles & spinning brass shell casing ejection!
    const look = this.getLookDirection();
    const muzzleWorld = this.playerMesh.getMuzzleWorldPos(this._v1);
    const originX = this.px + look.x * 0.8;
    const originY = this.py + (this.isCrouching || this.isSliding ? 1.0 : 1.48);
    const originZ = this.pz + look.z * 0.8;
    this.muzzleLight.position.copy(muzzleWorld);
    this.muzzleLight.intensity = 4.5;
    this.muzzleFlashTimer = 0.065;
    this.particles.spawnBurst(muzzleWorld.x, muzzleWorld.y, muzzleWorld.z, 4, 0xfef08a, 4.5, 0.11, 0.09, 0);

    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    this.shellCasings.eject(
      muzzleWorld.x - look.x * 0.25,
      muzzleWorld.y,
      muzzleWorld.z - look.z * 0.25,
      rightX,
      rightZ,
      this.py,
    );

    if (spec.isProjectile) {
      // Heavy Bolt Sniper ballistic projectile with gravity drop!
      this.launchProjectile('sniper', item.rarity, spec.projectileSpeed, spec.projectileGravity);
    } else {
      // Hitscan + spread + First-Shot Accuracy
      const isMoving = Math.hypot(this.pvx, this.pvz) > 0.6;
      const spreadInfo = computeWeaponSpread(
        kind,
        this.isAds,
        isMoving,
        this.isCrouching,
        !this.grounded,
        this.recentBloom,
        this.stillTime,
      );
      this.recentBloom = Math.min(0.065, this.recentBloom + (kind === 'ar' ? 0.011 : 0.008));

      const botHits = new Map<BotEntity, { damage: number; isHeadshot: boolean; x: number; y: number; z: number }>();

      for (let p = 0; p < spec.pellets; p++) {
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.random() * spreadInfo.spread;
        const dir = look.clone();
        dir.x += Math.cos(ang) * rad;
        dir.y += Math.sin(ang) * rad;
        dir.z += (Math.random() - 0.5) * rad;
        dir.normalize();

        const res = this.traceHitscanRay(originX, originY, originZ, dir, spec.maxRange, item.kind, item.rarity);
        this.spawnTracer(originX, originY, originZ, res.endX, res.endY, res.endZ, kind === 'shotgun' ? 0xf97316 : 0xfde047);

        if (res.hitBot) {
          const previous = botHits.get(res.hitBot);
          botHits.set(res.hitBot, {
            damage: (previous?.damage ?? 0) + res.damage,
            isHeadshot: res.isHeadshot || (previous?.isHeadshot ?? false),
            x: res.endX,
            y: res.endY,
            z: res.endZ,
          });
        }
      }

      for (const [bot, hit] of botHits) {
        this.applyPlayerHitToBot(bot, hit.damage, hit.isHeadshot, hit.x, hit.y, hit.z, spec.shortName);
      }
    }

    if (item.ammoInMag === 0) {
      this.startReload();
    }
    this.emitHud();
  }

  private traceHitscanRay(
    ox: number,
    oy: number,
    oz: number,
    dir: THREE.Vector3,
    maxRange: number,
    kind: WeaponKind,
    rarity: Rarity,
  ): { endX: number; endY: number; endZ: number; hitBot: BotEntity | null; damage: number; isHeadshot: boolean } {
    const spec = WEAPON_SPECS[kind];
    let bestDist = maxRange;
    let hitBot: BotEntity | null = null;
    let isHeadshot = false;
    let hitPieceKey: string | null = null;
    let hitProp: ActiveProp | null = null;

    // 1. Check ray against bots (fast cylinder + head sphere intersection)
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i];
      if (!b.alive || b.state === 'on_bus') continue;
      const toX = b.x - ox;
      const toY = b.y + 1.05 - oy;
      const toZ = b.z - oz;
      const proj = toX * dir.x + toY * dir.y + toZ * dir.z;
      if (proj < 0.4 || proj > bestDist) continue;

      const closestX = ox + dir.x * proj;
      const closestY = oy + dir.y * proj;
      const closestZ = oz + dir.z * proj;
      const radialSq = (closestX - b.x) ** 2 + (closestZ - b.z) ** 2;

      if (radialSq < 0.48 * 0.48 && closestY >= b.y && closestY <= b.y + 2.05) {
        bestDist = proj;
        hitBot = b;
        isHeadshot = closestY >= b.y + 1.48;
      }
    }

    // 2. Check ray against nearby build pieces
    this._raycaster.set(this._v1.set(ox, oy, oz), dir);
    this._raycaster.far = bestDist;
    const nearbyBuildMeshes: THREE.Object3D[] = [];
    const rayX = ox + dir.x * bestDist;
    const rayZ = oz + dir.z * bestDist;
    for (const h of this.nearbyPieces(Math.min(ox, rayX) - 1, Math.max(ox, rayX) + 1, Math.min(oz, rayZ) - 1, Math.max(oz, rayZ) + 1)) {
      const c = h.group.position;
      if ((c.x - ox) ** 2 + (c.z - oz) ** 2 < (bestDist + 6) ** 2) {
        for (let m = 0; m < h.hitMeshes.length; m++) {
          nearbyBuildMeshes.push(h.hitMeshes[m]);
        }
      }
    }
    const buildHits = this._raycaster.intersectObjects(nearbyBuildMeshes, false);
    if (buildHits.length > 0 && buildHits[0].distance < bestDist) {
      bestDist = buildHits[0].distance;
      hitPieceKey = buildHits[0].object.userData.pieceKey as string;
      hitBot = null;
    }

    // 3. Check ray against destructible props
    for (let i = 0; i < this.props.length; i++) {
      const pr = this.props[i];
      if (!pr.alive) continue;
      const toX = pr.seed.x - ox;
      const toY = pr.seed.y + 0.65 - oy;
      const toZ = pr.seed.z - oz;
      const proj = toX * dir.x + toY * dir.y + toZ * dir.z;
      if (proj < 0.4 || proj > bestDist) continue;
      const cx = ox + dir.x * proj;
      const cy = oy + dir.y * proj;
      const cz = oz + dir.z * proj;
      if ((cx - pr.seed.x) ** 2 + (cy - (pr.seed.y + 0.65)) ** 2 + (cz - pr.seed.z) ** 2 < 1.15 * 1.15) {
        bestDist = proj;
        hitProp = pr;
        hitBot = null;
        hitPieceKey = null;
      }
    }

    const endX = ox + dir.x * bestDist;
    const endY = oy + dir.y * bestDist;
    const endZ = oz + dir.z * bestDist;

    if (hitPieceKey) {
      this.damagePiece(hitPieceKey, spec.structureDamage / spec.pellets, false);
      return { endX, endY, endZ, hitBot: null, damage: 0, isHeadshot: false };
    }

    if (hitProp) {
      this.damageProp(hitProp, spec.structureDamage / spec.pellets, false);
      return { endX, endY, endZ, hitBot: null, damage: 0, isHeadshot: false };
    }

    if (hitBot) {
      const dmg = computeWeaponDamage(kind, rarity, isHeadshot, bestDist, 1 / spec.pellets);
      return { endX, endY, endZ, hitBot, damage: dmg, isHeadshot };
    }

    return { endX, endY, endZ, hitBot: null, damage: 0, isHeadshot: false };
  }

  private applyPlayerHitToBot(
    bot: BotEntity,
    dmg: number,
    isHeadshot: boolean,
    hx: number,
    hy: number,
    hz: number,
    weaponShortName: string,
  ): void {
    const res = applyDamage(bot.hp, bot.shield, dmg, false, bot.overshield);
    bot.overshield = res.newOvershield;
    bot.hp = res.newHp;
    bot.shield = res.newShield;
    this.shotsHit++;
    this.damageDealt += dmg;

    // Color-coded floating damage number (Gold = Headshot, Cyan = Shield, White = HP)
    const numType = isHeadshot ? 'headshot' : (res.shieldDamage + res.overshieldDamage) > 0 ? 'shield' : 'hp';
    this.spawnDamageNumber(dmg, hx, hy + 0.35, hz, numType);

    if (res.shieldCracked) {
      this.hitmarker = 'shield_break';
      this.hitmarkerTimer = 0.25;
      this.sound.playShieldCrack();
      this.particles.spawnBurst(hx, hy, hz, 22, 0x38bdf8, 8.5, 0.22, 0.55, 16);
      this.hitstopTimer = 0.035;
    } else {
      this.hitmarker = isHeadshot ? 'headshot' : 'normal';
      this.hitmarkerTimer = 0.16;
      this.sound.playHitmarker(isHeadshot);
      this.particles.spawnBurst(hx, hy, hz, isHeadshot ? 12 : 6, isHeadshot ? 0xfacc15 : 0xffffff, 6, 0.15, 0.3, 12);
    }

    notifyBotDamaged(
      bot,
      'player',
      this.px,
      this.py,
      this.pz,
      this.simTime,
      res.shieldCracked,
      {
        placeBotBuild: (botId, gx, gy, gz, type, ori, mat) => this.placePieceInternal(botId, gx, gy, gz, type, ori, mat),
      },
      this.settings.botDifficulty,
    );

    if (res.eliminated) {
      triggerBotKnockout(bot, this.px, this.pz);
      this.hitstopTimer = 0.05;
      this.handleBotEliminated(bot, 'You', weaponShortName, true);
    }
  }

  private handleBotEliminated(victim: BotEntity, killerName: string, weaponName: string, isPlayerKiller: boolean): void {
    if (isPlayerKiller) {
      this.elims++;
      this.bannerText = `ELIMINATED ${victim.name.toUpperCase()} (${this.elims} ELIMS)`;
      this.bannerTimer = 2.6;
    }

    this.killFeed.unshift({
      id: this.nextEventId++,
      killer: killerName,
      victim: victim.name,
      weapon: weaponName,
      isPlayerKiller,
      isPlayerVictim: false,
      createdAt: this.realTime,
    });
    if (this.killFeed.length > 5) this.killFeed.pop();

    // Rising cyan Reboot-Drone beam & holographic dissolution!
    this.rebootDrones.spawn(victim.x, victim.y, victim.z);

    // True player-parity elimination drops: ONLY drop the weapons & heals this bot actually collected!
    const gy = getWalkableTerrainHeight(victim.x, victim.z);
    if (victim.primaryGun) {
      this.spawnFloorLoot(victim.primaryGun.kind, victim.primaryGun.rarity, victim.x - 0.9, gy, victim.z);
    }
    if (victim.closeGun) {
      this.spawnFloorLoot(victim.closeGun.kind, victim.closeGun.rarity, victim.x + 0.9, gy, victim.z);
    }
    if (victim.minis > 0) {
      this.spawnFloorLoot('mini_shield', 'uncommon', victim.x, gy, victim.z + 0.9, victim.minis);
    } else if (victim.bigPots > 0) {
      this.spawnFloorLoot('big_pot', 'rare', victim.x, gy, victim.z + 0.9, victim.bigPots);
    } else if (victim.medkits > 0) {
      this.spawnFloorLoot('medkit', 'uncommon', victim.x, gy, victim.z + 0.9, victim.medkits);
    }
    this.particles.spawnBurst(victim.x, victim.y + 1.0, victim.z, 18, 0x38bdf8, 6, 0.2, 0.6, 5);
    this.emitHud();
  }

  private performPickaxeStrike(): void {
    const look = this.getLookDirection();
    const ox = this.px;
    const oy = this.py + 1.45;
    const oz = this.pz;

    // 1. Check build pieces within 3.8m
    const piece = this.raycastBuildPiece(4.0);
    if (piece) {
      const c = getPieceWorldCenter(piece);
      let dmg = 50;
      let isCrit = false;
      if (this.weakPointActive && this.weakPointTargetKey === piece.key) {
        // Check if aiming close to weak-point ring
        const toRing = this._v1.copy(this.weakPointPos).sub(this._v2.set(ox, oy, oz)).normalize();
        if (toRing.dot(look) > 0.94) {
          dmg = 100;
          isCrit = true;
          this.weakPointStreak++;
          this.sound.playWeakPointCrit(this.weakPointStreak);
          this.spawnDamageNumber(100, this.weakPointPos.x, this.weakPointPos.y, this.weakPointPos.z, 'headshot');
        }
      }
      if (!isCrit) {
        this.weakPointStreak = 0;
        this.sound.playBuildPlace(piece.material, 1.0);
        this.spawnDamageNumber(50, c.x, c.y, c.z, 'structure');
      }
      // Spawn/reposition weak-point blue crit target on the piece face
      this.weakPointTargetKey = piece.key;
      this.weakPointActive = true;
      this.weakPointPos.set(
        c.x + (Math.random() - 0.5) * 1.4,
        c.y + (Math.random() - 0.5) * 1.1,
        c.z + (Math.random() - 0.5) * 1.4,
      );
      this.damagePiece(piece.key, dmg, true);
      return;
    }

    // 2. Check destructible props within 3.8m (slurp barrels, cars, couches, beds, crates)
    for (const pr of this.props) {
      if (!pr.alive) continue;
      if (Math.hypot(pr.seed.x - (ox + look.x * 2.2), pr.seed.z - (oz + look.z * 2.2)) < 2.2 && Math.abs(pr.seed.y - this.py) < 2.4) {
        this.sound.playBuildPlace(pr.seed.yieldMat, 1.0);
        this.damageProp(pr, 55, true);
        return;
      }
    }

    // 3. Check bots in melee range
    for (const b of this.bots) {
      if (!b.alive) continue;
      if (Math.hypot(b.x - (ox + look.x * 2.0), b.z - (oz + look.z * 2.0)) < 1.8 && Math.abs(b.y - this.py) < 2.0) {
        this.applyPlayerHitToBot(b, 20, false, b.x, b.y + 1.1, b.z, 'Pickaxe');
        return;
      }
    }
  }

  private damageProp(pr: ActiveProp, dmg: number, grantPlayerMats: boolean): void {
    if (pr.seed.kind === 'target') {
      // Reactive Spawn Island bullseye target: pops crisp gold feedback & hitmarker!
      const hitDmg = Math.max(15, Math.round(dmg));
      this.spawnDamageNumber(hitDmg, pr.seed.x, pr.seed.y + 1.85, pr.seed.z, 'headshot');
      this.hitmarker = 'headshot';
      this.hitmarkerTimer = 0.16;
      this.sound.playHitmarker(true);
      this.particles.spawnBurst(pr.seed.x, pr.seed.y + 1.5, pr.seed.z, 10, 0xfacc15, 6, 0.16, 0.38, 14);
      this.emitHud();
      return;
    }

    pr.seed.hp -= dmg;
    this.particles.spawnBurst(pr.seed.x, pr.seed.y + 0.6, pr.seed.z, 6, MATERIAL_STATS[pr.seed.yieldMat].color, 5, 0.16, 0.35, 14);
    if (grantPlayerMats && this.canBuild) {
      this.mats[pr.seed.yieldMat] = Math.min(999, this.mats[pr.seed.yieldMat] + Math.round(pr.seed.yieldAmount * 0.4));
    }
    if (pr.seed.hp <= 0) {
      pr.alive = false;
      this.scene.remove(pr.mesh);
      if (pr.seed.kind === 'slurp_barrel') {
        // Slurp barrels splash +10 shield when broken!
        if (Math.hypot(this.px - pr.seed.x, this.pz - pr.seed.z) < 6.5) {
          this.shield = Math.min(100, this.shield + 10);
          this.sound.playHealPop();
          this.spawnDamageNumber(10, pr.seed.x, pr.seed.y + 1.0, pr.seed.z, 'shield');
        }
        this.particles.spawnBurst(pr.seed.x, pr.seed.y + 0.6, pr.seed.z, 20, 0x06b6d4, 7, 0.22, 0.55, 12);
      } else if (pr.seed.kind === 'gas_pump') {
        this.detonateGasPump(pr.seed.x, pr.seed.y, pr.seed.z);
      } else if (pr.seed.kind === 'chest' && !pr.seed.opened) {
        this.openChest(pr);
      } else if (pr.seed.kind === 'llama' && !pr.seed.opened) {
        this.openSupplyLlama(pr);
      }
      this.emitHud();
    }
  }

  private detonateGasPump(x: number, y: number, z: number): void {
    this.sound.playGasExplosion();
    this.trauma = Math.min(1, this.trauma + 0.85);
    this.particles.spawnBurst(x, y + 1.0, z, 36, 0xf97316, 13, 0.42, 0.85, 6);
    this.particles.spawnBurst(x, y + 1.2, z, 24, 0xfef08a, 10, 0.34, 0.55, 4);
    this.particles.spawnBurst(x, y + 1.5, z, 20, 0x262626, 7, 0.5, 1.15, -3);

    // Damage nearby builds
    const toDmg: string[] = [];
    for (const [key, piece] of this.pieces) {
      const c = getPieceWorldCenter(piece);
      if (Math.hypot(c.x - x, c.z - z) < 8.5 && Math.abs(c.y - y) < 6.5) {
        toDmg.push(key);
      }
    }
    for (const k of toDmg) {
      this.damagePiece(k, 250, false);
    }

    // Damage player if inside blast radius
    if (Math.hypot(this.px - x, this.pz - z) < 8.5 && Math.abs(this.py - y) < 5.0) {
      this.damagePlayer(75, false, { x, z }, 'Gas Station', 'Explosion');
    }

    // Damage bots inside blast radius
    for (const b of this.bots) {
      if (!b.alive) continue;
      if (Math.hypot(b.x - x, b.z - z) < 8.5 && Math.abs(b.y - y) < 5.0) {
        this.applyPlayerHitToBot(b, 75, false, b.x, b.y + 1.0, b.z, 'Gas Pump');
      }
    }
  }

  private openSupplyLlama(pr: ActiveProp): void {
    pr.seed.opened = true;
    pr.alive = false;
    this.scene.remove(pr.mesh);
    this.sound.playChestOpen();
    this.particles.spawnBurst(pr.seed.x, pr.seed.y + 1.1, pr.seed.z, 34, 0xc084fc, 9, 0.24, 0.7, 10);
    this.particles.spawnBurst(pr.seed.x, pr.seed.y + 1.1, pr.seed.z, 20, 0x38bdf8, 8, 0.2, 0.65, 10);
    if (this.canBuild) {
      this.mats.wood = Math.min(999, this.mats.wood + 200);
      this.mats.brick = Math.min(999, this.mats.brick + 200);
      this.mats.metal = Math.min(999, this.mats.metal + 200);
      this.trapCounts.launch_pad++;
    }
    this.spawnFloorLoot('chug_splash', 'rare', pr.seed.x - 1.1, pr.seed.y, pr.seed.z, 4);
    this.spawnFloorLoot('sniper', 'legendary', pr.seed.x + 1.1, pr.seed.y, pr.seed.z, 1);
    this.bannerText = 'Supply cache opened';
    this.bannerTimer = 3.2;
  }

  private damageNearbyStructure(x: number, y: number, z: number, dmg: number): void {
    for (const [key, piece] of this.pieces) {
      const c = getPieceWorldCenter(piece);
      if (Math.hypot(c.x - x, c.z - z) < 4.5 && Math.abs(c.y - y) < 3.4) {
        this.damagePiece(key, dmg, false);
        return;
      }
    }
  }

  // =========================================================================
  // PROJECTILES (HEAVY SNIPER, SHOCKWAVE GRENADE, CHUG SPLASH)
  // =========================================================================

  private launchProjectile(
    kind: 'sniper' | 'shockwave' | 'chug_splash',
    rarity: Rarity,
    speed: number,
    gravity: number,
  ): void {
    const look = this.getLookDirection();
    const ox = this.px + look.x * 0.9;
    const oy = this.py + 1.5;
    const oz = this.pz + look.z * 0.9;
    const col = kind === 'sniper' ? 0xffe6b0 : kind === 'shockwave' ? 0x8a7da8 : 0x5c96b8;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(kind === 'sniper' ? 0.07 : 0.16, 8, 6),
      new THREE.MeshBasicMaterial({ color: col }),
    );
    mesh.position.set(ox, oy, oz);
    this.scene.add(mesh);

    this.projectiles.push({
      kind,
      ownerId: 'player',
      rarity,
      x: ox,
      y: oy,
      z: oz,
      vx: look.x * speed,
      vy: look.y * speed + (kind === 'sniper' ? 0 : 4.2),
      vz: look.z * speed,
      gravity,
      life: 4.5,
      mesh,
    });
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.vy -= pr.gravity * dt;
      const nx = pr.x + pr.vx * dt;
      const ny = pr.y + pr.vy * dt;
      const nz = pr.z + pr.vz * dt;

      let impacted = pr.life <= 0;

      let impactX = nx;
      let impactY = ny;
      let impactZ = nz;

      if (!impacted && pr.kind === 'sniper') {
        const direction = this._v2.set(nx - pr.x, ny - pr.y, nz - pr.z);
        const length = direction.length();
        if (length > 0.001) {
          direction.multiplyScalar(1 / length);
          const hit = this.traceHitscanRay(pr.x, pr.y, pr.z, direction, length, 'sniper', pr.rarity);
          impactX = hit.endX;
          impactY = hit.endY;
          impactZ = hit.endZ;
          impacted = Math.hypot(nx - impactX, ny - impactY, nz - impactZ) > 0.0001 || !!hit.hitBot;
          if (hit.hitBot) this.applyPlayerHitToBot(hit.hitBot, hit.damage, hit.isHeadshot, impactX, impactY, impactZ, 'Heavy Sniper');
        }
      }

      if (impactY <= getWalkableTerrainHeight(impactX, impactZ) + 0.15) impacted = true;

      pr.x = impactX;
      pr.y = impactY;
      pr.z = impactZ;
      pr.mesh.position.set(impactX, impactY, impactZ);

      if (impacted) {
        if (pr.kind === 'shockwave') {
          this.detonateShockwave(pr.x, pr.y, pr.z);
        } else if (pr.kind === 'chug_splash') {
          this.detonateChugSplash(pr.x, pr.y, pr.z);
        } else {
          this.particles.spawnBurst(pr.x, pr.y, pr.z, 8, 0xfacc15, 6, 0.16, 0.3, 12);
        }
        this.scene.remove(pr.mesh);
        disposeObject(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private detonateShockwave(x: number, y: number, z: number): void {
    this.sound.playImpulseLaunch();
    this.particles.spawnBurst(x, y + 0.4, z, 28, 0xc084fc, 13, 0.3, 0.65, 4);
    this.trauma = Math.min(1, this.trauma + 0.45);

    // Destroy builds within blast radius & launch player/bots through builds!
    const toDestroy: string[] = [];
    for (const [key, piece] of this.pieces) {
      const c = getPieceWorldCenter(piece);
      if (Math.hypot(c.x - x, c.z - z) < 7.5 && Math.abs(c.y - y) < 5.5) {
        toDestroy.push(key);
      }
    }
    for (const k of toDestroy) {
      this.destroyPieceAndCollapse(k);
    }

    const pd = Math.hypot(this.px - x, this.pz - z);
    if (pd < 8.5) {
      const dx = (this.px - x) / (pd || 1);
      const dz = (this.pz - z) / (pd || 1);
      this.pvx += dx * 22;
      this.pvz += dz * 22;
      this.pvy = 16.5;
      this.grounded = false;
      this.shockwaveNoFall = true;
    }

    for (const b of this.bots) {
      if (!b.alive) continue;
      const bd = Math.hypot(b.x - x, b.z - z);
      if (bd < 8.5) {
        b.vx += ((b.x - x) / (bd || 1)) * 20;
        b.vz += ((b.z - z) / (bd || 1)) * 20;
        b.vy = 15;
      }
    }
  }

  private detonateChugSplash(x: number, y: number, z: number): void {
    this.sound.playHealPop();
    this.particles.spawnBurst(x, y + 0.5, z, 22, 0x38bdf8, 8, 0.24, 0.5, 10);
    if (Math.hypot(this.px - x, this.pz - z) < 6.5) {
      const res = applyConsumable('chug_splash', this.hp, this.shield);
      this.hp = res.newHp;
      this.shield = res.newShield;
      this.emitHud();
    }
  }

  // =========================================================================
  // RELOAD, HEALING, LOOTING & INTERACTION
  // =========================================================================

  private startReload(): void {
    const item = this.getActiveItem();
    if (!item || this.reloadTimer > 0) return;
    const spec = WEAPON_SPECS[item.kind];
    if (spec.category !== 'gun' || spec.ammoType === 'none') return;
    if (item.ammoInMag >= spec.magSize) return;
    if (this.ammoReserve[spec.ammoType] <= 0) return;

    this.reloadDuration = spec.reloadTime * RARITY_CONFIG[item.rarity].reloadMult;
    this.reloadTimer = this.reloadDuration;
    this.lastReloadStage = 0;
    this.emitHud();
  }

  private completeReload(): void {
    const item = this.getActiveItem();
    if (!item) return;
    const spec = WEAPON_SPECS[item.kind];
    if (spec.ammoType === 'none') return;
    const needed = spec.magSize - item.ammoInMag;
    const available = this.ammoReserve[spec.ammoType];
    const take = Math.min(needed, available);
    item.ammoInMag += take;
    this.ammoReserve[spec.ammoType] -= take;
    this.reloadTimer = 0;
    this.reloadDuration = 0;
    this.lastReloadStage = 0;
    this.sound.playEditClick(true);
    this.emitHud();
  }

  private cancelReload(): void {
    this.reloadTimer = 0;
    this.reloadDuration = 0;
    this.lastReloadStage = 0;
  }

  private completeHeal(): void {
    const item = this.inventory[this.healSlotIndex];
    if (item) {
      const res = applyConsumable(item.kind as 'mini_shield' | 'big_pot' | 'medkit', this.hp, this.shield);
      this.hp = res.newHp;
      this.shield = res.newShield;
      this.consumeInventoryStack(this.healSlotIndex);
      this.sound.playHealPop();
      this.particles.spawnBurst(this.px, this.py + 1.0, this.pz, 14, 0x38bdf8, 4.5, 0.18, 0.45, 2);
    }
    this.cancelHeal();
    this.emitHud();
  }

  private cancelHeal(): void {
    this.healTimer = 0;
    this.healDuration = 0;
    this.healSlotIndex = -1;
  }

  private consumeInventoryStack(slotIdx: number): void {
    const item = this.inventory[slotIdx];
    if (!item) return;
    item.count--;
    if (item.count <= 0) {
      this.inventory[slotIdx] = null;
      if (this.activeSlot === slotIdx + 1) {
        this.playerMesh.setWeapon('pickaxe');
      }
    }
    this.emitHud();
  }

  private updateInteractPrompt(): void {
    this.lastInteractPrompt = null;
    for (const pr of this.props) {
      if (!pr.alive || pr.seed.opened) continue;
      if (pr.seed.kind !== 'chest' && pr.seed.kind !== 'ammo_box' && pr.seed.kind !== 'llama') continue;
      if (Math.hypot(pr.seed.x - this.px, pr.seed.z - this.pz) < 3.4 && Math.abs(pr.seed.y - this.py) < 2.2) {
        this.lastInteractPrompt =
          pr.seed.kind === 'chest'
            ? '[E] Open Loot Chest'
            : pr.seed.kind === 'llama'
              ? '[E] Search Supply Llama'
              : '[E] Search Ammo Box';
        return;
      }
    }
    for (const fl of this.floorLoot) {
      if (fl.collected) continue;
      if (Math.hypot(fl.x - this.px, fl.z - this.pz) < 2.8 && Math.abs(fl.y - this.py) < 2.0) {
        const rar = RARITY_CONFIG[fl.rarity].label;
        const name = WEAPON_SPECS[fl.kind].name;
        this.lastInteractPrompt = `[E] Pick up ${rar} ${name}`;
        return;
      }
    }
  }

  private tryInteract(): void {
    // 1. Open Chest, Supply Llama, or Ammo Box
    for (const pr of this.props) {
      if (!pr.alive || pr.seed.opened) continue;
      if (pr.seed.kind !== 'chest' && pr.seed.kind !== 'ammo_box' && pr.seed.kind !== 'llama') continue;
      if (Math.hypot(pr.seed.x - this.px, pr.seed.z - this.pz) < 3.6 && Math.abs(pr.seed.y - this.py) < 2.4) {
        if (pr.seed.kind === 'chest') {
          this.openChest(pr);
        } else if (pr.seed.kind === 'llama') {
          this.openSupplyLlama(pr);
        } else {
          pr.seed.opened = true;
          this.ammoReserve.medium += 30;
          this.ammoReserve.shells += 8;
          this.ammoReserve.light += 45;
          this.ammoReserve.heavy += 6;
          this.sound.playEditClick(true);
          this.particles.spawnBurst(pr.seed.x, pr.seed.y + 0.5, pr.seed.z, 10, 0xfacc15, 4, 0.14, 0.4, 8);
        }
        this.emitHud();
        return;
      }
    }

    // 2. Pick up Floor Loot
    for (const fl of this.floorLoot) {
      if (fl.collected) continue;
      if (Math.hypot(fl.x - this.px, fl.z - this.pz) < 3.0 && Math.abs(fl.y - this.py) < 2.2) {
        this.pickupFloorLoot(fl);
        return;
      }
    }
  }

  private openChest(pr: ActiveProp): void {
    pr.seed.opened = true;
    const glow = pr.mesh.getObjectByName('chest_glow');
    if (glow) glow.visible = false;
    const lid = pr.mesh.getObjectByName('chest_lid');
    if (lid) {
      this.openingChests.push({ lid, progress: 0 });
    }
    this.sound.playChestOpen();
    this.particles.spawnBurst(pr.seed.x, pr.seed.y + 0.8, pr.seed.z, 24, 0xfde047, 7, 0.2, 0.6, 10);

    // Spawn high-tier gun + healing item + bonus mats + ammo!
    const gunPool: WeaponKind[] = ['ar', 'shotgun', 'smg', 'sniper'];
    const healPool: WeaponKind[] = ['mini_shield', 'big_pot', 'chug_splash', 'medkit', 'shockwave'];
    const rarPool: Rarity[] = ['rare', 'epic', 'legendary'];
    const gunKind = gunPool[Math.floor(Math.random() * gunPool.length)];
    const healKind = healPool[Math.floor(Math.random() * healPool.length)];
    const rar = rarPool[Math.floor(Math.random() * rarPool.length)];

    this.spawnFloorLoot(gunKind, rar, pr.seed.x - 0.9, pr.seed.y, pr.seed.z + 0.7);
    this.spawnFloorLoot(healKind, 'rare', pr.seed.x + 0.9, pr.seed.y, pr.seed.z + 0.7);
    if (this.canBuild) {
      this.mats.wood = Math.min(999, this.mats.wood + 35);
      this.mats.brick = Math.min(999, this.mats.brick + 25);
      if (Math.random() < 0.45) this.trapCounts.launch_pad++;
    }
    this.ammoReserve.medium += 30;
    this.ammoReserve.shells += 8;
    this.ammoReserve.light += 45;
    this.ammoReserve.heavy += 6;
  }

  private pickupFloorLoot(fl: FloorLootItem): void {
    fl.collected = true;
    this.scene.remove(fl.mesh);
    this.sound.playEditClick(true);

    const spec = WEAPON_SPECS[fl.kind];
    // Floor guns come with starter reserve ammo so zero-gear drops can reload right away!
    if (spec.category === 'gun' && spec.ammoType !== 'none') {
      const bonus = spec.ammoType === 'shells' ? 8 : spec.ammoType === 'heavy' ? 6 : 30;
      this.ammoReserve[spec.ammoType] += bonus;
    }

    // Try stacking consumables first
    if (spec.maxStack > 1) {
      for (let i = 0; i < 5; i++) {
        const cur = this.inventory[i];
        if (cur && cur.kind === fl.kind && cur.count < spec.maxStack) {
          cur.count = Math.min(spec.maxStack, cur.count + fl.count);
          this.emitHud();
          return;
        }
      }
    }

    // Place in first empty slot or replace active slot
    let targetIdx = this.inventory.findIndex((s) => s === null);
    if (targetIdx === -1) {
      targetIdx = Math.max(0, this.activeSlot - 1);
    }
    this.inventory[targetIdx] = {
      id: fl.id,
      kind: fl.kind,
      rarity: fl.rarity,
      ammoInMag: spec.magSize,
      count: fl.count,
    };
    if (this.activeSlot === targetIdx + 1 || this.activeSlot === 0) {
      this.selectSlot(targetIdx + 1);
    }
    this.emitHud();
  }

  // =========================================================================
  // PLAYER-PARITY BOT WORLD QUERIES, LOOTING, HARVESTING & LINE-OF-SIGHT
  // =========================================================================

  private findNearestWorldLootForBot(
    x: number,
    z: number,
    maxRadius: number,
    needWeapon: boolean,
    needHeal: boolean,
  ): WorldLootTarget | null {
    let best: WorldLootTarget | null = null;
    let bestScore = maxRadius;

    // 1. Scan real floor loot items in the live scene (prefer guns when unarmed!)
    for (let i = 0; i < this.floorLoot.length; i++) {
      const fl = this.floorLoot[i];
      if (fl.collected) continue;
      // Ignore Spawn Island practice loot
      if (Math.hypot(fl.x - SPAWN_ISLAND_CENTER.x, fl.z - SPAWN_ISLAND_CENTER.z) < 60) continue;
      const spec = WEAPON_SPECS[fl.kind];
      const isGun = spec.category === 'gun';
      const isHeal = spec.category === 'heal';
      if (needWeapon && !isGun && !needHeal) continue;
      if (!needWeapon && !isHeal && !isGun) continue;

      const d = Math.hypot(fl.x - x, fl.z - z);
      if (d > maxRadius) continue;
      const score = isGun && needWeapon ? d * 0.72 : d;
      if (score < bestScore) {
        bestScore = score;
        best = { id: fl.id, targetType: 'floor', x: fl.x, y: fl.y, z: fl.z, isWeapon: isGun };
      }
    }

    // 2. Scan real unopened chests, supply llamas & ammo boxes on ground floor or reachable height
    for (let i = 0; i < this.props.length; i++) {
      const pr = this.props[i];
      if (!pr.alive || pr.seed.opened) continue;
      if (pr.seed.kind !== 'chest' && pr.seed.kind !== 'ammo_box' && pr.seed.kind !== 'llama') continue;
      if (Math.hypot(pr.seed.x - SPAWN_ISLAND_CENTER.x, pr.seed.z - SPAWN_ISLAND_CENTER.z) < 60) continue;
      const gh = getWalkableTerrainHeight(pr.seed.x, pr.seed.z);
      if (pr.seed.y > gh + 2.6) continue; // Only chests reachable on ground/piers without teleporting onto roofs

      const d = Math.hypot(pr.seed.x - x, pr.seed.z - z);
      if (d > maxRadius) continue;
      const score = pr.seed.kind === 'chest' || pr.seed.kind === 'llama' ? d * 0.85 : d * 1.15;
      if (score < bestScore) {
        bestScore = score;
        best = {
          id: pr.seed.id,
          targetType: 'container',
          x: pr.seed.x,
          y: pr.seed.y,
          z: pr.seed.z,
          isWeapon: pr.seed.kind !== 'ammo_box',
        };
      }
    }

    return best;
  }

  private botPickupFloorLoot(bot: BotEntity, lootId: string): boolean {
    const fl = this.floorLoot.find((f) => f.id === lootId && !f.collected);
    if (!fl) return false;
    fl.collected = true;
    this.scene.remove(fl.mesh);
    giveBotLootItem(bot, fl.kind, fl.rarity, fl.count);
    return true;
  }

  private botOpenContainer(bot: BotEntity, propId: string): boolean {
    const pr = this.props.find((p) => p.seed.id === propId && p.alive && !p.seed.opened);
    if (!pr) return false;

    if (pr.seed.kind === 'ammo_box') {
      pr.seed.opened = true;
      bot.ammoReserve.medium += 30;
      bot.ammoReserve.shells += 8;
      bot.ammoReserve.light += 45;
      bot.ammoReserve.heavy += 6;
      this.particles.spawnBurst(pr.seed.x, pr.seed.y + 0.5, pr.seed.z, 8, 0xfacc15, 3.5, 0.12, 0.35, 8);
      return true;
    }

    if (pr.seed.kind === 'llama') {
      pr.seed.opened = true;
      pr.alive = false;
      this.scene.remove(pr.mesh);
      if (bot.canBuild) {
        bot.mats = Math.min(500, bot.mats + 250);
        bot.launchPads++;
      }
      giveBotLootItem(bot, 'sniper', 'legendary', 1);
      giveBotLootItem(bot, 'mini_shield', 'rare', 3);
      this.particles.spawnBurst(pr.seed.x, pr.seed.y + 1.1, pr.seed.z, 20, 0xc084fc, 8, 0.22, 0.6, 10);
      return true;
    }

    if (pr.seed.kind === 'chest') {
      pr.seed.opened = true;
      const glow = pr.mesh.getObjectByName('chest_glow');
      if (glow) glow.visible = false;
      const lid = pr.mesh.getObjectByName('chest_lid');
      if (lid) this.openingChests.push({ lid, progress: 0 });
      this.particles.spawnBurst(pr.seed.x, pr.seed.y + 0.8, pr.seed.z, 18, 0xfde047, 6, 0.18, 0.5, 10);

      // Exact same chest loot table as player!
      const gunPool: WeaponKind[] = ['ar', 'shotgun', 'smg', 'sniper'];
      const healPool: WeaponKind[] = ['mini_shield', 'big_pot', 'medkit', 'chug_splash'];
      const rarPool: Rarity[] = ['uncommon', 'rare', 'epic', 'legendary'];
      const gunKind = gunPool[Math.floor(Math.random() * gunPool.length)];
      const healKind = healPool[Math.floor(Math.random() * healPool.length)];
      const rar = rarPool[Math.floor(Math.random() * rarPool.length)];

      giveBotLootItem(bot, gunKind, rar, 1);
      giveBotLootItem(bot, healKind, 'rare', healKind === 'mini_shield' ? 2 : 1);
      if (bot.canBuild) bot.mats = Math.min(500, bot.mats + 60);
      bot.ammoReserve.medium += 30;
      bot.ammoReserve.shells += 8;
      bot.ammoReserve.light += 45;
      bot.ammoReserve.heavy += 6;
      if (bot.canBuild && Math.random() < 0.35) bot.launchPads += 1;
      return true;
    }

    return false;
  }

  private findNearestHarvestablePropForBot(x: number, z: number, maxRadius: number): WorldHarvestTarget | null {
    let best: WorldHarvestTarget | null = null;
    let bestDist = maxRadius;
    for (let i = 0; i < this.props.length; i++) {
      const pr = this.props[i];
      if (!pr.alive) continue;
      const k = pr.seed.kind;
      if (k !== 'car' && k !== 'crate' && k !== 'couch' && k !== 'bed' && k !== 'slurp_barrel' && k !== 'container') {
        continue;
      }
      if (Math.hypot(pr.seed.x - SPAWN_ISLAND_CENTER.x, pr.seed.z - SPAWN_ISLAND_CENTER.z) < 60) continue;
      const gh = getWalkableTerrainHeight(pr.seed.x, pr.seed.z);
      if (pr.seed.y > gh + 2.2) continue;

      const d = Math.hypot(pr.seed.x - x, pr.seed.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = { id: pr.seed.id, x: pr.seed.x, y: pr.seed.y, z: pr.seed.z };
      }
    }
    return best;
  }

  private botHarvestWorldProp(bot: BotEntity, propId: string, dmg: number): number {
    const pr = this.props.find((p) => p.seed.id === propId && p.alive);
    if (!pr) return 0;

    pr.seed.hp -= dmg;
    const matGain = Math.max(8, Math.round(pr.seed.yieldAmount * 0.45));
    const distToPlayer = Math.hypot(pr.seed.x - this.px, pr.seed.z - this.pz);
    if (distToPlayer < 85) {
      this.particles.spawnBurst(
        pr.seed.x,
        pr.seed.y + 0.6,
        pr.seed.z,
        5,
        MATERIAL_STATS[pr.seed.yieldMat].color,
        4.5,
        0.15,
        0.3,
        14,
      );
    }

    if (pr.seed.hp <= 0) {
      pr.alive = false;
      this.scene.remove(pr.mesh);
      if (pr.seed.kind === 'slurp_barrel') {
        bot.shield = Math.min(100, bot.shield + 10);
        if (distToPlayer < 85) {
          this.particles.spawnBurst(pr.seed.x, pr.seed.y + 0.6, pr.seed.z, 14, 0x06b6d4, 6, 0.2, 0.45, 12);
        }
      }
    }
    return matGain;
  }

  /**
   * Fast terrain + building-piece AABB line-of-sight occlusion check.
   * Ensures bots NEVER shoot through hills, city buildings, or player-built cover!
   */
  private checkLineOfSight(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): boolean {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dz = z2 - z1;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1.2) return true;

    // 1. Sample terrain height along segment so hills & ridges genuinely block vision
    const terrainSteps = Math.min(12, Math.max(3, Math.floor(dist / 6.5)));
    for (let s = 1; s < terrainSteps; s++) {
      const t = s / terrainSteps;
      const sx = x1 + dx * t;
      const sy = y1 + dy * t;
      const sz = z1 + dz * t;
      if (getTerrainHeight(sx, sz) > sy + 0.35) {
        return false;
      }
    }

    // 2. Ray-AABB slab test against nearby build pieces & POI walls/floors/ramps
    const minSegX = Math.min(x1, x2) - 2.5;
    const maxSegX = Math.max(x1, x2) + 2.5;
    const minSegZ = Math.min(z1, z2) - 2.5;
    const maxSegZ = Math.max(z1, z2) + 2.5;
    const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
    const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
    const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

    for (const handle of this.nearbyPieces(minSegX, maxSegX, minSegZ, maxSegZ)) {
      const c = handle.collider;
      if (c.type === 'trap') continue;
      if (c.maxX < minSegX || c.minX > maxSegX || c.maxZ < minSegZ || c.minZ > maxSegZ) continue;

      const tx1 = (c.minX - x1) * invDx;
      const tx2 = (c.maxX - x1) * invDx;
      let tmin = Math.min(tx1, tx2);
      let tmax = Math.max(tx1, tx2);

      const ty1 = (c.minY - y1) * invDy;
      const ty2 = (c.maxY - y1) * invDy;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));

      const tz1 = (c.minZ - z1) * invDz;
      const tz2 = (c.maxZ - z1) * invDz;
      tmin = Math.max(tmin, Math.min(tz1, tz2));
      tmax = Math.min(tmax, Math.max(tz1, tz2));

      if (tmax >= Math.max(0.02, tmin) && tmin < 0.96) {
        return false;
      }
    }

    return true;
  }

  private updateLootAndProps(dt: number): void {
    for (const fl of this.floorLoot) {
      if (fl.collected) continue;
      const spin = fl.mesh.getObjectByName('loot_spin');
      if (spin) {
        spin.rotation.y += dt * 2.1;
        spin.position.y = 0.55 + Math.sin(this.simTime * 3.2 + fl.x) * 0.1;
      }
    }
    // Smoothly swing hinged chest lids open
    for (let i = this.openingChests.length - 1; i >= 0; i--) {
      const ch = this.openingChests[i];
      ch.progress = Math.min(1, ch.progress + dt * 3.2);
      const ease = 1 - Math.pow(1 - ch.progress, 3);
      ch.lid.rotation.x = -Math.PI * 0.62 * ease;
      if (ch.progress >= 1) {
        this.openingChests.splice(i, 1);
      }
    }
    // Emit directional chest shimmer audio visualizer cue for nearby unopened chests
    for (const pr of this.props) {
      if (!pr.alive || pr.seed.opened || pr.seed.kind !== 'chest') continue;
      const d = Math.hypot(pr.seed.x - this.px, pr.seed.z - this.pz);
      if (d < 28 && Math.random() < 0.04) {
        this.pushAudioCue(pr.seed.x, pr.seed.z, 'chest');
      }
    }
  }

  // =========================================================================
  // DAMAGE, TRACERS, CAMERA RIG & HUD PROJECTION
  // =========================================================================

  private damagePlayer(
    dmg: number,
    bypassShield: boolean,
    attackerPos: { x: number; z: number } | null,
    killerName: string,
    weaponName: string,
  ): void {
    if (!this.playerAlive || this.phase === 'spawn_island') return;
    const res = applyDamage(this.hp, this.shield, dmg, bypassShield, this.overshield);
    this.overshield = res.newOvershield;
    if (!bypassShield && dmg > 0) this.lastCombatHit = this.simTime;
    this.hp = res.newHp;
    this.shield = res.newShield;
    this.trauma = Math.min(1, this.trauma + (res.shieldCracked ? 0.55 : 0.22));
    this.playerMesh.setHitFlash(0.8);
    window.setTimeout(() => this.playerMesh.setHitFlash(0), 70);

    if (res.shieldCracked) {
      this.sound.playShieldCrack();
      this.particles.spawnBurst(this.px, this.py + 1.2, this.pz, 18, 0x38bdf8, 7, 0.18, 0.45, 14);
    }

    if (attackerPos) {
      const worldAngle = Math.atan2(attackerPos.x - this.px, attackerPos.z - this.pz);
      this.damageIndicatorAngle = worldAngle - this.yaw;
      this.damageIndicatorAlpha = 1.0;
    }

    if (res.eliminated) {
      this.playerAlive = false;
      this.killFeed.unshift({
        id: this.nextEventId++,
        killer: killerName,
        victim: 'You',
        weapon: weaponName,
        isPlayerKiller: false,
        isPlayerVictim: true,
        createdAt: this.realTime,
      });
      this.finalizeMatchEnd(false);
    }
    this.emitHud();
  }

  private finalizeMatchEnd(victory: boolean): void {
    const aliveBots = this.bots.reduce((acc, b) => acc + (b.alive ? 1 : 0), 0);
    this.matchStats = {
      placement: victory ? 1 : aliveBots + 1,
      totalPlayers: TOTAL_BOTS + 1,
      elims: this.elims,
      damageDealt: this.damageDealt,
      buildsPlaced: this.buildsPlaced,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      survivalTime: Math.round(this.matchTime),
      victory,
    };
    this.screen = 'gameover';
    this.overlay = null;
    this.clearInput();
    document.exitPointerLock?.();
    this.syncDocumentState();
    this.emitHud();
  }

  private spawnTracer(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, colorHex: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x1, y1, z1),
      new THREE.Vector3(x2, y2, z2),
    ]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.085, maxLife: 0.085 });
  }

  private updateTracers(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (tr.line.material as THREE.LineBasicMaterial).opacity = tr.life / tr.maxLife;
      }
    }
  }

  private spawnDamageNumber(
    amount: number,
    worldX: number,
    worldY: number,
    worldZ: number,
    type: DamageNumberUI['type'],
  ): void {
    this.damageNumbers.push({
      id: this.nextEventId++,
      amount,
      worldX,
      worldY,
      worldZ,
      x: 50,
      y: 50,
      type,
      createdAt: this.realTime,
    });
    if (this.damageNumbers.length > 16) this.damageNumbers.shift();
  }

  private pushAudioCue(x: number, z: number, type: AudioCueUI['type']): void {
    const dist = Math.hypot(x - this.px, z - this.pz);
    const angle = Math.atan2(x - this.px, z - this.pz) - this.yaw;
    this.audioCues.push({
      id: this.nextEventId++,
      x,
      z,
      type,
      angle,
      dist,
      expiresAt: this.realTime + 1.1,
    });
    if (this.audioCues.length > 10) this.audioCues.shift();
  }

  private raycastBuildPiece(maxDist: number): BuildPieceData | null {
    this._raycaster.setFromCamera(this._ndcCenter, this.camera);
    this._raycaster.far = maxDist;
    const candidates: THREE.Object3D[] = [];
    for (const handle of this.nearbyPieces(this.px - maxDist - 5, this.px + maxDist + 5, this.pz - maxDist - 5, this.pz + maxDist + 5)) {
      const c = handle.group.position;
      if ((c.x - this.px) ** 2 + (c.z - this.pz) ** 2 < (maxDist + 5) ** 2) {
        for (const m of handle.hitMeshes) {
          candidates.push(m);
        }
      }
    }
    const hits = this._raycaster.intersectObjects(candidates, false);
    if (hits.length === 0) return null;
    const k = hits[0].object.userData.pieceKey as string;
    return this.pieces.get(k) ?? null;
  }

  private getLookDirection(): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    return this._v3.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp).normalize();
  }

  /**
   * Third-person over-the-right-shoulder camera with smooth exponential damping,
   * ADS shoulder zoom, Sniper 3D scope FOV, and anti-clipping wall pull-in!
   */
  private updateCamera(dt: number): void {
    if (this.phase === 'battle_bus') {
      const desired = this._v1.set(
        this.busPos.x + Math.sin(this.yaw) * 26,
        this.busPos.y + 13,
        this.busPos.z + Math.cos(this.yaw) * 26,
      );
      const damp = 1 - Math.exp(-8 * dt);
      this.camPos.lerp(desired, damp);
      this.camLook.set(this.busPos.x, this.busPos.y - 4, this.busPos.z);
      this.camera.fov += (74 - this.camera.fov) * damp;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    const activeItem = this.getActiveItem();
    const isScopedSniper = this.isAds && !this.buildMode && activeItem?.kind === 'sniper';

    // Target FOV
    const targetFov = isScopedSniper ? 22 : this.isAds ? 48 : this.sprint.active ? 76 : this.isSliding ? 78 : 68;
    const fovDamp = 1 - Math.exp(-12 * dt);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * fovDamp;
      this.camera.updateProjectionMatrix();
    }

    // Anchor at player shoulder
    const shoulderY = this.py + (this.isSliding ? 0.92 : this.isCrouching ? 1.25 : 1.62);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const look = this.getLookDirection();

    const sideOffset = isScopedSniper ? 0.0 : this.isAds ? 0.85 : 0.95;
    let backDist = isScopedSniper ? 0.1 : this.isAds ? 2.2 : this.phase === 'skydiving' || this.phase === 'gliding' ? 6.2 : 4.2;

    const anchorX = this.px + rightX * sideOffset;
    const anchorY = shoulderY;
    const anchorZ = this.pz + rightZ * sideOffset;

    // Anti-clipping raycast from shoulder anchor back toward desired camera position
    if (!isScopedSniper) {
      const backDir = this._v2.copy(look).negate();
      this._raycaster.set(this._v1.set(anchorX, anchorY, anchorZ), backDir);
      for (let t = 0.35; t < backDist; t += 0.5) {
        if (getWalkableTerrainHeight(anchorX + backDir.x * t, anchorZ + backDir.z * t) + 0.3 > anchorY + backDir.y * t) {
          backDist = Math.max(0.35, t - 0.35);
          break;
        }
      }
      this._raycaster.far = backDist;
      const blockers: THREE.Object3D[] = [];
      for (const h of this.nearbyPieces(this.px - 10, this.px + 10, this.pz - 10, this.pz + 10)) {
        if ((h.group.position.x - this.px) ** 2 + (h.group.position.z - this.pz) ** 2 < 100) {
          blockers.push(...h.hitMeshes);
        }
      }
      const hits = this._raycaster.intersectObjects(blockers, false);
      if (hits.length > 0) {
        backDist = Math.max(0.35, hits[0].distance - 0.3);
      }
    }

    const desiredCamX = anchorX - look.x * backDist;
    const desiredCamY = Math.max(getWalkableTerrainHeight(anchorX, anchorZ) + 0.45, anchorY - look.y * backDist);
    const desiredCamZ = anchorZ - look.z * backDist;

    const currentDistance = this.camPos.distanceTo(this._v1.set(anchorX, anchorY, anchorZ));
    const camDamp = currentDistance > backDist + 0.35 ? 1 : 1 - Math.exp(-22 * dt);
    this.camPos.x += (desiredCamX - this.camPos.x) * camDamp;
    this.camPos.y += (desiredCamY - this.camPos.y) * camDamp;
    this.camPos.z += (desiredCamZ - this.camPos.z) * camDamp;

    // Trauma-squared rotational/positional shake
    const shake = this.trauma * this.trauma * 0.24;
    const sx = Math.sin(this.simTime * 67) * shake * 0.5;
    const sy = Math.cos(this.simTime * 53) * shake * 0.5;

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camLook.set(anchorX + look.x * 40, anchorY + look.y * 40, anchorZ + look.z * 40);
    this.camera.lookAt(this.camLook);
    this.camera.updateMatrixWorld();

    // Hide player body when looking through Sniper 3D scope
    this.playerMesh.root.visible = !isScopedSniper;
  }

  private syncDocumentState(): void {
    document.body.dataset.state = this.screen;
    document.body.dataset.phase = this.phase;
  }

  private emitHud(): void {
    // Prune expired feeds & project floating damage numbers to screen coordinates
    const now = this.realTime;
    this.killFeed = this.killFeed.filter((k) => now - k.createdAt < 7.5);
    this.audioCues = this.audioCues.filter((a) => a.expiresAt > now);

    const activeNums: DamageNumberUI[] = [];
    this.damageNumbers = this.damageNumbers.filter((d) => now - d.createdAt < 0.95);
    for (const dn of this.damageNumbers) {
      const age = now - dn.createdAt;
      this._projVec.set(dn.worldX, dn.worldY + age * 1.6, dn.worldZ);
      this._projVec.project(this.camera);
      if (this._projVec.z >= -1 && this._projVec.z <= 1) {
        activeNums.push({
          id: dn.id,
          amount: dn.amount,
          x: (this._projVec.x * 0.5 + 0.5) * 100,
          y: (-this._projVec.y * 0.5 + 0.5) * 100,
          type: dn.type,
          createdAt: dn.createdAt,
        });
      }
    }

    const activeItem = this.getActiveItem();
    const activeKind: WeaponKind = activeItem ? activeItem.kind : 'pickaxe';
    const isMoving = Math.hypot(this.pvx, this.pvz) > 0.6;
    const spreadInfo = computeWeaponSpread(
      activeKind,
      this.isAds,
      isMoving,
      this.isCrouching,
      !this.grounded,
      this.recentBloom,
      this.stillTime,
    );

    const aliveBots = this.bots.reduce((acc, b) => acc + (b.alive ? 1 : 0), 0);
    const groundH = getWalkableTerrainHeight(this.px, this.pz);
    const alt = Math.max(0, Math.round(this.py - groundH));

    this.onHudUpdate({
      screen: this.screen,
      phase: this.phase,
      matchMode: this.matchMode,
      overshield: Math.round(this.overshield),
      warmupTimer: Math.max(0, Math.ceil(this.warmupTimer)),
      hp: Math.round(this.hp),
      maxHp: 100,
      shield: Math.round(this.shield),
      maxShield: 100,
      stamina: Math.round(this.sprint.stamina),
      isSprinting: this.sprint.active,
      isSliding: this.isSliding,
      isCrouching: this.isCrouching,
      isMantling: this.mantleTimer > 0,
      isInspecting: this.weaponInspectTimer > 0,
      isAds: this.isAds,
      isScopedSniper: this.isAds && !this.buildMode && activeKind === 'sniper',
      isInStorm: this.phase === 'ground' && isPointInStorm(this.px, this.pz, this.storm),
      aliveCount: aliveBots + (this.playerAlive ? 1 : 0),
      totalPlayers: TOTAL_BOTS + 1,
      elims: this.elims,
      mats: { ...this.mats },
      activeMaterial: this.activeMaterial,
      buildMode: this.buildMode,
      selectedBuildPiece: this.selectedBuildPiece,
      selectedTrap: this.selectedTrap,
      trapCounts: { ...this.trapCounts },
      activeSlot: this.activeSlot,
      inventory: this.inventory.map((it) => (it ? { ...it } : null)),
      ammoReserve: { ...this.ammoReserve },
      reloadProgress: this.reloadDuration > 0 ? Math.min(1, 1 - this.reloadTimer / this.reloadDuration) : 0,
      healProgress: this.healDuration > 0 ? Math.min(1, 1 - this.healTimer / this.healDuration) : 0,
      healLabel:
        this.healSlotIndex >= 0 && this.inventory[this.healSlotIndex]
          ? WEAPON_SPECS[this.inventory[this.healSlotIndex]!.kind].name
          : '',
      shotgunDelay: Number(this.shotgunDelay.toFixed(1)),
      firstShotAccuracy: spreadInfo.firstShotAccuracy,
      crosshairBloom: Math.round(Math.max(4, Math.min(48, spreadInfo.spread * 620))),
      hitmarker: this.hitmarker,
      damageIndicatorAngle: this.damageIndicatorAngle,
      damageIndicatorAlpha: this.damageIndicatorAlpha,
      interactPrompt: this.lastInteractPrompt,
      weakPointActive: this.weakPointActive,
      editMode: { ...this.editMode, tiles: [...this.editMode.tiles] },
      playerX: Math.round(this.px),
      playerY: Math.round(this.py),
      playerZ: Math.round(this.pz),
      playerYaw: this.yaw,
      altitude: alt,
      canDeployGlider: this.phase === 'skydiving' || (this.phase === 'gliding' && alt > 46),
      busStart: this.busStart,
      busEnd: this.busEnd,
      busPos: { x: this.busPos.x, z: this.busPos.z },
      busActive: this.busActive,
      storm: { ...this.storm },
      killFeed: [...this.killFeed],
      damageNumbers: activeNums,
      audioCues: this.audioCues.map((c) => ({ ...c })),
      activeEmote: this.activeEmote,
      pointerLocked: this.pointerLocked,
      matchStats: this.matchStats,
      currentPoiName: getPoiAt(this.px, this.pz),
      bannerText: this.bannerText,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    if (this.drawFence) (this.renderer.getContext() as WebGL2RenderingContext).deleteSync(this.drawFence);
    this.unbindEvents();
    this.worldEnv.dispose();
    this.particles.dispose();
    this.shellCasings.dispose();
    this.texPack.dispose();
    this.environmentTarget.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
