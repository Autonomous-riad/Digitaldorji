import * as THREE from 'three';
import { StitchingSpecifications } from '../../types/tailor';
import { FabricMaterialBundle, createMonogramDecalMaterial } from './fabricTextures';
import {
  createLoftedShell,
  createTailoredSleeve,
  createButtonMesh,
  createCollarAssembly,
  LoftRing,
} from './geometryHelpers';

export interface Garment3DContext {
  customizations: Record<string, string>;
  stitchingSpecs: StitchingSpecifications;
  materials: FabricMaterialBundle;
  isDarkCloth: boolean;
  isKids: boolean;
  maxAnisotropy: number;
}

/**
 * Adds a crisp 3D embroidered monogram decal at the customer's chosen placement.
 */
export function attachMonogram3D(
  group: THREE.Group,
  ctx: Garment3DContext,
  anchors: {
    chest_pocket: { pos: [number, number, number]; rot?: [number, number, number]; scale?: number };
    left_cuff: { pos: [number, number, number]; rot?: [number, number, number]; scale?: number };
    collar_inner: { pos: [number, number, number]; rot?: [number, number, number]; scale?: number };
    shirt_tail: { pos: [number, number, number]; rot?: [number, number, number]; scale?: number };
  }
): void {
  const mat = createMonogramDecalMaterial(ctx.stitchingSpecs, ctx.isDarkCloth, ctx.maxAnisotropy);
  if (!mat) return;

  const placement = (ctx.stitchingSpecs.monogramPlacement || 'left_cuff') as keyof typeof anchors;
  const anchor = anchors[placement] ?? anchors.chest_pocket;
  const sc = anchor.scale ?? 0.088;

  const geo = new THREE.PlaneGeometry(sc, sc * 0.5);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(anchor.pos[0], anchor.pos[1], anchor.pos[2]);
  if (anchor.rot) {
    mesh.rotation.set(anchor.rot[0], anchor.rot[1], anchor.rot[2]);
  }
  mesh.renderOrder = 3;
  group.add(mesh);
}

/**
 * 1. FORMAL SHIRT 3D — Full collars, sleeves/cuffs, pockets, plackets, buttons, fit sculpting, and monogram.
 */
export function buildFormalShirt3D(ctx: Garment3DContext): THREE.Group {
  const group = new THREE.Group();
  const c = ctx.customizations;
  const m = ctx.materials;

  const collarStyle = c['collar_style'] || 'pointed_classic';
  const sleeveStyle = c['sleeve_length_style'] || 'full_sleeve_round_cuff';
  const pocketStyle = c['pocket_style'] || 'single_patch_pocket';
  const fitStyle = c['fit_style'] || 'smart_slim';
  const buttonType = c['button_type'] || 'mop_white_pearl';

  // Fit silhouette sculpting factors
  const waistMult = fitStyle === 'smart_slim' ? 0.93 : fitStyle === 'comfort_loose' ? 1.11 : 1.02;
  const chestMult = fitStyle === 'smart_slim' ? 0.98 : fitStyle === 'comfort_loose' ? 1.08 : 1.02;
  const drapeWave = fitStyle === 'comfort_loose' ? 0.011 : fitStyle === 'regular_classic' ? 0.005 : 0.002;

  // Anatomical Shirt Torso Shell (draped cleanly over men's mannequin)
  const torsoRings: LoftRing[] = [
    { y: 1.91, rx: 0.112, rz: 0.104 },
    { y: 1.83, rx: 0.278 * chestMult, rz: 0.146 }, // Shoulders
    { y: 1.71, rx: 0.264 * chestMult, rz: 0.168, zOffset: 0.014 }, // Chest
    { y: 1.56, rx: 0.238 * waistMult, rz: 0.156, zOffset: 0.01, waveAmp: drapeWave * 0.6, waveFreq: 8 },
    { y: 1.38, rx: 0.218 * waistMult, rz: 0.146, zOffset: 0.006, waveAmp: drapeWave, waveFreq: 8 },
    { y: 1.22, rx: 0.232 * waistMult, rz: 0.154, zOffset: 0.002, waveAmp: drapeWave * 1.1, waveFreq: 8 },
    {
      y: 1.06,
      rx: 0.244 * waistMult,
      rz: 0.158,
      frontDip: 0.055,
      backDip: 0.06,
      waveAmp: drapeWave * 1.2,
      waveFreq: 8,
    },
  ];
  const torsoGeo = createLoftedShell(torsoRings, { radialSegments: 52, uvTileX: 2.0, uvTileY: 2.2 });
  const torsoMesh = new THREE.Mesh(torsoGeo, m.cloth);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  group.add(torsoMesh);

  // Back Yoke Seam Detail (visible when rotated to Back!)
  const yokeGeo = new THREE.TorusGeometry(0.245 * chestMult, 0.003, 6, 28, Math.PI * 0.72);
  const yoke = new THREE.Mesh(yokeGeo, m.stitch);
  yoke.rotation.x = Math.PI / 2;
  yoke.rotation.z = Math.PI * 1.14;
  yoke.scale.set(1, 0.58, 1);
  yoke.position.set(0, 1.74, -0.02);
  group.add(yoke);

  // Back Tailored Darts for Smart Slim Fit
  if (fitStyle === 'smart_slim') {
    for (const side of [-1, 1] as const) {
      const dartCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.09, 1.62, -0.148),
        new THREE.Vector3(side * 0.085, 1.42, -0.142),
        new THREE.Vector3(side * 0.095, 1.20, -0.148),
      ]);
      const dartMesh = new THREE.Mesh(new THREE.TubeGeometry(dartCurve, 12, 0.0028, 6, false), m.stitch);
      group.add(dartMesh);
    }
  }

  // Sculpted Center Placket Strip
  const isConcealed = buttonType === 'concealed_placket';
  const placketCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.88, 0.114),
    new THREE.Vector3(0, 1.71, 0.184),
    new THREE.Vector3(0, 1.50, 0.168),
    new THREE.Vector3(0, 1.28, 0.159),
    new THREE.Vector3(0, 1.02, 0.163),
  ]);
  const placketPoints = placketCurve.getPoints(16);
  for (let i = 0; i < placketPoints.length - 1; i++) {
    const pA = placketPoints[i];
    const pB = placketPoints[i + 1];
    const segLen = pA.distanceTo(pB);
    const segMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.044, segLen + 0.006, 0.011),
      m.clothAccent
    );
    segMesh.position.copy(pA).lerp(pB, 0.5);
    segMesh.lookAt(pB);
    segMesh.rotateX(Math.PI / 2);
    segMesh.castShadow = true;
    group.add(segMesh);
  }

  // Front Placket Buttons (hidden when concealed fly placket is chosen)
  if (!isConcealed) {
    const btnT = [0.14, 0.28, 0.42, 0.56, 0.70, 0.84];
    btnT.forEach((t) => {
      const p = placketCurve.getPoint(t);
      const btn = createButtonMesh(0.012, m.hardware);
      btn.position.set(p.x, p.y, p.z + 0.008);
      group.add(btn);
    });
  }

  // Collar Assembly
  const collar = createCollarAssembly(
    collarStyle,
    0.106,
    1.90,
    0.004,
    m.cloth,
    m.clothAccent,
    m.piping,
    m.hardware
  );
  group.add(collar);

  // Pockets (Left Chest / Welt / Jetted Flap / Double Utility / Clean Front)
  const addChestPocket = (side: 1 | -1, kind: string) => {
    const px = side * 0.112 * chestMult;
    const py = 1.615;
    const pz = 0.168;
    const pGroup = new THREE.Group();
    pGroup.position.set(px, py, pz);
    pGroup.rotation.y = side * 0.32;

    if (kind === 'welt_pocket') {
      const welt = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.018, 0.009), m.clothAccent);
      welt.position.y = 0.045;
      pGroup.add(welt);
      const slitLine = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.004, 0.011), m.stitch);
      slitLine.position.y = 0.036;
      pGroup.add(slitLine);
    } else {
      // Classic beveled pentagonal patch pocket
      const pShape = new THREE.Shape();
      pShape.moveTo(-0.055, 0.055);
      pShape.lineTo(0.055, 0.055);
      pShape.lineTo(0.055, -0.048);
      pShape.lineTo(0, -0.068);
      pShape.lineTo(-0.055, -0.048);
      pShape.closePath();

      const pGeo = new THREE.ExtrudeGeometry(pShape, {
        depth: 0.008,
        bevelEnabled: true,
        bevelThickness: 0.002,
        bevelSize: 0.002,
        bevelSegments: 2,
      });
      const pMesh = new THREE.Mesh(pGeo, m.clothAccent);
      pMesh.castShadow = true;
      pGroup.add(pMesh);

      if (kind === 'jetted_flap_pocket' || kind === 'double_utility_flaps') {
        const fShape = new THREE.Shape();
        fShape.moveTo(-0.057, 0.058);
        fShape.lineTo(0.057, 0.058);
        fShape.lineTo(0.055, 0.025);
        fShape.lineTo(0, 0.008);
        fShape.lineTo(-0.055, 0.025);
        fShape.closePath();
        const fGeo = new THREE.ExtrudeGeometry(fShape, {
          depth: 0.009,
          bevelEnabled: true,
          bevelThickness: 0.002,
          bevelSize: 0.002,
          bevelSegments: 2,
        });
        const fMesh = new THREE.Mesh(fGeo, m.cloth);
        fMesh.position.z = 0.006;
        fMesh.castShadow = true;
        pGroup.add(fMesh);

        const fBtn = createButtonMesh(0.0095, m.hardware);
        fBtn.position.set(0, 0.024, 0.019);
        pGroup.add(fBtn);
      }
    }

    group.add(pGroup);
  };

  if (pocketStyle === 'single_patch_pocket' || pocketStyle === 'welt_pocket' || pocketStyle === 'jetted_flap_pocket') {
    addChestPocket(1, pocketStyle);
  } else if (pocketStyle === 'double_utility_flaps') {
    addChestPocket(1, pocketStyle);
    addChestPocket(-1, pocketStyle);
  }

  // Sleeves & Cuffs
  const isHalf = sleeveStyle === 'half_sleeve_folded';
  const isThreeQuarter = sleeveStyle === 'three_quarter_sleeve';
  const isRollup = sleeveStyle === 'rollup_tab_sleeve';
  const sleeveLen = isHalf ? 0.31 : isThreeQuarter || isRollup ? 0.50 : 0.69;
  const endR = isHalf ? 0.072 : isThreeQuarter || isRollup ? 0.062 : 0.052;
  const cuffStyle =
    sleeveStyle === 'full_sleeve_french_cuff'
      ? 'french_cuff'
      : sleeveStyle === 'full_sleeve_angled_cuff'
      ? 'angled_cuff'
      : sleeveStyle === 'half_sleeve_folded'
      ? 'folded'
      : sleeveStyle === 'rollup_tab_sleeve'
      ? 'rollup_tab'
      : sleeveStyle === 'three_quarter_sleeve'
      ? 'folded'
      : 'round_cuff';

  for (const side of [-1, 1] as const) {
    const sleeve = createTailoredSleeve({
      side,
      shoulderX: 0.258 * chestMult,
      shoulderY: 1.79,
      shoulderZ: 0.005,
      length: sleeveLen,
      topRadius: 0.088,
      endRadius: endR,
      angleOut: 0.22,
      forwardCurve: isHalf ? 0.02 : 0.07,
      material: m.cloth,
      cuffMaterial: m.clothAccent,
      hardwareMaterial: m.hardware,
      cuffStyle,
    });
    group.add(sleeve);
  }

  // 3D Embroidered Monogram Anchor
  const cuffEndX = 0.258 * chestMult + sleeveLen * 0.22 + 0.04;
  const cuffEndY = 1.79 - sleeveLen + 0.045;
  attachMonogram3D(group, ctx, {
    chest_pocket: { pos: [0.116 * chestMult, 1.62, 0.184], rot: [0, 0.32, 0], scale: 0.072 },
    left_cuff: {
      pos: [cuffEndX + 0.012, cuffEndY, (isHalf ? 0.02 : 0.07) + endR + 0.012],
      rot: [0, 0.35, -0.18],
      scale: 0.065,
    },
    collar_inner: { pos: [0, 1.94, -0.096], rot: [0, 0, 0], scale: 0.064 },
    shirt_tail: { pos: [0.115 * waistMult, 1.11, 0.158], rot: [0, 0.34, 0], scale: 0.072 },
  });

  return group;
}

/**
 * 2. PANJABI / KURTA 3D (Adult & Kids) — Mandarin/Angrakha collars, plackets, zari embroidery, side slits, pockets, sleeves.
 */
export function buildPanjabi3D(ctx: Garment3DContext): THREE.Group {
  const group = new THREE.Group();
  const c = ctx.customizations;
  const m = ctx.materials;
  const kidsScale = ctx.isKids ? 0.8 : 1.0;

  const collarType = c['collar_type'] || c['kids_collar'] || 'standard_standing';
  const placketDesign = c['placket_design'] || 'standard_hidden';
  const sleeveStyle = c['sleeve_style'] || c['kids_sleeve'] || 'full_regular_straight';
  const lengthCut = c['length_cut'] || 'regular_knee_jhul';
  const pocketOpts = c['pocket_options'] || 'both_side_deep';
  const fitStyle = c['fit_style'] || 'regular_classic';

  const waistMult = fitStyle === 'smart_slim' ? 0.94 : fitStyle === 'comfort_loose' ? 1.12 : 1.03;
  const hemY =
    lengthCut === 'modern_short' ? 0.84 : lengthCut === 'royal_long_calf' ? 0.46 : 0.64;

  const topY = ctx.isKids ? 1.67 : 1.91;
  const shY = ctx.isKids ? 1.60 : 1.83;

  const torsoRings: LoftRing[] = [
    { y: topY, rx: 0.11 * kidsScale, rz: 0.102 * kidsScale },
    { y: shY, rx: 0.275 * kidsScale, rz: 0.145 * kidsScale },
    { y: shY - 0.14 * kidsScale, rx: 0.262 * kidsScale, rz: 0.165 * kidsScale, zOffset: 0.012 },
    { y: shY - 0.34 * kidsScale, rx: 0.236 * waistMult * kidsScale, rz: 0.154 * kidsScale, waveAmp: 0.006, waveFreq: 8 },
    { y: shY - 0.56 * kidsScale, rx: 0.252 * waistMult * kidsScale, rz: 0.162 * kidsScale, waveAmp: 0.01, waveFreq: 10 },
    { y: (shY - 0.56 * kidsScale + hemY) * 0.5, rx: 0.274 * waistMult * kidsScale, rz: 0.172 * kidsScale, waveAmp: 0.014, waveFreq: 10 },
    { y: hemY, rx: 0.292 * waistMult * kidsScale, rz: 0.18 * kidsScale, waveAmp: 0.018, waveFreq: 10 },
  ];

  const bodyGeo = createLoftedShell(torsoRings, {
    radialSegments: 54,
    sideSlitBelowY: hemY + 0.34,
    uvTileX: 2.2,
    uvTileY: 3.0,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, m.cloth);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // Standing / Low / Piping / Angrakha Collar
  const collar = createCollarAssembly(
    collarType,
    0.104 * kidsScale,
    topY - 0.01,
    0.004,
    m.cloth,
    m.clothAccent,
    m.piping,
    m.hardware
  );
  group.add(collar);

  // Chest Placket (Angrakha diagonal wrap OR Center vertical placket with snaps/piping/zari embroidery)
  if (collarType === 'angrakha_overlap') {
    // Asymmetric diagonal wrap flap + side tie tassel
    const wrapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.04 * kidsScale, topY - 0.02, 0.112 * kidsScale),
      new THREE.Vector3(0.06 * kidsScale, shY - 0.13 * kidsScale, 0.172 * kidsScale),
      new THREE.Vector3(0.16 * kidsScale, shY - 0.27 * kidsScale, 0.148 * kidsScale),
    ]);
    const wrapTrim = new THREE.Mesh(new THREE.TubeGeometry(wrapCurve, 20, 0.007, 8, false), m.goldTrim);
    group.add(wrapTrim);

    // Side knot & hanging dori tassel
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 10), m.goldTrim);
    knot.position.set(0.162 * kidsScale, shY - 0.27 * kidsScale, 0.15 * kidsScale);
    group.add(knot);
    for (const dx of [-0.01, 0.01]) {
      const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.007, 0.075, 10), m.goldTrim);
      tassel.position.set(0.162 * kidsScale + dx, shY - 0.315 * kidsScale, 0.152 * kidsScale);
      group.add(tassel);
    }
  } else {
    // Traditional center kurta placket descending to mid-chest
    const pTop = topY - 0.02;
    const pBot = shY - 0.36 * kidsScale;
    const pCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, pTop, 0.11 * kidsScale),
      new THREE.Vector3(0, shY - 0.13 * kidsScale, 0.178 * kidsScale),
      new THREE.Vector3(0, pBot, 0.168 * kidsScale),
    ]);
    const pPts = pCurve.getPoints(10);
    for (let i = 0; i < pPts.length - 1; i++) {
      const len = pPts[i].distanceTo(pPts[i + 1]);
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.048 * kidsScale, len + 0.006, 0.012),
        placketDesign === 'thread_embroidery' ? m.clothAccent : m.clothAccent
      );
      strip.position.copy(pPts[i]).lerp(pPts[i + 1], 0.5);
      strip.lookAt(pPts[i + 1]);
      strip.rotateX(Math.PI / 2);
      group.add(strip);
    }

    if (placketDesign === 'contrast_piping' || placketDesign === 'thread_embroidery') {
      const trimMat = placketDesign === 'thread_embroidery' ? m.goldTrim : m.piping;
      for (const side of [-1, 1] as const) {
        const edgeCurve = new THREE.CatmullRomCurve3(
          pPts.map((pt) => new THREE.Vector3(pt.x + side * 0.026 * kidsScale, pt.y, pt.z + 0.004))
        );
        group.add(new THREE.Mesh(new THREE.TubeGeometry(edgeCurve, 14, 0.004, 6, false), trimMat));
      }
      if (placketDesign === 'thread_embroidery') {
        // Raised ornamental zari diamond embroidery motifs along the chest placket
        for (const t of [0.22, 0.42, 0.62, 0.82]) {
          const pt = pCurve.getPoint(t);
          const motif = new THREE.Mesh(new THREE.OctahedronGeometry(0.013 * kidsScale, 0), m.goldTrim);
          motif.scale.set(1.1, 1.4, 0.35);
          motif.position.set(pt.x, pt.y, pt.z + 0.008);
          group.add(motif);
        }
      }
    }

    if (placketDesign === 'metal_snap_buttons') {
      for (const t of [0.2, 0.42, 0.64, 0.86]) {
        const pt = pCurve.getPoint(t);
        const snap = createButtonMesh(0.013 * kidsScale, m.goldTrim);
        snap.position.set(pt.x, pt.y, pt.z + 0.009);
        group.add(snap);
      }
    }
  }

  // Optional Front Chest Pocket or Hidden Zipper Side Pull
  if (pocketOpts === 'side_and_front') {
    const pMesh = new THREE.Mesh(new THREE.BoxGeometry(0.105 * kidsScale, 0.115 * kidsScale, 0.009), m.clothAccent);
    pMesh.position.set(0.115 * kidsScale, shY - 0.21 * kidsScale, 0.165 * kidsScale);
    pMesh.rotation.y = 0.34;
    group.add(pMesh);
  }
  if (pocketOpts === 'hidden_zipper') {
    const zipPull = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.032, 0.014), m.goldTrim);
    zipPull.position.set(0.252 * waistMult * kidsScale, shY - 0.56 * kidsScale, 0.02);
    group.add(zipPull);
  }

  // Sleeves
  const isHalf = sleeveStyle === 'half_sleeve' || sleeveStyle === 'half_summer';
  const isCufflink = sleeveStyle === 'full_cuff_link';
  const sLen = (isHalf ? 0.31 : 0.69) * kidsScale;

  for (const side of [-1, 1] as const) {
    const sleeve = createTailoredSleeve({
      side,
      shoulderX: 0.255 * kidsScale,
      shoulderY: shY - 0.03 * kidsScale,
      shoulderZ: 0.005,
      length: sLen,
      topRadius: 0.088 * kidsScale,
      endRadius: (isHalf ? 0.072 : isCufflink ? 0.056 : 0.068) * kidsScale,
      angleOut: 0.22,
      forwardCurve: isHalf ? 0.02 : 0.06,
      material: m.cloth,
      cuffMaterial: m.clothAccent,
      hardwareMaterial: m.goldTrim,
      cuffStyle: isCufflink ? 'french_cuff' : 'folded',
    });
    group.add(sleeve);
  }

  // Monogram Placement
  const cuffX = (0.255 + (sLen / kidsScale) * 0.22 + 0.04) * kidsScale;
  attachMonogram3D(group, ctx, {
    chest_pocket: { pos: [0.118 * kidsScale, shY - 0.20 * kidsScale, 0.175 * kidsScale], rot: [0, 0.34, 0], scale: 0.07 },
    left_cuff: { pos: [cuffX, shY - 0.03 * kidsScale - sLen + 0.045, 0.125 * kidsScale], rot: [0, 0.35, -0.18], scale: 0.062 },
    collar_inner: { pos: [0, topY + 0.03, -0.095 * kidsScale], rot: [0, 0, 0], scale: 0.06 },
    shirt_tail: { pos: [0.13 * kidsScale, hemY + 0.08, 0.17 * kidsScale], rot: [0, 0.3, 0], scale: 0.07 },
  });

  return group;
}

/**
 * 3. FORMAL TROUSER 3D — Waistband closures (Belt Loops, Side Adjusters, Gurkha), Pleats, Creased Legs, Pockets, Turn-Up Cuff.
 */
export function buildTrouser3D(ctx: Garment3DContext): THREE.Group {
  const group = new THREE.Group();
  const c = ctx.customizations;
  const m = ctx.materials;

  const pleats = c['pleats_style'] || 'flat_front';
  const fit = c['fit_profile'] || 'slim_tapered';
  const waistband = c['waistband_style'] || 'standard_belt_loops';
  const pocketCut = c['pocket_cut'] || 'cross_slant_pocket';
  const hemFinish = c['hem_finish'] || 'plain_hem';

  const legWidth = fit === 'slim_tapered' ? 0.88 : fit === 'relaxed_comfort' ? 1.15 : 1.0;
  const ankleWidth = fit === 'slim_tapered' ? 0.78 : fit === 'relaxed_comfort' ? 1.16 : 0.96;

  // Sculpted Upper Pelvis & Hip Block
  const waistY = 1.64;
  const pelvisRings: LoftRing[] = [
    { y: waistY, rx: 0.208, rz: 0.138 },
    { y: 1.56, rx: 0.228, rz: 0.148 },
    { y: 1.44, rx: 0.258, rz: 0.165, zOffset: -0.008 },
    { y: 1.32, rx: 0.246, rz: 0.158, zOffset: -0.005 },
  ];
  const pelvisMesh = new THREE.Mesh(createLoftedShell(pelvisRings, { radialSegments: 48 }), m.cloth);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  group.add(pelvisMesh);

  // Waistband Belt Strip
  const wbHeight = waistband === 'extended_gurkha_tab' ? 0.072 : 0.052;
  const wbRings: LoftRing[] = [
    { y: waistY + 0.015, rx: 0.214, rz: 0.144 },
    { y: waistY + 0.015 - wbHeight, rx: 0.218, rz: 0.146 },
  ];
  const wbMesh = new THREE.Mesh(createLoftedShell(wbRings, { radialSegments: 44 }), m.clothAccent);
  wbMesh.castShadow = true;
  group.add(wbMesh);

  // Waistband Hardware Details
  if (waistband === 'standard_belt_loops') {
    const loopAngles = [-0.45, 0.45, -1.55, 1.55, -2.55, 2.55];
    loopAngles.forEach((ang) => {
      const lx = Math.sin(ang) * 0.219;
      const lz = Math.cos(ang) * 0.149;
      const loop = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.06, 0.012), m.cloth);
      loop.position.set(lx, waistY - 0.012, lz);
      loop.rotation.y = ang;
      group.add(loop);
    });
    const topBtn = createButtonMesh(0.012, m.hardware);
    topBtn.position.set(0.018, waistY - 0.012, 0.149);
    group.add(topBtn);
  } else if (waistband === 'side_adjusters_tab') {
    for (const side of [-1, 1] as const) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.022, 0.085), m.cloth);
      strap.position.set(side * 0.222, waistY - 0.012, 0.01);
      group.add(strap);
      const buckle = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0035, 8, 16), m.goldTrim);
      buckle.rotation.y = Math.PI / 2;
      buckle.position.set(side * 0.228, waistY - 0.012, -0.015);
      group.add(buckle);
    }
  } else if (waistband === 'extended_gurkha_tab') {
    // Extended overlapping Gurkha double-buckle front strap
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.044, 0.016), m.cloth);
    tab.position.set(0.01, waistY - 0.02, 0.148);
    group.add(tab);
    for (const side of [-1, 1] as const) {
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.036, 0.014), m.goldTrim);
      buckle.position.set(side * 0.115, waistY - 0.02, 0.142);
      buckle.rotation.y = side * 0.42;
      group.add(buckle);
    }
  }

  // Front Fly Seam
  const flySeam = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.22, 0.008), m.stitch);
  flySeam.position.set(0.008, 1.48, 0.16);
  group.add(flySeam);

  // Front Pleats (Single or Double crisp vertical ridges)
  if (pleats !== 'flat_front') {
    const pleatOffsets = pleats === 'double_pleat' ? [0.068, 0.112] : [0.082];
    for (const side of [-1, 1] as const) {
      for (const ox of pleatOffsets) {
        const pleatCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * ox, waistY - wbHeight, 0.144),
          new THREE.Vector3(side * (ox + 0.006), 1.44, 0.162),
          new THREE.Vector3(side * (ox + 0.008), 1.24, 0.152),
        ]);
        const pleatTube = new THREE.Mesh(new THREE.TubeGeometry(pleatCurve, 12, 0.0065, 8, false), m.clothAccent);
        group.add(pleatTube);
      }
    }
  }

  // Front Pockets & Optional Coin Pocket
  for (const side of [-1, 1] as const) {
    const isSlant = pocketCut !== 'straight_side';
    const pCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * (isSlant ? 0.165 : 0.215), 1.57, isSlant ? 0.115 : 0.03),
      new THREE.Vector3(side * 0.238, 1.41, 0.045),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(pCurve, 8, 0.004, 6, false), m.stitch));
  }
  if (pocketCut === 'coin_pocket_extra') {
    const coinWelt = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.014, 0.009), m.clothAccent);
    coinWelt.position.set(-0.115, 1.565, 0.136);
    coinWelt.rotation.y = -0.45;
    group.add(coinWelt);
  }

  // Back Welt Pockets with Buttons (Visible when rotating to Back!)
  for (const side of [-1, 1] as const) {
    const welt = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.015, 0.008), m.clothAccent);
    welt.position.set(side * 0.105, 1.46, -0.156);
    welt.rotation.y = side * -0.25;
    group.add(welt);
    const bBtn = createButtonMesh(0.009, m.hardware);
    bBtn.position.set(side * 0.105, 1.46, -0.163);
    bBtn.rotation.y = Math.PI + side * -0.25;
    group.add(bBtn);
  }

  // Sculpted Left & Right Tailored Trouser Legs with Knife-Edge Front Crease
  for (const side of [-1, 1] as const) {
    const legGroup = new THREE.Group();
    legGroup.position.x = side * 0.118;

    const legRings: LoftRing[] = [
      { y: 1.35, rx: 0.125 * legWidth, rz: 0.132 * legWidth },
      { y: 1.05, rx: 0.108 * legWidth, rz: 0.116 * legWidth },
      { y: 0.72, rx: 0.095 * legWidth, rz: 0.102 * legWidth },
      { y: 0.34, rx: 0.084 * ankleWidth, rz: 0.09 * ankleWidth },
      { y: 0.16, rx: 0.08 * ankleWidth, rz: 0.086 * ankleWidth },
    ];
    const legGeo = createLoftedShell(legRings, { radialSegments: 32, uvTileX: 1.2, uvTileY: 2.8 });
    const legMesh = new THREE.Mesh(legGeo, m.cloth);
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    legGroup.add(legMesh);

    // Subtle crisp vertical front pressed crease line
    const creaseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.34, 0.132 * legWidth),
      new THREE.Vector3(0, 0.75, 0.103 * legWidth),
      new THREE.Vector3(0, 0.17, 0.087 * ankleWidth),
    ]);
    legGroup.add(new THREE.Mesh(new THREE.TubeGeometry(creaseCurve, 14, 0.003, 6, false), m.clothAccent));

    // Turn-Up Italian Cuff (1.5")
    if (hemFinish === 'turnup_cuff') {
      const cuffRings: LoftRing[] = [
        { y: 0.24, rx: 0.087 * ankleWidth, rz: 0.093 * ankleWidth },
        { y: 0.155, rx: 0.086 * ankleWidth, rz: 0.092 * ankleWidth },
      ];
      const cuffMesh = new THREE.Mesh(createLoftedShell(cuffRings, { radialSegments: 32 }), m.clothAccent);
      cuffMesh.castShadow = true;
      legGroup.add(cuffMesh);
    }

    group.add(legGroup);
  }

  return group;
}

/**
 * 4. PAJAMA / ALIGARHI / CHURIDAR 3D — Cut silhouettes + Elastic / Half-Elastic / Drawstring Waistbands.
 */
export function buildPajama3D(ctx: Garment3DContext): THREE.Group {
  const group = new THREE.Group();
  const c = ctx.customizations;
  const m = ctx.materials;

  const pajamaType = c['pajama_type'] || 'aligarhi_trouser_cut';
  const waistType = c['waistband_type'] || 'half_elastic_half_drawstring';

  const isLoose = pajamaType === 'traditional_loose';
  const isChuridar = pajamaType === 'churidar_gathers';

  const waistY = 1.64;
  // Upper Hip / Pelvis Drape
  const pelvisRings: LoftRing[] = [
    { y: waistY, rx: 0.205, rz: 0.138, waveAmp: waistType === 'full_elastic' ? 0.009 : 0.004, waveFreq: 18 },
    { y: 1.54, rx: 0.238, rz: 0.156, waveAmp: isLoose ? 0.012 : 0.005, waveFreq: 14 },
    { y: 1.40, rx: isLoose ? 0.275 : 0.254, rz: isLoose ? 0.175 : 0.162, waveAmp: 0.009, waveFreq: 12 },
    { y: 1.28, rx: isLoose ? 0.268 : 0.244, rz: 0.16, waveAmp: 0.008, waveFreq: 12 },
  ];
  const pelvis = new THREE.Mesh(createLoftedShell(pelvisRings, { radialSegments: 46 }), m.cloth);
  pelvis.castShadow = true;
  pelvis.receiveShadow = true;
  group.add(pelvis);

  // Waistband Casing & Elastic/Drawstring Styling
  const wbRings: LoftRing[] = [
    { y: waistY + 0.018, rx: 0.212, rz: 0.144, waveAmp: waistType !== 'traditional_drawstring' ? 0.007 : 0.002, waveFreq: 20 },
    { y: waistY - 0.042, rx: 0.215, rz: 0.146, waveAmp: waistType !== 'traditional_drawstring' ? 0.007 : 0.002, waveFreq: 20 },
  ];
  const wbMesh = new THREE.Mesh(createLoftedShell(wbRings, { radialSegments: 44 }), m.clothAccent);
  group.add(wbMesh);

  if (waistType === 'traditional_drawstring' || waistType === 'half_elastic_half_drawstring') {
    // Braided hanging drawstring cord + bow knot at front center
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.015, 12, 10), m.stitch);
    knot.position.set(0, waistY - 0.012, 0.154);
    group.add(knot);
    for (const side of [-1, 1] as const) {
      const cordCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, waistY - 0.012, 0.154),
        new THREE.Vector3(side * 0.024, waistY - 0.085, 0.166),
        new THREE.Vector3(side * 0.036, waistY - 0.165, 0.162),
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(cordCurve, 12, 0.005, 8, false), m.stitch));
    }
  }

  // Left & Right Legs (Aligarhi tapered / Traditional loose / Churidar ankle gathers)
  for (const side of [-1, 1] as const) {
    const legGroup = new THREE.Group();
    legGroup.position.x = side * (isLoose ? 0.132 : 0.118);

    const legRings: LoftRing[] = isChuridar
      ? [
          { y: 1.32, rx: 0.128, rz: 0.134 },
          { y: 0.98, rx: 0.095, rz: 0.102 },
          { y: 0.65, rx: 0.072, rz: 0.076 },
          { y: 0.42, rx: 0.064, rz: 0.066 },
          { y: 0.16, rx: 0.058, rz: 0.06 },
        ]
      : isLoose
      ? [
          { y: 1.32, rx: 0.145, rz: 0.148, waveAmp: 0.009, waveFreq: 8 },
          { y: 0.94, rx: 0.136, rz: 0.14, waveAmp: 0.01, waveFreq: 8 },
          { y: 0.56, rx: 0.128, rz: 0.132, waveAmp: 0.011, waveFreq: 8 },
          { y: 0.16, rx: 0.122, rz: 0.126, waveAmp: 0.012, waveFreq: 8 },
        ]
      : [
          { y: 1.32, rx: 0.126, rz: 0.132 },
          { y: 0.96, rx: 0.105, rz: 0.112 },
          { y: 0.58, rx: 0.088, rz: 0.094 },
          { y: 0.16, rx: 0.076, rz: 0.082 },
        ];

    const legMesh = new THREE.Mesh(
      createLoftedShell(legRings, { radialSegments: 32, uvTileX: 1.2, uvTileY: 2.8 }),
      m.cloth
    );
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    legGroup.add(legMesh);

    // Sculpted Churidar Concentric Ankle Gathers (Churi Folds) + Metallic Ankle Snaps
    if (isChuridar) {
      for (let i = 0; i < 6; i++) {
        const gy = 0.19 + i * 0.036;
        const gather = new THREE.Mesh(
          new THREE.TorusGeometry(0.062 + (i % 2) * 0.006, 0.012, 10, 24),
          i % 2 === 0 ? m.cloth : m.clothAccent
        );
        gather.rotation.x = Math.PI / 2;
        gather.position.y = gy;
        gather.castShadow = true;
        legGroup.add(gather);
      }
      for (const sy of [0.18, 0.215]) {
        const snap = createButtonMesh(0.008, m.goldTrim);
        snap.position.set(side * 0.064, sy, 0);
        snap.rotation.y = side * Math.PI * 0.5;
        legGroup.add(snap);
      }
    }

    group.add(legGroup);
  }

  return group;
}
