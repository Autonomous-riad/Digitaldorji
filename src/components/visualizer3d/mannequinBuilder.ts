import * as THREE from 'three';
import { createLoftedShell, LoftRing } from './geometryHelpers';

export type MannequinProfile = 'men-upper' | 'women-upper' | 'kids-upper' | 'lower-trouser';

/**
 * Generates an oatmeal-linen woven CanvasTexture for the bespoke tailor dress form.
 */
function createLinenFormTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#D9D0C1';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(130, 118, 102, 0.14)' : 'rgba(255, 250, 240, 0.14)';
    ctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 2) {
    ctx.fillStyle = x % 4 === 0 ? 'rgba(120, 108, 92, 0.12)' : 'rgba(255, 250, 240, 0.1)';
    ctx.fillRect(x, 0, 1, size);
  }

  // Subtle tailor vertical princess/center seam guidelines
  ctx.strokeStyle = 'rgba(110, 96, 80, 0.35)';
  ctx.setLineDash([4, 3]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a soft radial studio contact shadow texture.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(5, 8, 14, 0.72)');
  grad.addColorStop(0.45, 'rgba(8, 12, 20, 0.38)');
  grad.addColorStop(0.8, 'rgba(10, 15, 24, 0.12)');
  grad.addColorStop(1, 'rgba(10, 15, 24, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the static dark atelier floor disc + contact shadow grounded at y = 0.
 */
export function buildAtelierStageFloor(): THREE.Group {
  const group = new THREE.Group();

  // Subtle dark architectural floor surface
  const floorGeo = new THREE.CircleGeometry(4.2, 64);
  const floorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#161E2C'),
    roughness: 0.92,
    metalness: 0.06,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  group.add(floor);

  // Soft radial contact shadow directly beneath the pedestal (offset +0.004 to prevent z-fighting)
  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(1.7, 1.7);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.75,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.004;
  group.add(shadowPlane);

  return group;
}

/**
 * Builds a realistic bespoke tailor mannequin dress form on a walnut & brushed-brass pedestal.
 * Grounded cleanly at y = 0.
 */
export function buildTailorMannequin(
  profile: MannequinProfile,
  maxAnisotropy: number
): THREE.Group {
  const root = new THREE.Group();

  // --- Shared Atelier Materials ---
  const linenTex = createLinenFormTexture(maxAnisotropy);
  const linenMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: linenTex,
    roughness: 0.88,
    metalness: 0.0,
    sheen: 0.35,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color('#F3ECE0'),
  });

  const walnutMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#3B2618'),
    roughness: 0.34,
    metalness: 0.05,
    clearcoat: 0.38,
    clearcoatRoughness: 0.28,
  });

  const brassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#C59B49'),
    metalness: 0.92,
    roughness: 0.24,
    clearcoat: 0.25,
  });

  const slateBaseMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1E2636'),
    roughness: 0.45,
    metalness: 0.25,
  });

  // --- 1. Weighted Stepped Circular Atelier Pedestal (Flush on y = 0) ---
  const baseOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.045, 48), slateBaseMat);
  baseOuter.position.y = 0.0225;
  baseOuter.receiveShadow = true;
  baseOuter.castShadow = true;
  root.add(baseOuter);

  const baseWood = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.036, 48), walnutMat);
  baseWood.position.y = 0.062;
  baseWood.receiveShadow = true;
  baseWood.castShadow = true;
  root.add(baseWood);

  const brassRim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.007, 12, 48), brassMat);
  brassRim.rotation.x = Math.PI / 2;
  brassRim.position.y = 0.046;
  root.add(brassRim);

  // Brass flange collar at center of pedestal
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.072, 0.045, 24), brassMat);
  flange.position.y = 0.1;
  flange.castShadow = true;
  root.add(flange);

  // --- 2. Vertical Brushed-Brass Stand Rod ---
  const isLower = profile === 'lower-trouser';
  const isKids = profile === 'kids-upper';
  const poleHeight = isLower ? 1.48 : isKids ? 1.18 : 1.24;

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, poleHeight, 20), brassMat);
  pole.position.y = 0.08 + poleHeight * 0.5;
  pole.castShadow = true;
  root.add(pole);

  if (isLower) {
    // --- Lower-Body Trouser / Pajama Tailor Pelvis Form + Brass Waist Bar ---
    const pelvisRings: LoftRing[] = [
      { y: 1.66, rx: 0.19, rz: 0.125 },
      { y: 1.58, rx: 0.21, rz: 0.135 },
      { y: 1.46, rx: 0.245, rz: 0.155, zOffset: -0.01 },
      { y: 1.34, rx: 0.235, rz: 0.15 },
    ];
    const pelvisGeo = createLoftedShell(pelvisRings, { radialSegments: 36 });
    const pelvis = new THREE.Mesh(pelvisGeo, linenMat);
    pelvis.castShadow = true;
    pelvis.receiveShadow = true;
    root.add(pelvis);

    // Top walnut waist cap & brass finial knob
    const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.19, 0.026, 32), walnutMat);
    topCap.scale.set(1, 1, 0.66);
    topCap.position.y = 1.67;
    root.add(topCap);

    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.032, 20, 16), brassMat);
    knob.position.y = 1.71;
    root.add(knob);

    return root;
  }

  // --- 3. Sculpted Upper-Body Linen Dress Form (Men / Women / Kids) ---
  let torsoRings: LoftRing[];
  let neckY: number;
  let neckR: number;
  let hipBottomY: number;

  if (profile === 'women-upper') {
    neckY = 1.88;
    neckR = 0.082;
    hipBottomY = 1.08;
    torsoRings = [
      { y: 1.88, rx: 0.084, rz: 0.078 },
      { y: 1.80, rx: 0.205, rz: 0.115 }, // Delicate shoulders
      { y: 1.70, rx: 0.212, rz: 0.138, zOffset: 0.015 }, // Upper chest
      { y: 1.60, rx: 0.222, rz: 0.158, zOffset: 0.026 }, // Bust fullness
      { y: 1.47, rx: 0.174, rz: 0.122, zOffset: 0.008 }, // Underbust / ribcage
      { y: 1.36, rx: 0.162, rz: 0.116, zOffset: 0.004 }, // Hourglass waist
      { y: 1.22, rx: 0.222, rz: 0.152, zOffset: -0.008 }, // Hip curve
      { y: 1.08, rx: 0.225, rz: 0.154, zOffset: -0.008 }, // Base
    ];
  } else if (profile === 'kids-upper') {
    neckY = 1.68;
    neckR = 0.072;
    hipBottomY = 1.06;
    torsoRings = [
      { y: 1.68, rx: 0.074, rz: 0.07 },
      { y: 1.61, rx: 0.172, rz: 0.105 },
      { y: 1.48, rx: 0.176, rz: 0.118, zOffset: 0.006 },
      { y: 1.33, rx: 0.164, rz: 0.112 },
      { y: 1.18, rx: 0.178, rz: 0.122 },
      { y: 1.06, rx: 0.178, rz: 0.122 },
    ];
  } else {
    // Men's athletic tailor dress form
    neckY = 1.92;
    neckR = 0.095;
    hipBottomY = 1.08;
    torsoRings = [
      { y: 1.92, rx: 0.096, rz: 0.09 },
      { y: 1.83, rx: 0.258, rz: 0.132 }, // Broad tailored shoulders
      { y: 1.71, rx: 0.248, rz: 0.154, zOffset: 0.012 }, // Full chest
      { y: 1.56, rx: 0.224, rz: 0.144, zOffset: 0.008 }, // Mid torso
      { y: 1.40, rx: 0.204, rz: 0.134, zOffset: 0.004 }, // Tapered waist
      { y: 1.24, rx: 0.214, rz: 0.14, zOffset: -0.004 }, // Upper hip
      { y: 1.08, rx: 0.216, rz: 0.142, zOffset: -0.004 }, // Base
    ];
  }

  const formGeo = createLoftedShell(torsoRings, { radialSegments: 42 });
  const formMesh = new THREE.Mesh(formGeo, linenMat);
  formMesh.castShadow = true;
  formMesh.receiveShadow = true;
  root.add(formMesh);

  // Sculpted Bottom Cap + Walnut Collar Base Plate
  const bottomRing = torsoRings[torsoRings.length - 1];
  const bottomCap = new THREE.Mesh(new THREE.CylinderGeometry(bottomRing.rx, bottomRing.rx * 0.96, 0.025, 36), walnutMat);
  bottomCap.scale.set(1, 1, bottomRing.rz / bottomRing.rx);
  bottomCap.position.set(0, hipBottomY - 0.005, bottomRing.zOffset ?? 0);
  root.add(bottomCap);

  // Neck linen cylinder rising softly above shoulders
  const neckCyl = new THREE.Mesh(new THREE.CylinderGeometry(neckR * 0.88, neckR * 0.98, 0.095, 28), linenMat);
  neckCyl.position.y = neckY + 0.045;
  neckCyl.castShadow = true;
  root.add(neckCyl);

  // Turned Walnut Neck Cap & Sculpted Atelier Finial (LatheGeometry)
  const finialPts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(neckR * 0.94, 0.0),
    new THREE.Vector2(neckR * 0.98, 0.02),
    new THREE.Vector2(neckR * 0.72, 0.042),
    new THREE.Vector2(neckR * 0.36, 0.056),
    new THREE.Vector2(neckR * 0.52, 0.088),
    new THREE.Vector2(neckR * 0.44, 0.118),
    new THREE.Vector2(neckR * 0.18, 0.14),
    new THREE.Vector2(0.001, 0.148),
  ];
  const finialGeo = new THREE.LatheGeometry(finialPts, 32);
  const finial = new THREE.Mesh(finialGeo, walnutMat);
  finial.position.y = neckY + 0.09;
  finial.castShadow = true;
  root.add(finial);

  // Brushed-brass collar bezel ring below the wooden finial
  const neckBrass = new THREE.Mesh(new THREE.TorusGeometry(neckR * 0.94, 0.0065, 10, 32), brassMat);
  neckBrass.rotation.x = Math.PI / 2;
  neckBrass.position.y = neckY + 0.092;
  root.add(neckBrass);

  return root;
}
