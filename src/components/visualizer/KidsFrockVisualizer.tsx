import React from 'react';
import { StitchingSpecifications } from '../../types/tailor';

interface KidsFrockVisualizerProps {
  customizations: Record<string, string>;
  stitchingSpecs: StitchingSpecifications;
  baseColor: string;
  stitchColor: string;
  isDarkCloth: boolean;
  viewMode: 'realistic' | 'blueprint';
}

export const KidsFrockVisualizer: React.FC<KidsFrockVisualizerProps> = ({
  customizations,
  stitchingSpecs: _stitchingSpecs,
  baseColor: _baseColor,
  stitchColor,
  isDarkCloth: _isDarkCloth,
  viewMode,
}) => {
  const flare = customizations['frock_flare'] || 'pleated_flare';
  const sleeve = customizations['frock_sleeve'] || 'flutter_ruffle';

  const isUmbrella = flare.includes('umbrella') || flare.includes('twirl');
  const isThreeQuarter = sleeve.includes('three_quarter') || sleeve.includes('3_4');
  const isSleeveless = sleeve.includes('sleeveless');
  const isFlutter = !isThreeQuarter && !isSleeveless;

  const strokeColor = viewMode === 'blueprint' ? '#38BDF8' : '#0F172A';
  const skirtLeftX = isUmbrella ? 72 : 112;
  const skirtRightX = isUmbrella ? 428 : 388;
  const bottomY = 472;

  const skirtPath = isUmbrella
    ? `M 178 242 L 322 242 Q 388 350 ${skirtRightX} ${bottomY} Q 250 ${bottomY + 34} ${skirtLeftX} ${bottomY} Q 112 350 178 242 Z`
    : `M 178 242 L 322 242 L ${skirtRightX} ${bottomY} Q 250 ${bottomY + 14} ${skirtLeftX} ${bottomY} Z`;

  return (
    <g id="garment-kids-frock-group">
      {/* 1. Bodice Top */}
      <path
        d="M 192 104 
           L 216 104 
           Q 250 132 284 104 
           L 308 104 
           C 326 116 336 146 332 184 
           L 322 244 
           L 178 244 
           L 168 184 
           C 164 146 174 116 192 104 Z"
        fill="url(#fabTextureSilk)"
        stroke={strokeColor}
        strokeWidth={viewMode === 'blueprint' ? '1.5' : '1.2'}
      />

      {/* 2. Skirt Silhouette (Box Pleated vs Umbrella Circle Twirl) */}
      <path
        d={skirtPath}
        fill="url(#fabTextureSilk)"
        stroke={strokeColor}
        strokeWidth={viewMode === 'blueprint' ? '1.5' : '1.2'}
      />

      {/* Realistic Volumetric Shading & Skirt Folds */}
      {viewMode === 'realistic' && (
        <>
          <path d={skirtPath} fill="url(#bodyShadingHoriz)" style={{ mixBlendMode: 'multiply' }} />
          <path d={skirtPath} fill="url(#bodyShadingVert)" />

          {isUmbrella ? (
            /* Flowing Circular Umbrella Twirl Drapes */
            <>
              <path d="M 205 246 Q 165 360 118 475" stroke="#000000" strokeWidth="2.4" opacity="0.22" fill="none" />
              <path d="M 232 246 Q 212 365 186 485" stroke="#000000" strokeWidth="2" opacity="0.18" fill="none" />
              <path d="M 268 246 Q 288 365 314 485" stroke="#000000" strokeWidth="2" opacity="0.18" fill="none" />
              <path d="M 295 246 Q 335 360 382 475" stroke="#000000" strokeWidth="2.4" opacity="0.22" fill="none" />
            </>
          ) : (
            /* Crisp Box Pleats from Waistline */
            <>
              {[198, 224, 250, 276, 302].map((topX, idx) => {
                const offset = (idx - 2) * 52;
                return (
                  <g key={`pleat-${idx}`}>
                    <line
                      x1={topX}
                      y1="246"
                      x2={250 + offset}
                      y2={bottomY + 4}
                      stroke="#000000"
                      strokeWidth="1.6"
                      opacity="0.22"
                    />
                    <line
                      x1={topX + 4}
                      y1="246"
                      x2={250 + offset + 6}
                      y2={bottomY + 4}
                      stroke={stitchColor}
                      strokeWidth="0.7"
                      strokeDasharray="3 2"
                      opacity="0.55"
                    />
                  </g>
                );
              })}
            </>
          )}
        </>
      )}

      {/* 3. Sleeves (Flutter Puff vs 3/4 Comfort vs Sleeveless Piping) */}
      {isSleeveless ? (
        <g id="frock-sleeveless-piping">
          <path d="M 192 104 C 174 116 164 146 168 184" fill="none" stroke="#D97706" strokeWidth="2.6" />
          <path d="M 308 104 C 326 116 336 146 332 184" fill="none" stroke="#D97706" strokeWidth="2.6" />
        </g>
      ) : isThreeQuarter ? (
        <g id="frock-three-quarter-sleeves">
          <path d="M 192 104 L 122 178 L 134 272 L 166 262 L 168 184 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
          <line x1="134" y1="270" x2="166" y2="260" stroke="#D97706" strokeWidth="2.2" />
          <path d="M 308 104 L 378 178 L 366 272 L 334 262 L 332 184 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
          <line x1="334" y1="260" x2="366" y2="270" stroke="#D97706" strokeWidth="2.2" />
        </g>
      ) : isFlutter ? (
        /* Soft Flutter / Puff Sleeves */
        <g id="frock-flutter-sleeves" filter="url(#softLayerShadow)">
          <path
            d="M 192 104 C 155 96 122 128 128 172 Q 145 190 168 180 Z"
            fill="url(#fabTextureSilk)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
          <path d="M 128 172 Q 145 190 168 180" fill="none" stroke="#D97706" strokeWidth="2" strokeDasharray="3 1.5" />

          <path
            d="M 308 104 C 345 96 378 128 372 172 Q 355 190 332 180 Z"
            fill="url(#fabTextureSilk)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
          <path d="M 372 172 Q 355 190 332 180" fill="none" stroke="#D97706" strokeWidth="2" strokeDasharray="3 1.5" />
        </g>
      ) : null}

      {/* 4. Peter Pan / Rounded Festive Neckline */}
      <g id="frock-neckline" filter="url(#softLayerShadow)">
        <path d="M 216 104 Q 250 144 284 104" fill="#0F172A" opacity="0.32" />
        <path d="M 216 104 Q 250 144 284 104" fill="none" stroke="#D97706" strokeWidth="2.4" />
      </g>

      {/* 5. Waistband Sash & Festive Ribbon Bow (Extra pronounced on Umbrella + Bow) */}
      <g id="frock-waist-sash" filter="url(#softLayerShadow)">
        <rect x="176" y="232" width="148" height="16" rx="4" fill="#D97706" opacity="0.88" stroke="#78350F" strokeWidth="0.9" />
        {isUmbrella && (
          <g id="frock-ribbon-bow">
            {/* Left & Right Bow Loops */}
            <path d="M 250 240 C 228 220 206 232 216 248 C 224 256 240 248 250 240 Z" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.9" />
            <path d="M 250 240 C 272 220 294 232 284 248 C 276 256 260 248 250 240 Z" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.9" />
            {/* Flowing Ribbon Tails */}
            <path d="M 246 244 L 228 296 L 240 290 L 250 248 Z" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.8" />
            <path d="M 254 244 L 272 296 L 260 290 L 250 248 Z" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.8" />
            <circle cx="250" cy="240" r="5" fill="#FEF08A" stroke="#78350F" strokeWidth="0.9" />
          </g>
        )}
      </g>

      {/* 6. Decorative Hem Border */}
      <path
        d={isUmbrella
          ? `M ${skirtLeftX} ${bottomY} Q 250 ${bottomY + 34} ${skirtRightX} ${bottomY}`
          : `M ${skirtLeftX} ${bottomY} Q 250 ${bottomY + 14} ${skirtRightX} ${bottomY}`
        }
        fill="none"
        stroke="#D97706"
        strokeWidth="3.2"
      />

      {/* 7. Blueprint Specs Mode */}
      {viewMode === 'blueprint' && (
        <g id="blueprint-frock-specs">
          <line x1="324" y1="240" x2="405" y2="240" stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
          <text x="410" y="244" fill="#F59E0B" fontSize="9" fontWeight="bold">
            {isUmbrella ? 'Sash + Back Bow' : 'Box-Pleat Waist'}
          </text>

          <line x1="250" y1={bottomY + 26} x2="250" y2={bottomY + 42} stroke="#38BDF8" strokeWidth="1" strokeDasharray="2 2" />
          <text x="250" y={bottomY + 53} textAnchor="middle" fill="#38BDF8" fontSize="9.5" fontWeight="bold">
            {isUmbrella ? 'Full Circle Umbrella Twirl' : 'Structured Box-Pleat Flare'}
          </text>
        </g>
      )}
    </g>
  );
};
