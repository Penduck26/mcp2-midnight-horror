import * as THREE from 'three';

interface SparkEmitter {
  pos: THREE.Vector3;
  dirBiasX: number;
  dirBiasZ: number;
  cooldownSec: number;
}

interface SparkParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  bounced: boolean;
}

/**
 * Ceiling Faulty-Fluorescent Diagonal Electrical Arc Spark System (`CeilingSparkSystem`):
 * - Uses a SINGLE `THREE.LineSegments` (1 Draw Call!) with `AdditiveBlending`.
 * - 5 corridor flickering ceiling fixtures independently burst 16 incandescent white-orange sparks
 *   (`#FFF3C4` -> `#FF6B1A`) every 18–23 seconds diagonally downward with parabolic gravity
 *   and a single wet-floor bounce at `y = 0`, extinguishing within `0.8s`.
 * - Automatically disabled when Power-Saving Mode (`highQuality = false`) is enabled.
 */
export class CeilingSparkSystem {
  public readonly mesh: THREE.LineSegments;
  public readonly emitters: SparkEmitter[];
  public enabled = true;

  private readonly maxSparks = 80;
  private readonly particles: SparkParticle[] = [];
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;

  constructor() {
    this.emitters = [
      { pos: new THREE.Vector3(24.2, 3.15, 8.6), dirBiasX: -0.9, dirBiasZ: 0.7, cooldownSec: 6.5 },
      { pos: new THREE.Vector3(19.6, 3.15, 11.4), dirBiasX: 0.8, dirBiasZ: -0.6, cooldownSec: 12.0 },
      { pos: new THREE.Vector3(12.2, 3.15, 13.0), dirBiasX: -0.7, dirBiasZ: -0.8, cooldownSec: 17.5 },
      { pos: new THREE.Vector3(8.0, 3.15, 6.2), dirBiasX: 0.6, dirBiasZ: 0.9, cooldownSec: 21.0 },
      { pos: new THREE.Vector3(11.4, 3.15, 20.6), dirBiasX: -0.85, dirBiasZ: 0.4, cooldownSec: 9.0 },
    ];

    for (let i = 0; i < this.maxSparks; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(0, -10, 0),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 0.75,
        bounced: false,
      });
    }

    const positions = new Float32Array(this.maxSparks * 2 * 3);
    const colors = new Float32Array(this.maxSparks * 2 * 3);
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(positions, 3);
    this.colAttr = new THREE.BufferAttribute(colors, 3);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.mesh = new THREE.LineSegments(geo, mat);
    this.mesh.name = 'ceiling_arc_sparks';
    this.mesh.frustumCulled = false;
  }

  public spawnBurst(origin: THREE.Vector3, biasX: number, biasZ: number, count = 16): void {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.bounced = false;
      p.age = 0;
      p.maxAge = 0.55 + Math.random() * 0.25; // <= 0.80s
      p.pos.copy(origin);
      p.vel.set(
        biasX * (0.9 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.2,
        -(0.8 + Math.random() * 1.6),
        biasZ * (0.9 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.2
      );
      spawned++;
      if (spawned >= count) break;
    }
  }

  public update(dt: number, onSparkBurst?: (pos: THREE.Vector3) => void): void {
    this.mesh.visible = this.enabled;
    if (!this.enabled) return;

    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);

    // 1. Independent 18-23s ceiling emitter timers
    for (const em of this.emitters) {
      em.cooldownSec -= safeDt;
      if (em.cooldownSec <= 0) {
        em.cooldownSec = 18.0 + Math.random() * 5.0;
        this.spawnBurst(em.pos, em.dirBiasX, em.dirBiasZ, 16);
        onSparkBurst?.(em.pos);
      }
    }

    // 2. Integrate parabolic spark trajectories + single wet-floor bounce at y = 0
    const posArr = this.posAttr.array as Float32Array;
    const colArr = this.colAttr.array as Float32Array;
    for (let i = 0; i < this.maxSparks; i++) {
      const p = this.particles[i];
      const base = i * 6;
      if (!p.active) {
        posArr[base] = posArr[base + 3] = 0;
        posArr[base + 1] = posArr[base + 4] = -20;
        posArr[base + 2] = posArr[base + 5] = 0;
        continue;
      }

      p.age += safeDt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }

      p.vel.y -= 9.8 * safeDt;
      p.pos.addScaledVector(p.vel, safeDt);

      // Single crisp bounce on wet floor (y = 0)
      if (p.pos.y <= 0.015) {
        p.pos.y = 0.015;
        if (!p.bounced) {
          p.bounced = true;
          p.vel.y = Math.abs(p.vel.y) * 0.34;
          p.vel.x *= 0.65;
          p.vel.z *= 0.65;
        } else {
          p.active = false;
          continue;
        }
      }

      const life = 1.0 - p.age / p.maxAge;
      const tailScale = 0.032;
      // Head
      posArr[base] = p.pos.x;
      posArr[base + 1] = p.pos.y;
      posArr[base + 2] = p.pos.z;
      // Streak tail
      posArr[base + 3] = p.pos.x - p.vel.x * tailScale;
      posArr[base + 4] = p.pos.y - p.vel.y * tailScale;
      posArr[base + 5] = p.pos.z - p.vel.z * tailScale;

      // Hot incandescent white-yellow head (#FFF3C4) -> fiery orange tail (#FF6B1A)
      colArr[base] = 1.0 * life;
      colArr[base + 1] = 0.95 * life;
      colArr[base + 2] = 0.76 * life;

      colArr[base + 3] = 1.0 * life * 0.85;
      colArr[base + 4] = 0.42 * life * 0.85;
      colArr[base + 5] = 0.10 * life * 0.85;
    }

    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }
}
