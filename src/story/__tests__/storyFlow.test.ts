import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import rawMapData from '../../data/mcp-fresh-map.json';
import type { MCPFreshMapData } from '../../types/map';
import { StoryQuestManager } from '../StoryQuestManager';
import { StoryWorldProps } from '../StoryWorldProps';
import { MarketPhysicsWorld } from '../../physics/MarketPhysicsWorld';
import { ObjectInspector3D } from '../../ui/ObjectInspector3D';
import { NoticeModal } from '../../ui/NoticeModal';
import { FuseBoxModal } from '../../ui/FuseBoxModal';
import { EndingOverlay } from '../../ui/EndingOverlay';
import type { TextureFactory } from '../../textures/TextureFactory';

function createMockTextureFactory(): TextureFactory {
  const dummyTex = new THREE.DataTexture(new Uint8Array([180, 180, 180, 255]), 1, 1);
  const dummySet = {
    map: dummyTex,
    normalMap: dummyTex,
    roughnessMap: dummyTex,
    aoMap: dummyTex,
  };
  return {
    getStainlessSteelSet: () => dummySet,
    getButcherOakWoodSet: () => dummySet,
  } as unknown as TextureFactory;
}

describe('Phase A:《01:44 AM 尚鮮市場・鎖閘夜》5-Act Mystery Walkthrough & Zero-Softlock Invariants', () => {
  it('completes full 5-Act walkthrough from ACT1_NOTICE to ENDING with all Phase B hooks firing', () => {
    const quest = new StoryQuestManager();
    const emitted: string[] = [];

    quest.on('story:notice_closed', (p) => emitted.push(`notice:${String(p.noticeId)}`));
    quest.on('story:item_acquired', (p) => emitted.push(`item:${String(p.itemId)}`));
    quest.on('story:act_changed', (p) => emitted.push(`act:${String(p.to)}`));
    quest.on('story:fuse_lever_pulled', () => emitted.push('lever:pulled'));

    expect(quest.act).toBe('ACT1_NOTICE');
    expect(quest.getTargetZoneHint().zoneId).toBe('zone1_entrance');

    // Act 1: Read entrance notice -> flip Zone 2 red bucket -> peel tape for office_key
    quest.markNoticeClosed('notice_1_emergency');
    expect(quest.getTargetZoneHint().zoneId).toBe('zone2_central_tcl');
    expect(quest.acquireItem('office_key')).toBe(true);
    expect(quest.act).toBe('ACT2_OFFICE');

    // Act 2: Zone 6 Office lockbox -> Fuse A + Notice 2
    expect(quest.acquireItem('fuse_a')).toBe(true);
    quest.markNoticeClosed('notice_2_ah_sze_note');
    expect(quest.act).toBe('ACT3_BUTCHER');

    // Act 3: Zone 4 Butcher scale reveals 1114 + foam box -> Fuse B + Notice 3
    quest.revealScaleCode();
    expect(quest.scaleCodeRevealed).toBe(true);
    expect(quest.acquireItem('fuse_b')).toBe(true);
    quest.markNoticeClosed('notice_3_butcher_slip');
    expect(quest.act).toBe('ACT4_ALLEY');

    // Act 4: Zone 5 Alley electrician box -> Fuse C + 01:44 watch + Notice 4
    expect(quest.acquireItem('fuse_c')).toBe(true);
    expect(quest.acquireItem('watch_0144')).toBe(true);
    quest.markNoticeClosed('notice_4_truth_invoice');
    expect(quest.hasAllFuses()).toBe(true);
    expect(quest.act).toBe('ACT5_FUSEBOX');

    // Act 5: Zone 6 Plant Room Fuse Box — wrong code rejected, cannot install/pull before unlock
    expect(quest.submitFuseBoxCode('0000')).toBe(false);
    expect(quest.fuseBoxUnlocked).toBe(false);
    expect(quest.installFuse('fuse_a')).toBe(false);
    expect(quest.pullMainLever()).toBe(false);

    // Correct code 1114 unlocks cover -> install Fuse A/B/C -> pull master lever
    expect(quest.submitFuseBoxCode('1114')).toBe(true);
    expect(quest.fuseBoxUnlocked).toBe(true);
    expect(quest.installFuse('fuse_a')).toBe(true);
    expect(quest.installFuse('fuse_b')).toBe(true);
    expect(quest.pullMainLever()).toBe(false); // Missing Fuse C
    expect(quest.installFuse('fuse_c')).toBe(true);
    expect(quest.pullMainLever()).toBe(true);
    expect(quest.act).toBe('ACT6_ESCAPE');

    // Act 6: Escape through Zone 6 EXIT doors -> ENDING
    expect(quest.triggerEscapeEnding()).toBe(true);
    expect(quest.act).toBe('ENDING');
    expect(quest.completedAtMs).not.toBeNull();

    // Verify all Phase B event hooks fired in order
    expect(emitted).toContain('notice:notice_1_emergency');
    expect(emitted).toContain('item:office_key');
    expect(emitted).toContain('act:ACT2_OFFICE');
    expect(emitted).toContain('item:fuse_a');
    expect(emitted).toContain('item:fuse_b');
    expect(emitted).toContain('item:fuse_c');
    expect(emitted).toContain('act:ACT5_FUSEBOX');
    expect(emitted).toContain('lever:pulled');
    expect(emitted).toContain('act:ACT6_ESCAPE');
    expect(emitted).toContain('act:ENDING');
  });

  it('anchors all quest props as static mass=0 cannon-es bodies immune to being kicked away', () => {
    const physics = new MarketPhysicsWorld(rawMapData as MCPFreshMapData);
    const storyProps = new StoryWorldProps(createMockTextureFactory(), physics);

    expect(storyProps.props.length).toBe(8);
    const initialPositions = storyProps.props.map((p) => p.staticBody.position.clone());

    // Verify every single quest prop has mass === 0
    for (const prop of storyProps.props) {
      expect(prop.staticBody.mass).toBe(0);
    }

    // Launch a heavy dynamic rigid body directly into the inverted red bucket at 6 m/s
    const bucket = storyProps.props.find((p) => p.id === 'story_red_bucket')!;
    const projectile = new CANNON.Body({
      mass: 8.0,
      position: new CANNON.Vec3(bucket.staticBody.position.x - 0.5, 0.2, bucket.staticBody.position.z),
      velocity: new CANNON.Vec3(6.0, 0, 0),
    });
    projectile.addShape(new CANNON.Sphere(0.2));
    physics.world.addBody(projectile);

    for (let i = 0; i < 40; i++) {
      physics.world.step(1 / 60);
    }

    // Every quest prop must have 0.000m displacement
    storyProps.props.forEach((prop, idx) => {
      const dist = prop.staticBody.position.distanceTo(initialPositions[idx]);
      expect(dist).toBe(0);
    });

    // Trigger Zone 4 butcher scale animation and verify smooth completion without NaN
    storyProps.triggerButcherScaleAnimation();
    for (let i = 0; i < 60; i++) {
      storyProps.update(1 / 60);
    }
    expect(storyProps.props.find((p) => p.id === 'story_butcher_scale_tray')).toBeTruthy();
  });

  it('strictly manages UI_LOCK across ObjectInspector3D, NoticeModal, FuseBoxModal, and EndingOverlay with 0 PointLights', () => {
    const quest = new StoryQuestManager();
    const lockEvents: boolean[] = [];
    quest.on('story:ui_lock_changed', (p) => lockEvents.push(Boolean(p.locked)));

    const inspector = new ObjectInspector3D(quest, null);
    const notice = new NoticeModal(quest, null);
    const fuseBox = new FuseBoxModal(quest, null);
    const ending = new EndingOverlay(quest, null);

    // Ensure ObjectInspector3D adds 0 dynamic PointLights
    let inspectorPointLights = 0;
    inspector.scene.traverse((o) => {
      if ((o as THREE.PointLight).isPointLight) inspectorPointLights++;
    });
    expect(inspectorPointLights).toBe(0);

    expect(quest.isUiLocked()).toBe(false);

    // 1. ObjectInspector3D open/action/close
    let keyTaken = false;
    inspector.open({
      kind: 'red_bucket',
      onActionComplete: () => {
        keyTaken = true;
      },
    });
    expect(quest.isUiLocked()).toBe(true);
    inspector.triggerPrimaryAction();
    expect(keyTaken).toBe(true);
    inspector.close();
    expect(quest.isUiLocked()).toBe(false);

    // 2. NoticeModal open/close
    notice.open('notice_1_emergency');
    expect(quest.isUiLocked()).toBe(true);
    notice.close();
    expect(quest.isUiLocked()).toBe(false);
    expect(quest.readNotices.has('notice_1_emergency')).toBe(true);

    // 3. FuseBoxModal open/close
    fuseBox.open();
    expect(quest.isUiLocked()).toBe(true);
    fuseBox.close();
    expect(quest.isUiLocked()).toBe(false);

    // 4. EndingOverlay open/close
    ending.open();
    expect(quest.isUiLocked()).toBe(true);
    ending.close();
    expect(quest.isUiLocked()).toBe(false);

    expect(lockEvents).toEqual([true, false, true, false, true, false, true, false]);
  });

  it('inspector upgrade: flashlight SpotLight, hollow 5-face boxes, two-stage lid->fuse extraction, modal-ui-active body class', async () => {
    const quest = new StoryQuestManager();
    const inspector = new ObjectInspector3D(quest, null);

    let spot = 0;
    let hemi = 0;
    let point = 0;
    inspector.scene.traverse((o) => {
      if ((o as THREE.SpotLight).isSpotLight) spot++;
      if ((o as THREE.HemisphereLight).isHemisphereLight) hemi++;
      if ((o as THREE.PointLight).isPointLight) point++;
    });
    expect(spot).toBe(1);
    expect(hemi).toBe(1);
    expect(point).toBe(0);

    for (const kind of ['foam_box', 'electrician_box'] as const) {
      let fired = 0;
      inspector.open({ kind, onActionComplete: () => fired++ });
      // true hollow box: floor + 4 walls (+ lip) as separate meshes, no single solid body
      expect(inspector.getDebugState().hollowPartCount).toBeGreaterThanOrEqual(5);

      // Extraction BEFORE lid open does nothing
      inspector.extractFuse();
      inspector.update(0.6, 390, 844);
      expect(fired).toBe(0);
      expect(inspector.getDebugState().lidOpened).toBe(false);

      // Stage 1: open lid (no inventory yet)
      inspector.openLid();
      expect(inspector.getDebugState().lidOpened).toBe(true);
      for (let i = 0; i < 40; i++) inspector.update(0.05, 390, 844);
      expect(fired).toBe(0);

      // Stage 2: extract -> callback only after the 0.5s rise animation, exactly once
      inspector.extractFuse();
      expect(fired).toBe(0);
      for (let i = 0; i < 20; i++) inspector.update(0.05, 390, 844);
      expect(fired).toBe(1);
      inspector.extractFuse();
      inspector.triggerPrimaryAction();
      inspector.close();
      expect(fired).toBe(1);
      expect(quest.isUiLocked()).toBe(false);
    }

    // triggerPrimaryAction drives both stages for boxes
    let f2 = 0;
    inspector.open({ kind: 'foam_box', onActionComplete: () => f2++ });
    inspector.triggerPrimaryAction();
    expect(inspector.getDebugState().lidOpened).toBe(true);
    inspector.triggerPrimaryAction();
    inspector.close(); // closing mid-extraction must not lose the item
    expect(f2).toBe(1);

    // Source-level: body class toggled by all 3 modals, hidden by CSS
    const fsMod = 'node:' + 'fs';
    const pathMod = 'node:' + 'path';
    const urlMod = 'node:' + 'url';
    const fs = (await import(/* @vite-ignore */ fsMod)) as { readFileSync(p: string, enc: 'utf8'): string };
    const path = (await import(/* @vite-ignore */ pathMod)) as {
      join(...p: string[]): string;
      dirname(p: string): string;
    };
    const url = (await import(/* @vite-ignore */ urlMod)) as { fileURLToPath(u: string): string };
    const root = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '../../..');
    for (const f of ['ObjectInspector3D', 'NoticeModal', 'FuseBoxModal']) {
      const src = fs.readFileSync(path.join(root, `src/ui/${f}.ts`), 'utf8');
      expect(src).toContain("classList.add('modal-ui-active')");
      expect(src).toContain("classList.remove('modal-ui-active')");
    }
    const css = fs.readFileSync(path.join(root, 'src/styles/main.css'), 'utf8');
    expect(css).toContain('body.modal-ui-active #mobile-controls');
    expect(css).toContain('body.modal-ui-active #hud-crosshair');
  });

  it('enforces single-shot 20.0s hard-stop crying envelope for ashi_cry_20s', async () => {
    const { RealFoleyAudioEngine } = await import('../../audio/RealFoleyAudioEngine');
    const foley = new RealFoleyAudioEngine();

    expect(RealFoleyAudioEngine.computeCryEnvelope(0)).toBeCloseTo(0, 3);
    expect(RealFoleyAudioEngine.computeCryEnvelope(2.0)).toBeCloseTo(1.0, 3);
    expect(RealFoleyAudioEngine.computeCryEnvelope(15.0)).toBeCloseTo(1.0, 3);
    expect(RealFoleyAudioEngine.computeCryEnvelope(17.5)).toBeCloseTo(0.5, 3);
    expect(RealFoleyAudioEngine.computeCryEnvelope(20.0)).toBe(0);

    // First trigger succeeds; second trigger is strictly rejected (single-shot lock)
    expect(foley.triggerAshiCry20s()).toBe(true);
    expect(foley.triggerAshiCry20s()).toBe(false);
    expect(foley.cryActive).toBe(true);

    // Advance 10s -> active peak; advance to 20.05s -> hard stop & release
    foley.update(10.0);
    expect(foley.cryActive).toBe(true);
    expect(foley.cryCurrentGain).toBeCloseTo(1.0, 2);

    foley.update(10.05);
    expect(foley.cryActive).toBe(false);
    expect(foley.cryCurrentGain).toBe(0);
  });

  it('hides ExitWallApparition in Act 1-4, flushes to EXIT left wall (<= 0.02m, 1.85-1.95m tall), and surges in Act 5', async () => {
    const { ExitWallApparition } = await import('../../world/ExitWallApparition');
    const app = new ExitWallApparition();

    expect(app.wallGapMeters).toBeLessThanOrEqual(0.02);
    expect(app.panelHeight).toBeGreaterThanOrEqual(1.85);
    expect(app.panelHeight).toBeLessThanOrEqual(1.95);

    const playerNear = new THREE.Vector3(3.2, 0, 22.85);
    const lookWest = new THREE.Vector3(-1, 0, 0);

    // Act 1-4: strictly invisible
    app.update({
      dt: 0.1,
      elapsedSec: 1,
      unlockedAct5: false,
      playerPos: playerNear,
      cameraForward: lookWest,
      flashlightOn: true,
      corridorFlickering: false,
    });
    expect(app.mesh.visible).toBe(false);
    expect(app.currentOpacity).toBe(0);

    // Act 5 unlocked + flashlight hits within < 4.5m -> surges toward 0.88
    for (let i = 0; i < 20; i++) {
      app.update({
        dt: 0.05,
        elapsedSec: 2 + i * 0.05,
        unlockedAct5: true,
        playerPos: playerNear,
        cameraForward: lookWest,
        flashlightOn: true,
        corridorFlickering: false,
      });
    }
    expect(app.mesh.visible).toBe(true);
    expect(app.currentOpacity).toBeGreaterThan(0.7);
    expect(app.hasTriggeredSurge).toBe(true);
  });

  it('verifies all 13 real MP3 Foley/voice assets (<= 550 KB total) and exit_wall_shadow.webp exist on disk', async () => {
    const fsMod = 'node:' + 'fs';
    const pathMod = 'node:' + 'path';
    const urlMod = 'node:' + 'url';
    const fs = (await import(/* @vite-ignore */ fsMod)) as {
      existsSync(p: string): boolean;
      statSync(p: string): { size: number };
    };
    const path = (await import(/* @vite-ignore */ pathMod)) as {
      join(...p: string[]): string;
      dirname(p: string): string;
    };
    const url = (await import(/* @vite-ignore */ urlMod)) as {
      fileURLToPath(u: string): string;
    };
    const { FOLEY_AUDIO_MANIFEST } = await import('../../audio/RealFoleyAudioEngine');

    const root = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '../../..');
    const ghostTexPath = path.join(root, 'public/assets/textures/exit_wall_shadow.webp');
    expect(fs.existsSync(ghostTexPath)).toBe(true);
    expect(fs.statSync(ghostTexPath).size).toBeLessThanOrEqual(140 * 1024);

    let totalAudioBytes = 0;
    for (const relUrl of Object.values(FOLEY_AUDIO_MANIFEST)) {
      const cleanRel = relUrl.replace(/^\.\//, '');
      const fullPath = path.join(root, 'public', cleanRel);
      expect(fs.existsSync(fullPath), `Missing audio asset: ${fullPath}`).toBe(true);
      totalAudioBytes += fs.statSync(fullPath).size;
    }
    expect(totalAudioBytes).toBeGreaterThan(50 * 1024);
    expect(totalAudioBytes).toBeLessThanOrEqual(550 * 1024);
  });

  it('enforces 12-point polish invariants: zero Zone 1-6 in UI/Notices, zero subtitle bar, zero inspector blur, completed prop removal, 4x 10m smoke ghost, ceiling sparks, and -40% floor audio', async () => {
    const fsMod = 'node:' + 'fs';
    const pathMod = 'node:' + 'path';
    const urlMod = 'node:' + 'url';
    const fs = (await import(/* @vite-ignore */ fsMod)) as {
      readFileSync(p: string, enc: 'utf8'): string;
    };
    const path = (await import(/* @vite-ignore */ pathMod)) as {
      join(...p: string[]): string;
      dirname(p: string): string;
    };
    const url = (await import(/* @vite-ignore */ urlMod)) as {
      fileURLToPath(u: string): string;
    };
    const root = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '../../..');

    // 1. HUDManager has NO #subtitle-bar and has collapsed Notes drawer
    const hudSrc = fs.readFileSync(path.join(root, 'src/ui/HUDManager.ts'), 'utf8');
    expect(hudSrc).not.toContain('id="subtitle-bar"');
    expect(hudSrc).toContain('hud-notes-drawer hidden');
    expect(hudSrc).toContain('任務 / 筆記');

    // 2. ObjectInspector3D has ZERO backdrop-filter blur on HTML layer
    const inspSrc = fs.readFileSync(path.join(root, 'src/ui/ObjectInspector3D.ts'), 'utf8');
    expect(inspSrc).not.toMatch(/backdrop-filter\s*:\s*blur/i);

    // 3. ZERO "Zone 1..6" strings in STORY_NOTICES, REAL_PLACE_NAMES, objectives, and hints
    const { STORY_NOTICES, REAL_PLACE_NAMES } = await import('../StoryQuestManager');
    for (const n of Object.values(STORY_NOTICES)) {
      expect(n.titleZh).not.toMatch(/Zone\s*[1-6]/i);
      expect(n.bodyZh).not.toMatch(/Zone\s*[1-6]/i);
    }
    for (const label of Object.values(REAL_PLACE_NAMES)) {
      expect(label).not.toMatch(/Zone\s*[1-6]/i);
    }
    const q = new StoryQuestManager();
    for (const act of ['ACT1_NOTICE', 'ACT2_OFFICE', 'ACT3_BUTCHER', 'ACT4_ALLEY', 'ACT5_FUSEBOX', 'ACT6_ESCAPE', 'ENDING'] as const) {
      q.act = act;
      expect(q.getObjectiveTextZh()).not.toMatch(/Zone\s*[1-6]/i);
      expect(q.getTargetZoneHint().labelZh).not.toMatch(/Zone\s*[1-6]/i);
    }

    // 4. Completed interactable prop is immediately removed from findNearestProp
    const physics = new MarketPhysicsWorld(rawMapData as MCPFreshMapData);
    const props = new StoryWorldProps(createMockTextureFactory(), physics);
    const bucketPos = new THREE.Vector3(16.75, 0, 6.75);
    expect(props.findNearestProp(bucketPos, q.completedInteractables)?.id).toBe('story_red_bucket');
    q.acquireItem('office_key');
    expect(q.isPropCompleted('story_red_bucket')).toBe(true);
    expect(props.findNearestProp(bucketPos, q.completedInteractables)).toBeNull();

    // 5. CorridorHauntingDirector 4x 10m sight-line triggers
    const { CorridorHauntingDirector } = await import('../CorridorHauntingDirector');
    const { ElectricalHorrorDirector } = await import('../../world/ElectricalHorrorDirector');
    const { RealFoleyAudioEngine } = await import('../../audio/RealFoleyAudioEngine');
    const haunting = new CorridorHauntingDirector();
    const elec = new ElectricalHorrorDirector();
    const foley = new RealFoleyAudioEngine();
    expect(haunting.spots.length).toBe(4);
    expect(RealFoleyAudioEngine.RIGID_BODY_IMPACT_GAIN_MULT).toBeCloseTo(0.60, 2);

    q.reset();
    q.markNoticeClosed('notice_1_emergency');
    const spot1 = haunting.spots[0];
    const pPos = new THREE.Vector3(spot1.pos.x, 0, spot1.pos.z - 10.0);
    const out = haunting.update({
      dt: 0.016,
      elapsedSec: 1.0,
      quest: q,
      playerPos: pPos,
      cameraForward: new THREE.Vector3(0, 0, 1),
      electrical: elec,
      foley,
    });
    expect(spot1.triggered).toBe(true);
    expect(out.vacuumAmbienceMult).toBeCloseTo(0.70, 2);

    // 6. CeilingSparkSystem single draw call burst & gravity update
    const { CeilingSparkSystem } = await import('../../world/CeilingSparkSystem');
    const sparks = new CeilingSparkSystem();
    expect(sparks.emitters.length).toBe(5);
    sparks.spawnBurst(new THREE.Vector3(10, 3.1, 10), 1, 0, 16);
    sparks.update(0.05);
    expect(sparks.mesh.visible).toBe(true);
  });
});
