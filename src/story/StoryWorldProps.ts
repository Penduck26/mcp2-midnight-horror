import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import type { TextureFactory } from '../textures/TextureFactory';
import type { MarketPhysicsWorld } from '../physics/MarketPhysicsWorld';

export type StoryPropId =
  | 'story_notice_1'
  | 'story_red_bucket'
  | 'story_office_box'
  | 'story_butcher_scale_tray'
  | 'story_foam_box'
  | 'story_electrician_box'
  | 'story_plant_fusebox'
  | 'story_exit_doors';

export interface StoryInteractableProp {
  id: StoryPropId;
  labelZh: string;
  pos: THREE.Vector3;
  radius: number;
  mesh: THREE.Object3D;
  staticBody: CANNON.Body;
}

/**
 * Static Anchored (`mass: 0`) 3D Quest Props for《01:44 AM 尚鮮市場・鎖閘夜》:
 * - ALL 6 physical quest props are anchored with `mass: 0` static cannon-es bodies
 *   so they can NEVER be kicked away, fall through floors, or softlock progression!
 * - Includes the 0.8s zero-clip stainless meat-tray animation onto the Zone 4 Butcher electronic scale
 *   that scrambles LED digits and locks red `1114`.
 */
export class StoryWorldProps {
  public readonly root = new THREE.Group();
  public readonly props: StoryInteractableProp[] = [];

  private meatTrayMesh: THREE.Mesh;
  private scaleLedCanvas: HTMLCanvasElement | null = null;
  private scaleLedTex: THREE.CanvasTexture | null = null;
  private trayAnimActive = false;
  private trayAnimElapsed = 0;
  private trayAnimDone = false;

  constructor(textures: TextureFactory, physics: MarketPhysicsWorld) {
    this.root.name = 'StoryWorldProps';
    const steelSet = textures.getStainlessSteelSet();
    const woodSet = textures.getButcherOakWoodSet();

    const addStaticAnchor = (
      id: StoryPropId,
      labelZh: string,
      pos: THREE.Vector3,
      size: [number, number, number],
      mesh: THREE.Object3D,
      radius = 2.15
    ) => {
      mesh.name = id;
      this.root.add(mesh);
      // Static mass: 0 body -> mathematically immune to being kicked away!
      const body = new CANNON.Body({ mass: 0 });
      body.addShape(new CANNON.Box(new CANNON.Vec3(size[0] / 2, size[1] / 2, size[2] / 2)));
      body.position.set(pos.x, pos.y + size[1] / 2, pos.z);
      physics.world.addBody(body);

      this.props.push({
        id,
        labelZh,
        pos: pos.clone(),
        radius,
        mesh,
        staticBody: body,
      });
    };

    // 1. Zone 1 Entrance Laminated Emergency Notice (`story_notice_1`)
    const noticeMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.42, 0.30),
      new THREE.MeshStandardMaterial({
        map: woodSet.map,
        color: '#E6E0D0',
        emissive: new THREE.Color('#28251C'),
        emissiveIntensity: 0.28,
        roughness: 0.45,
      })
    );
    noticeMesh.position.set(27.66, 1.38, 4.18);
    addStaticAnchor('story_notice_1', '查看《管理處緊急停電通告》', new THREE.Vector3(27.66, 1.38, 4.18), [0.06, 0.42, 0.30], noticeMesh, 2.3);

    // 2. Zone 2 新盈菜檔側 — Inverted Red Plastic Bucket (`story_red_bucket`, grounded y = 0, mass: 0)
    const bucketGroup = new THREE.Group();
    const bucketMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.165, 0.30, 14), // Inverted: wider rim at bottom!
      new THREE.MeshStandardMaterial({
        map: steelSet.map,
        color: '#A81C22',
        roughness: 0.38,
        metalness: 0.05,
      })
    );
    bucketMesh.position.y = 0.15;
    bucketMesh.castShadow = true;
    bucketMesh.receiveShadow = true;
    bucketGroup.add(bucketMesh);
    bucketGroup.position.set(16.75, 0, 6.75);
    addStaticAnchor('story_red_bucket', '檢查舊紅色膠水桶', new THREE.Vector3(16.75, 0, 6.75), [0.34, 0.30, 0.34], bucketGroup, 2.2);

    // 3. Zone 6 管理處 OFFICE Counter Steel Lockbox (`story_office_box`, mass: 0)
    const officeBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.16, 0.22),
      new THREE.MeshStandardMaterial({
        map: steelSet.map,
        color: '#424A52',
        roughness: 0.42,
        metalness: 0.72,
      })
    );
    officeBox.position.set(10.88, 1.08, 21.22);
    officeBox.castShadow = true;
    addStaticAnchor('story_office_box', '開啟管理處鐵盒（取 Fuse A / 便條）', new THREE.Vector3(10.88, 1.00, 21.22), [0.32, 0.16, 0.22], officeBox, 2.35);

    // 4. Zone 4 友誠興 Electronic Scale + Animated Stainless Meat Tray (`story_butcher_scale_tray`, mass: 0)
    const scaleGroup = new THREE.Group();
    scaleGroup.position.set(11.54, 1.01, 12.75);

    this.meatTrayMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.045, 0.24),
      new THREE.MeshStandardMaterial({
        map: steelSet.map,
        color: '#9AA4AC',
        roughness: 0.24,
        metalness: 0.88,
      })
    );
    // Start beside scale on solid counter; slides smoothly onto scale platter during 0.8s animation!
    this.meatTrayMesh.position.set(0, 0.025, 0.38);
    this.meatTrayMesh.castShadow = true;
    scaleGroup.add(this.meatTrayMesh);

    // Dynamic LED canvas readout (scrambles -> locks red `1114`)
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 96;
      this.scaleLedCanvas = c;
      this.scaleLedTex = new THREE.CanvasTexture(c);
      this.drawScaleLed('0.000');
    }
    const ledMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.26, 0.10),
      new THREE.MeshBasicMaterial({
        map: this.scaleLedTex ?? undefined,
        color: '#FF3030',
      })
    );
    ledMesh.position.set(0.14, 0.09, 0);
    ledMesh.rotation.y = Math.PI / 2;
    scaleGroup.add(ledMesh);
    addStaticAnchor('story_butcher_scale_tray', '將不鏽鋼重盤放上友誠興電子磅', new THREE.Vector3(11.54, 1.01, 12.75), [0.32, 0.18, 0.65], scaleGroup, 2.3);

    // 5. Zone 4 友誠興 Chopping Block Sealed Styrofoam Box (`story_foam_box`, mass: 0)
    const foamMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.32, 0.38),
      new THREE.MeshStandardMaterial({
        map: woodSet.map,
        color: '#CFCAC0',
        roughness: 0.86,
      })
    );
    foamMesh.position.set(11.95, 0.16, 13.75);
    foamMesh.castShadow = true;
    foamMesh.receiveShadow = true;
    addStaticAnchor('story_foam_box', '檢查砧板旁封箱發泡膠箱', new THREE.Vector3(11.95, 0, 13.75), [0.52, 0.32, 0.38], foamMesh, 2.25);

    // 6. Zone 5 誠信鮮菓 Rear Boot Alley Rusted Metal Electrician Box (`story_electrician_box`, mass: 0)
    const elecBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.18, 0.24),
      new THREE.MeshStandardMaterial({
        map: steelSet.map,
        color: '#5C3C2E',
        roughness: 0.72,
        metalness: 0.68,
      })
    );
    elecBox.position.set(7.95, 0.09, 4.75);
    elecBox.rotation.y = 0.32;
    elecBox.castShadow = true;
    elecBox.receiveShadow = true;
    addStaticAnchor('story_electrician_box', '檢查鋁梯底生鏽金屬電工盒', new THREE.Vector3(7.95, 0, 4.75), [0.36, 0.18, 0.24], elecBox, 2.25);

    // 7. Zone 6 PLANT ROOM Fuse Box Panel anchor (static)
    const fuseAnchor = new THREE.Object3D();
    fuseAnchor.position.set(16.4, 1.42, 21.1);
    addStaticAnchor('story_plant_fusebox', '操作機房 PLANT ROOM 總電箱', new THREE.Vector3(16.4, 1.42, 21.1), [0.42, 0.56, 0.16], fuseAnchor, 2.45);

    // 8. Zone 6 EXIT Fire Doors anchor (static)
    const exitAnchor = new THREE.Object3D();
    exitAnchor.position.set(1.2, 1.35, 21.8);
    addStaticAnchor('story_exit_doors', '推開西南角 EXIT 防煙雙門逃離', new THREE.Vector3(1.2, 1.35, 21.8), [1.6, 2.2, 0.2], exitAnchor, 2.55);
  }

  private drawScaleLed(text: string): void {
    if (!this.scaleLedCanvas || !this.scaleLedTex) return;
    const ctx = this.scaleLedCanvas.getContext('2d')!;
    ctx.fillStyle = '#090304';
    ctx.fillRect(0, 0, 256, 96);
    ctx.fillStyle = '#FF2228';
    ctx.font = 'bold 62px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 50);
    this.scaleLedTex.needsUpdate = true;
  }

  public triggerButcherScaleAnimation(): void {
    if (this.trayAnimDone) {
      this.drawScaleLed('1114');
      return;
    }
    this.trayAnimActive = true;
    this.trayAnimElapsed = 0;
  }

  public findNearestProp(
    playerPos: THREE.Vector3,
    completedInteractables?: ReadonlySet<string>
  ): StoryInteractableProp | null {
    let best: StoryInteractableProp | null = null;
    let bestDist = Infinity;
    for (const p of this.props) {
      if (completedInteractables?.has(p.id)) continue;
      const d = Math.hypot(playerPos.x - p.pos.x, playerPos.z - p.pos.z);
      if (d <= p.radius && d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  public update(dt: number): void {
    if (!this.trayAnimActive) return;
    this.trayAnimElapsed += Math.min(dt, 0.05);
    const t = Math.min(1.0, this.trayAnimElapsed / 0.8); // 0.8s smooth zero-clip slide
    const ease = 1 - Math.pow(1 - t, 3);
    // Lift gently over lip & settle squarely onto scale platter (z: 0.38 -> 0.0, arc y +0.08)
    this.meatTrayMesh.position.set(0, 0.025 + Math.sin(t * Math.PI) * 0.075 + ease * 0.14, 0.38 * (1 - ease));

    if (t < 1.0) {
      const scramble = String(Math.floor(1000 + Math.abs(Math.sin(this.trayAnimElapsed * 47)) * 8999));
      this.drawScaleLed(scramble);
    } else {
      this.drawScaleLed('1114');
      this.trayAnimActive = false;
      this.trayAnimDone = true;
    }
  }
}
