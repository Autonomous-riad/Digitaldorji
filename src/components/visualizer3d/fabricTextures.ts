import * as THREE from 'three';
import { FabricProduct, StitchingSpecifications } from '../../types/tailor';

export interface FabricMaterialBundle {
  cloth: THREE.MeshPhysicalMaterial;
  clothAccent: THREE.MeshPhysicalMaterial;
  sheer: THREE.MeshPhysicalMaterial;
  piping: THREE.MeshStandardMaterial;
  stitch: THREE.MeshStandardMaterial;
  hardware: THREE.MeshPhysicalMaterial;
  goldTrim: THREE.MeshPhysicalMaterial;
  lining: THREE.MeshStandardMaterial;
  dispose: () => void;
}

interface HexRGB {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): HexRGB {
  const clean = (hex || '#F4F1EA').replace('#', '');
  if (clean.length !== 6) return { r: 244, g: 241, b: 234 };
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function rgbCss(r: number, g: number, b: number, a = 1): string {
  return `rgba(${clampByte(r)}, ${clampByte(g)}, ${clampByte(b)}, ${a})`;
}

/**
 * Generates procedural sRGB albedo, linear normal, and linear roughness maps
 * for authentic woven fabric micro-structure and store fabric patterns.
 */
function createProceduralFabricTextures(
  baseHex: string,
  shopFabric: FabricProduct | null | undefined,
  maxAnisotropy: number
): {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  laceAlpha: THREE.CanvasTexture;
} {
  const size = 256;
  const rgb = hexToRgb(baseHex);
  const category = shopFabric?.materialCategory || 'cotton';
  const pattern = (shopFabric?.pattern || 'Solid').toLowerCase();
  const isChambray = (shopFabric?.id || '').includes('chambray');

  // --- 1. Heightfield for authentic woven normal + roughness ---
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let h = 0.5;
      if (category === 'wool_blend' || category === 'twill_poplin') {
        // Diagonal twill weave
        const diag = (x + y) % 8;
        const ridge = diag < 4 ? 0.68 : 0.34;
        const yarn = Math.sin(x * 1.57) * 0.08 + Math.cos(y * 1.57) * 0.08;
        h = ridge + yarn;
      } else if (category === 'linen' || category === 'khadi') {
        // Slubbed handloom warp/weft with organic thick/thin threads
        const warp = Math.sin((x / 2.2) * Math.PI) * 0.18;
        const weft = Math.sin((y / 2.6) * Math.PI) * 0.16;
        const slubX = Math.sin(x * 0.17 + Math.sin(y * 0.09) * 2.5) * 0.11;
        const slubY = Math.sin(y * 0.21 + Math.cos(x * 0.07) * 2.2) * 0.11;
        h = 0.5 + warp + weft + slubX + slubY;
      } else if (category === 'silk') {
        // Fine satin micro-weave (very smooth with directional thread shimmer)
        const satin = Math.sin(x * 2.2) * 0.05 + Math.sin((x + y * 3) * 0.9) * 0.04;
        h = 0.52 + satin;
      } else if (category === 'georgette_chiffon') {
        // High-twist crepe pebble grain
        const p1 = Math.sin(x * 1.3 + Math.cos(y * 1.1)) * 0.14;
        const p2 = Math.cos(y * 1.4 - Math.sin(x * 0.9)) * 0.14;
        h = 0.5 + p1 + p2;
      } else if (category === 'brocade_jamdani') {
        // Rich jacquard weave + raised diamond floral motif
        const baseWeave = ((x + y) % 4 < 2 ? 0.56 : 0.44);
        const mx = ((x % 64) - 32) / 32;
        const my = ((y % 64) - 32) / 32;
        const diamond = Math.abs(mx) + Math.abs(my);
        const motif = diamond < 0.48 && diamond > 0.22 ? 0.3 : diamond < 0.15 ? 0.32 : 0;
        h = baseWeave + motif;
      } else {
        // Fine Egyptian cotton poplin plain weave
        const checker = ((x >> 1) + (y >> 1)) & 1;
        const micro = Math.sin(x * Math.PI * 0.5) * Math.sin(y * Math.PI * 0.5) * 0.12;
        h = (checker ? 0.58 : 0.42) + micro;
      }
      height[y * size + x] = Math.max(0, Math.min(1, h));
    }
  }

  // --- 2. Albedo Canvas (sRGB) ---
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;
  ctx.fillStyle = rgbCss(rgb.r, rgb.g, rgb.b);
  ctx.fillRect(0, 0, size, size);

  // Subtle woven yarn color variation
  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;
  const isLight = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) > 155;
  const grainStrength = category === 'silk' ? 6 : category === 'linen' || category === 'khadi' ? 18 : 11;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const h = height[y * size + x] - 0.5;
      let delta = h * grainStrength * 2;
      if (isChambray && ((x + y) % 3 === 0)) {
        delta += 24; // Crisp white weft threads in chambray
      }
      d[idx] = clampByte(rgb.r + delta);
      d[idx + 1] = clampByte(rgb.g + delta);
      d[idx + 2] = clampByte(rgb.b + delta);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Apply store fabric surface patterns
  if (pattern.includes('stripe')) {
    // Crisp Bengal Stripe (navy/base + chalk white vertical stripes)
    ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
    for (let x = 0; x < size; x += 24) {
      ctx.fillRect(x, 0, 10, size);
      ctx.fillStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.fillRect(x + 12, 0, 2, size);
      ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
    }
  } else if (pattern.includes('gingham') || pattern.includes('check')) {
    // Micro Gingham Check
    const step = 16;
    ctx.fillStyle = 'rgba(250, 250, 252, 0.85)';
    for (let x = 0; x < size; x += step * 2) {
      ctx.fillRect(x, 0, step, size);
    }
    ctx.fillStyle = 'rgba(250, 250, 252, 0.42)';
    for (let y = 0; y < size; y += step * 2) {
      ctx.fillRect(0, y, size, step);
    }
  } else if (pattern.includes('houndstooth')) {
    // Classic Italian Houndstooth
    const cell = 16;
    ctx.fillStyle = 'rgba(244, 241, 234, 0.82)';
    for (let y = 0; y < size; y += cell * 2) {
      for (let x = 0; x < size; x += cell * 2) {
        ctx.fillRect(x, y, cell, cell);
        ctx.beginPath();
        ctx.moveTo(x + cell, y);
        ctx.lineTo(x + cell * 2, y);
        ctx.lineTo(x + cell, y + cell);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x, y + cell);
        ctx.lineTo(x + cell, y + cell);
        ctx.lineTo(x, y + cell * 2);
        ctx.closePath();
        ctx.fill();
      }
    }
  } else if (pattern.includes('floral') || category === 'brocade_jamdani') {
    // Metallic Gold Zari Jamdani Diamond Jaal
    ctx.strokeStyle = 'rgba(218, 178, 92, 0.78)';
    ctx.fillStyle = 'rgba(229, 193, 108, 0.62)';
    ctx.lineWidth = 2;
    const step = 64;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const cx = x + step / 2;
        const cy = y + step / 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 18);
        ctx.lineTo(cx + 18, cy);
        ctx.lineTo(cx, cy + 18);
        ctx.lineTo(cx - 18, cy);
        ctx.closePath();
        ctx.stroke();

        // Central motif flower
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fill();
        for (let a = 0; a < 4; a++) {
          const ang = (a * Math.PI) / 2;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(ang) * 9, cy + Math.sin(ang) * 9, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (pattern.includes('dobby') || category === 'khadi') {
    // Subtle handloom slub lines
    ctx.strokeStyle = isLight ? 'rgba(130, 120, 106, 0.14)' : 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let y = 4; y < size; y += 9) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  }

  // --- 3. Normal Map Canvas (Tangent Space, Linear) ---
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const nd = nImg.data;
  const strength =
    category === 'silk'
      ? 0.9
      : category === 'linen' || category === 'khadi' || category === 'brocade_jamdani'
      ? 2.8
      : 1.9;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const idx = (y * size + x) * 4;
      nd[idx] = clampByte((nx * invLen * 0.5 + 0.5) * 255);
      nd[idx + 1] = clampByte((ny * invLen * 0.5 + 0.5) * 255);
      nd[idx + 2] = clampByte((nz * invLen * 0.5 + 0.5) * 255);
      nd[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  // --- 4. Roughness Map Canvas (Linear Grayscale) ---
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);
  const rd = rImg.data;
  const baseRough =
    category === 'silk'
      ? 0.44
      : category === 'brocade_jamdani'
      ? 0.52
      : category === 'georgette_chiffon'
      ? 0.65
      : category === 'wool_blend'
      ? 0.74
      : category === 'linen' || category === 'khadi'
      ? 0.88
      : 0.79;

  for (let i = 0; i < size * size; i++) {
    const h = height[i];
    const rVal = clampByte((baseRough + (0.5 - h) * 0.16) * 255);
    rd[i * 4] = rVal;
    rd[i * 4 + 1] = rVal;
    rd[i * 4 + 2] = rVal;
    rd[i * 4 + 3] = 255;
  }
  rCtx.putImageData(rImg, 0, 0);

  // --- 5. Sheer Organza & Schiffli Lace Alpha Map ---
  const laceCanvas = document.createElement('canvas');
  laceCanvas.width = 128;
  laceCanvas.height = 128;
  const lCtx = laceCanvas.getContext('2d')!;
  lCtx.fillStyle = '#484848'; // Sheer translucent organza base
  lCtx.fillRect(0, 0, 128, 128);
  lCtx.strokeStyle = '#C8C8C8';
  lCtx.lineWidth = 1.5;
  for (let i = -128; i < 256; i += 16) {
    lCtx.beginPath();
    lCtx.moveTo(i, 0);
    lCtx.lineTo(i + 128, 128);
    lCtx.stroke();
    lCtx.beginPath();
    lCtx.moveTo(i + 128, 0);
    lCtx.lineTo(i, 128);
    lCtx.stroke();
  }
  lCtx.fillStyle = '#E8E8E8';
  for (let y = 16; y < 128; y += 32) {
    for (let x = 16; x < 128; x += 32) {
      lCtx.beginPath();
      lCtx.arc(x, y, 4.5, 0, Math.PI * 2);
      lCtx.fill();
    }
  }

  const repeatScale = pattern.includes('stripe') || pattern.includes('gingham') || pattern.includes('houndstooth') ? 4.5 : 5.5;

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(repeatScale, repeatScale);
  albedo.anisotropy = maxAnisotropy;

  const normal = new THREE.CanvasTexture(normalCanvas);
  normal.wrapS = THREE.RepeatWrapping;
  normal.wrapT = THREE.RepeatWrapping;
  normal.repeat.set(repeatScale, repeatScale);
  normal.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(repeatScale, repeatScale);
  roughness.anisotropy = maxAnisotropy;

  const laceAlpha = new THREE.CanvasTexture(laceCanvas);
  laceAlpha.wrapS = THREE.RepeatWrapping;
  laceAlpha.wrapT = THREE.RepeatWrapping;
  laceAlpha.repeat.set(4, 4);
  laceAlpha.anisotropy = maxAnisotropy;

  return { albedo, normal, roughness, laceAlpha };
}

export function createFabricMaterialBundle(
  baseColor: string,
  stitchColor: string,
  isDarkCloth: boolean,
  shopFabric: FabricProduct | null | undefined,
  buttonOption: string,
  maxAnisotropy: number
): FabricMaterialBundle {
  const { albedo, normal, roughness, laceAlpha } = createProceduralFabricTextures(
    baseColor,
    shopFabric,
    maxAnisotropy
  );

  const category = shopFabric?.materialCategory || 'cotton';
  const baseCol = new THREE.Color(baseColor);
  const sheenTint = baseCol.clone().lerp(new THREE.Color('#FFFFFF'), isDarkCloth ? 0.35 : 0.65);

  const sheenStrength =
    category === 'silk'
      ? 0.95
      : category === 'brocade_jamdani'
      ? 0.85
      : category === 'georgette_chiffon'
      ? 0.65
      : category === 'wool_blend'
      ? 0.55
      : 0.42;

  const sheenRoughness =
    category === 'silk' ? 0.32 : category === 'linen' || category === 'khadi' ? 0.82 : 0.58;

  const cloth = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: albedo,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: roughness,
    roughness: 1.0,
    metalness: category === 'brocade_jamdani' ? 0.14 : 0.0,
    sheen: sheenStrength,
    sheenRoughness,
    sheenColor: sheenTint,
    side: THREE.DoubleSide,
  });

  // Slightly deeper tone for inner collars, underside cuffs, pocket flaps, and folds
  const accentColor = baseCol.clone().multiplyScalar(isDarkCloth ? 1.18 : 0.92);
  const clothAccent = new THREE.MeshPhysicalMaterial({
    color: accentColor,
    map: albedo,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: roughness,
    roughness: 1.0,
    metalness: category === 'brocade_jamdani' ? 0.16 : 0.0,
    sheen: sheenStrength * 0.85,
    sheenRoughness,
    sheenColor: sheenTint,
    side: THREE.DoubleSide,
  });

  const sheer = new THREE.MeshPhysicalMaterial({
    color: baseCol.clone().lerp(new THREE.Color('#FFFFFF'), 0.28),
    alphaMap: laceAlpha,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.3, 0.3),
    transparent: true,
    opacity: 0.82,
    roughness: 0.52,
    metalness: 0.04,
    sheen: 0.75,
    sheenRoughness: 0.4,
    sheenColor: new THREE.Color('#FFFFFF'),
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const piping = new THREE.MeshStandardMaterial({
    color: new THREE.Color(stitchColor),
    roughness: 0.48,
    metalness: stitchColor.toLowerCase() === '#d97706' ? 0.45 : 0.08,
  });

  const stitch = new THREE.MeshStandardMaterial({
    color: new THREE.Color(stitchColor),
    roughness: 0.65,
    metalness: 0.05,
  });

  // Calibrated hardware material based on button finish
  let hardware: THREE.MeshPhysicalMaterial;
  if (buttonOption === 'antique_brass' || buttonOption === 'metal_snap_buttons') {
    hardware = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#C99A45'),
      metalness: 0.92,
      roughness: 0.24,
      clearcoat: 0.35,
    });
  } else if (buttonOption === 'dark_horn') {
    hardware = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#272320'),
      metalness: 0.12,
      roughness: 0.22,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    });
  } else {
    // Mother of Pearl (iridescent lustrous white)
    hardware = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#F8F6F0'),
      metalness: 0.08,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
      iridescence: 0.75,
      iridescenceIOR: 1.35,
    });
  }

  const goldTrim = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#D4A64A'),
    metalness: 0.88,
    roughness: 0.28,
    clearcoat: 0.25,
  });

  const lining = new THREE.MeshStandardMaterial({
    color: isDarkCloth ? new THREE.Color('#1B2432') : new THREE.Color('#E8E3D9'),
    roughness: 0.86,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const dispose = () => {
    albedo.dispose();
    normal.dispose();
    roughness.dispose();
    laceAlpha.dispose();
    cloth.dispose();
    clothAccent.dispose();
    sheer.dispose();
    piping.dispose();
    stitch.dispose();
    hardware.dispose();
    goldTrim.dispose();
    lining.dispose();
  };

  return {
    cloth,
    clothAccent,
    sheer,
    piping,
    stitch,
    hardware,
    goldTrim,
    lining,
    dispose,
  };
}

/**
 * Generates a high-DPI embroidered monogram decal material for 3D placement
 * with satin-stitch depth and contrast protection on dark or light fabrics.
 */
export function createMonogramDecalMaterial(
  stitchingSpecs: StitchingSpecifications,
  isDarkCloth: boolean,
  maxAnisotropy: number
): THREE.MeshPhysicalMaterial | null {
  if (!stitchingSpecs.hasMonogram) return null;
  const raw = (stitchingSpecs.monogramText || '').trim();
  const display = (raw || 'MONO').slice(0, 6);

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  const fontKey = stitchingSpecs.monogramFont || 'classic_serif';
  const fontSpec =
    fontKey === 'script_cursive'
      ? 'italic 600 58px Georgia, "Times New Roman", serif'
      : fontKey === 'modern_sans'
      ? '700 46px "Plus Jakarta Sans", system-ui, sans-serif'
      : fontKey === 'block_bold'
      ? '900 48px "Arial Black", system-ui, sans-serif'
      : '700 52px Georgia, "Playfair Display", serif';

  let threadColor = stitchingSpecs.monogramColor || '#2C3A52';
  // Protect contrast on dark cloth if thread is very dark
  const rgb = hexToRgb(threadColor);
  const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  if (isDarkCloth && lum < 0.25) {
    threadColor = '#E2C278';
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = fontSpec;

  // Subtle embroidered shadow under-stitch for tactile relief
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillText(display, 129, 67);

  // Main satin-stitch lettering
  ctx.fillStyle = threadColor;
  ctx.fillText(display, 128, 64);

  // Delicate satin highlight rim
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 1.2;
  ctx.strokeText(display, 128, 63);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;

  return new THREE.MeshPhysicalMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.08,
    roughness: 0.35,
    metalness: 0.2,
    sheen: 0.8,
    sheenColor: new THREE.Color(threadColor),
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
