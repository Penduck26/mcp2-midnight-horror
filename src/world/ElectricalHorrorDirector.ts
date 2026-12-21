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
export class ElectricalHorrorDirector {
  public readonly zones = new Map<string, ZoneElectricalState>();

  constructor() {
    const configs: Array<{ zoneId: string; initDelay: number; colorShift: boolean; shiftDelay: number }> = [
      { zoneId: 'zone2_central_tcl', initDelay: 7.5, colorShift: false, shiftDelay: 99 },
      { zoneId: 'zone3_roast_cooked', initDelay: 12.0, colorShift: false, shiftDelay: 99 },
      { zoneId: 'zone4_butcher_pink', initDelay: 16.5, colorShift: true, shiftDelay: 15.0 },
      { zoneId: 'zone5_sundries_alley', initDelay: 9.5, colorShift: true, shiftDelay: 19.0 },
      { zoneId: 'zone6_utility_forbidden', initDelay: 5.0, colorShift: true, shiftDelay: 12.5 },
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

  public getZoneModulation(zoneId: string): { intensityMult: number; overrideColor: THREE.Color | null } {
    const st = this.zones.get(zoneId);
    if (!st) return { intensityMult: 1.0, overrideColor: null };
    return { intensityMult: st.intensityMult, overrideColor: st.overrideColor };
  }

  public update(dt: number, elapsedSec: number): { relayClicked: boolean } {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    let relayClicked = false;

    for (const st of this.zones.values()) {
      // 1. Power Surge / Dramatic Blackout State Machine (staggered per zone)
      st.powerTimer -= safeDt;
      const hash = Math.abs(Math.sin(elapsedSec * 7.13 + st.zoneId.length * 3.7));
      if (st.powerTimer <= 0) {
        if (st.powerState === 'LIT') {
          st.powerState = 'ARC_FLICKER';
          st.powerTimer = 0.55 + hash * 0.45;
        } else if (st.powerState === 'ARC_FLICKER') {
          st.powerState = 'BLACKOUT';
          st.powerTimer = 1.25 + hash * 1.55; // 1.25-2.8s pitch-black blackout!
          relayClicked = true;
        } else if (st.powerState === 'BLACKOUT') {
          st.powerState = 'RECOVERY_FLUTTER';
          st.powerTimer = 0.75 + hash * 0.35;
          relayClicked = true;
        } else {
          st.powerState = 'LIT';
          st.powerTimer = 9.0 + hash * 10.0;
        }
      }

      if (st.powerState === 'LIT') {
        st.intensityMult = 0.96 + Math.sin(elapsedSec * 48.0 + st.zoneId.length) * 0.04;
      } else if (st.powerState === 'ARC_FLICKER') {
        // Non-periodic erratic arc stutter
        const wave = Math.sin(elapsedSec * 37.0) * Math.cos(elapsedSec * 23.0 + st.zoneId.length);
        st.intensityMult = wave > 0.08 ? 1.15 : 0.08;
      } else if (st.powerState === 'BLACKOUT') {
        st.intensityMult = 0.0; // Sudden total zone blackout!
      } else {
        // RECOVERY_FLUTTER
        const wave = Math.sin(elapsedSec * 29.0 + st.zoneId.length);
        st.intensityMult = wave > -0.15 ? 0.78 : 0.14;
      }

      // 2. Green (#12D88A) <-> Crimson Red (#DF1422) Color-Shift State Machine
      if (st.colorShiftEnabled) {
        st.colorShiftTimer -= safeDt;
        if (st.colorShiftTimer <= 0) {
          st.isRedShift = !st.isRedShift;
          st.twitchTimer = 0.30;
          st.colorShiftTimer = st.isRedShift ? 4.5 + hash * 3.5 : 12.0 + hash * 12.0;
          relayClicked = true;
        }
        if (st.twitchTimer > 0) {
          st.twitchTimer -= safeDt;
          const flick = Math.sin(elapsedSec * 52.0) > 0;
          st.overrideColor = flick ? BLOOD_RED : GREEN_CAGE;
          st.intensityMult *= flick ? 1.1 : 0.25;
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
