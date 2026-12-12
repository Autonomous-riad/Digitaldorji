import React from 'react';
import { StitchingSpecifications } from '../../types/tailor';

interface ThreePieceVisualizerProps {
  customizations: Record<string, string>;
  stitchingSpecs: StitchingSpecifications;
  baseColor: string;
  stitchColor: string;
  isDarkCloth: boolean;
  viewMode: 'realistic' | 'blueprint';
}

export const ThreePieceVisualizer: React.FC<ThreePieceVisualizerProps> = ({
  customizations,
  stitchingSpecs: _stitchingSpecs,
  baseColor: _baseColor,
  stitchColor,
  isDarkCloth: _isDarkCloth,
  viewMode,
}) => {
  const kameezCut = customizations['kameez_cut'] || 'kameez_straight_long';
  const neck = customizations['neck_design'] || 'neck_organza_lace_v';
  const sleeve = customizations['sleeve_style'] || 'sleeve_three_quarter_lace';
  const bottom = customizations['bottom_type'] || 'bottom_cigarette_organza';

  const isALine = kameezCut.includes('a_line');
  const isAngrakha = neck.includes('angrakha') || neck.includes('overlap') || kameezCut.includes('angrakha');
  const isShortKameez = kameezCut.includes('short');
  const bottomKameezY = isShortKameez ? 405 : 438;
  const flareOffset = isALine ? 32 : 0;

  const isBellSleeve = sleeve.includes('bell');
  const isSleeveless = sleeve.includes('sleeveless');

  // Bottom types (all 5 canonical options in garments.ts)
  const isPalazzo = bottom.includes('palazzo');
  const isCulottes = bottom.includes('culotte');
  const isTulip = bottom.includes('tulip');
  const isSemiPant = bottom.includes('semi_pant') || bottom.includes('elastic');
  const isCigarette = !isPalazzo && !isCulottes && !isTulip && !isSemiPant;

  const strokeColor = viewMode === 'blueprint' ? '#38BDF8' : '#0F172A';

  return (
    <g id="garment-three-piece-group">
      {/* 1. Bottom Trouser / Salwar Peek (All 5 Bottom Styles) */}
      <g id="three-piece-salwar-peek">
        {isPalazzo ? (
          /* Flared Palazzo with Schiffli Cutwork Hemline (Both Legs) */
          <g>
            <polygon points="158,425 244,425 246,522 126,522" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" opacity="0.92" />
            <polygon points="256,425 342,425 374,522 254,522" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" opacity="0.92" />
            {/* Schiffli scalloped cutwork trim */}
            <path d="M 126 516 Q 140 524 156 516 Q 171 524 186 516 Q 201 524 216 516 Q 231 524 246 516" fill="none" stroke="#D97706" strokeWidth="2.2" />
            <path d="M 254 516 Q 269 524 284 516 Q 299 524 314 516 Q 329 524 344 516 Q 359 524 374 516" fill="none" stroke="#D97706" strokeWidth="2.2" />
          </g>
        ) : isCulottes ? (
          /* Cropped Wide-Leg Culottes (Straight wider cropped legs) */
          <g>
            <polygon points="165,425 238,425 240,492 156,492" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" opacity="0.92" />
            <polygon points="262,425 335,425 344,492 260,492" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" opacity="0.92" />
            <line x1="157" y1="484" x2="239" y2="484" stroke={stitchColor} strokeWidth="1.1" strokeDasharray="3 2" />
            <line x1="261" y1="484" x2="343" y2="484" stroke={stitchColor} strokeWidth="1.1" strokeDasharray="3 2" />
          </g>
        ) : isTulip ? (
          /* Contemporary Overlapping Tulip Pant with Curved Lace Hem */
          <g>
            {/* Left Tulip Petal Overlap */}
            <path d="M 170 425 L 232 425 L 230 508 Q 200 524 176 498 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" />
            <path d="M 170 425 Q 190 480 228 504" fill="none" stroke="#D97706" strokeWidth="2" strokeDasharray="3 1.5" />
            {/* Right Tulip Petal Overlap */}
            <path d="M 268 425 L 330 425 L 324 498 Q 300 524 270 508 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" />
            <path d="M 330 425 Q 310 480 272 504" fill="none" stroke="#D97706" strokeWidth="2" strokeDasharray="3 1.5" />
          </g>
        ) : isSemiPant ? (
          /* Comfort Semi-Pant Salwar (Soft pleated taper) */
          <g>
            <polygon points="168,425 234,425 224,515 176,515" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" opacity="0.92" />
            <polygon points="266,425 332,425 324,515 276,515" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" opacity="0.92" />
            <line x1="186" y1="440" x2="192" y2="512" stroke="#000000" strokeWidth="1" opacity="0.18" />
            <line x1="314" y1="440" x2="308" y2="512" stroke="#000000" strokeWidth="1" opacity="0.18" />
            <line x1="176" y1="508" x2="224" y2="508" stroke={stitchColor} strokeWidth="1.1" strokeDasharray="3 2" />
            <line x1="276" y1="508" x2="324" y2="508" stroke={stitchColor} strokeWidth="1.1" strokeDasharray="3 2" />
          </g>
        ) : (
          /* Ankle-Length Cigarette Trouser with Organza & Pintucks Hem */
          <g>
            <polygon points="178,425 224,425 222,516 176,516" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" opacity="0.92" />
            <polygon points="276,425 322,425 324,516 278,516" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.1" opacity="0.92" />
            {/* Pintucks + Sheer Organza Inset Band */}
            <rect x="176" y="496" width="46" height="10" fill="url(#sheerOrganzaPattern)" stroke="#D97706" strokeWidth="0.9" />
            <rect x="278" y="496" width="46" height="10" fill="url(#sheerOrganzaPattern)" stroke="#D97706" strokeWidth="0.9" />
            <line x1="177" y1="487" x2="223" y2="487" stroke={stitchColor} strokeWidth="0.9" />
            <line x1="177" y1="491" x2="223" y2="491" stroke={stitchColor} strokeWidth="0.9" />
            <line x1="277" y1="487" x2="323" y2="487" stroke={stitchColor} strokeWidth="0.9" />
            <line x1="277" y1="491" x2="323" y2="491" stroke={stitchColor} strokeWidth="0.9" />
          </g>
        )}
      </g>

      {/* 2. Main Kameez Silhouette */}
      <path
        d={`M 185 95 
           L 215 95 
           Q 250 110 285 95 
           L 315 95 
           C 335 105 365 140 355 185 
           L 345 185 
           L ${350 + flareOffset} 345 
           L ${355 + flareOffset} ${bottomKameezY} 
           L ${145 - flareOffset} ${bottomKameezY} 
           L ${150 - flareOffset} 345 
           L 155 185 
           L 145 185 
           C 135 140 165 105 185 95 Z`}
        fill="url(#fabTextureSilk)"
        stroke={strokeColor}
        strokeWidth={viewMode === 'blueprint' ? '1.5' : '1.2'}
      />

      {/* Realistic Volumetric & Drape Shading */}
      {viewMode === 'realistic' && (
        <>
          <path
            d={`M 185 95 L 215 95 Q 250 110 285 95 L 315 95 C 335 105 365 140 355 185 L 345 185 L ${350 + flareOffset} 345 L ${355 + flareOffset} ${bottomKameezY} L ${145 - flareOffset} ${bottomKameezY} L ${150 - flareOffset} 345 L 155 185 L 145 185 C 135 140 165 105 185 95 Z`}
            fill="url(#bodyShadingHoriz)"
            style={{ mixBlendMode: 'multiply' }}
          />
          <path
            d={`M 185 95 L 215 95 Q 250 110 285 95 L 315 95 C 335 105 365 140 355 185 L 345 185 L ${350 + flareOffset} 345 L ${355 + flareOffset} ${bottomKameezY} L ${145 - flareOffset} ${bottomKameezY} L ${150 - flareOffset} 345 L 155 185 L 145 185 C 135 140 165 105 185 95 Z`}
            fill="url(#bodyShadingVert)"
          />
          {/* Princess Contouring Lines */}
          <path d="M 195 185 Q 205 270 200 340" stroke="#000000" strokeWidth="1" opacity="0.2" fill="none" />
          <path d="M 305 185 Q 295 270 300 340" stroke="#000000" strokeWidth="1" opacity="0.2" fill="none" />
        </>
      )}

      {/* 3. Kameez Sleeves */}
      {!isSleeveless && (
        <g id="three-piece-sleeves">
          <path
            d={isBellSleeve
              ? "M 185 95 L 105 185 L 80 320 L 165 300 L 155 185 Z"
              : "M 185 95 L 110 185 L 125 310 L 155 300 L 155 185 Z"}
            fill="url(#fabTextureSilk)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
          <line
            x1={isBellSleeve ? "80" : "125"}
            y1={isBellSleeve ? "320" : "310"}
            x2={isBellSleeve ? "165" : "155"}
            y2={isBellSleeve ? "300" : "300"}
            stroke="#D97706"
            strokeWidth="2.5"
            strokeDasharray="3 1.5"
          />

          <path
            d={isBellSleeve
              ? "M 315 95 L 395 185 L 420 320 L 335 300 L 345 185 Z"
              : "M 315 95 L 390 185 L 375 310 L 345 300 L 345 185 Z"}
            fill="url(#fabTextureSilk)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
          <line
            x1={isBellSleeve ? "420" : "375"}
            y1={isBellSleeve ? "320" : "310"}
            x2={isBellSleeve ? "335" : "345"}
            y2={isBellSleeve ? "300" : "300"}
            stroke="#D97706"
            strokeWidth="2.5"
            strokeDasharray="3 1.5"
          />
        </g>
      )}

      {/* 4. Neckline Variations (All 6 Canonical Necklines) */}
      <g id="three-piece-neckline" filter="url(#softLayerShadow)">
        {neck.includes('keyhole') || neck.includes('pearl') ? (
          /* Modern Keyhole with Fabric Loop & Pearl Drop Button */
          <g id="neck-keyhole-pearl">
            <path d="M 215 95 Q 250 132 285 95" fill="#0F172A" opacity="0.32" />
            <path d="M 215 95 Q 250 132 285 95" fill="none" stroke="#D97706" strokeWidth="2.2" />
            {/* Teardrop Keyhole Cutout */}
            <path d="M 250 120 C 261 135 262 155 250 166 C 238 155 239 135 250 120 Z" fill="#0F172A" opacity="0.45" stroke="#D97706" strokeWidth="1.6" />
            {/* Pearl Drop Button + Fabric Loop */}
            <circle cx="250" cy="122" r="4.5" fill="url(#pearlButtonGrad)" stroke="#94A3B8" strokeWidth="0.9" />
          </g>
        ) : neck.includes('stand') || neck.includes('mandarin') || neck.includes('zip') ? (
          /* Sleek Low Stand Collar with Minimal Slit / Zip */
          <g id="neck-stand-mandarin">
            <path d="M 208 98 C 224 112 276 112 292 98 L 289 82 C 274 95 226 95 211 82 Z" fill="url(#fabTextureSilk)" stroke={strokeColor} strokeWidth="1.2" />
            <path d="M 211 82 C 226 95 274 95 289 82" fill="none" stroke="#D97706" strokeWidth="1.6" />
            {/* Minimal Vertical Slit / Concealed Zip */}
            <polygon points="246,108 254,108 250,175" fill="#0F172A" opacity="0.42" />
            <line x1="250" y1="108" x2="250" y2="178" stroke="#D97706" strokeWidth="1.6" />
            <circle cx="250" cy="113" r="2.8" fill="url(#goldButtonGrad)" />
          </g>
        ) : neck.includes('square') || neck.includes('crochet') ? (
          /* Contemporary Square Neck with Delicate Crochet Lace Border */
          <g id="neck-square-crochet">
            <rect x="212" y="95" width="76" height="58" fill="#0F172A" opacity="0.32" />
            <polyline points="212,95 212,153 288,153 288,95" fill="none" stroke="#D97706" strokeWidth="2.5" />
            {/* Delicate Crochet Scallop Trim */}
            <polyline points="207,95 207,158 293,158 293,95" fill="none" stroke="#FDE68A" strokeWidth="1.4" strokeDasharray="3 2" />
          </g>
        ) : neck.includes('sweetheart') || neck.includes('sheer') ? (
          /* Modern Sweetheart with Sheer Organza Panel */
          <g id="neck-sweetheart-sheer">
            {/* Sheer Organza Upper Yoke */}
            <path d="M 206 95 L 294 95 L 290 132 Q 270 154 250 138 Q 230 154 210 132 Z" fill="url(#sheerOrganzaPattern)" stroke="#D97706" strokeWidth="1" />
            {/* Sculpted Sweetheart Line */}
            <path d="M 208 130 Q 228 158 250 140 Q 272 158 292 130" fill="none" stroke="#D97706" strokeWidth="2.6" />
            <path d="M 210 95 Q 250 110 290 95" fill="none" stroke="#D97706" strokeWidth="1.6" />
          </g>
        ) : isAngrakha ? (
          /* Modern Fusion Overlap Wrap with Sleek Side Tie */
          <g id="neck-angrakha-modern">
            <polygon points="212,95 288,95 250,152" fill="#0F172A" opacity="0.32" />
            <path d="M 212 95 L 250 152 L 288 95" fill="none" stroke="#D97706" strokeWidth="2.2" />
            {/* Diagonal Wrap Flap + Tie */}
            <path d="M 250 152 Q 290 198 338 248" fill="none" stroke="#D97706" strokeWidth="2.4" />
            <path d="M 244 156 Q 284 202 332 252" fill="none" stroke="#FDE68A" strokeWidth="1.1" strokeDasharray="3 2" />
            <circle cx="338" cy="248" r="4.5" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.8" />
            <path d="M 338 252 Q 344 274 348 290" stroke="#D97706" strokeWidth="1.6" fill="none" />
            <path d="M 338 252 Q 332 272 329 286" stroke="#D97706" strokeWidth="1.6" fill="none" />
            <polygon points="344,290 352,290 348,303" fill="url(#goldButtonGrad)" />
          </g>
        ) : (
          /* V-Notch Neck with Organza Inset & Schiffli Lace */
          <g id="neck-organza-lace-v">
            <polygon points="212,95 288,95 250,168" fill="url(#sheerOrganzaPattern)" />
            <polygon points="222,95 278,95 250,154" fill="#0F172A" opacity="0.28" />
            <path d="M 212 95 L 250 168 L 288 95" fill="none" stroke="#D97706" strokeWidth="2.5" />
            <path d="M 217 95 L 250 160 L 283 95" fill="none" stroke="#FDE68A" strokeWidth="1.2" strokeDasharray="2.5 2" />
          </g>
        )}
      </g>

      {/* 5. Dupatta Drape Falling over Left Shoulder */}
      <g id="three-piece-dupatta" filter="url(#deepCollarShadow)" opacity="0.9">
        <path
          d="M 170 85 
             C 160 140 130 250 115 365 
             L 155 365 
             C 175 260 200 160 215 95 Z"
          fill="url(#fabTextureSilk)"
          stroke="#0F172A"
          strokeWidth="0.9"
        />
        <path
          d="M 170 85 C 160 140 130 250 115 365"
          fill="none"
          stroke="#D97706"
          strokeWidth="2.5"
          strokeDasharray="4 2"
        />
        <line x1="115" y1="365" x2="155" y2="365" stroke="#D97706" strokeWidth="3" />
        <circle cx="115" cy="370" r="3.5" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.6" />
      </g>

      {/* 6. Kameez Hem & Border Embroidery */}
      <line x1={145 - flareOffset} y1={bottomKameezY} x2={355 + flareOffset} y2={bottomKameezY} stroke="#D97706" strokeWidth="3.2" />
      <line x1={145 - flareOffset} y1={bottomKameezY - 8} x2={355 + flareOffset} y2={bottomKameezY - 8} stroke="#D97706" strokeWidth="1.2" strokeDasharray="3 2" />

      {/* 7. Blueprint Specs */}
      {viewMode === 'blueprint' && (
        <g id="blueprint-three-piece-specs">
          <line x1="250" y1="158" x2="315" y2="158" stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
          <text x="320" y="162" fill="#F59E0B" fontSize="9" fontWeight="bold">Custom Neckline Trim</text>

          <line x1="355" y1="345" x2="415" y2="345" stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
          <text x="420" y="349" fill="#F59E0B" fontSize="9" fontWeight="bold">14" Side Slit</text>

          <line x1="250" y1="522" x2="250" y2="540" stroke="#38BDF8" strokeWidth="1" strokeDasharray="2 2" />
          <text x="250" y="551" textAnchor="middle" fill="#38BDF8" fontSize="9.5" fontWeight="bold">
            {isPalazzo ? 'Flared Palazzo Cutwork' : isCulottes ? 'Cropped Wide Culottes' : isTulip ? 'Overlapping Tulip Hem' : isSemiPant ? 'Comfort Semi-Pant' : 'Cigarette Trouser + Organza'}
          </text>
        </g>
      )}
    </g>
  );
};
