import React from 'react';
import { StitchingSpecifications } from '../../types/tailor';
import { GarmentSlug } from '../../utils/garmentSlug';

interface MonogramOverlayProps {
  slug: GarmentSlug;
  stitchingSpecs: StitchingSpecifications;
  isDarkCloth: boolean;
  viewMode: 'realistic' | 'blueprint';
  hasHalfSleeve?: boolean;
  hasSleeveless?: boolean;
  isKaftan?: boolean;
}

export const MonogramOverlay: React.FC<MonogramOverlayProps> = ({
  slug,
  stitchingSpecs,
  isDarkCloth,
  viewMode,
  hasHalfSleeve = false,
  hasSleeveless = false,
  isKaftan = false,
}) => {
  if (!stitchingSpecs.hasMonogram) return null;

  const rawText = (stitchingSpecs.monogramText || '').trim();
  const displayText = rawText ? rawText.slice(0, 8).toUpperCase() : 'MONO';

  // Resolve typography
  const font = stitchingSpecs.monogramFont || 'classic_serif';
  const fontFamily =
    font === 'script_cursive' || font === 'modern_script'
      ? "'Georgia', 'Times New Roman', serif"
      : font === 'modern_sans'
      ? "ui-sans-serif, system-ui, sans-serif"
      : font === 'block_bold' || font === 'bold_block'
      ? "ui-monospace, SFMono-Regular, monospace"
      : "'Playfair Display', Georgia, serif";

  const fontStyle = font === 'script_cursive' || font === 'modern_script' ? 'italic' : 'normal';
  const fontWeight = font === 'block_bold' || font === 'bold_block' ? '900' : '700';

  // Resolve thread ink color with automatic visibility fallback against dark/light fabric
  const requestedColor = stitchingSpecs.monogramColor || '#D97706';
  const isRequestedDark =
    requestedColor.toLowerCase() === '#1e3a8a' ||
    requestedColor.toLowerCase() === '#1e2530' ||
    requestedColor.toLowerCase() === '#0f172a';
  const isRequestedWhite =
    requestedColor.toLowerCase() === '#ffffff' ||
    requestedColor.toLowerCase() === '#fcfbf8';

  const inkColor =
    isDarkCloth && isRequestedDark
      ? '#E2E8F0'
      : !isDarkCloth && isRequestedWhite
      ? '#2C3A52'
      : requestedColor;

  const placement = stitchingSpecs.monogramPlacement || 'left_cuff';

  // Garment-specific anchor coordinates (x, y, rotation, fontSize)
  let x = 200;
  let y = 235;
  let rotate = 0;
  let fontSize = displayText.length > 5 ? 8.5 : 10.5;

  const isBottomGarment = slug === 'formal-trouser' || slug === 'pajama';

  if (isBottomGarment) {
    if (placement === 'shirt_tail') {
      x = 315;
      y = 468;
    } else if (placement === 'collar_inner') {
      x = 250;
      y = 116;
    } else {
      // Waistband / pocket corner for trousers & pajamas
      x = 186;
      y = 117;
    }
  } else if (slug === 'saree-blouse') {
    if (placement === 'left_cuff' && !hasSleeveless) {
      x = 352;
      y = 266;
      rotate = -12;
      fontSize = displayText.length > 5 ? 7.5 : 9;
    } else if (placement === 'collar_inner') {
      x = 250;
      y = 122;
      fontSize = 8.5;
    } else if (placement === 'shirt_tail') {
      x = 302;
      y = 327;
      fontSize = 8.5;
    } else {
      x = 296;
      y = 230;
    }
  } else if (slug === 'kids-frock') {
    if (placement === 'left_cuff' && !hasSleeveless) {
      x = 365;
      y = 212;
      fontSize = 8.5;
    } else if (placement === 'collar_inner') {
      x = 250;
      y = 118;
      fontSize = 8.5;
    } else if (placement === 'shirt_tail') {
      x = 325;
      y = 448;
    } else {
      x = 292;
      y = 195;
    }
  } else {
    // Shirt, Panjabi, Three-Piece, Kurti, Burkha
    if (placement === 'left_cuff') {
      if (hasSleeveless || isKaftan) {
        x = 320;
        y = 240;
      } else if (hasHalfSleeve) {
        x = 385;
        y = 215;
        rotate = 22;
        fontSize = displayText.length > 5 ? 7.5 : 9;
      } else if (slug === 'kurti' || slug === 'three-piece') {
        x = 360;
        y = 305;
        rotate = -10;
        fontSize = displayText.length > 5 ? 7.5 : 9;
      } else {
        x = 408;
        y = 405;
        rotate = 6;
        fontSize = displayText.length > 5 ? 7.5 : 9;
      }
    } else if (placement === 'collar_inner') {
      x = 250;
      y = slug === 'formal-shirt' ? 114 : 102;
      fontSize = displayText.length > 5 ? 7.5 : 8.5;
    } else if (placement === 'shirt_tail') {
      x = 312;
      y = slug === 'burkha' ? 495 : slug === 'formal-shirt' ? 462 : 450;
    } else {
      // chest_pocket (viewer's right = wearer's left chest, or viewer's left pocket corner)
      x = slug === 'formal-shirt' ? 192 : 292;
      y = slug === 'formal-shirt' ? 248 : 206;
    }
  }

  const badgeWidth = Math.max(36, displayText.length * 7.2 + 12);

  return (
    <g id="garment-live-monogram" pointerEvents="none">
      <g transform={`translate(${x}, ${y}) rotate(${rotate})`}>
        {/* Subtle embroidered crest halo for legibility */}
        <rect
          x={-badgeWidth / 2}
          y={-9.5}
          width={badgeWidth}
          height={17}
          rx={4}
          fill={isDarkCloth ? 'rgba(15, 23, 42, 0.55)' : 'rgba(255, 255, 255, 0.72)'}
          stroke={inkColor}
          strokeWidth="0.7"
          strokeDasharray="2 1.2"
          opacity={viewMode === 'blueprint' ? 0.95 : 0.88}
        />
        <text
          x={0}
          y={2.5}
          textAnchor="middle"
          fill={inkColor}
          fontSize={fontSize}
          fontFamily={fontFamily}
          fontStyle={fontStyle}
          fontWeight={fontWeight}
          letterSpacing="1.2"
        >
          {displayText}
        </text>
      </g>

      {viewMode === 'blueprint' && (
        <g>
          <circle cx={x} cy={y} r={3} fill="none" stroke="#F59E0B" strokeWidth="1" />
          <line x1={x} y1={y - 12} x2={x + 28} y2={y - 26} stroke="#F59E0B" strokeWidth="0.9" strokeDasharray="2 2" />
          <text x={x + 31} y={y - 24} fill="#F59E0B" fontSize="8.5" fontWeight="bold">
            Monogram: {displayText}
          </text>
        </g>
      )}
    </g>
  );
};
