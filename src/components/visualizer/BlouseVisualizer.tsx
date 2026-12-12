import React from 'react';
import { StitchingSpecifications } from '../../types/tailor';

interface BlouseVisualizerProps {
  customizations: Record<string, string>;
  stitchingSpecs: StitchingSpecifications;
  baseColor: string;
  stitchColor: string;
  isDarkCloth: boolean;
  viewMode: 'realistic' | 'blueprint';
}

export const BlouseVisualizer: React.FC<BlouseVisualizerProps> = ({
  customizations,
  stitchingSpecs: _stitchingSpecs,
  baseColor: _baseColor,
  stitchColor,
  isDarkCloth: _isDarkCloth,
  viewMode,
}) => {
  const cutPattern = customizations['cut_pattern'] || 'princess_cut';
  const frontNeck = customizations['front_neck_style'] || 'sweetheart_neck';
  const backDesign = customizations['back_design'] || 'back_hook_dori';
  const sleeveStyle = customizations['sleeve_style'] || 'elbow_length';

  const isPrincessCut = cutPattern.includes('princess');
  const isPadded = cutPattern.includes('padded');
  const is4Dart = cutPattern.includes('4dart') || cutPattern.includes('traditional');

  const isSleeveless = sleeveStyle.includes('sleeveless');
  const isElbow = sleeveStyle.includes('elbow');
  const isFullSleeve = sleeveStyle.includes('full');

  const hasDoriTassels = backDesign.includes('dori') || backDesign.includes('latkan');
  const isBackPotli = backDesign.includes('potli');
  const isBackKeyhole = backDesign.includes('keyhole');
  const isBackHighClosed = backDesign.includes('high') || backDesign.includes('closed');

  const strokeColor = viewMode === 'blueprint' ? '#38BDF8' : '#0F172A';

  return (
    <g id="garment-blouse-group">
      {/* 1. Cropped Blouse Main Body Silhouette */}
      <path
        d="M 185 110 
           L 215 110 
           Q 250 130 285 110 
           L 315 110 
           C 335 125 355 160 345 205 
           L 330 330 
           L 170 330 
           L 155 205 
           C 145 160 165 125 185 110 Z"
        fill="url(#fabTextureSilk)"
        stroke={strokeColor}
        strokeWidth={viewMode === 'blueprint' ? '1.5' : '1.2'}
      />

      {/* Volumetric Bust Cup & Shading */}
      {viewMode === 'realistic' && (
        <>
          <path
            d="M 185 110 L 215 110 Q 250 130 285 110 L 315 110 C 335 125 355 160 345 205 L 330 330 L 170 330 L 155 205 C 145 160 165 125 185 110 Z"
            fill="url(#bodyShadingHoriz)"
            style={{ mixBlendMode: 'multiply' }}
          />
          <ellipse cx="206" cy="228" rx={isPadded ? 33 : 28} ry={isPadded ? 28 : 23} fill="#FFFFFF" opacity={isPadded ? '0.22' : '0.10'} />
          <ellipse cx="294" cy="228" rx={isPadded ? 33 : 28} ry={isPadded ? 28 : 23} fill="#FFFFFF" opacity={isPadded ? '0.22' : '0.10'} />
        </>
      )}

      {/* 2. Cut Pattern: Princess Cut vs 4-Dart Katori vs Padded Soft Cups */}
      <g id="blouse-seam-lines">
        {isPadded ? (
          <>
            {/* Structured Padded Cup Contours + Princess Seam */}
            <path d="M 162 170 Q 198 232 204 328" fill="none" stroke={stitchColor} strokeWidth="1.2" strokeDasharray="3 1.5" />
            <path d="M 338 170 Q 302 232 296 328" fill="none" stroke={stitchColor} strokeWidth="1.2" strokeDasharray="3 1.5" />
            <path d="M 176 238 Q 206 270 238 238" fill="none" stroke="#D97706" strokeWidth="1.2" strokeDasharray="2.5 2" opacity="0.7" />
            <path d="M 262 238 Q 294 270 324 238" fill="none" stroke="#D97706" strokeWidth="1.2" strokeDasharray="2.5 2" opacity="0.7" />
          </>
        ) : isPrincessCut && !is4Dart ? (
          <>
            <path d="M 160 170 Q 200 230 205 330" fill="none" stroke={stitchColor} strokeWidth="1.2" strokeDasharray="3 1.5" />
            <path d="M 340 170 Q 300 230 295 330" fill="none" stroke={stitchColor} strokeWidth="1.2" strokeDasharray="3 1.5" />
          </>
        ) : (
          /* Traditional 4-Dart Katori Construction */
          <>
            <line x1="205" y1="258" x2="205" y2="330" stroke={stitchColor} strokeWidth="1.1" strokeDasharray="3 1.5" />
            <line x1="295" y1="258" x2="295" y2="330" stroke={stitchColor} strokeWidth="1.1" strokeDasharray="3 1.5" />
            <line x1="164" y1="238" x2="196" y2="233" stroke={stitchColor} strokeWidth="1.1" strokeDasharray="3 1.5" />
            <line x1="336" y1="238" x2="304" y2="233" stroke={stitchColor} strokeWidth="1.1" strokeDasharray="3 1.5" />
            <line x1="176" y1="186" x2="198" y2="212" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />
            <line x1="324" y1="186" x2="302" y2="212" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />
          </>
        )}
      </g>

      {/* 3. Sleeves */}
      {isSleeveless ? (
        /* Clean Sleeveless Strap Piping */
        <g id="blouse-sleeveless-trim">
          <path d="M 185 110 C 165 125 145 160 155 205" fill="none" stroke="#D97706" strokeWidth="2.4" />
          <path d="M 315 110 C 335 125 355 160 345 205" fill="none" stroke="#D97706" strokeWidth="2.4" />
        </g>
      ) : (
        <g id="blouse-sleeves">
          {isFullSleeve ? (
            <>
              <path d="M 185 110 L 105 210 L 95 390 L 135 385 L 145 220 L 155 205 Z" fill="url(#sheerOrganzaPattern)" stroke={strokeColor} strokeWidth="1.2" />
              <line x1="95" y1="390" x2="135" y2="385" stroke="#D97706" strokeWidth="2.5" />
              <path d="M 315 110 L 395 210 L 405 390 L 365 385 L 355 220 L 345 205 Z" fill="url(#sheerOrganzaPattern)" stroke={strokeColor} strokeWidth="1.2" />
              <line x1="365" y1="385" x2="405" y2="390" stroke="#D97706" strokeWidth="2.5" />
            </>
          ) : isElbow ? (
            <>
              <path d="M 185 110 L 120 185 L 132 280 L 165 270 L 155 205 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
              <line x1="132" y1="280" x2="165" y2="270" stroke="#D97706" strokeWidth="3" />
              <path d="M 315 110 L 380 185 L 368 280 L 335 270 L 345 205 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
              <line x1="335" y1="270" x2="368" y2="280" stroke="#D97706" strokeWidth="3" />
            </>
          ) : (
            /* Short Cap Sleeve */
            <>
              <path d="M 185 110 L 128 162 L 146 205 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
              <line x1="128" y1="162" x2="146" y2="205" stroke="#D97706" strokeWidth="2.5" />
              <path d="M 315 110 L 372 162 L 354 205 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
              <line x1="354" y1="205" x2="372" y2="162" stroke="#D97706" strokeWidth="2.5" />
            </>
          )}
        </g>
      )}

      {/* 4. Front Neckline Shapes */}
      <g id="blouse-front-neck" filter="url(#softLayerShadow)">
        {frontNeck === 'deep_round_neck' ? (
          <g>
            <path d="M 215 110 Q 250 195 285 110" fill="#0F172A" opacity="0.4" />
            <path d="M 215 110 Q 250 195 285 110" fill="none" stroke="#D97706" strokeWidth="2.5" />
          </g>
        ) : frontNeck === 'v_shape_neck' ? (
          <g>
            <polygon points="215,110 285,110 250,195" fill="#0F172A" opacity="0.4" />
            <path d="M 215 110 L 250 195 L 285 110" fill="none" stroke="#D97706" strokeWidth="2.5" />
          </g>
        ) : frontNeck === 'boat_neck' ? (
          <g>
            <path d="M 198 110 Q 250 138 302 110" fill="#0F172A" opacity="0.4" />
            <path d="M 198 110 Q 250 138 302 110" fill="none" stroke="#D97706" strokeWidth="2.5" />
          </g>
        ) : (
          <g>
            <path d="M 210 110 Q 230 162 250 146 Q 270 162 290 110" fill="#0F172A" opacity="0.4" />
            <path d="M 210 110 Q 230 162 250 146 Q 270 162 290 110" fill="none" stroke="#D97706" strokeWidth="2.5" />
          </g>
        )}
      </g>

      {/* 5. Hanging Tassel Dori Strings if Dori Back chosen */}
      {hasDoriTassels && (
        <g id="blouse-dori-latkan" filter="url(#softLayerShadow)">
          <path d="M 215 115 Q 250 136 285 115" fill="none" stroke="#D97706" strokeWidth="1.8" strokeDasharray="3 1.5" />
          <path d="M 245 128 Q 236 172 228 228" stroke="#D97706" strokeWidth="1.6" fill="none" />
          <circle cx="228" cy="230" r="4" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.8" />
          <polygon points="223,234 233,234 228,248" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.6" />

          <path d="M 255 128 Q 264 172 272 228" stroke="#D97706" strokeWidth="1.6" fill="none" />
          <circle cx="272" cy="230" r="4" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.8" />
          <polygon points="267,234 277,234 272,248" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.6" />
        </g>
      )}

      {/* 6. Cropped Underbust Waistband & Gold Trim */}
      <polygon points="168,315 332,315 330,335 170,335" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" />
      <line x1="168" y1="315" x2="332" y2="315" stroke="#D97706" strokeWidth="2.5" />
      <line x1="170" y1="335" x2="330" y2="335" stroke="#D97706" strokeWidth="2.5" />

      {/* 7. Dedicated Back-Design Preview Inset Card (Shows all 4 Back Designs live!) */}
      <g id="blouse-back-inset" transform="translate(170, 368)">
        <rect x="0" y="0" width="160" height="145" rx="12" fill="rgba(15, 23, 42, 0.55)" stroke="rgba(148, 163, 184, 0.45)" strokeWidth="1" />
        <text x="80" y="18" textAnchor="middle" fill="#E2E8F0" fontSize="9.5" fontWeight="bold" letterSpacing="0.8">
          BACK VIEW · {isBackPotli ? 'POTLI BUTTONS' : isBackKeyhole ? 'KEYHOLE DROP' : isBackHighClosed ? 'HIGH COVERED' : 'DEEP DORI TIE'}
        </text>
        {/* Mini Back Blouse Silhouette */}
        <path
          d="M 48 30 L 66 30 Q 80 38 94 30 L 112 30 L 122 65 L 115 128 L 45 128 L 38 65 Z"
          fill="url(#fabTextureSilk)"
          stroke={strokeColor}
          strokeWidth="1"
        />
        {isBackPotli ? (
          <g>
            <path d="M 62 30 Q 80 54 98 30" fill="#0F172A" opacity="0.45" />
            <line x1="80" y1="45" x2="80" y2="126" stroke="#0F172A" strokeWidth="0.9" />
            {[54, 68, 82, 96, 110, 122].map((py, idx) => (
              <circle key={`bpotli-${idx}`} cx="80" cy={py} r="3.4" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.6" />
            ))}
          </g>
        ) : isBackKeyhole ? (
          <g>
            <path d="M 64 30 Q 80 42 96 30" fill="#0F172A" opacity="0.4" />
            <circle cx="80" cy="40" r="2.6" fill="url(#goldButtonGrad)" />
            <path d="M 80 46 C 95 62 96 92 80 105 C 64 92 65 62 80 46 Z" fill="#0F172A" opacity="0.65" stroke="#D97706" strokeWidth="1.6" />
          </g>
        ) : isBackHighClosed ? (
          <g>
            <path d="M 62 30 Q 80 40 98 30" fill="#0F172A" opacity="0.35" stroke="#D97706" strokeWidth="1.5" />
            <line x1="80" y1="38" x2="80" y2="128" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="3 2" />
            <line x1="45" y1="122" x2="115" y2="122" stroke="#D97706" strokeWidth="1.8" />
          </g>
        ) : (
          /* Deep Back Cutout with Dori Latkan */
          <g>
            <path d="M 56 30 Q 80 112 104 30" fill="#0F172A" opacity="0.65" stroke="#D97706" strokeWidth="1.8" />
            <path d="M 61 48 Q 80 56 99 48" fill="none" stroke="#D97706" strokeWidth="1.6" />
            <path d="M 78 52 Q 74 74 70 92" stroke="#D97706" strokeWidth="1.3" fill="none" />
            <path d="M 82 52 Q 86 74 90 92" stroke="#D97706" strokeWidth="1.3" fill="none" />
            <polygon points="67,92 73,92 70,102" fill="url(#goldButtonGrad)" />
            <polygon points="87,92 93,92 90,102" fill="url(#goldButtonGrad)" />
          </g>
        )}
      </g>

      {/* 8. Blueprint Technical Specs Mode */}
      {viewMode === 'blueprint' && (
        <g id="blueprint-blouse-specs">
          <line x1="250" y1="145" x2="250" y2="80" stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
          <text x="250" y="72" textAnchor="middle" fill="#F59E0B" fontSize="9" fontWeight="bold">Front Neck Plunge</text>

          <line x1="170" y1="325" x2="110" y2="325" stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
          <text x="105" y="329" textAnchor="end" fill="#F59E0B" fontSize="9" fontWeight="bold">
            {isPadded ? 'Padded Soft Cups' : isPrincessCut ? 'Princess Cut Contour' : '4-Dart Katori'}
          </text>
        </g>
      )}
    </g>
  );
};
