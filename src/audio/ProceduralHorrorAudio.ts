import * as THREE from 'three';

/**
 * Pure Web Audio API Procedural 3D Spatial Horror SFX Engine (0 MB audio asset footprint).
 * Synthesizes:
 * - Hollow plastic & metallic prop kick / tumble / wall-bounce impacts
 * - Breaker box heavy mechanical snap + electrical arc hum
 * - Exhaust fan motor startup / shutdown low-frequency drone
 * - Styrofoam lid squeak/lift & heavy steel shutter rattle
 * - Ceiling water droplet impact echo
 * Safely unlocks on first user gesture and obeys the global mute toggle.
 */
export class ProceduralHorrorAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private noiseBuffer: AudioBuffer | null = null;
  private fanOsc: OscillatorNode | null = null;
  private fanGain: GainNode | null = null;
  private fanRunning = true;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.noiseBuffer = this.buildNoiseBuffer(this.ctx);
      this.initAmbientFanDrone(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.fanGain && this.ctx) {
      this.fanGain.gain.setTargetAtTime(m || !this.fanRunning ? 0.0 : 0.018, this.ctx.currentTime, 0.12);
    }
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 1.2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private initAmbientFanDrone(ctx: AudioContext): void {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 50.0; // Authentic HK 50Hz AC ballast / exhaust motor hum
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 135;
    const g = ctx.createGain();
    g.gain.value = this.muted ? 0.0 : 0.016;
    osc.connect(lp).connect(g).connect(ctx.destination);
    osc.start();
    this.fanOsc = osc;
    this.fanGain = g;
  }

  private gainForDistance(worldPos: THREE.Vector3, listenerPos: THREE.Vector3, maxDist = 14): number {
    const d = worldPos.distanceTo(listenerPos);
    if (d >= maxDist) return 0;
    const norm = 1 - d / maxDist;
    return norm * norm;
  }

  public playPropImpact(
    material: 'plastic' | 'metal' | 'foam',
    worldPos: THREE.Vector3,
    listenerPos: THREE.Vector3,
    intensity = 1.0
  ): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const att = this.gainForDistance(worldPos, listenerPos, 15) * Math.min(1.2, intensity);
    if (att < 0.02) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    if (material === 'metal') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520 + Math.random() * 260, now);
      osc.frequency.exponentialRampToValueAtTime(170, now + 0.22);
      g.gain.setValueAtTime(0.18 * att, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    } else if (material === 'plastic') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(210 + Math.random() * 90, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.14);
      g.gain.setValueAtTime(0.22 * att, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    } else {
      // Hollow styrofoam thud
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.11);
      g.gain.setValueAtTime(0.14 * att, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    }
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.30);

    // Filtered noise transient for scrape/clatter
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = material === 'metal' ? 1900 : material === 'plastic' ? 880 : 520;
    bp.Q.value = material === 'metal' ? 3.5 : 1.4;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.16 * att, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(bp).connect(ng).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.16);
  }

  public playBreakerSnap(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1100;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    src.connect(hp).connect(g).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.09);

    // Fluorescent ballast buzz surge
    const buzz = this.ctx.createOscillator();
    buzz.type = 'sawtooth';
    buzz.frequency.setValueAtTime(100, now + 0.05);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.05, now + 0.05);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    buzz.connect(bg).connect(this.ctx.destination);
    buzz.start(now + 0.05);
    buzz.stop(now + 0.68);
  }

  public playFanToggle(enabled: boolean): void {
    this.fanRunning = enabled;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.fanOsc && this.fanGain) {
      this.fanOsc.frequency.setTargetAtTime(enabled ? 50.0 : 22.0, now, 0.35);
      this.fanGain.gain.setTargetAtTime(!this.muted && enabled ? 0.018 : 0.0, now, 0.35);
    }
    this.playBreakerSnap();
  }

  public playShutterRattle(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    for (let k = 0; k < 3; k++) {
      const t = now + k * 0.11;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 340 + k * 90;
      bp.Q.value = 2.8;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24 * (1 - k * 0.22), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      src.connect(bp).connect(g).connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.18);
    }
  }

  public playWaterDrip(worldPos: THREE.Vector3, listenerPos: THREE.Vector3): void {
    if (this.muted || !this.ctx) return;
    const att = this.gainForDistance(worldPos, listenerPos, 11);
    if (att < 0.04) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920 + Math.random() * 280, now);
    osc.frequency.exponentialRampToValueAtTime(1680, now + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.065 * att, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private rainSource: AudioBufferSourceNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private nextThunderAt = 14.0;

  public playRelayClick(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850;
    bp.Q.value = 4.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    src.connect(bp).connect(g).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.035);
  }

  public updateStormAmbience(windStrength: number, elapsedSec: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Start looping muffled exterior rain noise once unlocked
    if (!this.rainSource) {
      this.rainSource = this.ctx.createBufferSource();
      this.rainSource.buffer = this.noiseBuffer;
      this.rainSource.loop = true;
      this.rainFilter = this.ctx.createBiquadFilter();
      this.rainFilter.type = 'lowpass';
      this.rainFilter.frequency.value = 460;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0.0;
      this.rainSource.connect(this.rainFilter).connect(this.rainGain).connect(this.ctx.destination);
      this.rainSource.start(now);
    }
    if (this.rainGain && this.rainFilter) {
      const targetVol = this.muted ? 0.0 : 0.022 + windStrength * 0.026;
      const targetFreq = 380 + windStrength * 340;
      this.rainGain.gain.setTargetAtTime(targetVol, now, 0.25);
      this.rainFilter.frequency.setTargetAtTime(targetFreq, now, 0.25);
    }

    // Occasional distant low-frequency muffled thunder rumble (every 18-36s)
    if (!this.muted && elapsedSec >= this.nextThunderAt) {
      this.nextThunderAt = elapsedSec + 18.0 + Math.random() * 18.0;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(95, now);
      lp.frequency.exponentialRampToValueAtTime(38, now + 2.4);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.35);
      g.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
      src.connect(lp).connect(g).connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 2.7);
    }
  }

  public dispose(): void {
    try {
      this.fanOsc?.stop();
      this.rainSource?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
  }
}
