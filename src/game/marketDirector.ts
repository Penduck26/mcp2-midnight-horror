import type { ZoneId } from '../types/map';

export type HorrorPhase = 0 | 1 | 2 | 3 | 4; // 4 = Escaped (Dawn Ending)

export interface DirectorEvent {
  type:
    | 'phase_changed'
    | 'corridor_lights_dim'
    | 'floorplan_betrayed'
    | 'm102_shutter_dropped'
    | 'cctv_activated'
    | 'cleaver_chop_heard'
    | 'pork_lamps_turned_teal'
    | 'raincoat_spawned'
    | 'raincoat_advanced'
    | 'keycard_acquired'
    | 'red_emergency_activated'
    | 'delayed_boot_step'
    | 'last_light_extinguished'
    | 'dawn_escaped';
  detail?: string;
  pillarIndex?: number;
}

export interface DirectorFrameInput {
  dt: number;
  elapsedSec: number;
  playerX: number;
  playerZ: number;
  playerYaw: number; // Camera forward = (-sin(yaw), -cos(yaw))
  zoneId: ZoneId;
  isMoving: boolean;
  /** True when the BVH line-of-sight + frustum check confirms player is looking at the raincoat figure */
  isLookingAtRaincoat: boolean;
}

export interface RaincoatWaypoint {
  x: number;
  z: number;
  pillarLabel: string;
}

/**
 * Raincoat shadow waypoints stepping down the 日豐豆品 / Zone 5 narrow alley.
 * Stops safely 2+ meters clear of any lunge/jumpscare: strictly Elevated Horror.
 */
export const RAINCOAT_WAYPOINTS: ReadonlyArray<RaincoatWaypoint> = [
  { x: 7.9, z: 2.8, pillarLabel: '龍興巷尾柱' },
  { x: 7.9, z: 4.9, pillarLabel: '日豐豆品中柱' },
  { x: 7.9, z: 7.2, pillarLabel: '誠信鮮菓轉角柱' },
];

export const M102_POS = { x: 32.0, z: 13.5 };
export const BUTCHER_POS = { x: 11.6, z: 12.8 };
export const ESCAPE_EXIT_POS = { x: 1.2, z: 21.8 };

/**
 * Computes normalized 2D dot product between player's camera forward vector
 * and direction toward a world (tx, tz) point.
 */
export function facingDot2D(
  px: number,
  pz: number,
  yaw: number,
  tx: number,
  tz: number
): number {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const dx = tx - px;
  const dz = tz - pz;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return 1;
  return (fx * dx + fz * dz) / len;
}

/**
 * Pure deterministic 4-Phase Elevated Horror Director for 《尚鮮市場 01:44 AM》.
 * Strictly zero cheap jumpscares; fully unit-testable in Node without WebGL.
 */
export class MarketDirector {
  public phase: HorrorPhase = 0;

  // Phase 0 -> 1 flags
  public floorplanInspected = false;
  public floorplanBetrayed = false;
  public corridorLightsExtinguishedCount = 0;

  // Phase 1 M102 silent shutter drop (>2s facing away)
  public m102ShutterDropped = false;
  private m102LookAwayTimer = 0;

  // Phase 2 TCL CCTV + Butcher cleaver + Pork-lamp teal shift + Raincoat shadow
  public cctvActive = false;
  public cleaverHeard = false;
  public choppingBlockInspected = false;
  public porkLampsTeal = false;
  private butcherTurnAwayTimer = 0;

  public raincoatVisible = false;
  public raincoatPillarIndex = 0;
  private raincoatWasStaredAt = false;
  private raincoatLookAwayTimer = 0;

  // Phase 3 Red-Line Escape + 0.35s delayed wet boot steps + >2s look-back last light out
  public hasExitKeycard = false;
  public redEmergencyActive = false;
  public lastLightExtinguished = false;
  private lookBackTimer = 0;
  private delayedStepQueue: number[] = [];

  // Trailing CCTV red dot position (slowly follows player's recent trail)
  public readonly cctvRedDot = { x: 29.8, z: 5.0 };

  private phase1LightTimer = 0;
  private pendingEvents: DirectorEvent[] = [];

  public drainEvents(): DirectorEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const copy = this.pendingEvents;
    this.pendingEvents = [];
    return copy;
  }

  private emit(ev: DirectorEvent): void {
    this.pendingEvents.push(ev);
  }

  /**
   * Called when player views the entrance Floorplan Lightbox or presses M.
   */
  public onInspectFloorplan(): void {
    this.floorplanInspected = true;
  }

  /**
   * Called when player inspects 友誠興 chopping block in Zone 4.
   */
  public onInspectButcherBlock(): void {
    if (this.phase < 2) {
      this.enterPhase2();
    }
    if (!this.cleaverHeard) {
      this.cleaverHeard = true;
      this.emit({ type: 'cleaver_chop_heard' });
    }
    this.choppingBlockInspected = true;
  }

  /**
   * Called when player reaches 管理處 and picks up the Emergency Exit Keycard.
   */
  public onAcquireExitKeycard(): void {
    if (this.hasExitKeycard) return;
    this.hasExitKeycard = true;
    this.emit({ type: 'keycard_acquired' });
    this.enterPhase3();
  }

  /**
   * Called when player activates Southwest Emergency Exit.
   * Returns true if escaped into Po Lam dawn light.
   */
  public onTryEmergencyExit(): boolean {
    if (!this.hasExitKeycard) return false;
    if (this.phase !== 4) {
      this.phase = 4;
      this.emit({ type: 'phase_changed', detail: '4' });
      this.emit({ type: 'dawn_escaped' });
    }
    return true;
  }

  /**
   * Called whenever the player takes a footstep; in Phase 3 schedules a
   * heavier wet rubber-boot footstep 0.35s behind the player.
   */
  public onPlayerFootstep(elapsedSec: number): void {
    if (this.phase === 3 && this.redEmergencyActive) {
      this.delayedStepQueue.push(elapsedSec + 0.35);
    }
  }

  /**
   * Main per-frame update. Handles all 4 phase progressions and environmental dread triggers.
   */
  public update(input: DirectorFrameInput): DirectorEvent[] {
    const dt = Math.min(Math.max(input.dt, 0), 0.1);

    // Smoothly trail the CCTV red dot behind the player (never catches up / never jumpscares)
    const trailDx = input.playerX - this.cctvRedDot.x;
    const trailDz = input.playerZ - this.cctvRedDot.z;
    const trailDist = Math.hypot(trailDx, trailDz);
    if (trailDist > 3.6) {
      const followSpeed = this.phase >= 2 ? 1.15 : 0.65;
      const step = Math.min(trailDist - 3.6, followSpeed * dt);
      this.cctvRedDot.x += (trailDx / trailDist) * step;
      this.cctvRedDot.z += (trailDz / trailDist) * step;
    }

    // === PHASE 0 -> PHASE 1: Enter Central Tri-Screen TCL Hub (Zone 2) ===
    if (this.phase === 0 && input.zoneId === 'zone2_central_tcl') {
      this.enterPhase1();
    }

    // === PHASE 1: Sequential corridor lights out + Floorplan betrayal + M102 silent shutter ===
    if (this.phase === 1) {
      this.phase1LightTimer += dt;
      if (this.corridorLightsExtinguishedCount < 5 && this.phase1LightTimer >= 1.6) {
        this.phase1LightTimer = 0;
        this.corridorLightsExtinguishedCount++;
        this.emit({
          type: 'corridor_lights_dim',
          detail: `${this.corridorLightsExtinguishedCount}/5`,
        });
      }

      // M102 silent shutter drops when player faces away from M102 for > 2.0s
      if (!this.m102ShutterDropped) {
        const dotToM102 = facingDot2D(
          input.playerX,
          input.playerZ,
          input.playerYaw,
          M102_POS.x,
          M102_POS.z
        );
        if (dotToM102 < 0.15) {
          this.m102LookAwayTimer += dt;
          if (this.m102LookAwayTimer >= 2.0) {
            this.m102ShutterDropped = true;
            this.emit({ type: 'm102_shutter_dropped' });
            this.enterPhase2();
          }
        } else {
          this.m102LookAwayTimer = Math.max(0, this.m102LookAwayTimer - dt * 0.5);
        }
      }

      // Also seamlessly escalate to Phase 2 if player heads straight into Zone 4 Butcher
      if (input.zoneId === 'zone4_butcher_pink') {
        this.enterPhase2();
      }
    }

    // === PHASE 2: TCL B&W CCTV + Butcher Cleaver + Pork-Lamp Teal Shift + Raincoat BVH Sight ===
    if (this.phase === 2) {
      // Trigger realistic right-ear cleaver chop when entering 友誠興 (Zone 4)
      if (!this.cleaverHeard && input.zoneId === 'zone4_butcher_pink') {
        this.cleaverHeard = true;
        this.emit({ type: 'cleaver_chop_heard' });
      }

      // When near/after inspecting chopping block and turning away -> pink pork lamps silently turn dead teal-green!
      if (!this.porkLampsTeal && this.cleaverHeard) {
        const distButcher = Math.hypot(
          input.playerX - BUTCHER_POS.x,
          input.playerZ - BUTCHER_POS.z
        );
        const dotButcher = facingDot2D(
          input.playerX,
          input.playerZ,
          input.playerYaw,
          BUTCHER_POS.x,
          BUTCHER_POS.z
        );
        if (this.choppingBlockInspected || distButcher < 4.2) {
          if (dotButcher < -0.15) {
            this.butcherTurnAwayTimer += dt;
            if (this.butcherTurnAwayTimer >= 0.45) {
              this.porkLampsTeal = true;
              this.raincoatVisible = true;
              this.raincoatPillarIndex = 0;
              this.emit({ type: 'pork_lamps_turned_teal' });
              this.emit({ type: 'raincoat_spawned', pillarIndex: 0 });
            }
          }
        }
      }

      // Raincoat shadow BVH line-of-sight mechanic:
      // - While player stares at it -> stays 100% motionless.
      // - Once stared at, looking away for > 0.65s advances it closer by 1 pillar (never lunges into face).
      if (this.raincoatVisible) {
        if (input.isLookingAtRaincoat) {
          this.raincoatWasStaredAt = true;
          this.raincoatLookAwayTimer = 0;
        } else if (this.raincoatWasStaredAt) {
          this.raincoatLookAwayTimer += dt;
          if (this.raincoatLookAwayTimer >= 0.65) {
            this.raincoatWasStaredAt = false;
            this.raincoatLookAwayTimer = 0;
            if (this.raincoatPillarIndex < RAINCOAT_WAYPOINTS.length - 1) {
              this.raincoatPillarIndex++;
              this.emit({
                type: 'raincoat_advanced',
                pillarIndex: this.raincoatPillarIndex,
              });
            } else {
              // After the final pillar, vanishes cleanly into the dark alley (zero jumpscare!)
              this.raincoatVisible = false;
              this.emit({ type: 'raincoat_advanced', pillarIndex: -1 });
            }
          }
        }
      }
    }

    // === PHASE 3: Red-Line Escape + 0.35s Delayed Wet Boot Steps + >2s Look-Back Penalty ===
    if (this.phase === 3) {
      // Fire any queued 0.35s delayed wet rubber-boot footsteps
      while (
        this.delayedStepQueue.length > 0 &&
        this.delayedStepQueue[0] <= input.elapsedSec
      ) {
        this.delayedStepQueue.shift();
        this.emit({ type: 'delayed_boot_step' });
      }

      // Check if player turns back (facing away from Southwest Emergency Exit / looking down trail)
      // Works seamlessly whether turning via mouse, arrow keys, touch drag, OR 180° quick-turn!
      if (!this.lastLightExtinguished) {
        const dotTowardExit = facingDot2D(
          input.playerX,
          input.playerZ,
          input.playerYaw,
          ESCAPE_EXIT_POS.x,
          ESCAPE_EXIT_POS.z
        );
        if (dotTowardExit < -0.35) {
          this.lookBackTimer += dt;
          if (this.lookBackTimer >= 2.0) {
            this.lastLightExtinguished = true;
            this.emit({ type: 'last_light_extinguished' });
          }
        } else {
          this.lookBackTimer = Math.max(0, this.lookBackTimer - dt * 1.2);
        }
      }
    }

    return this.drainEvents();
  }

  public getCurrentRaincoatWaypoint(): RaincoatWaypoint | null {
    if (!this.raincoatVisible) return null;
    return RAINCOAT_WAYPOINTS[this.raincoatPillarIndex] ?? null;
  }

  public getSubtitleZh(): string {
    switch (this.phase) {
      case 0:
        return this.floorplanInspected
          ? '穿過尚鮮市場去西南角「管理處」取緊急出口鎖匙卡。'
          : '大門與側門已拉閘鎖死，先查看入口平面圖水牌。';
      case 1:
        return '走廊吊燈靜靜熄滅……按平面圖確認方向，去西南角「管理處」。';
      case 2:
        if (this.porkLampsTeal) {
          return '豬肉燈變晒死寂青綠色……唔好停留，穿過青綠籠燈暗巷去「管理處」。';
        }
        if (this.cleaverHeard) {
          return '右邊遠處傳嚟一聲斬骨刀落木砧板聲……去友誠興砧板望下。';
        }
        return '三連藍屏變咗黑白 CCTV……繼續深入鮮肉檔區前往西南角「管理處」。';
      case 3:
        if (this.lastLightExtinguished) {
          return '身後空無一物，最後一盞燈熄咗……跟實地面紅箭咀直衝西南角緊急出口！';
        }
        return '跟實地面紅色箭咀直行去西南角「緊急出口」——切記唔好回頭。';
      case 4:
        return '清晨寶琳微光照入走廊，你已離開尚鮮市場。';
    }
  }

  public enterPhase1(): void {
    if (this.phase >= 1) return;
    this.phase = 1;
    this.floorplanBetrayed = true;
    this.emit({ type: 'phase_changed', detail: '1' });
    this.emit({ type: 'floorplan_betrayed' });
  }

  public enterPhase2(): void {
    if (this.phase >= 2) return;
    if (this.phase === 0) {
      this.floorplanBetrayed = true;
    }
    this.phase = 2;
    this.cctvActive = true;
    this.emit({ type: 'phase_changed', detail: '2' });
    this.emit({ type: 'cctv_activated' });
  }

  public enterPhase3(): void {
    if (this.phase >= 3) return;
    this.phase = 3;
    this.redEmergencyActive = true;
    this.raincoatVisible = false;
    this.emit({ type: 'phase_changed', detail: '3' });
    this.emit({ type: 'red_emergency_activated' });
  }
}
