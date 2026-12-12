import * as THREE from 'three';

export interface LoftRing {
  y: number;
  rx: number;
  rz: number;
  zOffset?: number;
  /** Gentle drape pleat amplitude around the circumference */
  waveAmp?: number;
  /** Number of pleats/folds around the circumference */
  waveFreq?: number;
  /** Optional vertical drop offset on front/back for high-low hems or curved shirt tails */
  frontDip?: number;
  backDip?: number;
}

export interface LoftOptions {
  radialSegments?: number;
  /** Front neckline carve depth (world units below top ring y) */
  frontNeckDepth?: number;
  /** Front neckline angular half-width in radians */
  frontNeckHalfAngle?: number;
  /** Front neckline shape */
  frontNeckShape?: 'round' | 'v' | 'sweetheart' | 'square' | 'boat' | 'none';
  /** Back neckline carve depth (world units below top ring y) */
  backNeckDepth?: number;
  /** Back neckline angular half-width in radians */
  backNeckHalfAngle?: number;
  /** Open vertical front slit (e.g. front-open abaya) */
  frontGapHalfAngle?: number;
  /** Side slit starting below this Y height (splits left/right hem) */
  sideSlitBelowY?: number;
  /** UV vertical tile scale */
  uvTileY?: number;
  /** UV horizontal tile scale */
  uvTileX?: number;
}

/**
 * Builds a sculpted anatomical 3D cloth shell from stacked elliptical/draped rings.
 * theta = 0 is +Z (Front Center), theta = PI is -Z (Back Center),
 * theta = +PI/2 is +X (Wearer Left / Viewer Right), theta = -PI/2 is -X (Wearer Right / Viewer Left).
 */
export function createLoftedShell(rings: LoftRing[], opts: LoftOptions = {}): THREE.BufferGeometry {
  const segs = opts.radialSegments ?? 48;
  const rows = rings.length;
  const frontNeckDepth = opts.frontNeckDepth ?? 0;
  const frontNeckHalfAngle = opts.frontNeckHalfAngle ?? 0.55;
  const frontNeckShape = opts.frontNeckShape ?? 'none';
  const backNeckDepth = opts.backNeckDepth ?? 0;
  const backNeckHalfAngle = opts.backNeckHalfAngle ?? 0.58;
  const frontGap = opts.frontGapHalfAngle ?? 0;
  const uvTileX = opts.uvTileX ?? 1.6;
  const uvTileY = opts.uvTileY ?? 1.6;

  const topY = rings[0].y;
  const botY = rings[rows - 1].y;
  const totalH = Math.max(0.001, topY - botY);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rows; r++) {
    const ring = rings[r];
    const vNorm = r / Math.max(1, rows - 1); // 0 at top, 1 at bottom
    const topWeight = Math.pow(1 - vNorm, 1.8); // Stronger neck carve near top rings

    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      // Start at front-center (+Z) going around full circle
      const theta = frontGap + u * (Math.PI * 2 - frontGap * 2);
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Gentle gravity drape folds
      const wave =
        ring.waveAmp && ring.waveFreq
          ? Math.sin(theta * ring.waveFreq + Math.PI * 0.5) * ring.waveAmp
          : 0;

      // Subtle anatomical bust / back contour modulation
      const frontFactor = Math.max(0, cosT);
      const backFactor = Math.max(0, -cosT);
      const sideFactor = Math.abs(sinT);

      const rx = ring.rx + wave * (0.65 + sideFactor * 0.35);
      const rz = ring.rz + wave * (0.65 + Math.abs(cosT) * 0.35);

      const x = sinT * rx;
      const z = cosT * rz + (ring.zOffset ?? 0);

      let y = ring.y;

      // Front / back hem dip (e.g., curved shirt tail or high-low kurti)
      if (ring.frontDip) {
        y -= frontFactor * frontFactor * ring.frontDip;
      }
      if (ring.backDip) {
        y -= backFactor * backFactor * ring.backDip;
      }

      // Carve front neckline seamlessly into upper rings
      if (frontNeckDepth > 0 && frontNeckShape !== 'none' && r < Math.ceil(rows * 0.45)) {
        const angleDist = Math.abs(Math.atan2(sinT, cosT)); // 0 at front center
        if (angleDist < frontNeckHalfAngle) {
          const t = angleDist / frontNeckHalfAngle; // 0 at center, 1 at shoulder edge
          let carve = 0;
          if (frontNeckShape === 'v') {
            carve = 1 - t;
          } else if (frontNeckShape === 'sweetheart') {
            carve = Math.cos(t * Math.PI * 0.5) * (0.82 + 0.25 * Math.sin(t * Math.PI));
          } else if (frontNeckShape === 'square') {
            carve = t < 0.78 ? 0.92 : Math.max(0, (1 - t) / 0.22) * 0.92;
          } else if (frontNeckShape === 'boat') {
            carve = Math.cos(t * Math.PI * 0.5) * 0.45;
          } else {
            // round
            carve = Math.cos(t * Math.PI * 0.5);
          }
          y -= carve * frontNeckDepth * topWeight;
        }
      }

      // Carve back neckline seamlessly into upper rings (essential for Saree Blouse back views!)
      if (backNeckDepth > 0 && r < Math.ceil(rows * 0.55)) {
        const backDist = Math.abs(Math.atan2(sinT, -cosT)); // 0 at back center
        if (backDist < backNeckHalfAngle) {
          const t = backDist / backNeckHalfAngle;
          const carve = Math.cos(t * Math.PI * 0.5);
          y -= carve * backNeckDepth * Math.pow(1 - vNorm, 1.35);
        }
      }

      positions.push(x, y, z);
      uvs.push(u * uvTileX, ((topY - y) / totalH) * uvTileY);
    }
  }

  const stride = segs + 1;
  for (let r = 0; r < rows - 1; r++) {
    const midY = (rings[r].y + rings[r + 1].y) * 0.5;
    for (let s = 0; s < segs; s++) {
      // Optional crisp side slit cutout near +/- X below sideSlitBelowY
      if (opts.sideSlitBelowY !== undefined && midY < opts.sideSlitBelowY) {
        const uMid = (s + 0.5) / segs;
        const thetaMid = frontGap + uMid * (Math.PI * 2 - frontGap * 2);
        const nearRightSide = Math.abs(thetaMid - Math.PI * 0.5) < 0.085;
        const nearLeftSide = Math.abs(thetaMid - Math.PI * 1.5) < 0.085;
        if (nearRightSide || nearLeftSide) {
          continue;
        }
      }

      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export interface SleeveBuildOptions {
  side: 1 | -1; // +1 = viewer right (wearer left), -1 = viewer left (wearer right)
  shoulderX: number;
  shoulderY: number;
  shoulderZ?: number;
  length: number;
  topRadius: number;
  endRadius: number;
  angleOut?: number;
  forwardCurve?: number;
  isPuff?: boolean;
  isBell?: boolean;
  material: THREE.Material;
  cuffMaterial?: THREE.Material;
  hardwareMaterial?: THREE.Material;
  trimMaterial?: THREE.Material;
  cuffStyle?: 'none' | 'folded' | 'round_cuff' | 'angled_cuff' | 'french_cuff' | 'rollup_tab' | 'ruched_elastic' | 'lace_cuff';
}

/**
 * Builds an anatomical 3D sculpted sleeve with shoulder cap, natural elbow bend,
 * and option-accurate cuff/tab/button hardware.
 */
export function createTailoredSleeve(opts: SleeveBuildOptions): THREE.Group {
  const group = new THREE.Group();
  const s = opts.side;
  const shoulderZ = opts.shoulderZ ?? 0;
  const out = opts.angleOut ?? 0.24;
  const fwd = opts.forwardCurve ?? 0.06;

  // Smooth anatomical arm path from shoulder cap downward
  const p0 = new THREE.Vector3(s * opts.shoulderX, opts.shoulderY, shoulderZ);
  const p1 = new THREE.Vector3(
    s * (opts.shoulderX + opts.length * out * 0.45 + 0.04),
    opts.shoulderY - opts.length * 0.32,
    shoulderZ - 0.01
  );
  const p2 = new THREE.Vector3(
    s * (opts.shoulderX + opts.length * out * 0.82 + 0.045),
    opts.shoulderY - opts.length * 0.68,
    shoulderZ + fwd * 0.55
  );
  const p3 = new THREE.Vector3(
    s * (opts.shoulderX + opts.length * out + 0.04),
    opts.shoulderY - opts.length,
    shoulderZ + fwd
  );

  const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
  const lengthSegs = 20;
  const radialSegs = 22;

  const frames = curve.computeFrenetFrames(lengthSegs, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    curve.getPointAt(t, pt);
    normal.copy(frames.normals[i]);
    binormal.copy(frames.binormals[i]);

    let r = THREE.MathUtils.lerp(opts.topRadius, opts.endRadius, Math.pow(t, 0.85));
    // Sculpted shoulder cap roundness
    if (t < 0.12) {
      r *= 0.86 + (t / 0.12) * 0.14;
    }
    if (opts.isPuff) {
      r *= 1 + Math.sin(t * Math.PI) * 0.42;
    }
    if (opts.isBell && t > 0.6) {
      r *= 1 + ((t - 0.6) / 0.4) * 0.45;
    }

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const phi = u * Math.PI * 2;
      const wave = opts.isPuff ? Math.sin(phi * 8) * 0.008 * Math.sin(t * Math.PI) : 0;
      const rad = r + wave;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);

      const vx = pt.x + rad * (cosP * normal.x + sinP * binormal.x);
      const vy = pt.y + rad * (cosP * normal.y + sinP * binormal.y);
      const vz = pt.z + rad * (cosP * normal.z + sinP * binormal.z);

      positions.push(vx, vy, vz);
      uvs.push(u * 1.1, t * (opts.length * 1.8));
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const sleeveGeo = new THREE.BufferGeometry();
  sleeveGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  sleeveGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  sleeveGeo.setIndex(indices);
  sleeveGeo.computeVertexNormals();

  const sleeveMesh = new THREE.Mesh(sleeveGeo, opts.material);
  sleeveMesh.castShadow = true;
  sleeveMesh.receiveShadow = true;
  group.add(sleeveMesh);

  // Soft shoulder cap sphere blend for tailored armhole seam
  const capGeo = new THREE.SphereGeometry(opts.topRadius * 0.96, 18, 14);
  const capMesh = new THREE.Mesh(capGeo, opts.material);
  capMesh.position.copy(p0);
  capMesh.scale.set(0.92, 1.04, 0.96);
  capMesh.castShadow = true;
  group.add(capMesh);

  // Cuff / Hem end detailing aligned to sleeve end tangent
  const endTangent = curve.getTangentAt(1).normalize();
  const cuffQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), endTangent);
  const cuffMat = opts.cuffMaterial || opts.material;

  if (opts.cuffStyle && opts.cuffStyle !== 'none') {
    const cuffGroup = new THREE.Group();
    cuffGroup.position.copy(p3);
    cuffGroup.quaternion.copy(cuffQuat);

    if (opts.cuffStyle === 'round_cuff' || opts.cuffStyle === 'angled_cuff' || opts.cuffStyle === 'french_cuff') {
      const cuffH = opts.cuffStyle === 'french_cuff' ? 0.115 : opts.cuffStyle === 'angled_cuff' ? 0.095 : 0.082;
      const cuffGeo = new THREE.CylinderGeometry(opts.endRadius * 1.07, opts.endRadius * 1.06, cuffH, 24, 1, false);
      const cuffMesh = new THREE.Mesh(cuffGeo, cuffMat);
      cuffMesh.position.y = cuffH * 0.35;
      cuffMesh.castShadow = true;
      cuffGroup.add(cuffMesh);

      if (opts.cuffStyle === 'french_cuff') {
        // Double folded turnback lip
        const foldGeo = new THREE.TorusGeometry(opts.endRadius * 1.09, 0.008, 8, 24);
        const foldMesh = new THREE.Mesh(foldGeo, cuffMat);
        foldMesh.rotation.x = Math.PI / 2;
        foldMesh.position.y = cuffH * 0.08;
        cuffGroup.add(foldMesh);
      }

      if (opts.hardwareMaterial) {
        if (opts.cuffStyle === 'french_cuff') {
          // Metallic square cufflink stud
          const linkGeo = new THREE.BoxGeometry(0.022, 0.022, 0.014);
          const link = new THREE.Mesh(linkGeo, opts.hardwareMaterial);
          link.position.set(s * (opts.endRadius * 1.12), cuffH * 0.32, 0.015);
          cuffGroup.add(link);
        } else if (opts.cuffStyle === 'angled_cuff') {
          // Double cuff buttons
          for (const dy of [0.02, 0.052]) {
            const btn = createButtonMesh(0.011, opts.hardwareMaterial);
            btn.position.set(s * (opts.endRadius * 1.07), dy, 0.016);
            btn.rotation.y = s * Math.PI * 0.45;
            cuffGroup.add(btn);
          }
        } else {
          const btn = createButtonMesh(0.012, opts.hardwareMaterial);
          btn.position.set(s * (opts.endRadius * 1.07), cuffH * 0.35, 0.016);
          btn.rotation.y = s * Math.PI * 0.45;
          cuffGroup.add(btn);
        }
      }
    } else if (opts.cuffStyle === 'folded') {
      const hemGeo = new THREE.CylinderGeometry(opts.endRadius * 1.06, opts.endRadius * 1.06, 0.036, 22);
      const hemMesh = new THREE.Mesh(hemGeo, cuffMat);
      hemMesh.position.y = 0.015;
      cuffGroup.add(hemMesh);
    } else if (opts.cuffStyle === 'rollup_tab') {
      // Rolled cuff band + vertical buttoned strap
      const rollGeo = new THREE.TorusGeometry(opts.endRadius * 1.06, 0.018, 12, 24);
      const rollMesh = new THREE.Mesh(rollGeo, cuffMat);
      rollMesh.rotation.x = Math.PI / 2;
      rollMesh.position.y = 0.015;
      cuffGroup.add(rollMesh);

      const strapGeo = new THREE.BoxGeometry(0.024, 0.095, 0.008);
      const strapMesh = new THREE.Mesh(strapGeo, cuffMat);
      strapMesh.position.set(s * (opts.endRadius * 1.08), 0.055, 0.015);
      strapMesh.rotation.y = s * Math.PI * 0.42;
      cuffGroup.add(strapMesh);

      if (opts.hardwareMaterial) {
        const btn = createButtonMesh(0.011, opts.hardwareMaterial);
        btn.position.set(s * (opts.endRadius * 1.12), 0.082, 0.018);
        btn.rotation.y = s * Math.PI * 0.45;
        cuffGroup.add(btn);
      }
    } else if (opts.cuffStyle === 'ruched_elastic') {
      for (const dy of [0.008, 0.024, 0.04]) {
        const ringGeo = new THREE.TorusGeometry(opts.endRadius * 0.94, 0.009, 10, 22);
        const ring = new THREE.Mesh(ringGeo, cuffMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = dy;
        cuffGroup.add(ring);
      }
    } else if (opts.cuffStyle === 'lace_cuff') {
      const laceBand = new THREE.Mesh(
        new THREE.CylinderGeometry(opts.endRadius * 1.09, opts.endRadius * 1.12, 0.065, 22, 1, true),
        opts.trimMaterial || cuffMat
      );
      laceBand.position.y = 0.025;
      cuffGroup.add(laceBand);
      if (opts.hardwareMaterial) {
        const snap = createButtonMesh(0.01, opts.hardwareMaterial);
        snap.position.set(s * (opts.endRadius * 1.1), 0.03, 0.01);
        snap.rotation.y = s * Math.PI * 0.45;
        cuffGroup.add(snap);
      }
    }

    group.add(cuffGroup);
  }

  return group;
}

/**
 * Sculpted beveled tailoring button mesh oriented facing +Z.
 */
export function createButtonMesh(radius: number, material: THREE.Material): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(radius, radius * 0.94, radius * 0.38, 18);
  geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Sculpted 3D Collar generator supporting Formal Shirt & Panjabi collar styles.
 */
export function createCollarAssembly(
  style: string,
  neckRadius: number,
  neckY: number,
  neckZ: number,
  clothMat: THREE.Material,
  accentMat: THREE.Material,
  pipingMat: THREE.Material,
  hardwareMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(0, neckY, neckZ);

  const isLowBand = style === 'low_band_round';
  const isMandarin =
    style === 'band_mandarin' ||
    style === 'standard_standing' ||
    style === 'low_band_round' ||
    style === 'slim_piping' ||
    style === 'piping_collar' ||
    style === 'soft_mandarin' ||
    style === 'angrakha_overlap' ||
    style === 'neck_stand_mandarin_zip' ||
    style === 'mandarin_notch_v';

  const bandHeight = isLowBand ? 0.048 : isMandarin ? 0.072 : 0.068;

  // Standing inner collar band (open front notch)
  const gap = style === 'wingtip_tux' ? 0.22 : isMandarin ? 0.24 : 0.16;
  const bandGeo = new THREE.CylinderGeometry(
    neckRadius * 0.97,
    neckRadius * 1.04,
    bandHeight,
    36,
    2,
    true,
    gap,
    Math.PI * 2 - gap * 2
  );
  const bandMesh = new THREE.Mesh(bandGeo, clothMat);
  bandMesh.position.y = bandHeight * 0.45;
  bandMesh.castShadow = true;
  bandMesh.receiveShadow = true;
  group.add(bandMesh);

  // Subtle top piping trim for piping collar or mandarin finish
  if (style === 'slim_piping' || style === 'piping_collar') {
    const pipeGeo = new THREE.TorusGeometry(neckRadius * 0.985, 0.0055, 8, 36, Math.PI * 2 - gap * 2);
    const pipe = new THREE.Mesh(pipeGeo, pipingMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.rotation.z = Math.PI / 2 + gap;
    pipe.position.y = bandHeight * 0.92;
    group.add(pipe);
  }

  // Top collar button
  if (!isMandarin || style === 'standard_standing') {
    const topBtn = createButtonMesh(0.011, hardwareMat);
    topBtn.position.set(0, bandHeight * 0.4, neckRadius * 1.02);
    group.add(topBtn);
  }

  // Turned-down outer collar wings for formal shirts
  if (!isMandarin) {
    // Outer wrap collar around back & sides
    const outerGeo = new THREE.CylinderGeometry(
      neckRadius * 1.01,
      neckRadius * 1.18,
      0.088,
      36,
      2,
      true,
      0.42,
      Math.PI * 2 - 0.84
    );
    const outerMesh = new THREE.Mesh(outerGeo, accentMat);
    outerMesh.position.y = 0.036;
    outerMesh.castShadow = true;
    group.add(outerMesh);

    // Sculpted Left & Right Collar Leaves (Pointed / Spread / Button-Down / Club Round / Wingtip)
    const isSpread = style === 'spread_wide';
    const isClub = style === 'club_round';
    const isWingtip = style === 'wingtip_tux';
    const isButtonDown = style === 'button_down';

    for (const side of [-1, 1] as const) {
      const shape = new THREE.Shape();
      if (isWingtip) {
        // Small sharp tuxedo wingtips
        shape.moveTo(0, 0.045);
        shape.lineTo(side * 0.075, 0.04);
        shape.lineTo(side * 0.085, -0.018);
        shape.lineTo(side * 0.015, 0.008);
        shape.closePath();
      } else if (isClub) {
        // Soft rounded club collar leaf
        shape.moveTo(0, 0.055);
        shape.lineTo(side * 0.095, 0.05);
        shape.quadraticCurveTo(side * 0.115, -0.015, side * 0.068, -0.052);
        shape.quadraticCurveTo(side * 0.025, -0.065, side * 0.008, -0.01);
        shape.closePath();
      } else {
        const tipX = isSpread ? 0.132 : 0.095;
        const tipY = isSpread ? -0.055 : isButtonDown ? -0.086 : -0.078;
        shape.moveTo(0, 0.056);
        shape.lineTo(side * 0.105, 0.05);
        shape.lineTo(side * tipX, tipY);
        shape.lineTo(side * 0.012, -0.005);
        shape.closePath();
      }

      const leafGeo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.007,
        bevelEnabled: true,
        bevelThickness: 0.0025,
        bevelSize: 0.0025,
        bevelSegments: 2,
      });
      const leafMesh = new THREE.Mesh(leafGeo, clothMat);
      leafMesh.position.set(side * 0.014, 0.026, neckRadius * 1.03);
      leafMesh.rotation.y = side * (isSpread ? 0.42 : isWingtip ? 0.25 : 0.34);
      leafMesh.rotation.x = isWingtip ? -0.18 : 0.14;
      leafMesh.castShadow = true;
      group.add(leafMesh);

      if (isButtonDown) {
        const bdBtn = createButtonMesh(0.0085, hardwareMat);
        bdBtn.position.set(side * 0.096, -0.036, neckRadius * 1.02);
        bdBtn.rotation.y = side * 0.28;
        group.add(bdBtn);
      }
    }
  }

  return group;
}

/**
 * Recursively disposes geometries and materials of an Object3D subtree.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) {
        mesh.geometry.dispose();
      }
      if (mesh.material) {
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => disposeSingleMaterial(m));
        } else {
          disposeSingleMaterial(mesh.material);
        }
      }
    }
  });
}

function disposeSingleMaterial(mat: THREE.Material): void {
  const record = mat as unknown as Record<string, unknown>;
  const mapKeys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaMap', 'aoMap', 'emissiveMap'];
  mapKeys.forEach((k) => {
    const tex = record[k];
    if (tex && typeof (tex as THREE.Texture).dispose === 'function') {
      (tex as THREE.Texture).dispose();
    }
  });
  mat.dispose();
}
