import * as THREE from 'three';
import { Garment3DContext, attachMonogram3D } from './menGarments3D';
import {
  createLoftedShell,
  createTailoredSleeve,
  createButtonMesh,
  createCollarAssembly,
  LoftRing,
} from './geometryHelpers';

/**
 * 5. THREE-PIECE SALWAR KAMEEZ 3D — Sculpted Kameez + 6 Necklines + 5 Bottom Trouser Cuts + Draped Shoulder Dupatta.
 */
export function buildThreePiece3D(ctx: Garment3DContext): THREE.Group {
  const group = new THREE.Group();
  const c = ctx.customizations;
  const m = ctx.materials;

  const neckDesign = c['neck_design'] || 'neck_organza_lace_v';
  const bottomType = c['bottom_type'] || 'bottom_cigarette_organza';

  // Determine sculpted neckline carve
  const frontNeckShape: 'v' | 'round' | 'square' | 'sweetheart' | 'none' =
    neckDesign === 'neck_stand_mandarin_zip'
      ? 'none'
      : neckDesign === 'neck_square_crochet'
      ? 'square'
      : neckDesign === 'neck_sweetheart_sheer'
      ? 'sweetheart'
      : neckDesign === 'neck_organza_lace_v' || neckDesign === 'neck_overlap_angrakha_modern'
      ? 'v'
      : 'round';

  const frontNeckDepth =
    neckDesign === 'neck_stand_mandarin_zip'
      ? 0
      : neckDesign === 'neck_sweetheart_sheer'
      ? 0.145
      : neckDesign === 'neck_organza_lace_v'
      ? 0.16
      : 0.13;

  // Kameez Body Shell (Hourglass waist with side slits below hip)
  const kameezRings: LoftRing[] = [
    { y: 1.87, rx: 0.102, rz: 0.094 },
    { y: 1.79, rx: 0.222, rz: 0.128 },
    { y: 1.62, rx: 0.236, rz: 0.168, zOffset: 0.025 }, // Bust
    { y: 1.44, rx: 0.184, rz: 0.132, zOffset: 0.008 }, // Waist
    { y: 1.24, rx: 0.242, rz: 0.164, zOffset: -0.006, waveAmp: 0.006, waveFreq: 10 }, // Hip
    { y: 0.94, rx: 0.268, rz: 0.178, waveAmp: 0.012, waveFreq: 12 },
    { y: 0.68, rx: 0.292, rz: 0.19, waveAmp: 0.017, waveFreq: 12 },
  ];
  const kameezGeo = createLoftedShell(kameezRings, {
    radialSegments: 54,
    frontNeckShape,
    frontNeckDepth,
    frontNeckHalfAngle: 0.66,
    backNeckDepth: 0.06,
    backNeckHalfAngle: 0.5,
    sideSlitBelowY: 1.18,
    uvTileX: 2.0,
    uvTileY: 2.8,
  });
  const kameezMesh = new THREE.Mesh(kameezGeo, m.cloth);
  kameezMesh.castShadow = true;
  kameezMesh.receiveShadow = true;
  group.add(kameezMesh);

  // Delicate Lace Hemline Border along Kameez bottom
  const laceHem = new THREE.Mesh(
    createLoftedShell(
      [
        { y: 0.72, rx: 0.296, rz: 0.193, waveAmp: 0.017, waveFreq: 12 },
        { y: 0.655, rx: 0.30, rz: 0.196, waveAmp: 0.018, waveFreq: 12 },
      ],
      { radialSegments: 48, sideSlitBelowY: 0.75 }
    ),
    m.sheer
  );
  group.add(laceHem);

  // Neckline Specific 3D Detailing (All 6 Canonical Options)
  if (neckDesign === 'neck_stand_mandarin_zip') {
    const collar = createCollarAssembly(
      'neck_stand_mandarin_zip',
      0.092,
      1.86,
      0.004,
      m.cloth,
      m.clothAccent,
      m.goldTrim,
      m.hardware
    );
    group.add(collar);
    // Minimal sleek metallic slit zip pull
    const zipLine = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.14, 0.008), m.goldTrim);
    zipLine.position.set(0, 1.77, 0.148);
    group.add(zipLine);
  } else if (neckDesign === 'neck_organza_lace_v') {
    // Translucent Organza V-Panel + Schiffli Lace Border
    const vPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.15), m.sheer);
    vPanel.position.set(0, 1.755, 0.135);
    vPanel.rotation.x = -0.22;
    group.add(vPanel);
    const vTrim = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.075, 1.835, 0.118),
      new THREE.Vector3(0, 1.69, 0.172),
      new THREE.Vector3(0.075, 1.835, 0.118),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(vTrim, 18, 0.006, 8, false), m.goldTrim));
  } else if (neckDesign === 'neck_keyhole_pearl_loop') {
    // Teardrop Keyhole ring + Pearl Drop Button
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 8, 20), m.goldTrim);
    ring.scale.set(0.85, 1.35, 1);
    ring.position.set(0, 1.73, 0.164);
    ring.rotation.x = -0.25;
    group.add(ring);
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.013, 14, 12), m.hardware);
    pearl.position.set(0, 1.77, 0.15);
    group.add(pearl);
  } else if (neckDesign === 'neck_square_crochet') {
    const sqTrim = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.075, 1.84, 0.118),
      new THREE.Vector3(-0.068, 1.725, 0.164),
      new THREE.Vector3(0.068, 1.725, 0.164),
      new THREE.Vector3(0.075, 1.84, 0.118),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(sqTrim, 20, 0.007, 8, false), m.piping));
  } else if (neckDesign === 'neck_sweetheart_sheer') {
    const sheerOverlay = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.13), m.sheer);
    sheerOverlay.position.set(0, 1.78, 0.132);
    sheerOverlay.rotation.x = -0.25;
    group.add(sheerOverlay);
    const shCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.085, 1.81, 0.132),
      new THREE.Vector3(-0.04, 1.735, 0.168),
      new THREE.Vector3(0, 1.705, 0.175),
      new THREE.Vector3(0.04, 1.735, 0.168),
      new THREE.Vector3(0.085, 1.81, 0.132),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(shCurve, 22, 0.0055, 8, false), m.goldTrim));
  } else if (neckDesign === 'neck_overlap_angrakha_modern') {
    const wrapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.07, 1.835, 0.12),
      new THREE.Vector3(0.04, 1.66, 0.186),
      new THREE.Vector3(0.135, 1.46, 0.132),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(wrapCurve, 20, 0.007, 8, false), m.goldTrim));
    const tie = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), m.goldTrim);
    tie.position.set(0.138, 1.46, 0.134);
    group.add(tie);
  }

  // 3/4th Tailored Sleeves with Sheer Lace Cuff Trim
  for (const side of [-1, 1] as const) {
    const sleeve = createTailoredSleeve({
      side,
      shoulderX: 0.205,
      shoulderY: 1.76,
      shoulderZ: 0.008,
      length: 0.48,
      topRadius: 0.068,
      endRadius: 0.052,
      angleOut: 0.24,
      forwardCurve: 0.05,
      material: m.cloth,
      cuffMaterial: m.clothAccent,
      trimMaterial: m.sheer,
      hardwareMaterial: m.hardware,
      cuffStyle: 'lace_cuff',
    });
    group.add(sleeve);
  }

  // Matching Bottom / Salwar / Palazzo peeking realistically below Kameez Hem (All 5 Canonical Bottom Types)
  const isPalazzo = bottomType === 'bottom_palazzo_lace';
  const isCulotte = bottomType === 'bottom_straight_culottes';
  const isTulip = bottomType === 'bottom_tulip_pant';
  const isCigarette = bottomType === 'bottom_cigarette_organza';

  const botEndY = isCulotte ? 0.30 : 0.16;
  for (const side of [-1, 1] as const) {
    const legGroup = new THREE.Group();
    legGroup.position.x = side * (isPalazzo ? 0.128 : 0.106);

    const legRings: LoftRing[] = isPalazzo
      ? [
          { y: 0.78, rx: 0.118, rz: 0.12, waveAmp: 0.012, waveFreq: 10 },
          { y: 0.46, rx: 0.142, rz: 0.142, waveAmp: 0.018, waveFreq: 12 },
          { y: botEndY, rx: 0.162, rz: 0.162, waveAmp: 0.022, waveFreq: 12 },
        ]
      : isCulotte
      ? [
          { y: 0.78, rx: 0.112, rz: 0.114, waveAmp: 0.006, waveFreq: 8 },
          { y: botEndY, rx: 0.118, rz: 0.12, waveAmp: 0.008, waveFreq: 8 },
        ]
      : isTulip
      ? [
          { y: 0.78, rx: 0.115, rz: 0.116, waveAmp: 0.01, waveFreq: 8 },
          { y: 0.42, rx: 0.095, rz: 0.098, waveAmp: 0.008, waveFreq: 8 },
          { y: 0.18, rx: 0.068, rz: 0.072, frontDip: -0.04 },
        ]
      : [
          { y: 0.78, rx: 0.092, rz: 0.096 },
          { y: 0.46, rx: 0.074, rz: 0.078 },
          { y: botEndY, rx: isCigarette ? 0.06 : 0.076, rz: isCigarette ? 0.064 : 0.08 },
        ];

    const legMesh = new THREE.Mesh(
      createLoftedShell(legRings, { radialSegments: 30, uvTileX: 1.2, uvTileY: 1.8 }),
      m.clothAccent
    );
    legMesh.castShadow = true;
    legGroup.add(legMesh);

    // Organza / Schiffli Lace Hem Border on Cigarette / Palazzo / Tulip bottoms
    if (isCigarette || isPalazzo || isTulip) {
      const laceR = isPalazzo ? 0.165 : isTulip ? 0.072 : 0.064;
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(laceR, laceR * 1.03, 0.055, 24, 1, true),
        m.sheer
      );
      band.position.y = botEndY + 0.03;
      legGroup.add(band);
    }

    group.add(legGroup);
  }

  // Graceful Draped Shoulder Dupatta flowing across Left Shoulder & Down Back
  const dupCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.145, 0.62, 0.21),
    new THREE.Vector3(0.15, 1.18, 0.205),
    new THREE.Vector3(0.145, 1.62, 0.175),
    new THREE.Vector3(0.135, 1.83, 0.01),
    new THREE.Vector3(0.14, 1.56, -0.158),
    new THREE.Vector3(0.15, 0.78, -0.205),
  ]);
  const dupTube = new THREE.Mesh(new THREE.TubeGeometry(dupCurve, 44, 0.044, 12, false), m.sheer);
  dupTube.scale.set(1.5, 1, 0.36);
  dupTube.position.x = -0.05;
  group.add(dupTube);

  attachMonogram3D(group, ctx, {
    chest_pocket: { pos: [0.095, 1.58, 0.188], rot: [0, 0.3, 0], scale: 0.062 },
    left_cuff: { pos: [0.35, 1.32, 0.105], rot: [0, 0.35, -0.2], scale: 0.056 },
    collar_inner: { pos: [0, 1.86, -0.088], rot: [0, 0, 0], scale: 0.056 },
    shirt_tail: { pos: [0.13, 0.76, 0.186], rot: [0, 0.3, 0], scale: 0.065 },
  });

  return group;
}

/**
 * 6. SAREE BLOUSE 3D — Cropped Contoured Bodice, 4 Front Necklines, 4 Sleeves, AND True 3D Sculpted Back Design!
 */
export function buildSareeBlouse3D(ctx: Garment3DContext): THREE.Group {
  const group = new THREE.Group();
  const c = ctx.customizations;
  const m = ctx.materials;

  const cutPattern = c['cut_pattern'] || 'princess_cut';
  const frontNeck = c['front_neck_style'] || 'sweetheart_neck';
  const backDesign = c['back_design'] || 'back_hook_dori';
  const sleeveStyle = c['sleeve_style'] || 'elbow_length';

  const isPadded = cutPattern === 'padded_cups_premium';
  const frontShape: 'sweetheart' | 'round' | 'v' | 'boat' =
    frontNeck === 'deep_round_neck'
      ? 'round'
      : frontNeck === 'v_shape_neck'
      ? 'v'
      : frontNeck === 'boat_neck'
      ? 'boat'
      : 'sweetheart';

  const frontDepth = frontNeck === 'boat_neck' ? 0.06 : 0.165;
  const backDepth =
    backDesign === 'back_high_closed'
      ? 0.055
      : backDesign === 'back_potli_buttons'
      ? 0.095
      : backDesign === 'back_keyhole_drop'
      ? 0.14
      : 0.255; // Deep glamorous backless U-cutout for Dori ties!

  // Cropped Feminine Bodice Shell (from shoulder down to underbust ribcage)
  const bustExtra = isPadded ? 0.018 : 0.008;
  const blouseRings: LoftRing[] = [
    { y: 1.86, rx: 0.115, rz: 0.096 },
    { y: 1.79, rx: 0.214, rz: 0.124 },
    { y: 1.69, rx: 0.224, rz: 0.148 + bustExtra * 0.5, zOffset: 0.018 },
    { y: 1.59, rx: 0.236, rz: 0.168 + bustExtra, zOffset: 0.032 }, // Contoured bust line
    { y: 1.49, rx: 0.186, rz: 0.132, zOffset: 0.01 }, // Snug underbust band
    { y: 1.43, rx: 0.182, rz: 0.128, zOffset: 0.008 }, // Cropped hem
  ];

  const bodiceGeo = createLoftedShell(blouseRings, {
    radialSegments: 54,
    frontNeckShape: frontShape,
    frontNeckDepth: frontDepth,
    frontNeckHalfAngle: frontNeck === 'boat_neck' ? 0.92 : 0.72,
    backNeckDepth: backDepth,
    backNeckHalfAngle: backDesign === 'back_hook_dori' ? 0.82 : 0.58,
    uvTileX: 2.0,
    uvTileY: 1.4,
  });
  const bodiceMesh = new THREE.Mesh(bodiceGeo, m.cloth);
  bodiceMesh.castShadow = true;
  bodiceMesh.receiveShadow = true;
  group.add(bodiceMesh);

  // Subtle Gold Piping Waistband Border
  const hemPiping = new THREE.Mesh(new THREE.TorusGeometry(0.182, 0.0045, 8, 42), m.goldTrim);
  hemPiping.rotation.x = Math.PI / 2;
  hemPiping.scale.set(1, 0.71, 1);
  hemPiping.position.set(0, 1.432, 0.008);
  group.add(hemPiping);

  // Princess / 4-Dart / Padded Cup Sculpting Seams on Front
  for (const side of [-1, 1] as const) {
    if (cutPattern === 'princess_cut' || isPadded) {
      const seam = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.155, 1.74, 0.12),
        new THREE.Vector3(side * 0.092, 1.60, 0.198 + bustExtra),
        new THREE.Vector3(side * 0.072, 1.44, 0.134),
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(seam, 14, 0.0028, 6, false), m.stitch));
    } else {
      // 4-Dart traditional tailoring lines
      const dart = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.085, 1.56, 0.188),
        new THREE.Vector3(side * 0.085, 1.44, 0.132),
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(dart, 8, 0.0028, 6, false), m.stitch));
    }
  }

  // --- TRUE 3D BACK DESIGN DETAILS (Inspectable via Back Camera View!) ---
  if (backDesign === 'back_hook_dori') {
    // Sculpted Golden Tie-Back Dori String + Dual Hanging Latkan Tassels across deep back cutout
    const doriCord = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.115, 1.755, -0.112),
      new THREE.Vector3(0, 1.745, -0.132),
      new THREE.Vector3(0.115, 1.755, -0.112),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(doriCord, 18, 0.0045, 8, false), m.goldTrim));

    // Center knot + dual hanging cords + sculpted golden cone latkan bells
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 10), m.goldTrim);
    knot.position.set(0, 1.745, -0.134);
    group.add(knot);

    for (const side of [-1, 1] as const) {
      const dropCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 1.745, -0.134),
        new THREE.Vector3(side * 0.025, 1.66, -0.145),
        new THREE.Vector3(side * 0.042, 1.59, -0.146),
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(dropCurve, 12, 0.0032, 6, false), m.goldTrim));

      const latkan = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.036, 14), m.goldTrim);
      latkan.position.set(side * 0.042, 1.572, -0.146);
      group.add(latkan);
    }

    // Back cutout gold edging
    const backEdge = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.125, 1.80, -0.095),
      new THREE.Vector3(-0.085, 1.64, -0.138),
      new THREE.Vector3(0, 1.585, -0.142),
      new THREE.Vector3(0.085, 1.64, -0.138),
      new THREE.Vector3(0.125, 1.80, -0.095),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(backEdge, 22, 0.0045, 8, false), m.goldTrim));
  } else if (backDesign === 'back_potli_buttons') {
    // Vertical center-back row of 7 sculpted fabric-covered Potli button balls
    for (let i = 0; i < 7; i++) {
      const py = 1.72 - i * 0.044;
      const pz = py > 1.58 ? -0.142 : -0.13;
      const potli = new THREE.Mesh(new THREE.SphereGeometry(0.012, 14, 12), m.goldTrim);
      potli.position.set(0, py, pz);
      potli.castShadow = true;
      group.add(potli);
    }
  } else if (backDesign === 'back_keyhole_drop') {
    // Sculpted Teardrop Keyhole Frame + Top Hook Button on Center Back
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.0055, 10, 28), m.goldTrim);
    frame.scale.set(0.75, 1.35, 1);
    frame.position.set(0, 1.66, -0.14);
    group.add(frame);

    const hookBtn = createButtonMesh(0.011, m.goldTrim);
    hookBtn.position.set(0, 1.755, -0.128);
    hookBtn.rotation.y = Math.PI;
    group.add(hookBtn);
  } else {
    // High Closed Modest Back — clean center back seam + delicate gold neck piping
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.34, 0.005), m.stitch);
    seam.position.set(0, 1.61, -0.136);
    group.add(seam);
  }

  // Sleeves (Elbow / Short Cap / Full Sheer / Sleeveless Gold Piping)
  if (sleeveStyle === 'sleeveless') {
    for (const side of [-1, 1] as const) {
      const armholeTrim = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.005, 8, 24), m.goldTrim);
      armholeTrim.rotation.y = Math.PI / 2;
      armholeTrim.position.set(side * 0.212, 1.73, 0.008);
      group.add(armholeTrim);
    }
  } else {
    const isShort = sleeveStyle === 'short_cap_sleeve';
    const isFullSheer = sleeveStyle === 'full_sheer_sleeve';
    const sLen = isShort ? 0.17 : isFullSheer ? 0.62 : 0.34;
    for (const side of [-1, 1] as const) {
      const sleeve = createTailoredSleeve({
        side,
        shoulderX: 0.20,
        shoulderY: 1.755,
        shoulderZ: 0.008,
        length: sLen,
        topRadius: 0.066,
        endRadius: isShort ? 0.062 : isFullSheer ? 0.046 : 0.056,
        angleOut: 0.25,
        forwardCurve: isFullSheer ? 0.06 : 0.02,
        material: isFullSheer ? m.sheer : m.cloth,
        cuffMaterial: m.goldTrim,
        cuffStyle: 'folded',
      });
      group.add(sleeve);
    }
  }

  return group;
}

/**
 * 7. KURTI / SINGLE KAMEEZ 3D — Straight Side-Slit / A-Line Flare / High-Low Asymmetric Hem + 4 Necklines + Side Pocket.
 */
export function buildKurti3D(ctx: Garment3DContext): THREE.Group {
  const group = new THREE.Group();
  const c = ctx.customizations;
  const m = ctx.materials;

  const cut = c['kurti_cut'] || 'straight_side_slit';
  const neck = c['neck_style'] || 'mandarin_notch_v';
  const pocket = c['side_pocket'] || 'one_side_pocket';

  const isALine = cut === 'a_line_flare';
  const isHighLow = cut === 'high_low_asymmetric';

  const frontNeckShape: 'v' | 'round' | 'boat' | 'none' =
    neck === 'mandarin_notch_v'
      ? 'v'
      : neck === 'boat_neck_kurti'
      ? 'boat'
      : neck === 'angrakha_wrap'
      ? 'v'
      : 'round';

  const kurtiRings: LoftRing[] = [
    { y: 1.87, rx: 0.102, rz: 0.094 },
    { y: 1.79, rx: 0.222, rz: 0.128 },
    { y: 1.62, rx: 0.236, rz: 0.166, zOffset: 0.024 },
    { y: 1.44, rx: 0.188, rz: 0.134, zOffset: 0.008 },
    { y: 1.24, rx: isALine ? 0.256 : 0.238, rz: 0.164, waveAmp: isALine ? 0.012 : 0.005, waveFreq: 10 },
    { y: 0.96, rx: isALine ? 0.328 : 0.258, rz: isALine ? 0.215 : 0.174, waveAmp: isALine ? 0.022 : 0.01, waveFreq: 12 },
    {
      y: isHighLow ? 0.80 : 0.72,
      rx: isALine ? 0.395 : isHighLow ? 0.315 : 0.274,
      rz: isALine ? 0.26 : isHighLow ? 0.205 : 0.182,
      waveAmp: isALine ? 0.032 : 0.014,
      waveFreq: 14,
      frontDip: isHighLow ? -0.10 : 0,
      backDip: isHighLow ? 0.22 : 0, // Realistic cascading longer back tail!
    },
  ];

  const kurtiGeo = createLoftedShell(kurtiRings, {
    radialSegments: 56,
    frontNeckShape,
    frontNeckDepth: neck === 'boat_neck_kurti' ? 0.055 : 0.145,
    frontNeckHalfAngle: neck === 'boat_neck_kurti' ? 0.9 : 0.56,
    backNeckDepth: 0.05,
    sideSlitBelowY: cut === 'straight_side_slit' ? 1.18 : undefined,
    uvTileX: 2.0,
    uvTileY: 2.6,
  });
  const kurtiMesh = new THREE.Mesh(kurtiGeo, m.cloth);
  kurtiMesh.castShadow = true;
  kurtiMesh.receiveShadow = true;
  group.add(kurtiMesh);

  // Neckline Detailing
  if (neck === 'mandarin_notch_v') {
    group.add(
      createCollarAssembly('mandarin_notch_v', 0.092, 1.86, 0.004, m.cloth, m.clothAccent, m.piping, m.hardware)
    );
  } else if (neck === 'round_slit_potli') {
    for (let i = 0; i < 4; i++) {
      const potli = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 10), m.goldTrim);
      potli.position.set(0, 1.74 - i * 0.038, 0.165 + i * 0.004);
      group.add(potli);
    }
  } else if (neck === 'angrakha_wrap') {
    const wrap = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.07, 1.835, 0.118),
      new THREE.Vector3(0.05, 1.65, 0.184),
      new THREE.Vector3(0.145, 1.45, 0.132),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(wrap, 18, 0.007, 8, false), m.goldTrim));
  }

  // Convenience Side Pocket Seam Opening
  if (pocket === 'one_side_pocket') {
    const pocketSlit = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.12, 0.014), m.stitch);
    pocketSlit.position.set(0.242, 1.24, 0.035);
    group.add(pocketSlit);
  }

  // 3/4th Comfort Sleeves
  for (const side of [-1, 1] as const) {
    group.add(
      createTailoredSleeve({
        side,
        shoulderX: 0.205,
        shoulderY: 1.76,
        shoulderZ: 0.008,
        length: 0.46,
        topRadius: 0.068,
        endRadius: 0.054,
        angleOut: 0.24,
        forwardCurve: 0.05,
        material: m.cloth,
        cuffMaterial: m.clothAccent,
        cuffStyle: 'folded',
      })
    );
  }

  attachMonogram3D(group, ctx, {
    chest_pocket: { pos: [0.095, 1.59, 0.185], rot: [0, 0.3, 0], scale: 0.062 },
    left_cuff: { pos: [0.345, 1.33, 0.105], rot: [0, 0.35, -0.2], scale: 0.056 },
    collar_inner: { pos: [0, 1.86, -0.088], rot: [0, 0, 0], scale: 0.056 },
    shirt_tail: { pos: [0.13, 0.85, 0.184], rot: [0, 0.3, 0], scale: 0.064 },
  });

  return group;
}

/**
 * 8. BURKHA / ABAYA 3D — Front Open Concealed Snaps, Closed Umbrella Full Flare, Dubai Kaftan Batwing + Ruched/Lace Cuffs.
 */
export function buildBurkha3D(ctx: Garment3DContext): THREE.Group {
  const group = new THREE.Group();
  const c = ctx.customizations;
  const m = ctx.materials;

  const abayaStyle = c['abaya_style'] || 'front_open_snap';
  const cuffType = c['cuff_type'] || 'elastic_ruched_cuff';

  const isFrontOpen = abayaStyle === 'front_open_snap';
  const isUmbrella = abayaStyle === 'closed_umbrella_flare';
  const isKaftan = abayaStyle === 'kaftan_batwing';

  const abayaRings: LoftRing[] = isKaftan
    ? [
        { y: 1.87, rx: 0.108, rz: 0.098 },
        { y: 1.76, rx: 0.46, rz: 0.15, waveAmp: 0.015, waveFreq: 10 }, // Wide dramatic Kaftan batwing shoulders
        { y: 1.44, rx: 0.48, rz: 0.18, waveAmp: 0.028, waveFreq: 12 }, // Draped batwing cape body
        { y: 1.04, rx: 0.45, rz: 0.22, waveAmp: 0.032, waveFreq: 14 },
        { y: 0.56, rx: 0.46, rz: 0.25, waveAmp: 0.038, waveFreq: 14 },
        { y: 0.18, rx: 0.48, rz: 0.28, waveAmp: 0.042, waveFreq: 16 },
      ]
    : isUmbrella
    ? [
        { y: 1.87, rx: 0.106, rz: 0.096 },
        { y: 1.78, rx: 0.232, rz: 0.134 },
        { y: 1.56, rx: 0.25, rz: 0.172, zOffset: 0.015, waveAmp: 0.01, waveFreq: 12 },
        { y: 1.24, rx: 0.33, rz: 0.225, waveAmp: 0.025, waveFreq: 16 },
        { y: 0.72, rx: 0.47, rz: 0.315, waveAmp: 0.042, waveFreq: 18 },
        { y: 0.18, rx: 0.58, rz: 0.39, waveAmp: 0.056, waveFreq: 20 }, // Sweeping full umbrella circle flare
      ]
    : [
        { y: 1.87, rx: 0.106, rz: 0.096 },
        { y: 1.78, rx: 0.235, rz: 0.136 },
        { y: 1.54, rx: 0.252, rz: 0.174, zOffset: 0.015, waveAmp: 0.008, waveFreq: 10 },
        { y: 1.18, rx: 0.292, rz: 0.198, waveAmp: 0.016, waveFreq: 12 },
        { y: 0.68, rx: 0.355, rz: 0.24, waveAmp: 0.024, waveFreq: 14 },
        { y: 0.18, rx: 0.415, rz: 0.275, waveAmp: 0.03, waveFreq: 14 },
      ];

  const abayaGeo = createLoftedShell(abayaRings, {
    radialSegments: 64,
    frontNeckShape: 'round',
    frontNeckDepth: 0.06,
    frontGapHalfAngle: isFrontOpen ? 0.03 : 0,
    uvTileX: 2.4,
    uvTileY: 3.6,
  });
  const abayaMesh = new THREE.Mesh(abayaGeo, m.cloth);
  abayaMesh.castShadow = true;
  abayaMesh.receiveShadow = true;
  group.add(abayaMesh);

  // Inner modesty under-dress layer + Front-Open Placket Piping & Snaps
  if (isFrontOpen) {
    const underGeo = createLoftedShell(
      [
        { y: 1.76, rx: 0.21, rz: 0.14 },
        { y: 0.20, rx: 0.34, rz: 0.22 },
      ],
      { radialSegments: 32 }
    );
    group.add(new THREE.Mesh(underGeo, m.lining));

    // Vertical Gold / Contrast Piped Front Opening + Subtle Snaps
    for (const side of [-1, 1] as const) {
      const edgeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.014, 1.81, 0.132),
        new THREE.Vector3(side * 0.015, 1.50, 0.196),
        new THREE.Vector3(side * 0.016, 0.90, 0.226),
        new THREE.Vector3(side * 0.018, 0.19, 0.282),
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(edgeCurve, 24, 0.005, 8, false), m.goldTrim));
    }
    for (const yPos of [1.66, 1.44, 1.22, 1.0, 0.78]) {
      const zEst = THREE.MathUtils.lerp(0.185, 0.242, (1.66 - yPos) / 1.0);
      const snap = createButtonMesh(0.009, m.goldTrim);
      snap.position.set(0, yPos, zEst);
      group.add(snap);
    }
  }

  // Sleeves (Kaftan integrated wrist cuffs vs Tailored Abaya full sleeves)
  const cuffStyle = cuffType === 'button_cuff_lace' ? 'lace_cuff' : 'ruched_elastic';
  if (!isKaftan) {
    for (const side of [-1, 1] as const) {
      group.add(
        createTailoredSleeve({
          side,
          shoulderX: 0.215,
          shoulderY: 1.75,
          shoulderZ: 0.008,
          length: 0.66,
          topRadius: 0.078,
          endRadius: cuffType === 'button_cuff_lace' ? 0.068 : 0.052,
          angleOut: 0.25,
          forwardCurve: 0.06,
          material: m.cloth,
          cuffMaterial: m.clothAccent,
          trimMaterial: m.sheer,
          hardwareMaterial: m.goldTrim,
          cuffStyle,
        })
      );
    }
  } else {
    // Kaftan wrist cuffs emerging from batwing drape edges
    for (const side of [-1, 1] as const) {
      const wristCuff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.054, 0.056, 0.09, 20),
        cuffType === 'button_cuff_lace' ? m.sheer : m.clothAccent
      );
      wristCuff.position.set(side * 0.49, 1.32, 0.04);
      wristCuff.rotation.z = side * 0.35;
      group.add(wristCuff);
    }
  }

  attachMonogram3D(group, ctx, {
    chest_pocket: { pos: [0.11, 1.56, 0.194], rot: [0, 0.3, 0], scale: 0.065 },
    left_cuff: { pos: [isKaftan ? 0.50 : 0.41, isKaftan ? 1.32 : 1.14, 0.11], rot: [0, 0.35, -0.2], scale: 0.058 },
    collar_inner: { pos: [0, 1.85, -0.09], rot: [0, 0, 0], scale: 0.056 },
    shirt_tail: { pos: [0.16, 0.34, 0.27], rot: [0, 0.3, 0], scale: 0.072 },
  });

  return group;
}

/**
 * 9. KIDS FESTIVE FROCK 3D — Box Pleated or Umbrella Twirl Skirt, Waist Sash & 3D Back Bow, Flutter / 3/4 / Sleeveless.
 */
export function buildKidsFrock3D(ctx: Garment3DContext): THREE.Group {
  const group = new THREE.Group();
  const c = ctx.customizations;
  const m = ctx.materials;

  const flare = c['frock_flare'] || 'pleated_flare';
  const sleeveStyle = c['frock_sleeve'] || 'flutter_ruffle';

  const isUmbrella = flare === 'umbrella_twirl';

  // Fitted Child Bodice (from y = 1.67 down to empire/natural waist y = 1.30)
  const bodiceRings: LoftRing[] = [
    { y: 1.67, rx: 0.082, rz: 0.076 },
    { y: 1.60, rx: 0.184, rz: 0.114 },
    { y: 1.46, rx: 0.188, rz: 0.128, zOffset: 0.008 },
    { y: 1.31, rx: 0.174, rz: 0.12 },
  ];
  const bodiceMesh = new THREE.Mesh(
    createLoftedShell(bodiceRings, {
      radialSegments: 44,
      frontNeckShape: 'round',
      frontNeckDepth: 0.075,
      frontNeckHalfAngle: 0.65,
      backNeckDepth: 0.04,
      uvTileX: 1.8,
      uvTileY: 1.4,
    }),
    m.cloth
  );
  bodiceMesh.castShadow = true;
  bodiceMesh.receiveShadow = true;
  group.add(bodiceMesh);

  // Flared Festive Skirt (Box Pleats vs Full Twirl Umbrella Circle)
  const skirtRings: LoftRing[] = isUmbrella
    ? [
        { y: 1.32, rx: 0.178, rz: 0.124, waveAmp: 0.008, waveFreq: 12 },
        { y: 1.12, rx: 0.31, rz: 0.24, waveAmp: 0.028, waveFreq: 14 },
        { y: 0.88, rx: 0.45, rz: 0.36, waveAmp: 0.048, waveFreq: 16 },
        { y: 0.66, rx: 0.54, rz: 0.44, waveAmp: 0.062, waveFreq: 18 },
      ]
    : [
        { y: 1.32, rx: 0.182, rz: 0.128, waveAmp: 0.014, waveFreq: 10 },
        { y: 1.08, rx: 0.285, rz: 0.215, waveAmp: 0.026, waveFreq: 10 },
        { y: 0.84, rx: 0.375, rz: 0.285, waveAmp: 0.036, waveFreq: 10 },
        { y: 0.66, rx: 0.425, rz: 0.325, waveAmp: 0.042, waveFreq: 10 },
      ];
  const skirtMesh = new THREE.Mesh(
    createLoftedShell(skirtRings, { radialSegments: 64, uvTileX: 2.6, uvTileY: 2.0 }),
    m.cloth
  );
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  group.add(skirtMesh);

  // Delicate Sheer Organza Hem Trim
  const hemTrim = new THREE.Mesh(
    createLoftedShell(
      [
        { y: 0.68, rx: isUmbrella ? 0.54 : 0.425, rz: isUmbrella ? 0.44 : 0.325, waveAmp: isUmbrella ? 0.062 : 0.042, waveFreq: isUmbrella ? 18 : 10 },
        { y: 0.635, rx: isUmbrella ? 0.56 : 0.44, rz: isUmbrella ? 0.455 : 0.335, waveAmp: isUmbrella ? 0.064 : 0.044, waveFreq: isUmbrella ? 18 : 10 },
      ],
      { radialSegments: 56 }
    ),
    m.sheer
  );
  group.add(hemTrim);

  // Satin Waist Sash Ribbon
  const sash = new THREE.Mesh(
    createLoftedShell(
      [
        { y: 1.345, rx: 0.182, rz: 0.128 },
        { y: 1.29, rx: 0.186, rz: 0.132 },
      ],
      { radialSegments: 44 }
    ),
    m.goldTrim
  );
  group.add(sash);

  // Sculpted 3D Ribbon Bow (Front decorative bow on pleated, oversized Back Twirl Bow on umbrella_twirl!)
  const bowZ = isUmbrella ? -0.145 : 0.138;
  const bowGroup = new THREE.Group();
  bowGroup.position.set(0, 1.318, bowZ);
  if (isUmbrella) {
    bowGroup.rotation.y = Math.PI;
  }

  const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 12), m.goldTrim);
  bowGroup.add(bowKnot);
  for (const side of [-1, 1] as const) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.014, 10, 20), m.goldTrim);
    loop.position.set(side * 0.048, 0.008, 0.006);
    loop.scale.set(1.2, 0.72, 0.55);
    loop.rotation.z = side * -0.18;
    bowGroup.add(loop);

    // Flowing Ribbon Tails
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.014, -0.01, 0.006),
      new THREE.Vector3(side * 0.045, -0.14, 0.045),
      new THREE.Vector3(side * 0.072, -0.28, 0.088),
    ]);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 14, 0.013, 8, false), m.goldTrim);
    tail.scale.set(1.2, 1, 0.3);
    bowGroup.add(tail);
  }
  group.add(bowGroup);

  // Frock Sleeves (Flutter Puff / 3/4 Comfort / Sleeveless Ribbon Piping)
  if (sleeveStyle === 'sleeveless_ribbon') {
    for (const side of [-1, 1] as const) {
      const pipe = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.0055, 8, 22), m.goldTrim);
      pipe.rotation.y = Math.PI / 2;
      pipe.position.set(side * 0.184, 1.56, 0.004);
      group.add(pipe);
    }
  } else {
    const isPuff = sleeveStyle === 'flutter_ruffle';
    for (const side of [-1, 1] as const) {
      group.add(
        createTailoredSleeve({
          side,
          shoulderX: 0.172,
          shoulderY: 1.57,
          shoulderZ: 0.004,
          length: isPuff ? 0.15 : 0.36,
          topRadius: 0.056,
          endRadius: isPuff ? 0.068 : 0.044,
          angleOut: isPuff ? 0.42 : 0.26,
          forwardCurve: 0.03,
          isPuff,
          material: m.cloth,
          cuffMaterial: m.goldTrim,
          cuffStyle: 'folded',
        })
      );
    }
  }

  return group;
}
