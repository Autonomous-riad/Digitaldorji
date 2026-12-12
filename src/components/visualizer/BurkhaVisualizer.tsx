import React from 'react';
import { StitchingSpecifications } from '../../types/tailor';

interface BurkhaVisualizerProps {
  customizations: Record<string, string>;
  stitchingSpecs: StitchingSpecifications;
  baseColor: string;
  stitchColor: string;
  isDarkCloth: boolean;
  viewMode: 'realistic' | 'blueprint';
}

export const BurkhaVisualizer: React.FC<BurkhaVisualizerProps> = ({
  customizations,
  stitchingSpecs: _stitchingSpecs,
  baseColor: _baseColor,
  stitchColor,
  isDarkCloth: _isDarkCloth,
  viewMode,
}) => {
  // Match canonical group keys in garments.ts (abaya_style, cuff_type) plus legacy aliases
  const abayaCut =
    customizations['abaya_style'] ||
    customizations['burkha_cut'] ||
    'front_open_snap';
  const sleeve =
    customizations['cuff_type'] ||
    customizations['sleeve_cuff'] ||
    'elastic_ruched_cuff';
  const pocket = customizations['pocket_option'] || 'dual_concealed_side_pockets';

  const isUmbrella = abayaCut.includes('umbrella');
  const isKaftan = abayaCut.includes('kaftan') || abayaCut.includes('batwing') || abayaCut.includes('butterfly');
  const isFrontOpen = !isUmbrella && !isKaftan && (abayaCut.includes('open') || abayaCut.includes('snap') || abayaCut.includes('cardigan'));

  const isElasticRuched = sleeve.includes('elastic') || sleeve.includes('ruched') || sleeve.includes('smock');
  const isButtonLaceCuff = sleeve.includes('lace') || sleeve.includes('button');

  const bottomWidthOffset = isUmbrella ? 78 : isKaftan ? 54 : 26;
  const bottomY = 515;
  const strokeColor = viewMode === 'blueprint' ? '#38BDF8' : '#0F172A';

  const bodyPath = isKaftan
    ? `M 200 90 
       Q 250 106 300 90 
       L 440 250 
       Q 424 295 398 318 
       L ${374 + bottomWidthOffset} ${bottomY} 
       L ${126 - bottomWidthOffset} ${bottomY} 
       L 102 318 
       Q 76 295 60 250 Z`
    : `M 185 90 
       L 215 90 
       Q 250 105 285 90 
       L 315 90 
       C 335 100 370 135 365 180 
       L 360 180 
       L ${375 + bottomWidthOffset} ${bottomY} 
       L ${125 - bottomWidthOffset} ${bottomY} 
       L 140 180 
       L 135 180 
       C 130 135 165 100 185 90 Z`;

  return (
    <g id="garment-burkha-group">
      {/* 1. Main Abaya Silhouette */}
      <path
        d={bodyPath}
        fill="url(#fabTextureSilk)"
        stroke={strokeColor}
        strokeWidth={viewMode === 'blueprint' ? '1.5' : '1.2'}
      />

      {/* Realistic Deep Fabric Drape Shadows Matching Active Silhouette */}
      {viewMode === 'realistic' && (
        <>
          <path d={bodyPath} fill="url(#bodyShadingHoriz)" style={{ mixBlendMode: 'multiply' }} />
          <path d={bodyPath} fill="url(#bodyShadingVert)" />

          {isKaftan ? (
            /* Flowing Batwing Drape Folds */
            <>
              <path d="M 175 180 Q 130 270 108 322" stroke="#000000" strokeWidth="2.2" opacity="0.22" fill="none" />
              <path d="M 325 180 Q 370 270 392 322" stroke="#000000" strokeWidth="2.2" opacity="0.22" fill="none" />
              <path d="M 215 160 Q 195 340 175 512" stroke="#000000" strokeWidth="2" opacity="0.2" fill="none" />
              <path d="M 285 160 Q 305 340 325 512" stroke="#000000" strokeWidth="2" opacity="0.2" fill="none" />
              {/* Kaftan decorative edge lace along batwing openings */}
              <path d="M 440 250 Q 424 295 398 318" fill="none" stroke="#D97706" strokeWidth="2.6" strokeDasharray="3 1.5" />
              <path d="M 60 250 Q 76 295 102 318" fill="none" stroke="#D97706" strokeWidth="2.6" strokeDasharray="3 1.5" />
            </>
          ) : isUmbrella ? (
            /* Rich Radial Umbrella Flare Pleats */
            <>
              <path d="M 195 170 Q 155 340 92 512" stroke="#000000" strokeWidth="2.5" opacity="0.24" fill="none" />
              <path d="M 305 170 Q 345 340 408 512" stroke="#000000" strokeWidth="2.5" opacity="0.24" fill="none" />
              <path d="M 225 190 Q 202 350 175 512" stroke="#000000" strokeWidth="2" opacity="0.2" fill="none" />
              <path d="M 275 190 Q 298 350 325 512" stroke="#000000" strokeWidth="2" opacity="0.2" fill="none" />
              <path d="M 250 200 L 250 512" stroke="#000000" strokeWidth="1.6" opacity="0.16" fill="none" />
            </>
          ) : (
            /* Classic Straight Front-Open Drape */
            <>
              <path d={`M 200 180 Q 180 340 ${175 - bottomWidthOffset / 2} ${bottomY}`} stroke="#000000" strokeWidth="2.2" opacity="0.22" fill="none" />
              <path d={`M 300 180 Q 320 340 ${325 + bottomWidthOffset / 2} ${bottomY}`} stroke="#000000" strokeWidth="2.2" opacity="0.22" fill="none" />
            </>
          )}
        </>
      )}

      {/* 2. Abaya Sleeves (Unless Kaftan Batwing) */}
      {!isKaftan && (
        <g id="burkha-sleeves">
          {/* Left Sleeve */}
          <path d="M 185 90 L 95 220 L 75 390 L 125 385 L 140 220 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
          {isElasticRuched ? (
            /* Elastic Ruched Wudhu-Friendly Cuff */
            <g filter="url(#softLayerShadow)">
              <polygon points="78,370 122,366 118,396 82,400" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1" />
              {[375, 381, 387, 393].map((y, idx) => (
                <line key={`smock-l-${idx}`} x1="80" y1={y} x2="120" y2={y - 4} stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />
              ))}
            </g>
          ) : isButtonLaceCuff ? (
            /* Wide Cuff with Lace Trim & Snap Buttons */
            <g filter="url(#softLayerShadow)">
              <polygon points="72,368 128,363 130,396 70,401" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" />
              <line x1="70" y1="396" x2="130" y2="391" stroke="#D97706" strokeWidth="3" strokeDasharray="3 1.5" />
              <circle cx="94" cy="381" r="2.8" fill="url(#silverButtonGrad)" stroke="#334155" strokeWidth="0.6" />
              <circle cx="108" cy="380" r="2.8" fill="url(#silverButtonGrad)" stroke="#334155" strokeWidth="0.6" />
            </g>
          ) : (
            <line x1="75" y1="390" x2="125" y2="385" stroke="#D97706" strokeWidth="2.8" strokeDasharray="3 2" />
          )}

          {/* Right Sleeve */}
          <path d="M 315 90 L 405 220 L 425 390 L 375 385 L 360 220 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
          {isElasticRuched ? (
            <g filter="url(#softLayerShadow)">
              <polygon points="378,366 422,370 418,400 382,396" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1" />
              {[375, 381, 387, 393].map((y, idx) => (
                <line key={`smock-r-${idx}`} x1="380" y1={y - 4} x2="420" y2={y} stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />
              ))}
            </g>
          ) : isButtonLaceCuff ? (
            <g filter="url(#softLayerShadow)">
              <polygon points="372,363 428,368 430,401 370,396" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" />
              <line x1="370" y1="391" x2="430" y2="396" stroke="#D97706" strokeWidth="3" strokeDasharray="3 1.5" />
              <circle cx="392" cy="380" r="2.8" fill="url(#silverButtonGrad)" stroke="#334155" strokeWidth="0.6" />
              <circle cx="406" cy="381" r="2.8" fill="url(#silverButtonGrad)" stroke="#334155" strokeWidth="0.6" />
            </g>
          ) : (
            <line x1="375" y1="385" x2="425" y2="390" stroke="#D97706" strokeWidth="2.8" strokeDasharray="3 2" />
          )}
        </g>
      )}

      {/* 3. Front Open Cardigan Placket & Concealed Snaps (Only for Front Open) */}
      {isFrontOpen && (
        <g id="burkha-front-open">
          <line x1="250" y1="95" x2="250" y2={bottomY} stroke="#0F172A" strokeWidth="2.5" />
          <line x1="246" y1="95" x2="246" y2={bottomY} stroke="#D97706" strokeWidth="1.4" />
          <line x1="254" y1="95" x2="254" y2={bottomY} stroke="#D97706" strokeWidth="1.4" />

          {[140, 200, 260, 320, 380, 440].map((y, idx) => (
            <circle key={`snap-${idx}`} cx="250" cy={y} r="3.2" fill="url(#silverButtonGrad)" stroke="#334155" strokeWidth="0.6" />
          ))}
        </g>
      )}

      {/* 4. Concealed Hip Pockets */}
      {pocket.includes('concealed') && !isKaftan && (
        <g id="burkha-pockets">
          <line x1={155 - bottomWidthOffset / 3} y1="300" x2={152 - bottomWidthOffset / 3} y2="360" stroke="#000000" strokeWidth="2" strokeDasharray="3 2" opacity="0.55" />
          <line x1={345 + bottomWidthOffset / 3} y1="300" x2={348 + bottomWidthOffset / 3} y2="360" stroke="#000000" strokeWidth="2" strokeDasharray="3 2" opacity="0.55" />
        </g>
      )}

      {/* 5. Modest Round High Neck Collar */}
      <g id="burkha-neck" filter="url(#deepCollarShadow)">
        <path d="M 215 90 Q 250 115 285 90" fill="none" stroke="#D97706" strokeWidth="2" />
        <path d="M 215 90 C 225 105 275 105 285 90 L 282 78 C 270 90 230 90 218 78 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" />
      </g>

      {/* 6. Floor Length Bottom Hem */}
      <line x1={125 - bottomWidthOffset} y1={bottomY} x2={375 + bottomWidthOffset} y2={bottomY} stroke="#D97706" strokeWidth="3" />

      {/* 7. Blueprint Specs Mode */}
      {viewMode === 'blueprint' && (
        <g id="blueprint-burkha-specs">
          <line x1="250" y1="200" x2="318" y2="200" stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
          <text x="323" y="204" fill="#F59E0B" fontSize="9" fontWeight="bold">
            {isFrontOpen ? 'Front Open Snaps' : isKaftan ? 'Batwing Kaftan Drape' : 'Closed Full Umbrella'}
          </text>

          <line x1="250" y1={bottomY} x2="250" y2={bottomY + 20} stroke="#38BDF8" strokeWidth="1" strokeDasharray="2 2" />
          <text x="250" y={bottomY + 33} textAnchor="middle" fill="#38BDF8" fontSize="9.5" fontWeight="bold">
            {isUmbrella ? '120" Full Umbrella Flare Hem' : isKaftan ? 'Dubai Kaftan Flowing Hem' : '54" Front-Open Modest Hem'}
          </text>
        </g>
      )}
    </g>
  );
};
