import * as THREE from 'three';

export type PowerSurgeState = 'LIT' | 'ARC_FLICKER' | 'BLACKOUT' | 'RECOVERY_FLUTTER';

export interface ZoneElectricalState {
  zoneId: string;
  powerState: PowerSurgeState;
  powerTimer: number;
  intensityMult: number;
  /** Green (#12D88A) <-> Crimson Red (#DF1422) anomaly color-shift state */
  colorShiftEnabled: boolean;
  isRedShift: boolean;
  colorShiftTimer: number;
  twitchTimer: number;
  overrideColor: THREE.Color | null;
}

const GREEN_CAGE = new THREE.Color('#12D88A');
const BLOOD_RED = new THREE.Color('#DF1422');

/**
 * Dramatic Electrical Horror Director (`ElectricalHorrorDirector`):
 * 1. Staggered Zone Power Surges & Blackouts (`Zone 2`, `Zone 3`, `Zone 5`, `Zone 6`):
 *    - Normal lit -> irregular arc flicker -> sudden 0% pitch-black blackout (1.2-2.8s, only player flashlight!) -> struggle recovery flutter
 *    - Staggered per zone so the entire market never stays permanently black at once.
 * 2. Green <-> Red Color-Shift Anomaly (`Zone 4/5` junction & `Zone 6` green cage corridor):
 *    - Every 12-25s, triggers a 0.3s electrical twitch and flips eerie green (#12D88A) into blood-crimson (#DF1422) for 4-8s,
 *      then twitches back to green — driving both PointLight color and wet-floor puddle reflections!
 */
export interface StoryElectricalOverride {
  mode: 'NONE' | 'BLACKOUT' | 'ZONE6_RED' | 'CHASE_EXTINGUISH' | 'ARC_FLICKER_5S_BLACKOUT';
  remainingSec: number;
  chaseElapsedSec: number;
}

export class ElectricalHorrorDirector {
  public readonly zones = new Map<string, ZoneElectricalState>();
  private storyOverride: StoryElectricalOverride = {
    mode: 'NONE',
    remainingSec: 0,
    chaseElapsedSec: 0,
  };

  constructor() {
    const configs: Array<{ zoneId: string; initDelay: number; colorShift: boolean; shiftDelay: number }> = [
      { zoneId: 'zone2_central_tcl', initDelay: 56.0, colorShift: false, shiftDelay: 99 },
      { zoneId: 'zone3_roast_cooked', initDelay: 62.0, colorShift: false, shiftDelay: 99 },
      { zoneId: 'zone4_butcher_pink', initDelay: 58.0, colorShift: true, shiftDelay: 24.0 },
      { zoneId: 'zone5_sundries_alley', initDelay: 65.0, colorShift: true, shiftDelay: 28.0 },
      { zoneId: 'zone6_utility_forbidden', initDelay: 60.0, colorShift: true, shiftDelay: 22.0 },
    ];
    for (const c of configs) {
      this.zones.set(c.zoneId, {
        zoneId: c.zoneId,
        powerState: 'LIT',
        powerTimer: c.initDelay,
        intensityMult: 1.0,
        colorShiftEnabled: c.colorShift,
        isRedShift: false,
        colorShiftTimer: c.shiftDelay,
        twitchTimer: 0,
        overrideColor: null,
      });
    }
  }

  /**
   * Priority arbitration hook for Phase B `HorrorScareDirector` / `CorridorHauntingDirector`.
   * Hard-caps blackout overrides so the scene can NEVER lock permanently dark, and forces 100% LIT recovery on exit.
   */
  public setStoryOverride(mode: StoryElectricalOverride['mode'], durationSec: number): void {
    const safeDur =
      mode === 'BLACKOUT'
        ? Math.min(Math.max(durationSec, 0.2), 10.0)
        : mode === 'ARC_FLICKER_5S_BLACKOUT'
        ? Math.min(Math.max(durationSec, 0.5), 5.8)
        : Math.max(durationSec, 0);
    this.storyOverride.mode = mode;
    this.storyOverride.remainingSec = safeDur;
    this.storyOverride.chaseElapsedSec = 0;
  }

  /**
   * Hard safety floor: immediately restores all zones to 100% bright LIT state for another full ~60s cycle.
   */
  public forceAllZonesLit(): void {
    this.storyOverride.mode = 'NONE';
    this.storyOverride.remainingSec = 0;
    this.storyOverride.chaseElapsedSec = 0;
    let idx = 0;
    for (const st of this.zones.values()) {
      st.powerState = 'LIT';
      st.intensityMult = 1.0;
      st.powerTimer = 55.0 + (idx++ % 5) * 2.5;
    }
  }

  public isCorridorFlickering(zoneId = 'zone6_utility_forbidden'): boolean {
    const st = this.zones.get(zoneId);
    if (!st) return false;
    return st.twitchTimer > 0 || st.powerState === 'ARC_FLICKER' || st.powerState === 'RECOVERY_FLUTTER';
  }

  public getZoneModulation(zoneId: string): { intensityMult: number; overrideColor: THREE.Color | null } {
    if (this.storyOverride.mode === 'ARC_FLICKER_5S_BLACKOUT' && this.storyOverride.remainingSec > 0) {
      if (this.storyOverride.chaseElapsedSec < 5.0) {
        const wave = Math.sin(this.storyOverride.chaseElapsedSec * 43.0) * Math.cos(this.storyOverride.chaseElapsedSec * 29.0);
        return { intensityMult: wave > -0.15 ? 1.12 : 0.42, overrideColor: null };
      }
      // Final 0.8s pitch-black blackout before snapping cleanly back to 100% LIT!
      return { intensityMult: 0.0, overrideColor: null };
    }
    if (this.storyOverride.mode === 'BLACKOUT' && this.storyOverride.remainingSec > 0) {
      return { intensityMult: 0.0, overrideColor: null };
    }
    if (this.storyOverride.mode === 'ZONE6_RED' && this.storyOverride.remainingSec > 0 && zoneId === 'zone6_utility_forbidden') {
      return { intensityMult: 1.15, overrideColor: BLOOD_RED };
    }
    if (this.storyOverride.mode === 'CHASE_EXTINGUISH' && this.storyOverride.remainingSec > 0) {
      // Sequential zone blackout from far -> near over 15s chase
      const order = ['zone2_central_tcl', 'zone3_roast_cooked', 'zone4_butcher_pink', 'zone5_sundries_alley'];
      const idx = order.indexOf(zoneId);
      if (idx >= 0 && this.storyOverride.chaseElapsedSec > idx * 2.4 + 0.8) {
        return { intensityMult: 0.0, overrideColor: BLOOD_RED };
      }
      if (zoneId === 'zone6_utility_forbidden') {
        return { intensityMult: 0.95, overrideColor: BLOOD_RED };
      }
    }
    const st = this.zones.get(zoneId);
    if (!st) return { intensityMult: 1.0, overrideColor: null };
    return { intensityMult: st.intensityMult, overrideColor: st.overrideColor };
  }

  public update(dt: number, elapsedSec: number): { relayClicked: boolean } {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    let relayClicked = false;

    if (this.storyOverride.mode !== 'NONE') {
      this.storyOverride.remainingSec -= safeDt;
      this.storyOverride.chaseElapsedSec += safeDt;
      if (this.storyOverride.remainingSec <= 0) {
        this.storyOverride.mode = 'NONE';
        this.storyOverride.remainingSec = 0;
        this.storyOverride.chaseElapsedSec = 0;
        // Hard guarantee: snap any darkened zones straight back to 100% bright LIT!
        for (const st of this.zones.values()) {
          if (st.powerState !== 'LIT') {
            st.powerState = 'LIT';
            st.powerTimer = 55.0 + (st.zoneId.length % 5) * 2.0;
          }
          st.intensityMult = 1.0;
        }
        relayClicked = true;
      }
    }

    for (const st of this.zones.values()) {
      // 1. Stable Rhythm State Machine:
      //    55-65s bright LIT (brief natural ballast micro-flickers snapping right back to 100%)
      //    -> 0.45s ARC_FLICKER -> 8-10s BLACKOUT -> 0.35s RECOVERY_FLUTTER -> hard snap back to 100% LIT for ~60s!
      st.powerTimer -= safeDt;
      const hash = Math.abs(Math.sin(elapsedSec * 7.13 + st.zoneId.length * 3.7));
      if (st.powerTimer <= 0) {
        if (st.powerState === 'LIT') {
          st.powerState = 'ARC_FLICKER';
          st.powerTimer = 0.45;
        } else if (st.powerState === 'ARC_FLICKER') {
          st.powerState = 'BLACKOUT';
          st.powerTimer = 8.0 + hash * 2.0; // 8-10s blackout window (player flashlight stays 100% bright)
          relayClicked = true;
        } else if (st.powerState === 'BLACKOUT') {
          st.powerState = 'RECOVERY_FLUTTER';
          st.powerTimer = 0.35;
          relayClicked = true;
        } else {
          st.powerState = 'LIT';
          st.powerTimer = 55.0 + hash * 10.0; // Guaranteed 55-65s bright lighting!
          st.intensityMult = 1.0;
          relayClicked = true;
        }
      }

      if (st.powerState === 'LIT') {
        // Stay at 100% brightness; only brief ~0.12s natural ballast micro-flicker every ~15s that snaps straight back to 1.0
        const microCycle = (elapsedSec + st.zoneId.length * 2.3) % 15.5;
        if (microCycle > 15.38) {
          st.intensityMult = 0.80 + 0.20 * Math.abs(Math.sin(elapsedSec * 65.0));
        } else {
          st.intensityMult = 1.0;
        }
      } else if (st.powerState === 'ARC_FLICKER') {
        // Brief pre-blackout warning stutter
        const wave = Math.sin(elapsedSec * 37.0) * Math.cos(elapsedSec * 23.0 + st.zoneId.length);
        st.intensityMult = wave > 0.0 ? 1.12 : 0.25;
      } else if (st.powerState === 'BLACKOUT') {
        st.intensityMult = 0.0; // 8-10s zone blackout before forced snap-on
      } else {
        // Brief 0.35s RECOVERY_FLUTTER snapping back to 100%
        const wave = Math.sin(elapsedSec * 34.0 + st.zoneId.length);
        st.intensityMult = wave > -0.25 ? 1.0 : 0.48;
      }

      // 2. Green (#12D88A) <-> Crimson Red (#DF1422) Color-Shift State Machine
      if (st.colorShiftEnabled) {
        st.colorShiftTimer -= safeDt;
        if (st.colorShiftTimer <= 0) {
          st.isRedShift = !st.isRedShift;
          st.twitchTimer = 0.24;
          st.colorShiftTimer = st.isRedShift ? 4.5 + hash * 3.5 : 18.0 + hash * 12.0;
          relayClicked = true;
        }
        if (st.twitchTimer > 0) {
          st.twitchTimer -= safeDt;
          const flick = Math.sin(elapsedSec * 52.0) > 0;
          st.overrideColor = flick ? BLOOD_RED : GREEN_CAGE;
          if (st.powerState === 'LIT') {
            st.intensityMult *= flick ? 1.05 : 0.72;
          }
        } else if (st.isRedShift) {
          st.overrideColor = BLOOD_RED;
        } else if (st.zoneId === 'zone6_utility_forbidden') {
          st.overrideColor = GREEN_CAGE;
        } else {
          st.overrideColor = null;
        }
      }
    }

    return { relayClicked };
  }
}
