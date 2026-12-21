import * as THREE from 'three';
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
} from 'postprocessing';
import rawMapData from '../data/mcp-fresh-map.json';
import type { MCPFreshMapData } from '../types/map';
import { TextureFactory } from '../textures/TextureFactory';
import { MCPFreshWorld } from '../world/MCPFreshWorld';
import { buildMidnightMarketEnvironment } from '../world/MidnightIBL';
import { HorrorGradingEffect } from '../shaders/HorrorPostEffect';
import { computeResponsiveBaseFov, PlayerController } from '../controls/PlayerController';
import { HUDManager } from '../ui/HUDManager';
import { M102_POS, MarketDirector, type DirectorEvent } from './marketDirector';
import { MarketAnomalySystem } from './anomalies';
import { MarketAudioEngine } from './audioEngine';
import { ProceduralHorrorAudio } from '../audio/ProceduralHorrorAudio';
import { StoryQuestManager, type NoticeId } from '../story/StoryQuestManager';
import { StoryWorldProps } from '../story/StoryWorldProps';
import { ObjectInspector3D } from '../ui/ObjectInspector3D';
import { NoticeModal } from '../ui/NoticeModal';
import { FuseBoxModal } from '../ui/FuseBoxModal';
import { EndingOverlay } from '../ui/EndingOverlay';
import { RealFoleyAudioEngine } from '../audio/RealFoleyAudioEngine';
import { ExitWallApparition } from '../world/ExitWallApparition';
import { HorrorScareDirector } from '../story/HorrorScareDirector';
import { CorridorHauntingDirector } from '../story/CorridorHauntingDirector';
import { CeilingSparkSystem } from '../world/CeilingSparkSystem';

export interface DebugCameraShot {
  id: string;
  targetFile: string;
  x: number;
  z: number;
  yaw: number;
  pitch: number;
}

export const TEN_TARGET_CAMERA_SHOTS: DebugCameraShot[] = [
  { id: '01_zone1_entrance', targetFile: '01_zone1_entrance.webp', x: 31.4, z: 5.0, yaw: 1.57, pitch: 0.02 },
  { id: '02_zone2_central_tcl', targetFile: '02_zone2_central_tcl.webp', x: 22.4, z: 9.5, yaw: 1.57, pitch: 0.03 },
  { id: '03_zone2_frozen_corridor', targetFile: '03_zone2_frozen_corridor.webp', x: 21.8, z: 12.6, yaw: 1.57, pitch: -0.04 },
  { id: '04_zone3_roast_arcade', targetFile: '04_zone3_roast_arcade.webp', x: 24.0, z: 13.4, yaw: -1.35, pitch: -0.02 },
  { id: '05_zone4_butcher_magenta', targetFile: '05_zone4_butcher_magenta.webp', x: 13.0, z: 12.6, yaw: 1.57, pitch: -0.03 },
  { id: '06_zone4_glass_partition', targetFile: '06_zone4_glass_partition.webp', x: 6.2, z: 11.0, yaw: 0.18, pitch: -0.04 },
  { id: '07_zone5_sundries_alley', targetFile: '07_zone5_sundries_alley.webp', x: 7.9, z: 8.8, yaw: 0.0, pitch: 0.0 },
  { id: '08_zone6_teal_cage_sink', targetFile: '08_zone6_teal_cage_sink.webp', x: 12.1, z: 17.4, yaw: 0.32, pitch: -0.02 },
  { id: '09_zone6_plant_yellow_slit', targetFile: '09_zone6_plant_yellow_slit.webp', x: 14.0, z: 20.6, yaw: 1.57, pitch: -0.02 },
  { id: '10_phase3_red_escape', targetFile: '10_phase3_red_escape.webp', x: 7.4, z: 20.6, yaw: 1.57, pitch: -0.02 },
];

export interface MCPDebugSnapshot {
  drawCalls: number;
  triangles: number;
  activePointLights: number;
  highQuality: boolean;
  dpr: number;
  fov: number;
  aspect: number;
  phase: number;
  zoneId: string;
  playerPos: { x: number; y: number; z: number };
}

export class GameEngine {
  private readonly mapData: MCPFreshMapData = rawMapData as MCPFreshMapData;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly textures: TextureFactory;
  private readonly envTexture: THREE.Texture;
  private readonly world: MCPFreshWorld;
  private readonly anomalies: MarketAnomalySystem;
  private readonly director: MarketDirector;
  private readonly player: PlayerController;
  private readonly audio: MarketAudioEngine;
  private readonly procAudio: ProceduralHorrorAudio;
  private readonly hud: HUDManager;
  private readonly storyQuest: StoryQuestManager;
  private readonly storyProps: StoryWorldProps;
  private readonly storyInspector: ObjectInspector3D;
  private readonly noticeModal: NoticeModal;
  private readonly fuseBoxModal: FuseBoxModal;
  private readonly endingOverlay: EndingOverlay;
  private readonly foleyAudio: RealFoleyAudioEngine;
  private readonly exitApparition: ExitWallApparition;
  private readonly scareDirector: HorrorScareDirector;
  private readonly corridorHaunting: CorridorHauntingDirector;
  private readonly ceilingSparks: CeilingSparkSystem;

  private highQuality = true;
  private clock = new THREE.Clock();
  private rafId = 0;

  // Scratch vectors for HRTF listener sync
  private readonly camForwardScratch = new THREE.Vector3();
  private readonly camUpScratch = new THREE.Vector3(0, 1, 0);

  // Supplemental collectible / progression state
  private discoveredDigits: Array<string | null> = [null, null, null, null];
  private hasPlantKey = false;
  private breakerOn = false;
  private currentZoneId = '';

  constructor(canvas: HTMLCanvasElement, hudRoot: HTMLElement) {
    const initW = window.innerWidth;
    const initH = window.innerHeight;

    // 1. WebGLRenderer with AgX Filmic Tone Mapping (prevents neon/lightbox/TV blowout!)
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(initW, initH);
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // 2. Scene + Deep P.T.-style Midnight FogExp2 + PMREM Midnight Wet-Market IBL Reflection Map
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#060B12');
    this.scene.fog = new THREE.FogExp2('#060B12', 0.026);
    this.envTexture = buildMidnightMarketEnvironment(this.renderer);
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.85;

    this.camera = new THREE.PerspectiveCamera(
      computeResponsiveBaseFov(initW, initH),
      initW / Math.max(initH, 1),
      0.08,
      64
    );

    // 3. Photorealistic PBR + Baked 3-Bounce GI World + 4-Phase Elevated Horror Director & 3D Anomaly System
    this.textures = new TextureFactory();
    this.world = new MCPFreshWorld(this.mapData, this.textures);
    this.scene.add(this.world.root);

    // Convenient WebGL2 Polish: Apply Anisotropic Filtering (up to 8x) across all market textures for crisp corridors
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.world.root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mats = Array.isArray((obj as THREE.Mesh).material)
        ? ((obj as THREE.Mesh).material as THREE.Material[])
        : [(obj as THREE.Mesh).material as THREE.Material];
      for (const m of mats) {
        const sm = m as THREE.MeshStandardMaterial;
        if (sm.map) sm.map.anisotropy = maxAniso;
        if (sm.normalMap) sm.normalMap.anisotropy = maxAniso;
        if (sm.roughnessMap) sm.roughnessMap.anisotropy = maxAniso;
      }
    });

    this.director = new MarketDirector();
    this.anomalies = new MarketAnomalySystem(this.mapData, this.textures);
    this.scene.add(this.anomalies.root);

    // 4. pmndrs/postprocessing SINGLE merged EffectPass:
    //    Half-Res High-Threshold Selective Bloom -> AgX ToneMapping -> Merged HK Horror Grading (S-Curve + Vignette + Edge CA + Luma Film Grain)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    const bloom = new BloomEffect({
      mipmapBlur: true,
      resolutionScale: 0.5,
      luminanceThreshold: 0.88,
      intensity: 0.28,
      radius: 0.48,
    });
    const toneMapping = new ToneMappingEffect({
      mode: ToneMappingMode.AGX,
    });
    const horrorGrading = new HorrorGradingEffect();

    const mergedEffectPass = new EffectPass(
      this.camera,
      bloom,
      toneMapping,
      horrorGrading
    );
    this.composer.addPass(mergedEffectPass);

    // 5. Pure Web Audio HRTF Spatial Acoustics Engine + Real MP3 Foley + Procedural Storm Audio + Dual Controls
    this.audio = new MarketAudioEngine();
    this.procAudio = new ProceduralHorrorAudio();
    this.foleyAudio = new RealFoleyAudioEngine(this.camera);
    this.world.interactive.physics.setFoleyEngine(this.foleyAudio);

    this.player = new PlayerController(
      this.camera,
      this.scene,
      this.world.collider,
      this.mapData,
      canvas,
      {
        onInteract: () => this.handleInteract(),
        onToggleMap: () => this.toggleFloorplan(),
        onTogglePause: () => this.hud.togglePauseModal(),
        onToggleFlashlightChange: (on) => this.hud.syncFlashlightState(on),
        onZoomChange: (zooming) => this.hud.syncZoomState(zooming),
        onFootstep: () => {
          this.foleyAudio.playFootstep(true);
          this.director.onPlayerFootstep(this.clock.elapsedTime);
        },
      },
      this.textures.getFlashlightCookieTexture()
    );

    this.hud = new HUDManager(hudRoot, this.mapData, {
      onStartGame: () => {
        // Unlock mobile Web Audio Context synchronously on "開始遊戲" tap + preload all 13 MP3s
        this.audio.unlock();
        this.procAudio.unlock();
        this.foleyAudio.unlock();
        this.player.resetToSpawn();
        this.player.setSuspended(false);
        this.storyQuest.startedAtMs = Date.now();
        this.refreshStoryHud();
        this.hud.setSubtitle(this.storyQuest.getObjectiveTextZh());
        if (window.matchMedia('(pointer: fine)').matches) {
          this.player.requestPointerLock();
        }
      },
      onToggleQuality: () => this.toggleQualityMode(),
      onGetQuality: () => this.highQuality,
      onToggleMute: () => {
        const m = this.audio.toggleMute();
        this.procAudio.setMuted(m);
        this.foleyAudio.setMuted(m);
        return m;
      },
      onGetMuted: () => this.audio.isMuted(),
      onSetSensitivity: (val) => this.player.setLookSensitivity(val),
      onGetSensitivity: () => this.player.getLookSensitivity(),
      onToggleFlashlight: () => {
        this.audio.playClick();
        return this.player.toggleFlashlight();
      },
      onToggleZoom: () => {
        this.audio.playClick();
        return this.player.toggleTouchZoom();
      },
      onQuickTurn180: () => {
        this.audio.playClick();
        this.player.triggerQuickTurn180();
      },
      onOpenFloorplan: () => this.toggleFloorplan(),
      onInteractClick: () => this.handleInteract(),
      onJoystickMove: (x, y) => this.player.setJoystickVector(x, y),
      onModalStateChange: (open) => {
        const locked = open || this.storyQuest.isUiLocked();
        if (this.hud.isGameStarted()) {
          this.player.setSuspended(locked);
        }
        this.hud.resetJoystick();
        if (locked) this.player.exitPointerLock();
      },
      onKeypadSubmit: (code) => this.verifyExitKeypad(code),
    });

    // 6. Phase A + Phase B Survival-Horror Mystery & Immersion Plugin Layer
    this.storyQuest = new StoryQuestManager();
    this.storyProps = new StoryWorldProps(this.textures, this.world.interactive.physics);
    this.scene.add(this.storyProps.root);
    this.storyInspector = new ObjectInspector3D(this.storyQuest, hudRoot);
    this.noticeModal = new NoticeModal(this.storyQuest, hudRoot);
    this.fuseBoxModal = new FuseBoxModal(this.storyQuest, hudRoot);
    this.endingOverlay = new EndingOverlay(this.storyQuest, hudRoot, () => this.resetStoryRun());

    this.exitApparition = new ExitWallApparition();
    this.scene.add(this.exitApparition.mesh);
    this.corridorHaunting = new CorridorHauntingDirector();
    this.scene.add(this.corridorHaunting.mesh);
    this.ceilingSparks = new CeilingSparkSystem();
    this.scene.add(this.ceilingSparks.mesh);
    this.scareDirector = new HorrorScareDirector({
      quest: this.storyQuest,
      foley: this.foleyAudio,
      electrical: this.world.electricalDirector,
      physics: this.world.interactive.physics,
      storyProps: this.storyProps,
      hudRoot,
    });

    // Unlock audio on first pointer interaction anywhere for mobile Safari/Chrome compliance
    window.addEventListener('pointerdown', () => this.foleyAudio.unlock(), { once: true });

    // Strict UI_LOCK: freeze movement, camera look, physics, and reset touch pointers
    this.storyQuest.on('story:ui_lock_changed', (payload) => {
      const locked = Boolean(payload.locked) || this.hud.isOverlayOpen();
      if (this.hud.isGameStarted()) {
        this.player.setSuspended(locked);
      }
      this.hud.resetJoystick();
      if (locked) this.player.exitPointerLock();
    });

    const syncHud = () => this.refreshStoryHud();
    this.storyQuest.on('story:act_changed', syncHud);
    this.storyQuest.on('story:item_acquired', syncHud);
    this.storyQuest.on('story:notice_closed', syncHud);
    this.storyQuest.on('story:fuse_lever_pulled', syncHud);

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.addEventListener('resize', this.handleResize);

    this.exposeDebugHandle();
    this.animate();
  }

  private refreshStoryHud(): void {
    this.hud.updateStoryHud(this.storyQuest, (noticeId: NoticeId) => {
      if (!this.storyQuest.isUiLocked() && !this.hud.isOverlayOpen()) {
        this.noticeModal.open(noticeId);
      }
    });
  }

  private resetStoryRun(): void {
    this.storyQuest.reset();
    this.foleyAudio.reset();
    this.exitApparition.reset();
    this.corridorHaunting.reset();
    this.scareDirector.reset();
    this.player.resetToSpawn();
    this.player.setSuspended(false);
    this.hud.resetJoystick();
    this.world.setBreakerRestored(false);
    this.refreshStoryHud();
    this.hud.showToast('重新開始：《01:44 AM 尚鮮市場・鎖閘夜》');
  }

  public toggleQualityMode(): boolean {
    this.highQuality = !this.highQuality;
    const targetDpr = this.highQuality ? Math.min(window.devicePixelRatio || 1, 1.5) : 1.0;
    this.renderer.setPixelRatio(targetDpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.scene.environmentIntensity = this.highQuality ? 0.85 : 0.45;
    this.renderer.shadowMap.enabled = this.highQuality;
    this.renderer.shadowMap.needsUpdate = true;
    this.world.setHighQualityEffects(this.highQuality);
    this.player.setHighQualityEffects(this.highQuality);
    this.foleyAudio.setHighQuality(this.highQuality);
    this.ceilingSparks.enabled = this.highQuality;
    return this.highQuality;
  }

  private toggleFloorplan(): void {
    if (!this.hud.isGameStarted() || this.storyQuest.isUiLocked()) return;
    if (this.hud.isOverlayOpen()) {
      this.hud.closeModal();
      return;
    }
    this.director.onInspectFloorplan();
    this.audio.playClick();
    this.hud.showFloorplanModal(
      this.player.footPosition.x,
      this.player.footPosition.z,
      this.director.floorplanBetrayed,
      this.director.hasExitKeycard || this.storyQuest.mainLeverPulled,
      this.director.redEmergencyActive || this.storyQuest.mainLeverPulled,
      this.discoveredDigits,
      this.storyQuest.getTargetZoneHint(),
      this.player.yaw
    );
  }

  private handleInteract(): void {
    if (this.hud.isOverlayOpen() || this.storyQuest.isUiLocked()) return;

    // 1. Check Phase A Story Quest Props first (strictly skipping already completed props!)
    const storyProp = this.storyProps.findNearestProp(
      this.player.footPosition,
      this.storyQuest.completedInteractables
    );
    if (storyProp) {
      this.audio.playClick();
      switch (storyProp.id) {
        case 'story_notice_1':
          this.noticeModal.open('notice_1_emergency');
          return;
        case 'story_red_bucket':
          this.storyInspector.open({
            kind: 'red_bucket',
            onActionComplete: () => {
              if (this.storyQuest.acquireItem('office_key')) {
                this.hud.showToast('獲得【管理處後備銀匙】');
              }
            },
          });
          return;
        case 'story_office_box':
          if (!this.storyQuest.inventory.has('office_key')) {
            this.hud.showToast('鐵盒鎖住咗，需要管理處後備鎖匙。');
            return;
          }
          this.storyQuest.acquireItem('fuse_a');
          this.storyInspector.open({
            kind: 'fuse_a',
            onClose: () => {
              this.noticeModal.open('notice_2_ah_sze_note');
            },
          });
          return;
        case 'story_butcher_scale_tray':
          this.storyProps.triggerButcherScaleAnimation();
          this.storyQuest.revealScaleCode();
          this.refreshStoryHud();
          this.hud.showToast('電子磅紅字鎖死：1114');
          return;
        case 'story_foam_box':
          this.storyInspector.open({
            kind: 'foam_box',
            onActionComplete: () => {
              if (this.storyQuest.acquireItem('fuse_b')) {
                this.hud.showToast('獲得【Fuse B (60A)】');
              }
            },
            onClose: () => {
              if (this.storyQuest.inventory.has('fuse_b')) {
                this.noticeModal.open('notice_3_butcher_slip');
              }
            },
          });
          return;
        case 'story_electrician_box':
          this.storyInspector.open({
            kind: 'electrician_box',
            onActionComplete: () => {
              this.storyQuest.acquireItem('fuse_c');
              this.storyQuest.acquireItem('watch_0144');
              this.hud.showToast('獲得【Fuse C (60A)】與【01:44 停格手錶】');
            },
            onClose: () => {
              if (this.storyQuest.inventory.has('fuse_c')) {
                this.noticeModal.open('notice_4_truth_invoice');
              }
            },
          });
          return;
        case 'story_plant_fusebox':
          this.fuseBoxModal.open(() => {
            this.world.setBreakerRestored(true);
            this.procAudio.playBreakerSnap();
            this.hud.showToast('主閘已拉下！緊急出口解鎖！');
          });
          return;
        case 'story_exit_doors':
          if (this.storyQuest.mainLeverPulled) {
            this.storyQuest.triggerEscapeEnding();
            this.endingOverlay.open();
          } else {
            this.hud.showToast('防煙雙門已電子上鎖，需先去冷氣機房總電箱插齊 Fuse A/B/C 並拉下紅掣。');
          }
          return;
      }
    }

    const item = this.player.activeInteractable;
    if (!item) {
      this.camera.getWorldDirection(this.camForwardScratch);
      const envHit = this.world.interactive.tryInteract(
        this.player.footPosition,
        this.procAudio,
        this.camForwardScratch
      );
      if (envHit) {
        if (envHit.title) {
          this.hud.showNoteModal(envHit.title, envHit.message, this.discoveredDigits);
        } else {
          this.hud.showToast(envHit.message);
        }
      }
      return;
    }
    this.audio.playClick();

    if (item.type === 'inspect_map') {
      this.toggleFloorplan();
      return;
    }

    // Zone 4 友誠興 Chopping Block Inspection (Phase 2 trigger)
    if (item.id === 'int_butcher_scale') {
      this.director.onInspectButcherBlock();
      this.processDirectorEvents(this.director.drainEvents());
      if (item.clueDigitIndex !== undefined && item.clueDigitValue) {
        this.discoveredDigits[item.clueDigitIndex] = item.clueDigitValue;
      }
      this.hud.setSubtitle(this.director.getSubtitleZh());
      this.hud.showNoteModal(
        '友誠興鮮肉檔 — 異常乾淨嘅厚木砧板',
        '行近一睇，厚木砧板乾乾淨淨，一滴血漬都無，但頭先右耳明明聽到斬骨刀剁落木頭嘅回音。電子磅綠字跳出『0.007 kg』……轉身離去嗰刻，頭頂嘅光色似乎唔同咗。',
        this.discoveredDigits
      );
      return;
    }

    // Zone 6 管理處: Pick up Emergency Exit Keycard -> Phase 3 Red-Line Escape!
    if (item.id === 'int_management_window') {
      if (!this.director.hasExitKeycard) {
        this.director.onAcquireExitKeycard();
        this.world.setBreakerRestored(true);
        this.processDirectorEvents(this.director.drainEvents());
        this.hud.setSubtitle(this.director.getSubtitleZh());
        this.hud.showNoteModal(
          '管理處 — 已取得「緊急出口鑰匙卡」',
          '推開暗窗由值班檯拎起【緊急出口鑰匙卡】。幾乎同一秒，隔壁「冷氣機房」發出低沉轟鳴，全場亮起紅線緊急照明。跟實地面紅色箭咀直行去西南角「緊急出口」——千萬唔好回頭！',
          this.discoveredDigits
        );
      } else {
        this.hud.showNoteModal(item.titleZh, item.bodyZh, this.discoveredDigits);
      }
      return;
    }

    // Southwest Emergency Exit: Direct Dawn Escape with Keycard, or optional Keypad fallback
    if (item.type === 'exit_keypad') {
      if (this.director.hasExitKeycard) {
        const escaped = this.director.onTryEmergencyExit();
        if (escaped) {
          this.processDirectorEvents(this.director.drainEvents());
          this.hud.showEndingModal(this.director.lastLightExtinguished);
        }
        return;
      }
      this.hud.showToast('緊急出口已鎖上，需先穿過街市去西南角「管理處」取鎖匙卡。');
      return;
    }

    if (item.type === 'clue') {
      if (item.clueDigitIndex !== undefined && item.clueDigitValue) {
        this.discoveredDigits[item.clueDigitIndex] = item.clueDigitValue;
      }
      this.hud.showNoteModal(item.titleZh, item.bodyZh, this.discoveredDigits);
      return;
    }

    if (item.type === 'item') {
      if (item.itemId === 'ac_plant_key') {
        this.hasPlantKey = true;
      }
      this.hud.showNoteModal(item.titleZh, item.bodyZh, this.discoveredDigits);
      return;
    }

    if (item.type === 'breaker') {
      if (item.requiresItemId === 'ac_plant_key' && !this.hasPlantKey) {
        this.hud.showToast(item.lockedMessageZh ?? '門已上鎖。');
        return;
      }
      this.breakerOn = true;
      this.world.setBreakerRestored(true);
      this.hud.showNoteModal(item.titleZh, item.bodyZh, this.discoveredDigits);
    }
  }

  private verifyExitKeypad(code: string): { ok: boolean; message: string } {
    if (!this.breakerOn && !this.director.hasExitKeycard) {
      return { ok: false, message: '請先到西南角「管理處」取緊急出口鑰匙卡。' };
    }
    if (code === '1447') {
      this.director.onAcquireExitKeycard();
      this.director.onTryEmergencyExit();
      return { ok: true, message: '密碼正確！' };
    }
    return { ok: false, message: '密碼錯誤。' };
  }

  /**
   * Executes audiovisual responses to MarketDirector events (strictly zero jumpscares).
   */
  private processDirectorEvents(events: DirectorEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'corridor_lights_dim':
          this.world.setCorridorLightsDimmed(this.director.corridorLightsExtinguishedCount);
          this.audio.playClick(true);
          break;
        case 'floorplan_betrayed':
          this.hud.setSubtitle(this.director.getSubtitleZh());
          break;
        case 'm102_shutter_dropped':
          this.audio.playMetalShutterRumble(M102_POS.x, 1.8, M102_POS.z);
          this.hud.showToast('身後遠處傳嚟一陣低沉嘅鐵捲閘聲……');
          break;
        case 'cctv_activated':
          this.hud.setSubtitle(this.director.getSubtitleZh());
          break;
        case 'cleaver_chop_heard':
          this.world.triggerButcherCleaverAnomaly();
          this.audio.playCleaverOnWoodBlock(
            this.player.footPosition.x,
            this.player.footPosition.z,
            this.player.yaw
          );
          this.hud.setSubtitle(this.director.getSubtitleZh());
          break;
        case 'pork_lamps_turned_teal':
          this.world.setPorkLampsTeal(true);
          this.audio.playClick(true);
          this.hud.setSubtitle(this.director.getSubtitleZh());
          break;
        case 'red_emergency_activated':
          this.world.setRedEmergencyMode(true, false);
          if (this.scene.fog instanceof THREE.FogExp2) {
            this.scene.fog.color.set('#140507');
            this.scene.fog.density = 0.068;
          }
          this.audio.playClick(true);
          this.hud.setSubtitle(this.director.getSubtitleZh());
          break;
        case 'delayed_boot_step':
          this.audio.playDelayedWetBootStep(
            this.player.footPosition.x,
            this.player.footPosition.z,
            this.player.yaw
          );
          break;
        case 'last_light_extinguished':
          this.world.setRedEmergencyMode(true, true);
          this.audio.playClick(true);
          this.hud.setSubtitle(this.director.getSubtitleZh());
          this.hud.showToast('身後空無一物，但最後一盞燈熄咗……');
          break;
        case 'dawn_escaped':
          this.scene.background = new THREE.Color('#BBD6F0');
          if (this.scene.fog instanceof THREE.FogExp2) {
            this.scene.fog.color.set('#BBD6F0');
            this.scene.fog.density = 0.025;
          }
          this.hud.setSubtitle(this.director.getSubtitleZh());
          break;
      }
    }
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / Math.max(h, 1);
    this.player.updateViewportFov(w, h);
    if (!this.hud.isGameStarted()) {
      this.camera.fov = this.player.getBaseFov();
    }
    this.camera.updateProjectionMatrix();
    const dpr = this.highQuality ? Math.min(window.devicePixelRatio || 1, 1.5) : 1.0;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  };

  private handleOrientationChange = (): void => {
    this.handleResize();
    window.setTimeout(this.handleResize, 120);
  };

  private updateTitleShowcaseCamera(elapsed: number): void {
    const loopT = (elapsed * 0.032) % 1;
    const smoothT = 0.5 - 0.5 * Math.cos(loopT * Math.PI * 2);
    const camX = THREE.MathUtils.lerp(24.2, 18.6, smoothT);
    const camZ = 9.45 + Math.sin(elapsed * 0.25) * 0.35;
    const camY = 1.62 + Math.sin(elapsed * 0.55) * 0.04;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(14.5, 1.72, 9.8 + Math.sin(elapsed * 0.18) * 0.8);
    this.player.flashlight.visible = false;
    this.player.flashlightBeamMesh.visible = false;
    this.player.flashlightBounceLight.intensity = 0;
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = this.clock.getDelta();
    const elapsed = this.clock.elapsedTime;
    const cluesFound = this.discoveredDigits.filter((d) => d !== null).length;

    this.storyProps.update(dt);
    this.storyInspector.update(dt, window.innerWidth, window.innerHeight);

    if (!this.hud.isGameStarted()) {
      this.updateTitleShowcaseCamera(elapsed);
      this.world.update(elapsed, this.camera.position, 0);
      this.anomalies.update(dt, elapsed, this.director, 24.0, 9.5);
    } else {
      const uiLocked = this.storyQuest.isUiLocked() || this.hud.isOverlayOpen();
      this.player.flashlight.visible = this.player.flashlightOn;
      if (!uiLocked) {
        this.player.update(dt, elapsed);
      }

      const zone = this.world.getZoneAt(this.player.footPosition.x, this.player.footPosition.z);
      if (zone.id !== this.currentZoneId) {
        this.currentZoneId = zone.id;
        this.hud.updateZoneDisplay(zone);
      }

      // Update 4-phase Director + BVH line-of-sight check for Raincoat shadow
      const lookingAtRaincoat = this.anomalies.checkPlayerLookingAtRaincoat(
        this.camera,
        this.world.collider,
        this.director
      );
      const events = this.director.update({
        dt,
        elapsedSec: elapsed,
        playerX: this.player.footPosition.x,
        playerZ: this.player.footPosition.z,
        playerYaw: this.player.yaw,
        zoneId: zone.id,
        isMoving: !uiLocked && this.player.isMoving,
        isLookingAtRaincoat: lookingAtRaincoat,
      });
      if (events.length > 0) {
        this.processDirectorEvents(events);
      }

      this.world.update(elapsed, this.player.footPosition, cluesFound);
      if (!uiLocked) {
        this.world.interactive.update(dt, elapsed, this.player.footPosition, this.procAudio);
      }
      this.procAudio.updateStormAmbience(this.world.stormSystem.currentWindStrength, elapsed);
      this.anomalies.update(
        dt,
        elapsed,
        this.director,
        this.player.footPosition.x,
        this.player.footPosition.z
      );

      // Sync Web Audio HRTF 3D Listener to Three.js camera
      this.camera.getWorldDirection(this.camForwardScratch);
      this.world.atmosphere.update(
        dt,
        elapsed,
        this.camera.position,
        this.camForwardScratch,
        this.player.flashlightOn,
        (dripPos) => this.procAudio.playWaterDrip(dripPos, this.camera.position)
      );
      this.audio.updateListener(
        this.camera.position,
        this.camForwardScratch,
        this.camUpScratch,
        this.director.phase,
        elapsed
      );

      // Phase B: Update EXIT left-wall 2D female ghost apparition & 5-Act HorrorScareDirector
      const appOut = this.exitApparition.update({
        dt,
        elapsedSec: elapsed,
        unlockedAct5: this.storyQuest.mainLeverPulled,
        playerPos: this.player.footPosition,
        cameraForward: this.camForwardScratch,
        flashlightOn: this.player.flashlightOn,
        corridorFlickering: this.world.electricalDirector.isCorridorFlickering('zone6_utility_forbidden'),
      });
      if (appOut.justSurged || appOut.shouldTwitchFlashlight) {
        this.scareDirector.triggerFlashlightTwitch(0.12);
      }
      const scareOut = this.scareDirector.update({
        dt,
        elapsedSec: elapsed,
        playerPos: this.player.footPosition,
        cameraForward: this.camForwardScratch,
        flashlightOn: this.player.flashlightOn,
        lookingAtExitApparition: this.exitApparition.isLookingAtApparition,
        highQuality: this.highQuality,
      });
      this.foleyAudio.update(dt, scareOut.heartbeatIntensity);

      const hauntOut = this.corridorHaunting.update({
        dt,
        elapsedSec: elapsed,
        quest: this.storyQuest,
        playerPos: this.player.footPosition,
        cameraForward: this.camForwardScratch,
        electrical: this.world.electricalDirector,
        foley: this.foleyAudio,
      });
      this.ceilingSparks.update(dt, (sparkPos) => {
        this.foleyAudio.playOneShot('lock_open', {
          gain: 0.35,
          worldPos: sparkPos,
          playerPos: this.player.footPosition,
        });
      });
      this.hud.updateLiveFloorplan(
        this.player.footPosition.x,
        this.player.footPosition.z,
        this.player.yaw,
        elapsed
      );

      // Keep player flashlight strong & clear (never extinguished during blackout; subtle twitch only)
      if (this.player.flashlightOn) {
        this.player.flashlight.intensity = 24.0 * Math.max(0.75, scareOut.flashlightTwitchMult);
      }
      const baseEnv = this.highQuality ? 0.85 : 0.45;
      this.scene.environmentIntensity = baseEnv + scareOut.lightningFlash * 1.15;
      if (scareOut.lightningFlash > 0.05) {
        (this.scene.background as THREE.Color).setRGB(
          0.025 + scareOut.lightningFlash * 0.45,
          0.04 + scareOut.lightningFlash * 0.52,
          0.065 + scareOut.lightningFlash * 0.65
        );
      } else if (this.storyQuest.act !== 'ENDING') {
        (this.scene.background as THREE.Color).set('#060B12');
      }
      if (hauntOut.vacuumAmbienceMult < 1.0) {
        this.procAudio.updateStormAmbience(
          this.world.stormSystem.currentWindStrength * hauntOut.vacuumAmbienceMult,
          elapsed
        );
      }

      if (uiLocked) {
        this.hud.updateInteractPrompt(null, null);
      } else {
        const nearestStory = this.storyProps.findNearestProp(
          this.player.footPosition,
          this.storyQuest.completedInteractables
        );
        this.hud.updateInteractPrompt(
          this.player.activeInteractable,
          nearestStory ? nearestStory.labelZh : null
        );
      }
    }

    if (this.highQuality) {
      this.composer.render(dt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.storyInspector.renderOverlay(this.renderer);
  };

  private exposeDebugHandle(): void {
    const getSnapshot = (): MCPDebugSnapshot => {
      let calls = this.renderer.info.render.calls;
      let triangles = this.renderer.info.render.triangles;
      if (calls <= 2) {
        this.renderer.render(this.scene, this.camera);
        calls = this.renderer.info.render.calls;
        triangles = this.renderer.info.render.triangles;
      }
      return {
        drawCalls: calls,
        triangles,
        activePointLights:
          this.world.dynamicLights.length + (this.player.flashlightBounceLight.intensity > 0.01 ? 1 : 0),
        highQuality: this.highQuality,
        dpr: this.renderer.getPixelRatio(),
        fov: Number(this.camera.fov.toFixed(1)),
        aspect: Number(this.camera.aspect.toFixed(3)),
        phase: this.director.phase,
        zoneId: this.currentZoneId || 'zone1_entrance',
        playerPos: {
          x: Number(this.player.footPosition.x.toFixed(2)),
          y: Number(this.camera.position.y.toFixed(2)),
          z: Number(this.player.footPosition.z.toFixed(2)),
        },
      };
    };
    (window as unknown as { __DEBUG_CAMERA_SHOTS: DebugCameraShot[] }).__DEBUG_CAMERA_SHOTS =
      TEN_TARGET_CAMERA_SHOTS;
    (window as unknown as { __MCP_DEBUG__: unknown }).__MCP_DEBUG__ = {
      getSnapshot,
      cameraShots: TEN_TARGET_CAMERA_SHOTS,
      teleport: (x: number, z: number, yaw = 0, pitch = 0) => {
        this.player.footPosition.set(x, 0, z);
        this.player.yaw = yaw;
        this.player.pitch = pitch;
      },
      toggleQuality: () => this.toggleQualityMode(),
      openInspector: (kind: 'red_bucket' | 'foam_box' | 'electrician_box' | 'fuse_a' = 'red_bucket') => {
        this.storyInspector.open({ kind });
      },
      openNotice: (id: NoticeId = 'notice_2_ah_sze_note') => {
        this.noticeModal.open(id);
      },
      openFloorplan: () => {
        this.toggleFloorplan();
      },
      openFuseBox: () => {
        this.storyQuest.acquireItem('fuse_a');
        this.storyQuest.acquireItem('fuse_b');
        this.storyQuest.acquireItem('fuse_c');
        this.storyQuest.submitFuseBoxCode('1114');
        this.fuseBoxModal.open();
      },
      unlockAct5Ghost: () => {
        this.storyInspector.close();
        this.noticeModal.close();
        this.fuseBoxModal.close();
        this.storyQuest.acquireItem('fuse_a');
        this.storyQuest.acquireItem('fuse_b');
        this.storyQuest.acquireItem('fuse_c');
        this.storyQuest.submitFuseBoxCode('1114');
        this.storyQuest.installFuse('fuse_a');
        this.storyQuest.installFuse('fuse_b');
        this.storyQuest.installFuse('fuse_c');
        this.storyQuest.pullMainLever();
        this.player.footPosition.set(3.2, 0, 22.3);
        this.player.yaw = Math.PI / 2;
        this.player.pitch = 0.02;
      },
      closeAllModals: () => {
        this.storyInspector.close();
        this.noticeModal.close();
        this.fuseBoxModal.close();
        this.endingOverlay.close();
        this.hud.closeModal();
      },
    };
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    this.audio.dispose();
    this.textures.dispose();
    this.envTexture.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
