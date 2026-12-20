import type * as THREE from 'three';
import type { HorrorPhase } from './marketDirector';

/**
 * Pure Procedural Web Audio API Spatial Acoustics Engine (Zero external MP3/WAV assets).
 * - HRTF 3D PannerNode spatialization synced to Three.js camera listener
 * - Procedural tiled wet-market ConvolverNode short reverb
 * - Strict DynamicsCompressorNode Limiter (zero ear-blasting clipping / zero jumpscare spikes)
 * - Unlocks cleanly on mobile touch ("開始遊戲") and syncs with HUD Mute toggle
 */
export class MarketAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbBus: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous ambient generators
  private acHumOsc: OscillatorNode | null = null;
  private acHumGain: GainNode | null = null;
  private ballastOsc: OscillatorNode | null = null;
  private ballastGain: GainNode | null = null;

  private muted = false;
  private initialized = false;
  private lastDripTime = 0;

  /**
   * Must be called inside a user gesture ("開始遊戲" click/tap) to unlock iOS/Android AudioContext.
   */
  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();

    // 1. Limiter chain: DynamicsCompressorNode prevents harsh distortion or ear-blasting spikes
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(-14, ctx.currentTime);
    limiter.knee.setValueAtTime(12, ctx.currentTime);
    limiter.ratio.setValueAtTime(16, ctx.currentTime);
    limiter.attack.setValueAtTime(0.002, ctx.currentTime);
    limiter.release.setValueAtTime(0.22, ctx.currentTime);

    const master = ctx.createGain();
    master.gain.setValueAtTime(this.muted ? 0 : 0.42, ctx.currentTime);
    limiter.connect(master);
    master.connect(ctx.destination);

    // 2. Dry bus + Procedural Short Wet-Market Tiled Reverb (0.95s impulse response)
    const dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(1.0, ctx.currentTime);
    dryBus.connect(limiter);

    const convolver = ctx.createConvolver();
    convolver.buffer = this.createMarketReverbIR(ctx, 0.95);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.setValueAtTime(0.32, ctx.currentTime);
    convolver.connect(reverbReturn);
    reverbReturn.connect(limiter);

    // 3. Shared procedural white noise buffer for footsteps, shutter rumble, and cleaver transient
    const noiseBuffer = this.createNoiseBuffer(ctx, 2.0);

    // 4. Spatialized 55Hz AC Plant Compressor Hum located at 冷氣機房 (16.6, 1.5, 22.0)
    const acPanner = this.createHRTFPanner(ctx, 16.6, 1.5, 22.0, 2.5, 28.0);
    const acOsc = ctx.createOscillator();
    acOsc.type = 'sawtooth';
    acOsc.frequency.setValueAtTime(55, ctx.currentTime);

    const acLowpass = ctx.createBiquadFilter();
    acLowpass.type = 'lowpass';
    acLowpass.frequency.setValueAtTime(135, ctx.currentTime);

    const acGain = ctx.createGain();
    acGain.gain.setValueAtTime(0.14, ctx.currentTime);

    acOsc.connect(acLowpass);
    acLowpass.connect(acGain);
    acGain.connect(acPanner);
    acPanner.connect(dryBus);
    acPanner.connect(convolver);
    acOsc.start();

    // 5. Subtle 100Hz Fluorescent Tube Electrical Ballast Hum
    const ballastOsc = ctx.createOscillator();
    ballastOsc.type = 'triangle';
    ballastOsc.frequency.setValueAtTime(100, ctx.currentTime);

    const ballastFilter = ctx.createBiquadFilter();
    ballastFilter.type = 'bandpass';
    ballastFilter.frequency.setValueAtTime(200, ctx.currentTime);
    ballastFilter.Q.setValueAtTime(2.5, ctx.currentTime);

    const ballastGain = ctx.createGain();
    ballastGain.gain.setValueAtTime(0.032, ctx.currentTime);

    ballastOsc.connect(ballastFilter);
    ballastFilter.connect(ballastGain);
    ballastGain.connect(dryBus);
    ballastOsc.start();

    this.ctx = ctx;
    this.masterGain = master;
    this.dryBus = dryBus;
    this.reverbBus = convolver;
    this.reverbReturn = reverbReturn;
    this.noiseBuffer = noiseBuffer;
    this.acHumOsc = acOsc;
    this.acHumGain = acGain;
    this.ballastOsc = ballastOsc;
    this.ballastGain = ballastGain;
    this.initialized = true;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  /**
   * Keeps Web Audio 3D HRTF Listener synced to Three.js camera every frame.
   */
  public updateListener(
    cameraPos: THREE.Vector3,
    cameraForward: THREE.Vector3,
    cameraUp: THREE.Vector3,
    phase: HorrorPhase,
    elapsedSec: number
  ): void {
    if (!this.ctx || this.muted) return;
    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;

    if (listener.positionX) {
      listener.positionX.setTargetAtTime(cameraPos.x, now, 0.02);
      listener.positionY.setTargetAtTime(cameraPos.y, now, 0.02);
      listener.positionZ.setTargetAtTime(cameraPos.z, now, 0.02);
      listener.forwardX.setTargetAtTime(cameraForward.x, now, 0.02);
      listener.forwardY.setTargetAtTime(cameraForward.y, now, 0.02);
      listener.forwardZ.setTargetAtTime(cameraForward.z, now, 0.02);
      listener.upX.setTargetAtTime(cameraUp.x, now, 0.02);
      listener.upY.setTargetAtTime(cameraUp.y, now, 0.02);
      listener.upZ.setTargetAtTime(cameraUp.z, now, 0.02);
    } else {
      listener.setPosition(cameraPos.x, cameraPos.y, cameraPos.z);
      listener.setOrientation(
        cameraForward.x,
        cameraForward.y,
        cameraForward.z,
        cameraUp.x,
        cameraUp.y,
        cameraUp.z
      );
    }

    // Phase-reactive 55Hz AC plant intensity & fluorescent ballast hum
    if (this.acHumGain && this.ballastGain && this.acHumOsc) {
      const acTarget = phase === 3 ? 0.34 : phase === 4 ? 0.04 : 0.14;
      const ballastTarget = phase === 3 ? 0.015 : phase === 4 ? 0.008 : 0.035;
      this.acHumGain.gain.setTargetAtTime(acTarget, now, 0.4);
      this.ballastGain.gain.setTargetAtTime(ballastTarget, now, 0.4);
    }

    // Rhythmic drainage grate water drip positioned in Zone 6 washbasin/drain (12.0, 0.6, 15.6)
    if (phase < 4 && elapsedSec - this.lastDripTime >= 7.8) {
      this.lastDripTime = elapsedSec;
      this.playDrainWaterDrip(12.0, 0.6, 15.6);
    }
  }

  /**
   * Player's damp tiled floor footstep.
   */
  public playPlayerFootstep(): void {
    if (!this.ctx || !this.dryBus || !this.reverbBus || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Soft damp sneaker slap (bandpass noise)
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1150 + Math.random() * 280, now);
    bp.Q.setValueAtTime(1.8, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.065);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.dryBus);
    g.connect(this.reverbBus);
    src.start(now, Math.random() * 1.2, 0.075);

    // Subtle heel weight
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(112 + Math.random() * 18, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.055);
    og.gain.setValueAtTime(0.07, now);
    og.gain.exponentialRampToValueAtTime(0.0008, now + 0.065);
    osc.connect(og);
    og.connect(this.dryBus);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  /**
   * Phase 3: Heavier wet rubber-boot footstep echoing 0.35s behind the player via 3D HRTF PannerNode!
   */
  public playDelayedWetBootStep(playerX: number, playerZ: number, playerYaw: number): void {
    if (!this.ctx || !this.dryBus || !this.reverbBus || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Place sound 2.1m directly behind the player's facing vector
    const backX = playerX + Math.sin(playerYaw) * 2.1;
    const backZ = playerZ + Math.cos(playerYaw) * 2.1;
    const panner = this.createHRTFPanner(this.ctx, backX, 0.25, backZ, 0.8, 16.0);
    panner.connect(this.dryBus);
    panner.connect(this.reverbBus);

    // Heavy rubber-boot sole thump
    const thump = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(92, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.095);
    tg.gain.setValueAtTime(0.24, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    thump.connect(tg);
    tg.connect(panner);
    thump.start(now);
    thump.stop(now + 0.12);

    // Wet tile water-squelch transient
    const squelch = this.ctx.createBufferSource();
    squelch.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1680, now);
    bp.frequency.exponentialRampToValueAtTime(620, now + 0.11);
    bp.Q.setValueAtTime(2.6, now);

    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.14, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    squelch.connect(bp);
    bp.connect(sg);
    sg.connect(panner);
    squelch.start(now, Math.random() * 1.1, 0.13);
  }

  /**
   * Phase 1: Distant low-frequency metal roller shutter dropping shut (泰富海南雞 M102).
   */
  public playMetalShutterRumble(x: number, y: number, z: number): void {
    if (!this.ctx || !this.dryBus || !this.reverbBus || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const panner = this.createHRTFPanner(this.ctx, x, y, z, 2.0, 26.0);
    panner.connect(this.dryBus);
    panner.connect(this.reverbBus);

    // Metallic rattle noise through moving lowpass
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(220, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 1.15);
    lp.Q.setValueAtTime(3.2, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.25);

    src.connect(lp);
    lp.connect(g);
    g.connect(panner);
    src.start(now, 0, 1.3);

    // Final bottom-latch metal clunk at t+1.05s
    const clunk = this.ctx.createOscillator();
    const cg = this.ctx.createGain();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(96, now + 1.02);
    clunk.frequency.exponentialRampToValueAtTime(42, now + 1.18);
    cg.gain.setValueAtTime(0.001, now + 1.0);
    cg.gain.linearRampToValueAtTime(0.22, now + 1.03);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 1.22);
    clunk.connect(cg);
    cg.connect(panner);
    clunk.start(now + 1.0);
    clunk.stop(now + 1.25);
  }

  /**
   * Phase 2: Realistic cleaver hitting heavy wooden chopping block ("斬骨刀落木砧板"),
   * HRTF-spatialized distinctly to the player's RIGHT ear in the distance!
   */
  public playCleaverOnWoodBlock(playerX: number, playerZ: number, playerYaw: number): void {
    if (!this.ctx || !this.dryBus || !this.reverbBus || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Right vector of player camera = (cos(yaw), 0, -sin(yaw))
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);
    const srcX = playerX + rightX * 4.2;
    const srcZ = playerZ + rightZ * 4.2;

    const panner = this.createHRTFPanner(this.ctx, srcX, 1.15, srcZ, 1.2, 22.0);
    panner.connect(this.dryBus);
    panner.connect(this.reverbBus);

    // 1. Dense tree-stump wood impact transient
    const woodOsc = this.ctx.createOscillator();
    const woodGain = this.ctx.createGain();
    woodOsc.type = 'triangle';
    woodOsc.frequency.setValueAtTime(210, now);
    woodOsc.frequency.exponentialRampToValueAtTime(68, now + 0.055);
    woodGain.gain.setValueAtTime(0.32, now);
    woodGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    woodOsc.connect(woodGain);
    woodGain.connect(panner);
    woodOsc.start(now);
    woodOsc.stop(now + 0.09);

    // 2. Sharp wood-grain crack burst
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const crackFilter = this.ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(640, now);
    crackFilter.Q.setValueAtTime(2.2, now);
    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(0.28, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    crack.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(panner);
    crack.start(now, 0.1, 0.05);

    // 3. Subtle heavy cleaver steel blade overtone ring (realistic, never loud)
    const steel = this.ctx.createOscillator();
    const steelGain = this.ctx.createGain();
    steel.type = 'sine';
    steel.frequency.setValueAtTime(2460, now);
    steelGain.gain.setValueAtTime(0.032, now);
    steelGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.14);
    steel.connect(steelGain);
    steelGain.connect(panner);
    steel.start(now);
    steel.stop(now + 0.15);
  }

  /**
   * Drainage grate rhythmic water drip with wet-market tiled reverb tail.
   */
  public playDrainWaterDrip(x: number, y: number, z: number): void {
    if (!this.ctx || !this.dryBus || !this.reverbBus || this.muted) return;
    const now = this.ctx.currentTime;
    const panner = this.createHRTFPanner(this.ctx, x, y, z, 1.0, 18.0);
    panner.connect(this.dryBus);
    panner.connect(this.reverbBus);

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(2120, now + 0.042);

    g.gain.setValueAtTime(0.085, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);

    osc.connect(g);
    g.connect(panner);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  /**
   * Subtle relay / light-switch click (used for UI, flashlight, and last light extinguishing).
   */
  public playClick(lowPitch = false): void {
    if (!this.ctx || !this.dryBus || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(lowPitch ? 190 : 580, now);
    osc.frequency.exponentialRampToValueAtTime(lowPitch ? 52 : 240, now + 0.06);
    g.gain.setValueAtTime(lowPitch ? 0.16 : 0.065, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.075);
    osc.connect(g);
    g.connect(this.dryBus);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  private createHRTFPanner(
    ctx: AudioContext,
    x: number,
    y: number,
    z: number,
    refDistance: number,
    maxDistance: number
  ): PannerNode {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDistance;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = 1.4;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(x, ctx.currentTime);
      panner.positionY.setValueAtTime(y, ctx.currentTime);
      panner.positionZ.setValueAtTime(z, ctx.currentTime);
    } else {
      panner.setPosition(x, y, z);
    }
    return panner;
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * Generates a short, realistic tiled-corridor wet-market stereo impulse response.
   */
  private createMarketReverbIR(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const decay = Math.pow(1 - i / length, 3.2);
        data[i] = (Math.random() * 2 - 1) * decay;
      }
    }
    return buffer;
  }

  public dispose(): void {
    this.acHumOsc?.stop();
    this.ballastOsc?.stop();
    if (this.ctx) {
      void this.ctx.close();
    }
    void this.reverbReturn;
  }
}
