import * as THREE from 'three';

export type FoleySoundId =
  | 'plastic_hit_1'
  | 'plastic_hit_2'
  | 'metal_clang_1'
  | 'metal_clang_2'
  | 'wood_box_1'
  | 'footstep_wet_1'
  | 'footstep_wet_2'
  | 'footstep_dry_1'
  | 'tape_peel'
  | 'lock_open'
  | 'door_bang'
  | 'thunder_distant'
  | 'ashi_cry_20s';

export type FoleyMaterialKind = 'plastic' | 'metal' | 'foam' | 'wood' | 'wet_tile';

export const FOLEY_AUDIO_MANIFEST: Record<FoleySoundId, string> = {
  plastic_hit_1: './assets/audio/sfx/plastic_hit_1.mp3',
  plastic_hit_2: './assets/audio/sfx/plastic_hit_2.mp3',
  metal_clang_1: './assets/audio/sfx/metal_clang_1.mp3',
  metal_clang_2: './assets/audio/sfx/metal_clang_2.mp3',
  wood_box_1: './assets/audio/sfx/wood_box_1.mp3',
  footstep_wet_1: './assets/audio/sfx/footstep_wet_1.mp3',
  footstep_wet_2: './assets/audio/sfx/footstep_wet_2.mp3',
  footstep_dry_1: './assets/audio/sfx/footstep_dry_1.mp3',
  tape_peel: './assets/audio/sfx/tape_peel.mp3',
  lock_open: './assets/audio/sfx/lock_open.mp3',
  door_bang: './assets/audio/sfx/door_bang.mp3',
  thunder_distant: './assets/audio/sfx/thunder_distant.mp3',
  ashi_cry_20s: './assets/audio/voice/ashi_cry_20s.mp3',
};

/**
 * Real MP3 Physical Foley + 1.3s Damp Concrete Market Convolver Reverb + 20.0s Single-Shot Ah Sze Cry Engine.
 * - Drop-in asset replacement: overwrite any `.mp3` under `public/assets/audio/sfx/` or
 *   `public/assets/audio/voice/ashi_cry_20s.mp3` with zero code changes!
 * - Strict 20.0s crying envelope (`0-2s` Fade In -> `2-15s` peak -> `15-20s` Fade Out -> hard stop at `20.0s`)
 *   with single-shot lock (`cryTriggered`) so it NEVER overlaps or replays.
 */
export class RealFoleyAudioEngine {
  public readonly listener: THREE.AudioListener | null = null;
  public cryTriggered = false;
  public cryActive = false;
  public cryElapsedSec = 0;
  public cryCurrentGain = 0;

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbWetGain: GainNode | null = null;
  private buffers = new Map<FoleySoundId, AudioBuffer>();
  private loadingStarted = false;
  private muted = false;
  private highQuality = true;
  private lastImpactMs = 0;
  private stepToggle = 0;

  // Active 20s crying nodes (released cleanly at t = 20.0s)
  private crySource: AudioBufferSourceNode | null = null;
  private cryGainNode: GainNode | null = null;
  private cryPannerNode: PannerNode | null = null;

  // Low-frequency heartbeat timer during intense horror beats
  private heartbeatAccum = 0;

  constructor(camera?: THREE.PerspectiveCamera) {
    if (typeof window !== 'undefined' && camera) {
      try {
        this.listener = new THREE.AudioListener();
        camera.add(this.listener);
      } catch {
        this.listener = null;
      }
    }
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      if (this.listener?.context) {
        this.ctx = this.listener.context as AudioContext;
      } else {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      this.setupRoutingGraph();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.loadingStarted) {
      this.loadingStarted = true;
      void this.preloadAll();
    }
  }

  private setupRoutingGraph(): void {
    if (!this.ctx) return;
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.92;
    this.masterGain.connect(this.ctx.destination);

    this.dryGain = this.ctx.createGain();
    this.dryGain.gain.value = 0.78;
    this.dryGain.connect(this.masterGain);

    // 1.3s procedural damp concrete wet-market corridor Impulse Response for ConvolverNode
    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = this.buildDampMarketImpulse(this.ctx, 1.3);
    this.reverbWetGain = this.ctx.createGain();
    this.reverbWetGain.gain.value = this.highQuality ? 0.38 : 0.14;
    this.reverbNode.connect(this.reverbWetGain);
    this.reverbWetGain.connect(this.masterGain);
  }

  private buildDampMarketImpulse(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // Exponential decay with damp concrete high-frequency rolloff
        const decay = Math.pow(1 - t, 2.75);
        const white = Math.random() * 2 - 1;
        lp = lp * 0.62 + white * 0.38;
        data[i] = lp * decay;
      }
    }
    return buf;
  }

  public async preloadAll(): Promise<void> {
    if (!this.ctx || typeof fetch === 'undefined') return;
    const entries = Object.entries(FOLEY_AUDIO_MANIFEST) as Array<[FoleySoundId, string]>;
    await Promise.all(
      entries.map(async ([id, url]) => {
        try {
          const resp = await fetch(url);
          if (!resp.ok) return;
          const arr = await resp.arrayBuffer();
          const decoded = await this.ctx!.decodeAudioData(arr);
          this.buffers.set(id, decoded);
        } catch {
          // Graceful no-op in headless/offline environments
        }
      })
    );
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.92, this.ctx.currentTime, 0.03);
    }
  }

  public setHighQuality(high: boolean): void {
    this.highQuality = high;
    if (this.reverbWetGain && this.ctx) {
      this.reverbWetGain.gain.setTargetAtTime(high ? 0.38 : 0.14, this.ctx.currentTime, 0.05);
    }
  }

  /**
   * Plays a real MP3 Foley sound with randomized playbackRate (0.91-1.09), velocity-scaled gain,
   * optional 3D spatial panner, and 1.3s damp wet-market ConvolverNode reverb!
   */
  public playOneShot(
    id: FoleySoundId,
    opts?: { gain?: number; worldPos?: THREE.Vector3; playerPos?: THREE.Vector3; randomizePitch?: boolean }
  ): void {
    if (this.muted || !this.ctx || !this.dryGain) return;
    const buf = this.buffers.get(id);
    if (!buf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const randPitch = opts?.randomizePitch ?? true;
    src.playbackRate.value = randPitch ? 0.91 + Math.random() * 0.18 : 1.0;

    let gainVal = opts?.gain ?? 0.65;
    if (opts?.worldPos && opts?.playerPos) {
      const dist = opts.worldPos.distanceTo(opts.playerPos);
      const atten = THREE.MathUtils.clamp(1.0 / (1.0 + dist * 0.16), 0.08, 1.0);
      gainVal *= atten;
    }

    const g = this.ctx.createGain();
    g.gain.value = THREE.MathUtils.clamp(gainVal, 0.02, 1.0);
    src.connect(g);

    if (opts?.worldPos && this.ctx.createPanner) {
      const panner = this.ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1.6;
      panner.maxDistance = 30.0;
      panner.rolloffFactor = 1.15;
      panner.positionX.value = opts.worldPos.x;
      panner.positionY.value = opts.worldPos.y;
      panner.positionZ.value = opts.worldPos.z;
      g.connect(panner);
      panner.connect(this.dryGain);
      if (this.reverbNode) panner.connect(this.reverbNode);
    } else {
      g.connect(this.dryGain);
      if (this.reverbNode) g.connect(this.reverbNode);
    }

    src.start();
  }

  public static readonly RIGID_BODY_IMPACT_GAIN_MULT = 0.60;

  /**
   * Maps cannon-es rigid-body impact velocity & material kind to authentic MP3 Foley (-40% softer floor clutter).
   */
  public playRigidBodyImpact(
    materialKind: FoleyMaterialKind,
    impactVelocity: number,
    worldPos?: THREE.Vector3,
    playerPos?: THREE.Vector3
  ): void {
    if (impactVelocity < 0.9) return;
    const now = performance.now();
    if (now - this.lastImpactMs < 110) return;
    this.lastImpactMs = now;

    const gain =
      THREE.MathUtils.clamp((impactVelocity - 0.7) / 5.5, 0.12, 0.90) *
      RealFoleyAudioEngine.RIGID_BODY_IMPACT_GAIN_MULT;
    const pick = Math.random() < 0.5 ? 1 : 2;
    let id: FoleySoundId = 'plastic_hit_1';
    if (materialKind === 'plastic') {
      id = pick === 1 ? 'plastic_hit_1' : 'plastic_hit_2';
    } else if (materialKind === 'metal') {
      id = pick === 1 ? 'metal_clang_1' : 'metal_clang_2';
    } else if (materialKind === 'foam' || materialKind === 'wood') {
      id = 'wood_box_1';
    } else {
      id = pick === 1 ? 'footstep_wet_1' : 'footstep_wet_2';
    }
    this.playOneShot(id, { gain, worldPos, playerPos, randomizePitch: true });
  }

  public playFootstep(isWet = true): void {
    this.stepToggle = (this.stepToggle + 1) % 3;
    const id: FoleySoundId = isWet
      ? this.stepToggle === 0
        ? 'footstep_wet_1'
        : 'footstep_wet_2'
      : 'footstep_dry_1';
    this.playOneShot(id, { gain: 0.42, randomizePitch: true });
  }

  /**
   * Computes the exact deterministic 20.0s crying envelope:
   *  - 0.0s .. 2.0s  : Smooth Fade In (0 -> 1)
   *  - 2.0s .. 15.0s : Full Crying Climax (1.0)
   *  - 15.0s .. 20.0s: Smooth Fade Out (1 -> 0)
   *  - >= 20.0s      : Hard Stop (0.0)
   */
  public static computeCryEnvelope(elapsedSec: number): number {
    if (elapsedSec < 0 || elapsedSec >= 20.0) return 0;
    if (elapsedSec < 2.0) return elapsedSec / 2.0;
    if (elapsedSec <= 15.0) return 1.0;
    return Math.max(0, (20.0 - elapsedSec) / 5.0);
  }

  /**
   * Triggers Ah Sze's 20.0-second spatial crying voice track ONCE per run.
   * Positioned deep inside Zone 6 restroom / dark alley `(14.2, 1.45, 22.8)`.
   * Returns `true` if started, `false` if already triggered earlier.
   */
  public triggerAshiCry20s(origin: THREE.Vector3 = new THREE.Vector3(14.2, 1.45, 22.8)): boolean {
    if (this.cryTriggered) return false;
    this.cryTriggered = true;
    this.cryActive = true;
    this.cryElapsedSec = 0;
    this.cryCurrentGain = 0;

    if (!this.ctx || !this.dryGain) return true;
    const buf = this.buffers.get('ashi_cry_20s');
    if (!buf) return true;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.88, now + 2.0);
    gain.gain.setValueAtTime(0.88, now + 15.0);
    gain.gain.linearRampToValueAtTime(0.0001, now + 20.0);

    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2.2;
    panner.maxDistance = 32.0;
    panner.rolloffFactor = 0.85;
    panner.positionX.value = origin.x;
    panner.positionY.value = origin.y;
    panner.positionZ.value = origin.z;

    src.connect(gain);
    gain.connect(panner);
    panner.connect(this.dryGain);
    if (this.reverbNode) panner.connect(this.reverbNode);

    src.start(now);
    src.stop(now + 20.0);
    src.onended = () => this.stopAndReleaseCry();

    this.crySource = src;
    this.cryGainNode = gain;
    this.cryPannerNode = panner;
    return true;
  }

  public stopAndReleaseCry(): void {
    this.cryActive = false;
    this.cryCurrentGain = 0;
    if (this.crySource) {
      try {
        this.crySource.stop();
        this.crySource.disconnect();
      } catch {
        // Already stopped
      }
      this.crySource = null;
    }
    if (this.cryGainNode) {
      this.cryGainNode.disconnect();
      this.cryGainNode = null;
    }
    if (this.cryPannerNode) {
      this.cryPannerNode.disconnect();
      this.cryPannerNode = null;
    }
  }

  /**
   * Subtle low-frequency lub-dub heartbeat during 20s cry or final escape.
   */
  public playHeartbeatPulse(intensity = 0.45): void {
    if (this.muted || !this.ctx || !this.dryGain) return;
    const now = this.ctx.currentTime;
    for (const [offset, freq, amp] of [
      [0.0, 56, intensity],
      [0.18, 48, intensity * 0.72],
    ]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(28, now + offset + 0.14);
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(amp * 0.35, now + offset + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.17);
      osc.connect(g);
      g.connect(this.dryGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.19);
    }
  }

  public update(dt: number, heartbeatIntensity = 0): void {
    if (this.cryActive) {
      this.cryElapsedSec += Math.max(0, dt);
      if (this.cryElapsedSec >= 20.0) {
        this.cryElapsedSec = 20.0;
        this.stopAndReleaseCry();
      } else {
        this.cryCurrentGain = RealFoleyAudioEngine.computeCryEnvelope(this.cryElapsedSec);
      }
    }

    if (heartbeatIntensity > 0.05) {
      this.heartbeatAccum += Math.max(0, dt);
      const interval = THREE.MathUtils.lerp(1.05, 0.62, THREE.MathUtils.clamp(heartbeatIntensity, 0, 1));
      if (this.heartbeatAccum >= interval) {
        this.heartbeatAccum = 0;
        this.playHeartbeatPulse(heartbeatIntensity);
      }
    } else {
      this.heartbeatAccum = 0;
    }
  }

  public reset(): void {
    this.stopAndReleaseCry();
    this.cryTriggered = false;
    this.cryElapsedSec = 0;
    this.heartbeatAccum = 0;
  }
}
