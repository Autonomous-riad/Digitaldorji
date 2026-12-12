import React from 'react';
import { StitchingSpecifications } from '../../types/tailor';

interface PanjabiVisualizerProps {
  customizations: Record<string, string>;
  stitchingSpecs: StitchingSpecifications;
  baseColor: string;
  stitchColor: string;
  isDarkCloth: boolean;
  viewMode: 'realistic' | 'blueprint';
}

export const PanjabiVisualizer: React.FC<PanjabiVisualizerProps> = ({
  customizations,
  stitchingSpecs: _stitchingSpecs,
  baseColor: _baseColor,
  stitchColor,
  isDarkCloth: _isDarkCloth,
  viewMode,
}) => {
  // Support both Adult Panjabi and Kids Panjabi customization group IDs
  const collar =
    customizations['collar_type'] ||
    customizations['kids_collar'] ||
    customizations['collar_style'] ||
    'standard_standing';
  const placket =
    customizations['placket_design'] ||
    customizations['placket_style'] ||
    'standard_hidden';
  const sleeve =
    customizations['sleeve_style'] ||
    customizations['kids_sleeve'] ||
    customizations['sleeve_length_style'] ||
    'full_regular_straight';
  const pocket =
    customizations['pocket_options'] ||
    customizations['pocket_style'] ||
    'both_side_deep';
  const cut = customizations['length_cut'] || 'regular_knee_jhul';
  const fit = customizations['fit_style'] || 'regular_classic';

  const isShortKurta = cut.includes('short') || cut.includes('hip');
  const isBelowKnee = cut.includes('long') || cut.includes('calf') || cut.includes('below');
  const bottomY = isShortKurta ? 430 : isBelowKnee ? 535 : 495;
  const slitStartY = isShortKurta ? 330 : 370;

  // Fit silhouette coordinates
  const isSlim = fit.includes('slim');
  const isLoose = fit.includes('loose') || fit.includes('comfort');
  const leftWaistX = isSlim ? 156 : isLoose ? 132 : 144;
  const rightWaistX = isSlim ? 344 : isLoose ? 368 : 356;
  const leftHemX = isSlim ? 142 : isLoose ? 120 : 132;
  const rightHemX = isSlim ? 358 : isLoose ? 380 : 368;

  // Collar styles
  const isLowBand = collar.includes('low_band') || collar.includes('round');
  const isCollarPiped = collar.includes('piping') || collar.includes('slim_piping');
  const isAngrakha = collar.includes('angrakha') || collar.includes('overlap');
  const isSherwani = collar.includes('sherwani');

  // Placket styles
  const isHiddenPlacket = placket.includes('hidden') || placket.includes('concealed');
  const isMetalSnaps = placket.includes('snap') || placket.includes('metal');
  const isPlacketPiped = placket.includes('piping') || placket.includes('contrast');
  const isEmbroidered = placket.includes('embroider') || placket.includes('zari');

  // Sleeve styles
  const isHalfSleeve = sleeve.includes('half');
  const isThreeQuarter = sleeve.includes('three') || sleeve.includes('quarter');
  const isCuffed = sleeve.includes('cuff');

  // Pocket styles
  const hasChestPocket = pocket.includes('front') || pocket.includes('chest');
  const hasHiddenZipper = pocket.includes('zipper');
  const hasSidePockets = pocket.includes('side') || hasHiddenZipper;

  const strokeColor = viewMode === 'blueprint' ? '#38BDF8' : '#0F172A';
  const bodyPath = `M 180 95
    L 215 95
    Q 250 110 285 95
    L 320 95
    C 340 105 375 145 365 190
    L 355 190
    Q ${rightWaistX} 285 358 ${slitStartY}
    L ${rightHemX} ${bottomY}
    L 255 ${bottomY}
    L 255 ${slitStartY}
    L 245 ${slitStartY}
    L 245 ${bottomY}
    L ${leftHemX} ${bottomY}
    L 142 ${slitStartY}
    Q ${leftWaistX} 285 145 190
    L 135 190
    C 125 145 160 105 180 95 Z`;

  const shadingPath = `M 180 95 L 215 95 Q 250 110 285 95 L 320 95 C 340 105 375 145 365 190 L 355 190 Q ${rightWaistX} 285 358 ${slitStartY} L ${rightHemX} ${bottomY} L ${leftHemX} ${bottomY} L 142 ${slitStartY} Q ${leftWaistX} 285 145 190 L 135 190 C 125 145 160 105 180 95 Z`;

  return (
    <g id="garment-panjabi-group">
      {/* 1. Inner Neck Shadow */}
      <ellipse cx="250" cy="100" rx="42" ry="16" fill="#000000" opacity="0.35" />

      {/* 2. Main Panjabi Body & Side Slits */}
      <path
        d={bodyPath}
        fill="url(#fabTextureSilk)"
        stroke={strokeColor}
        strokeWidth={viewMode === 'blueprint' ? '1.5' : '1.2'}
      />

      {/* Realistic Drape Shading */}
      {viewMode === 'realistic' && (
        <>
          <path d={shadingPath} fill="url(#bodyShadingHoriz)" style={{ mixBlendMode: 'multiply' }} />
          <path d={shadingPath} fill="url(#bodyShadingVert)" />
          {/* Side Chera Slit Shadows */}
          <line x1="142" y1={slitStartY} x2={leftHemX} y2={bottomY} stroke="#000000" strokeWidth="2.5" opacity="0.28" />
          <line x1="358" y1={slitStartY} x2={rightHemX} y2={bottomY} stroke="#000000" strokeWidth="2.5" opacity="0.28" />
          <path d="M 210 240 Q 250 280 290 240" stroke="#000000" strokeWidth="1.2" opacity="0.1" fill="none" />
          <path d="M 190 350 Q 250 390 310 350" stroke="#000000" strokeWidth="1.4" opacity="0.12" fill="none" />
          {isSlim && (
            <>
              <path d="M 195 230 Q 202 300 194 360" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="3 2" opacity="0.45" fill="none" />
              <path d="M 305 230 Q 298 300 306 360" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="3 2" opacity="0.45" fill="none" />
            </>
          )}
        </>
      )}

      {/* 3. Sleeves */}
      <g id="panjabi-sleeves">
        {isHalfSleeve ? (
          /* Crisp Half Sleeve */
          <>
            <path d="M 180 95 L 106 168 L 126 238 L 145 196 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
            <polygon points="106,168 96,188 120,246 126,238" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1" filter="url(#softLayerShadow)" />
            <line x1="98" y1="190" x2="122" y2="244" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="3 2" />

            <path d="M 320 95 L 394 168 L 374 238 L 355 196 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
            <polygon points="394,168 404,188 380,246 374,238" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1" filter="url(#softLayerShadow)" />
            <line x1="402" y1="190" x2="378" y2="244" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="3 2" />
          </>
        ) : isThreeQuarter ? (
          <>
            <path d="M 180 95 L 105 190 L 125 310 L 155 300 L 145 190 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
            <polygon points="105,310 155,300 157,315 107,325" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1" filter="url(#softLayerShadow)" />
            <path d="M 320 95 L 395 190 L 375 310 L 345 300 L 355 190 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
            <polygon points="345,300 395,310 393,325 343,315" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1" filter="url(#softLayerShadow)" />
          </>
        ) : (
          /* Full Panjabi Sleeves (Open Mohri vs Cufflink Cuff) */
          <>
            <path d="M 180 95 L 90 230 L 72 410 L 118 405 L 145 240 L 145 190 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
            {viewMode === 'realistic' && <path d="M 180 95 L 90 230 L 72 410 L 118 405 L 145 240 L 145 190 Z" fill="url(#sleeveShadingLeft)" />}

            {isCuffed ? (
              <g filter="url(#softLayerShadow)">
                <polygon points="68,406 118,401 116,434 66,439" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" />
                <line x1="70" y1="412" x2="116" y2="407" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
                <circle cx="92" cy="422" r="4.2" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.8" />
                <rect x="90.5" y="418" width="3" height="8" rx="1.2" fill="#FEF08A" opacity="0.7" />
              </g>
            ) : (
              <line x1="72" y1="406" x2="118" y2="401" stroke={stitchColor} strokeWidth="1.2" strokeDasharray="3 2" />
            )}

            <path d="M 320 95 L 410 230 L 428 410 L 382 405 L 355 240 L 355 190 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
            {viewMode === 'realistic' && <path d="M 320 95 L 410 230 L 428 410 L 382 405 L 355 240 L 355 190 Z" fill="url(#sleeveShadingRight)" />}

            {isCuffed ? (
              <g filter="url(#softLayerShadow)">
                <polygon points="382,401 432,406 434,439 384,434" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" />
                <line x1="384" y1="407" x2="430" y2="412" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
                <circle cx="408" cy="422" r="4.2" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.8" />
                <rect x="406.5" y="418" width="3" height="8" rx="1.2" fill="#FEF08A" opacity="0.7" />
              </g>
            ) : (
              <line x1="382" y1="401" x2="428" y2="406" stroke={stitchColor} strokeWidth="1.2" strokeDasharray="3 2" />
            )}
          </>
        )}
      </g>

      {/* 4. Panjabi Front Placket (Angrakha Asymmetric Overlap vs Center Placket) */}
      {isAngrakha ? (
        <g id="panjabi-angrakha-placket" filter="url(#softLayerShadow)">
          {/* Asymmetric diagonal overlap fold */}
          <path
            d="M 218 102 Q 262 175 322 252 L 322 272 Q 258 192 214 114 Z"
            fill="url(#fabTextureSilk)"
            stroke={strokeColor}
            strokeWidth="1.1"
          />
          <path d="M 218 102 Q 262 175 322 252" fill="none" stroke="#D97706" strokeWidth="2.2" />
          {/* Side Tie & Tassel */}
          <circle cx="322" cy="256" r="4.2" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.8" />
          <path d="M 322 260 Q 328 282 332 296" stroke="#D97706" strokeWidth="1.6" fill="none" />
          <path d="M 322 260 Q 316 282 313 294" stroke="#D97706" strokeWidth="1.6" fill="none" />
          <polygon points="328,295 336,295 332,306" fill="url(#goldButtonGrad)" />
          {isEmbroidered && (
            <path
              d="M 226 118 Q 262 172 312 238"
              fill="none"
              stroke="#D97706"
              strokeWidth="1.5"
              strokeDasharray="3 2"
            />
          )}
        </g>
      ) : (
        <g id="panjabi-placket" filter="url(#softLayerShadow)">
          <rect
            x="241"
            y="100"
            width="18"
            height="160"
            fill="url(#fabTextureSilk)"
            stroke={strokeColor}
            strokeWidth="1"
          />

          {/* Contrast Border Piping along Placket */}
          {isPlacketPiped && (
            <>
              <line x1="240" y1="100" x2="240" y2="262" stroke="#D97706" strokeWidth="2.4" />
              <line x1="260" y1="100" x2="260" y2="262" stroke="#D97706" strokeWidth="2.4" />
            </>
          )}

          {/* Fine Thread Zari Embroidery */}
          {isEmbroidered && (
            <g opacity="0.92">
              <path
                d="M 244 110 Q 250 116 256 110 Q 250 122 244 132 Q 250 142 256 132 Q 250 152 244 162 Q 250 172 256 162 Q 250 182 244 192 Q 250 202 256 192 Q 250 212 244 222 Q 250 232 256 222 Q 250 245 250 258"
                fill="none"
                stroke="#D97706"
                strokeWidth="1.9"
              />
              <line x1="238" y1="104" x2="238" y2="258" stroke="#D97706" strokeWidth="1" strokeDasharray="2 2" />
              <line x1="262" y1="104" x2="262" y2="258" stroke="#D97706" strokeWidth="1" strokeDasharray="2 2" />
            </g>
          )}

          {/* Placket Closures */}
          {isHiddenPlacket ? (
            <g>
              <line x1="250" y1="104" x2="250" y2="258" stroke={stitchColor} strokeWidth="1.1" strokeDasharray="4 2.5" />
              {/* Subtle top neck hook/button only */}
              <circle cx="250" cy="112" r="2.2" fill={stitchColor} opacity="0.55" />
            </g>
          ) : isMetalSnaps ? (
            [125, 155, 185, 215, 245].map((y, idx) => (
              <g key={`snap-btn-${idx}`}>
                <circle cx="250" cy={y} r="4.8" fill="url(#brassButtonGrad)" stroke="#451A03" strokeWidth="0.9" />
                <circle cx="250" cy={y} r="2.1" fill="none" stroke="#FDE68A" strokeWidth="0.7" />
              </g>
            ))
          ) : (
            [125, 155, 185, 215, 245].map((y, idx) => (
              <g key={`pj-btn-${idx}`}>
                <circle cx="250" cy={y} r="4" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.8" />
                <circle cx="250" cy={y} r="1.4" fill="#FEF08A" />
              </g>
            ))
          )}

          {/* Pointed Placket Base Box */}
          <polygon points="241,260 259,260 250,273" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1" />
        </g>
      )}

      {/* 5. Chest Pocket (when Side + Front Chest Pocket chosen) */}
      {hasChestPocket && (
        <g id="panjabi-chest-pocket" filter="url(#softLayerShadow)">
          <path d="M 180 185 L 222 185 L 222 234 L 201 246 L 180 234 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1" />
          <line x1="180" y1="192" x2="222" y2="192" stroke={isPlacketPiped ? '#D97706' : stitchColor} strokeWidth={isPlacketPiped ? '1.6' : '0.9'} strokeDasharray={isPlacketPiped ? 'none' : '2 2'} />
        </g>
      )}

      {/* Side Pockets & Optional Hidden Zipper */}
      {hasSidePockets && (
        <g id="panjabi-side-pockets">
          <line x1={leftWaistX + 2} y1="276" x2={leftWaistX} y2="332" stroke="#000000" strokeWidth="2" strokeDasharray="3 2" opacity="0.6" />
          <line x1={rightWaistX - 2} y1="276" x2={rightWaistX} y2="332" stroke="#000000" strokeWidth="2" strokeDasharray="3 2" opacity="0.6" />
          {hasHiddenZipper && (
            <g id="panjabi-side-zipper">
              <line x1={rightWaistX - 4} y1="278" x2={rightWaistX - 2} y2="330" stroke="#D97706" strokeWidth="1.6" strokeDasharray="2 1.5" />
              <rect x={rightWaistX - 6.5} y="276" width="5" height="9" rx="1.5" fill="url(#silverButtonGrad)" stroke="#334155" strokeWidth="0.7" />
            </g>
          )}
        </g>
      )}

      {/* 6. Collar Band Variations */}
      <g id="panjabi-collar" filter="url(#deepCollarShadow)">
        {isSherwani ? (
          <path
            d="M 205 98 C 220 114 280 114 295 98 L 292 72 C 275 88 225 88 208 72 Z"
            fill="url(#fabTextureSilk)"
            stroke={strokeColor}
            strokeWidth="1.3"
          />
        ) : isLowBand ? (
          /* Low Band Round Collar (Shorter curved edge) */
          <path
            d="M 212 98 C 228 112 272 112 288 98 L 286 88 Q 250 102 214 88 Z"
            fill="url(#fabTextureSilk)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
        ) : isCollarPiped ? (
          /* Slim Band with Contrast Piping */
          <g>
            <path
              d="M 210 98 C 225 111 275 111 290 98 L 288 84 C 273 97 227 97 212 84 Z"
              fill="url(#fabTextureSilk)"
              stroke={strokeColor}
              strokeWidth="1.1"
            />
            <path d="M 212 84 C 227 97 273 97 288 84" fill="none" stroke="#D97706" strokeWidth="2.4" />
            <path d="M 210 98 C 225 111 275 111 290 98" fill="none" stroke="#D97706" strokeWidth="1.4" />
          </g>
        ) : isAngrakha ? (
          /* Asymmetric Overlap Collar */
          <path
            d="M 208 98 C 225 110 275 110 292 98 L 288 82 C 272 95 228 95 212 82 Z"
            fill="url(#fabTextureSilk)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
        ) : (
          /* Standard 1.25" Standing Band Collar */
          <path
            d="M 208 98 C 224 114 276 114 292 98 L 290 77 C 274 93 226 93 210 77 Z"
            fill="url(#fabTextureSilk)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
        )}

        {(isPlacketPiped || isAngrakha) && !isCollarPiped && (
          <path d="M 212 80 C 227 94 273 94 288 80" fill="none" stroke="#D97706" strokeWidth="1.8" />
        )}
        <path d="M 210 98 C 225 112 275 112 290 98" fill="none" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
      </g>

      {/* 7. Bottom Hem & Side Slits */}
      <line x1={leftHemX} y1={bottomY} x2="245" y2={bottomY} stroke={stitchColor} strokeWidth="1" strokeDasharray="3 2" />
      <line x1="255" y1={bottomY} x2={rightHemX} y2={bottomY} stroke={stitchColor} strokeWidth="1" strokeDasharray="3 2" />

      {/* 8. Blueprint Specs */}
      {viewMode === 'blueprint' && (
        <g id="blueprint-panjabi-specs">
          <line x1={rightHemX} y1={slitStartY} x2="420" y2={slitStartY} stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
          <text x="425" y={slitStartY + 4} fill="#F59E0B" fontSize="9" fontWeight="bold">Side Slit (Chera) 12"</text>

          <line x1="250" y1={bottomY} x2="250" y2={bottomY + 20} stroke="#38BDF8" strokeWidth="1" strokeDasharray="2 2" />
          <text x="250" y={bottomY + 33} textAnchor="middle" fill="#38BDF8" fontSize="10" fontWeight="bold">
            {isBelowKnee ? '44" Royal Long Hem' : isShortKurta ? '36" Short Kurta Hem' : '41" Classic Knee Hem'}
          </text>
        </g>
      )}
    </g>
  );
};
