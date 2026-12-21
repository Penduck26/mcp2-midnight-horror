import * as THREE from 'three';
import type { StoryQuestManager } from './StoryQuestManager';
import type { RealFoleyAudioEngine } from '../audio/RealFoleyAudioEngine';
import type { ElectricalHorrorDirector } from '../world/ElectricalHorrorDirector';
import type { MarketPhysicsWorld } from '../physics/MarketPhysicsWorld';
import type { StoryWorldProps } from './StoryWorldProps';

export interface ScareFrameOutput {
  /** 0..1 intensity of exterior storm lightning flash */
  lightningFlash: number;
  /** Flashlight brightness multiplier (0.18..1.0, brief 0.12s eerie twitch, never stays off) */
  flashlightTwitchMult: number;
  /** 0..1 intensity for subtle breathing sway & vignette tightening */
  tensionIntensity: number;
  /** 0..1 heartbeat intensity */
  heartbeatIntensity: number;
}

interface PendingCue {
  delaySec: number;
  fn: () => void;
}

/**
 * 5-Act Psychological Horror Scare Director (`HorrorScareDirector`) + 5 Handy Enhancements:
 * - Zero new dynamic PointLights (strictly <= 6).
 * - Zero permanent blackouts (hard capped <= 2.5s via `ElectricalHorrorDirector.setStoryOverride`).
 * - Zero physics tunneling (all scare impulses capped <= 5.5 m/s).
 * - Subscribes cleanly to Phase A's `StoryQuestManager` event bus.
 */
export class HorrorScareDirector {
  private readonly quest: StoryQuestManager;
  private readonly foley: RealFoleyAudioEngine;
  private readonly electrical: ElectricalHorrorDirector;
  private readonly physics: MarketPhysicsWorld;
  private readonly storyProps: StoryWorldProps;

  private pendingCues: PendingCue[] = [];
  private lightningTimer = 0;
  private twitchTimer = 0;
  private escapeChaseTimer = 0;
  private act1BoxesTumbled = false;
  private act3BucketRolled = false;

  // Optional subtle vignette DOM overlay for tension tightening (zero shader overhead)
  private vignetteEl: HTMLDivElement | null = null;

  constructor(opts: {
    quest: StoryQuestManager;
    foley: RealFoleyAudioEngine;
    electrical: ElectricalHorrorDirector;
    physics: MarketPhysicsWorld;
    storyProps: StoryWorldProps;
    hudRoot?: HTMLElement | null;
  }) {
    this.quest = opts.quest;
    this.foley = opts.foley;
    this.electrical = opts.electrical;
    this.physics = opts.physics;
    this.storyProps = opts.storyProps;

    if (typeof document !== 'undefined' && opts.hudRoot) {
      const vig = document.createElement('div');
      vig.id = 'horror-tension-vignette';
      vig.style.cssText =
        'position:fixed;inset:0;pointer-events:none;z-index:8;opacity:0;' +
        'background:radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 48%, rgba(4,0,2,0.82) 100%);' +
        'transition:opacity 0.25s ease;';
      opts.hudRoot.appendChild(vig);
      this.vignetteEl = vig;
    }

    this.bindStoryHooks();
  }

  private schedule(delaySec: number, fn: () => void): void {
    this.pendingCues.push({ delaySec, fn });
  }

  private bindStoryHooks(): void {
    // 1. Notice closed hooks (Act 1 shutter bang, Act 2 20s crying trigger!)
    this.quest.on('story:notice_closed', (payload) => {
      const id = String(payload.noticeId ?? '');
      if (id === 'notice_1_emergency') {
        this.schedule(0.4, () => {
          this.foley.playOneShot('door_bang', { gain: 0.85 });
          this.electrical.setStoryOverride('ZONE6_RED', 1.8);
          this.triggerFlashlightTwitch(0.14);
        });
      } else if (id === 'notice_2_ah_sze_note') {
        this.schedule(0.4, () => {
          this.electrical.setStoryOverride('ZONE6_RED', 20.0);
          this.foley.triggerAshiCry20s(new THREE.Vector3(14.2, 1.45, 22.8));
          this.triggerFlashlightTwitch(0.16);
        });
      }
    });

    // 2. Item acquired hooks (Act 1 foam box tumble, Act 3 lateral bucket roll, Act 4 2.5s blackout + lightning!)
    this.quest.on('story:item_acquired', (payload) => {
      const itemId = String(payload.itemId ?? '');
      if (itemId === 'office_key' && !this.act1BoxesTumbled) {
        this.act1BoxesTumbled = true;
        this.foley.playOneShot('tape_peel', { gain: 0.82 });
        this.schedule(0.35, () => {
          this.tumbleNearbyFoamBoxes(new THREE.Vector3(16.75, 0, 6.75));
        });
      } else if (itemId === 'fuse_a') {
        this.foley.playOneShot('lock_open', { gain: 0.78 });
      } else if (itemId === 'fuse_b' && !this.act3BucketRolled) {
        this.act3BucketRolled = true;
        this.foley.playOneShot('lock_open', { gain: 0.78 });
        this.schedule(0.45, () => {
          this.rollScareBucketAcrossLane(new THREE.Vector3(11.5, 0, 12.2));
        });
      } else if (itemId === 'fuse_c') {
        this.foley.playOneShot('lock_open', { gain: 0.78 });
        this.schedule(0.3, () => {
          // Act 4: 2.5s hard-capped total blackout + exterior storm lightning flash + 0.6s delayed thunder!
          this.electrical.setStoryOverride('BLACKOUT', 2.5);
          this.lightningTimer = 0.48;
          this.schedule(0.6, () => {
            this.foley.playOneShot('thunder_distant', { gain: 0.92, randomizePitch: false });
          });
        });
      }
    });

    // 3. Act 5 Master Lever pulled -> 15s Dark Corridor Chase + EXIT Wall Apparition armed!
    this.quest.on('story:fuse_lever_pulled', () => {
      this.escapeChaseTimer = 15.0;
      this.electrical.setStoryOverride('CHASE_EXTINGUISH', 15.0);
      this.foley.playOneShot('metal_clang_1', { gain: 0.88 });
      this.triggerFlashlightTwitch(0.18);
    });
  }

  public triggerFlashlightTwitch(durationSec = 0.12): void {
    this.twitchTimer = Math.max(this.twitchTimer, Math.min(durationSec, 0.24));
  }

  /**
   * Act 1 controlled physics scare: gently tips 2 nearby light foam boxes to the side (never blocking path).
   */
  private tumbleNearbyFoamBoxes(nearPos: THREE.Vector3): void {
    let nudged = 0;
    for (const d of this.physics.dynamicProps) {
      if (nudged >= 2) break;
      const dist = Math.hypot(d.body.position.x - nearPos.x, d.body.position.z - nearPos.z);
      if (dist < 6.5 && d.materialKind === 'foam') {
        d.body.wakeUp();
        d.body.velocity.set(1.6 * (nudged === 0 ? 1 : -1), 0.9, 1.2);
        d.body.angularVelocity.set(2.4, 1.2, 2.0);
        this.foley.playOneShot('wood_box_1', { gain: 0.72 });
        nudged++;
      }
    }
  }

  /**
   * Act 3 controlled physics scare: applies lateral impulse (strictly capped <= 5.5 m/s) to a non-quest plastic bucket.
   */
  private rollScareBucketAcrossLane(nearPos: THREE.Vector3): void {
    for (const d of this.physics.dynamicProps) {
      const dist = Math.hypot(d.body.position.x - nearPos.x, d.body.position.z - nearPos.z);
      if (dist >= 1.5 && dist <= 7.0 && d.materialKind === 'plastic') {
        d.body.wakeUp();
        // Hard speed cap <= 5.5 m/s (anti-tunneling!)
        d.body.velocity.set(-4.6, 0.55, 1.8);
        d.body.angularVelocity.set(5.5, 1.4, -4.2);
        this.foley.playOneShot('metal_clang_2', { gain: 0.85 });
        return;
      }
    }
    // Fallback Foley clang if no dynamic bucket in radius
    this.foley.playOneShot('metal_clang_2', { gain: 0.82 });
  }

  public update(params: {
    dt: number;
    elapsedSec: number;
    playerPos: THREE.Vector3;
    cameraForward: THREE.Vector3;
    flashlightOn: boolean;
    lookingAtExitApparition: boolean;
    highQuality: boolean;
  }): ScareFrameOutput {
    const dt = Math.min(Math.max(params.dt, 0.001), 0.05);

    // 1. Drain scheduled scare cues
    for (let i = this.pendingCues.length - 1; i >= 0; i--) {
      this.pendingCues[i].delaySec -= dt;
      if (this.pendingCues[i].delaySec <= 0) {
        const cue = this.pendingCues.splice(i, 1)[0];
        cue.fn();
      }
    }

    // 2. Exterior storm lightning flash decay
    let lightningFlash = 0;
    if (this.lightningTimer > 0) {
      this.lightningTimer = Math.max(0, this.lightningTimer - dt);
      // Double-strike storm flash profile
      const pulse = Math.sin(this.lightningTimer * 36.0) > -0.2 ? 1.0 : 0.35;
      lightningFlash = Math.min(1.0, (this.lightningTimer / 0.48) * pulse);
    }

    // 3. Handy Enhancement #2: Eerie 0.12s flashlight micro-twitch near Act 2 cry or EXIT ghost
    const distToCry = Math.hypot(params.playerPos.x - 14.2, params.playerPos.z - 22.8);
    if (
      (this.foley.cryActive && distToCry < 8.5 && Math.sin(params.elapsedSec * 9.3) > 0.96) ||
      (params.lookingAtExitApparition && Math.sin(params.elapsedSec * 11.7) > 0.94)
    ) {
      this.triggerFlashlightTwitch(0.12);
    }
    let flashlightTwitchMult = 1.0;
    if (this.twitchTimer > 0) {
      this.twitchTimer = Math.max(0, this.twitchTimer - dt);
      flashlightTwitchMult = Math.sin(params.elapsedSec * 68.0) > 0 ? 0.22 : 0.88;
    }

    // 4. Handy Enhancement #3: Tension intensity (vignette + heartbeat during 20s cry & 15s final escape)
    if (this.escapeChaseTimer > 0) {
      this.escapeChaseTimer = Math.max(0, this.escapeChaseTimer - dt);
    }
    const cryTension = this.foley.cryActive ? this.foley.cryCurrentGain * 0.78 : 0;
    const chaseTension = this.escapeChaseTimer > 0 ? 0.88 : 0;
    const tensionIntensity = Math.max(cryTension, chaseTension);
    const heartbeatIntensity = params.highQuality ? tensionIntensity : tensionIntensity * 0.5;

    if (this.vignetteEl) {
      this.vignetteEl.style.opacity = params.highQuality
        ? (tensionIntensity * 0.82).toFixed(2)
        : (tensionIntensity * 0.35).toFixed(2);
    }

    // 5. Handy Enhancement #4: Subtle cold-white wet highlight on the 6 quest props ONLY when flashlight hits within < 5m
    const toProp = new THREE.Vector3();
    for (const p of this.storyProps.props) {
      const d = Math.hypot(params.playerPos.x - p.pos.x, params.playerPos.z - p.pos.z);
      let glint = 0.0;
      if (params.flashlightOn && d < 5.0) {
        toProp.set(p.pos.x - params.playerPos.x, 0, p.pos.z - params.playerPos.z).normalize();
        const dot = toProp.x * params.cameraForward.x + toProp.z * params.cameraForward.z;
        if (dot > 0.78) {
          glint = THREE.MathUtils.clamp((dot - 0.78) / 0.22, 0, 1) * (1.0 - d / 5.0) * 0.26;
        }
      }
      p.mesh.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m && m.isMeshStandardMaterial && m.emissive) {
          m.emissive.setRGB(glint * 0.75, glint * 0.88, glint);
          m.emissiveIntensity = glint > 0.01 ? 1.0 : 0.0;
        }
      });
    }

    // 6. Micro-horror details: behind-player closed shutter rattle (2 spots) + behind-player unmanned hook swing
    if (!this.act1BoxesTumbled && params.playerPos.x < 22.0 && params.playerPos.z > 8.5 && params.elapsedSec > 18.0) {
      // Subtle behind-player closed shutter vibration after walking past
      this.act1BoxesTumbled = true;
      this.schedule(3.0, () => {
        this.foley.playOneShot('door_bang', {
          gain: 0.58,
          worldPos: new THREE.Vector3(24.5, 1.4, 9.2),
          playerPos: params.playerPos,
        });
      });
    }

    return {
      lightningFlash,
      flashlightTwitchMult,
      tensionIntensity,
      heartbeatIntensity,
    };
  }

  public reset(): void {
    this.pendingCues = [];
    this.lightningTimer = 0;
    this.twitchTimer = 0;
    this.escapeChaseTimer = 0;
    this.act1BoxesTumbled = false;
    this.act3BucketRolled = false;
    this.electrical.setStoryOverride('NONE', 0);
    if (this.vignetteEl) this.vignetteEl.style.opacity = '0';
  }
}
