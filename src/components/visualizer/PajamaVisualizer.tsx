import React from 'react';
import { StitchingSpecifications } from '../../types/tailor';

interface PajamaVisualizerProps {
  customizations: Record<string, string>;
  stitchingSpecs: StitchingSpecifications;
  baseColor: string;
  stitchColor: string;
  isDarkCloth: boolean;
  viewMode: 'realistic' | 'blueprint';
}

export const PajamaVisualizer: React.FC<PajamaVisualizerProps> = ({
  customizations,
  stitchingSpecs: _stitchingSpecs,
  baseColor: _baseColor,
  stitchColor,
  isDarkCloth,
  viewMode,
}) => {
  // Match canonical group keys in garments.ts (pajama_type, waistband_type) plus legacy aliases
  const cut =
    customizations['pajama_type'] ||
    customizations['pajama_style'] ||
    customizations['pajama_cut'] ||
    'aligarhi_trouser_cut';
  const waist =
    customizations['waistband_type'] ||
    customizations['waist_type'] ||
    'half_elastic_half_drawstring';
  const pocket = customizations['pocket_option'] || 'single_side_zipper_pocket';

  const isChuridar = cut.includes('churidar') || cut.includes('gather');
  const isLooseTraditional = cut.includes('loose') || cut.includes('traditional');
  const isTrouserCut = !isChuridar && !isLooseTraditional;

  const isFullElastic = waist.includes('full_elastic');
  const isPureDrawstring = waist.includes('traditional_drawstring') || (waist.includes('drawstring') && !waist.includes('half') && !waist.includes('elastic'));
  const isHalfElastic = !isFullElastic && !isPureDrawstring;

  // Hem & leg width coordinates
  const leftOuterHemX = isChuridar ? 182 : isLooseTraditional ? 116 : 154;
  const leftInnerHemX = isChuridar ? 214 : isLooseTraditional ? 204 : 216;
  const rightInnerHemX = isChuridar ? 286 : isLooseTraditional ? 296 : 284;
  const rightOuterHemX = isChuridar ? 318 : isLooseTraditional ? 384 : 346;

  const strokeColor = viewMode === 'blueprint' ? '#38BDF8' : '#0F172A';

  return (
    <g id="garment-pajama-group">
      {/* 1. Main Pajama Silhouette */}
      <path
        d={`M 130 95 
            L 370 95 
            L ${isLooseTraditional ? 386 : 376} 180 
            L ${isLooseTraditional ? 380 : 368} 260 
            L ${rightOuterHemX} 485 
            L ${rightInnerHemX} 485 
            L 255 260 
            L 245 260 
            L ${leftInnerHemX} 485 
            L ${leftOuterHemX} 485 
            L ${isLooseTraditional ? 120 : 132} 260 
            L ${isLooseTraditional ? 114 : 124} 180 Z`}
        fill="url(#fabTextureOxford)"
        stroke={strokeColor}
        strokeWidth={viewMode === 'blueprint' ? '1.5' : '1.2'}
      />

      {/* Realistic Volumetric & Folds Shading */}
      {viewMode === 'realistic' && (
        <>
          <path
            d={`M 130 95 L 250 95 L 250 260 L ${leftInnerHemX} 485 L ${leftOuterHemX} 485 L ${isLooseTraditional ? 120 : 132} 260 L ${isLooseTraditional ? 114 : 124} 180 Z`}
            fill="url(#sleeveShadingLeft)"
            opacity="0.5"
          />
          <path
            d={`M 250 95 L 370 95 L ${isLooseTraditional ? 386 : 376} 180 L ${isLooseTraditional ? 380 : 368} 260 L ${rightOuterHemX} 485 L ${rightInnerHemX} 485 L 250 260 Z`}
            fill="url(#sleeveShadingRight)"
            opacity="0.5"
          />
          {/* Crotch Inseam Gusset (Miyani) */}
          <path d="M 250 230 L 250 270" stroke="#000000" strokeWidth="2" opacity="0.35" />

          {/* Clean vertical trouser crease for Aligarhi Pant Cut */}
          {isTrouserCut && (
            <>
              <line x1="194" y1="150" x2="185" y2="480" stroke={isDarkCloth ? '#FFFFFF' : '#000000'} strokeWidth="1" opacity="0.22" />
              <line x1="306" y1="150" x2="315" y2="480" stroke={isDarkCloth ? '#FFFFFF' : '#000000'} strokeWidth="1" opacity="0.22" />
            </>
          )}

          {/* Soft vertical drape lines for Traditional Loose Pajama */}
          {isLooseTraditional && (
            <>
              <path d="M 162 160 Q 152 320 144 480" stroke="#000000" strokeWidth="1.4" opacity="0.16" fill="none" />
              <path d="M 338 160 Q 348 320 356 480" stroke="#000000" strokeWidth="1.4" opacity="0.16" fill="none" />
            </>
          )}
        </>
      )}

      {/* 2. Churidar Bangle Gathers + Ankle Snaps */}
      {isChuridar && (
        <g id="churidar-gathers">
          {[396, 411, 426, 441, 456, 470].map((y, idx) => (
            <g key={`gather-${idx}`} stroke={stitchColor} strokeWidth="1.2" opacity="0.75">
              <path d={`M 183 ${y} Q 198 ${y - 5} 213 ${y}`} fill="none" />
              <path d={`M 287 ${y} Q 302 ${y - 5} 317 ${y}`} fill="none" />
            </g>
          ))}
          {/* Fitted ankle placket buttons */}
          {[456, 468, 478].map((y, idx) => (
            <g key={`ankle-snap-${idx}`}>
              <circle cx="186" cy={y} r="2" fill="url(#silverButtonGrad)" stroke="#334155" strokeWidth="0.4" />
              <circle cx="314" cy={y} r="2" fill="url(#silverButtonGrad)" stroke="#334155" strokeWidth="0.4" />
            </g>
          ))}
        </g>
      )}

      {/* 3. Waistband Construction (Half Elastic + Tie vs Full Elastic vs Pure Drawstring) */}
      <g id="pajama-waistband" filter="url(#softLayerShadow)">
        <polygon points="128,93 372,93 375,126 125,126" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.1" />
        <line x1="126" y1="123" x2="374" y2="123" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="3 1.5" />

        {isFullElastic ? (
          /* Full Elastic Band — continuous ribbed elastic gathers, NO drawstring */
          <g id="pajama-full-elastic">
            <line x1="127" y1="104" x2="373" y2="104" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="4 2" />
            <line x1="127" y1="114" x2="373" y2="114" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="4 2" />
            {[140, 155, 170, 185, 200, 215, 230, 245, 260, 275, 290, 305, 320, 335, 350, 362].map((x, idx) => (
              <line key={`el-g-${idx}`} x1={x} y1="95" x2={x} y2="123" stroke={stitchColor} strokeWidth="0.7" opacity="0.65" />
            ))}
          </g>
        ) : isHalfElastic ? (
          /* Half Elastic Sides + Clean Front + Drawstring */
          <g id="pajama-half-elastic">
            {/* Elasticized Left & Right Side Sections */}
            {[138, 150, 162, 174, 186, 314, 326, 338, 350, 362].map((x, idx) => (
              <line key={`he-g-${idx}`} x1={x} y1="95" x2={x} y2="123" stroke={stitchColor} strokeWidth="0.8" opacity="0.7" />
            ))}
            <line x1="128" y1="109" x2="195" y2="109" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="3 2" />
            <line x1="305" y1="109" x2="372" y2="109" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="3 2" />
            {/* Front Drawstring Eyelets & Tie */}
            <circle cx="244" cy="110" r="2.2" fill="#0F172A" />
            <circle cx="256" cy="110" r="2.2" fill="#0F172A" />
            <path d="M 244 110 Q 241 133 237 148" stroke="#E2E8F0" strokeWidth="2.3" strokeLinecap="round" fill="none" />
            <path d="M 256 110 Q 259 133 263 148" stroke="#E2E8F0" strokeWidth="2.3" strokeLinecap="round" fill="none" />
          </g>
        ) : (
          /* Pure Traditional Drawstring (Nala) Tunnel */
          <g id="pajama-traditional-nala">
            <line x1="127" y1="110" x2="373" y2="110" stroke={stitchColor} strokeWidth="0.7" strokeDasharray="5 3" opacity="0.5" />
            <ellipse cx="250" cy="110" rx="3.5" ry="4.5" fill="#0F172A" />
            <path d="M 250 110 Q 238 140 232 162" stroke="#F8FAFC" strokeWidth="2.8" strokeLinecap="round" fill="none" />
            <path d="M 250 110 Q 262 140 268 160" stroke="#F8FAFC" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          </g>
        )}
      </g>

      {/* 4. Side Pocket Zipper */}
      {pocket !== 'no_pocket' && (
        <g id="pajama-zipper-pocket">
          <line x1="362" y1="135" x2="368" y2="195" stroke="#0F172A" strokeWidth="2" />
          <line x1="364" y1="135" x2="370" y2="195" stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
          <circle cx="363" cy="140" r="2.5" fill="url(#silverButtonGrad)" stroke="#334155" strokeWidth="0.5" />
        </g>
      )}

      {/* 5. Bottom Hem Stitch */}
      <line x1={leftOuterHemX} y1="480" x2={leftInnerHemX} y2="480" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="3 2" />
      <line x1={rightInnerHemX} y1="480" x2={rightOuterHemX} y2="480" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="3 2" />

      {/* 6. Blueprint Technical Specs Mode */}
      {viewMode === 'blueprint' && (
        <g id="blueprint-pajama-specs">
          <line x1="372" y1="110" x2="420" y2="110" stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
          <text x="425" y="114" fill="#F59E0B" fontSize="9" fontWeight="bold">
            {isFullElastic ? 'Full Elastic Band' : isHalfElastic ? 'Half Elastic + Nala' : '2" Drawstring Tunnel'}
          </text>

          <line x1="250" y1="250" x2="198" y2="250" stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
          <text x="193" y="254" textAnchor="end" fill="#F59E0B" fontSize="9" fontWeight="bold">Miyani Gusset</text>

          <line x1={leftOuterHemX} y1="485" x2={leftOuterHemX - 24} y2="485" stroke="#38BDF8" strokeWidth="1" strokeDasharray="2 2" />
          <text x={leftOuterHemX - 28} y="489" textAnchor="end" fill="#38BDF8" fontSize="9" fontWeight="bold">
            {isChuridar ? 'Churidar Fitted Gathers' : isLooseTraditional ? 'Traditional Loose Mohri' : 'Aligarhi Pant Cut'}
          </text>
        </g>
      )}
    </g>
  );
};
