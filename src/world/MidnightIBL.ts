import * as THREE from 'three';

/**
 * Generates a prefiltered midnight indoor wet-market Image-Based Lighting (IBL) environment map
 * via `THREE.PMREMGenerator` so brushed 304 stainless steel counters, chrome cold-room latches,
 * wet ceramic tiles, foggy glass showcases, and raw meat/fish wet membranes exhibit physically
 * grounded specular Fresnel reflections without loading external .hdr files.
 */
export function buildMidnightMarketEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#070A0F');

  // Dark concrete ceiling dome + damp warm-grey floor hemisphere
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(20, 24, 16),
    new THREE.MeshBasicMaterial({
      color: '#0B1017',
      side: THREE.BackSide,
    })
  );
  envScene.add(skyDome);

  const floorBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 36),
    new THREE.MeshBasicMaterial({ color: '#141311' })
  );
  floorBounce.rotation.x = -Math.PI / 2;
  floorBounce.position.y = -2.2;
  envScene.add(floorBounce);

  // Signature distant MCP Fresh midnight emissive reflection strips (subtle specular catchlights!)
  const strips: Array<{ pos: [number, number, number]; size: [number, number, number]; color: string }> = [
    { pos: [0, 3.2, -9.5], size: [5.2, 1.1, 0.2], color: '#1458CC' },   // Electric-blue Tri-Screen TCL glow
    { pos: [-9.0, 2.4, 2.5], size: [0.3, 0.8, 4.2], color: '#9E2258' }, // Butcher magenta heat-lamp reflection
    { pos: [9.0, 2.3, 3.0], size: [0.3, 0.9, 4.0], color: '#8C581E' },  // Roast arcade warm amber glow
    { pos: [-3.5, 2.6, 9.5], size: [2.8, 0.7, 0.3], color: '#158A74' }, // Plant-room teal cage glow
    { pos: [5.0, 2.8, -6.0], size: [2.4, 0.4, 0.3], color: '#4B5B78' }, // Distant shop lightbox strip
  ];

  for (const s of strips) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(s.size[0], s.size[1], s.size[2]),
      new THREE.MeshBasicMaterial({ color: s.color })
    );
    m.position.set(s.pos[0], s.pos[1], s.pos[2]);
    envScene.add(m);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();

  // Dispose temporary envScene geometries & materials
  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (obj.material instanceof THREE.Material) obj.material.dispose();
    }
  });

  return rt.texture;
}
