import React from 'react';
import { StitchingSpecifications } from '../../types/tailor';

interface KurtiVisualizerProps {
  customizations: Record<string, string>;
  stitchingSpecs: StitchingSpecifications;
  baseColor: string;
  stitchColor: string;
  isDarkCloth: boolean;
  viewMode: 'realistic' | 'blueprint';
}

export const KurtiVisualizer: React.FC<KurtiVisualizerProps> = ({
  customizations,
  stitchingSpecs: _stitchingSpecs,
  baseColor: _baseColor,
  stitchColor,
  isDarkCloth: _isDarkCloth,
  viewMode,
}) => {
  const cut = customizations['kurti_cut'] || 'straight_side_slit';
  const neck = customizations['neck_style'] || 'mandarin_notch_v';
  const pocket = customizations['side_pocket'] || 'one_side_pocket';

  const isALine = cut.includes('a_line');
  const isHighLow = cut.includes('high_low') || cut.includes('asymmetric');
  const isStraightSlit = !isALine && !isHighLow;
  const flareOffset = isALine ? 40 : 0;
  const bottomY = 465;
  const slitStartY = 345;
  const strokeColor = viewMode === 'blueprint' ? '#38BDF8' : '#0F172A';

  const mainBodyPath = isHighLow
    ? `M 185 95 
       L 215 95 
       Q 250 110 285 95 
       L 315 95 
       C 335 105 365 140 355 185 
       L 345 185 
       L 355 345 
       L 370 ${bottomY - 12} 
       Q 250 ${bottomY - 62} 130 ${bottomY - 12} 
       L 145 345 
       L 155 185 
       L 145 185 
       C 135 140 165 105 185 95 Z`
    : `M 185 95 
       L 215 95 
       Q 250 110 285 95 
       L 315 95 
       C 335 105 365 140 355 185 
       L 345 185 
       L ${350 + flareOffset} 345 
       L ${355 + flareOffset} ${bottomY} 
       L ${145 - flareOffset} ${bottomY} 
       L ${150 - flareOffset} 345 
       L 155 185 
       L 145 185 
       C 135 140 165 105 185 95 Z`;

  return (
    <g id="garment-kurti-group">
      {/* High-Low Longer Back Hem Tail Peeking Underneath */}
      {isHighLow && (
        <path
          d={`M 134 ${bottomY - 22} L 366 ${bottomY - 22} L 376 ${bottomY + 26} Q 250 ${bottomY + 46} 124 ${bottomY + 26} Z`}
          fill="url(#fabTextureOxford)"
          stroke={strokeColor}
          strokeWidth="1.1"
          opacity="0.72"
        />
      )}

      {/* 1. Main Kurti Body */}
      <path
        d={mainBodyPath}
        fill="url(#fabTextureOxford)"
        stroke={strokeColor}
        strokeWidth={viewMode === 'blueprint' ? '1.5' : '1.2'}
      />

      {/* Realistic Volumetric & Folds */}
      {viewMode === 'realistic' && (
        <>
          <path d={mainBodyPath} fill="url(#bodyShadingHoriz)" style={{ mixBlendMode: 'multiply' }} />
          <path d={mainBodyPath} fill="url(#bodyShadingVert)" />
          {isALine && (
            <>
              <path d="M 210 240 Q 195 350 170 462" stroke="#000000" strokeWidth="1.3" opacity="0.16" fill="none" />
              <path d="M 290 240 Q 305 350 330 462" stroke="#000000" strokeWidth="1.3" opacity="0.16" fill="none" />
            </>
          )}
        </>
      )}

      {/* Visible Side Slits (Chera) strictly for Straight Cut with Side Slits */}
      {isStraightSlit && (
        <g id="kurti-side-slits">
          <line x1="150" y1={slitStartY} x2="145" y2={bottomY} stroke="#0F172A" strokeWidth="2.4" opacity="0.65" />
          <line x1="153" y1={slitStartY} x2="148" y2={bottomY} stroke={stitchColor} strokeWidth="0.9" strokeDasharray="3 2" />
          <line x1="350" y1={slitStartY} x2="355" y2={bottomY} stroke="#0F172A" strokeWidth="2.4" opacity="0.65" />
          <line x1="347" y1={slitStartY} x2="352" y2={bottomY} stroke={stitchColor} strokeWidth="0.9" strokeDasharray="3 2" />
          <circle cx="150" cy={slitStartY} r="2.2" fill="#D97706" />
          <circle cx="350" cy={slitStartY} r="2.2" fill="#D97706" />
        </g>
      )}

      {/* 2. Sleeves (Modern 3/4th with fold-over cuff) */}
      <g id="kurti-sleeves">
        <path d="M 185 95 L 110 185 L 125 315 L 155 305 L 155 185 Z" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
        <polygon points="120,315 155,305 157,320 122,330" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1" filter="url(#softLayerShadow)" />
        <circle cx="140" cy="318" r="3" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.5" />

        <path d="M 315 95 L 390 185 L 375 315 L 345 305 L 345 185 Z" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
        <polygon points="345,305 380,315 378,330 343,320" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1" filter="url(#softLayerShadow)" />
        <circle cx="360" cy="318" r="3" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.5" />
      </g>

      {/* 3. Necklines */}
      <g id="kurti-neckline" filter="url(#softLayerShadow)">
        {neck.includes('potli') ? (
          <g>
            <path d="M 215 95 Q 250 145 285 95" fill="#0F172A" opacity="0.3" />
            <path d="M 215 95 Q 250 145 285 95" fill="none" stroke={stitchColor} strokeWidth="2" />
            <line x1="250" y1="120" x2="250" y2="220" stroke="#0F172A" strokeWidth="1" />
            {[135, 155, 175, 195, 215].map((y, idx) => (
              <circle key={`kpotli-${idx}`} cx="250" cy={y} r="3.2" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.6" />
            ))}
          </g>
        ) : neck.includes('boat') ? (
          <g>
            <path d="M 198 95 Q 250 124 302 95" fill="#0F172A" opacity="0.32" />
            <path d="M 198 95 Q 250 124 302 95" fill="none" stroke="#D97706" strokeWidth="2.4" />
          </g>
        ) : neck.includes('angrakha') ? (
          <g>
            <polygon points="215,95 285,95 250,152" fill="#0F172A" opacity="0.32" />
            <path d="M 215 95 L 250 152 L 285 95" fill="none" stroke="#D97706" strokeWidth="2" />
            <path d="M 250 152 Q 290 194 336 238" fill="none" stroke="#D97706" strokeWidth="2.2" />
            <circle cx="336" cy="238" r="4.2" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.7" />
            <path d="M 336 242 Q 341 262 344 276" stroke="#D97706" strokeWidth="1.4" fill="none" />
          </g>
        ) : (
          <g>
            <path d="M 208 95 C 220 110 280 110 292 95 L 290 78 C 275 92 225 92 210 78 Z" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
            <polygon points="244,95 256,95 250,145" fill="#0F172A" opacity="0.4" />
            <path d="M 244 95 L 250 145 L 256 95" fill="none" stroke={stitchColor} strokeWidth="1.5" />
          </g>
        )}
      </g>

      {/* 4. Concealed Phone Pocket Indicator */}
      {pocket !== 'no_pocket' && (
        <g id="kurti-phone-pocket">
          <line x1={349 + flareOffset * 0.65} y1="256" x2={352 + flareOffset * 0.8} y2="310" stroke="#D97706" strokeWidth="2.2" strokeDasharray="3 2" />
          <circle cx={349 + flareOffset * 0.65} cy="256" r="2.5" fill="#D97706" />
          <circle cx={352 + flareOffset * 0.8} cy="310" r="2.5" fill="#D97706" />
        </g>
      )}

      {/* 5. Bottom Hem Stitch */}
      <path
        d={isHighLow
          ? `M 130 ${bottomY - 12} Q 250 ${bottomY - 62} 370 ${bottomY - 12}`
          : `M ${145 - flareOffset} ${bottomY} L ${355 + flareOffset} ${bottomY}`
        }
        fill="none"
        stroke={stitchColor}
        strokeWidth="1.2"
        strokeDasharray="3 2"
      />

      {/* 6. Blueprint Specs Mode */}
      {viewMode === 'blueprint' && (
        <g id="blueprint-kurti-specs">
          {isStraightSlit && (
            <>
              <line x1="355" y1={slitStartY} x2="418" y2={slitStartY} stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
              <text x="422" y={slitStartY + 4} fill="#F59E0B" fontSize="9" fontWeight="bold">12" Side Slit</text>
            </>
          )}

          <line x1="250" y1={isHighLow ? bottomY + 34 : bottomY} x2="250" y2={(isHighLow ? bottomY + 34 : bottomY) + 18} stroke="#38BDF8" strokeWidth="1" strokeDasharray="2 2" />
          <text x="250" y={(isHighLow ? bottomY + 34 : bottomY) + 30} textAnchor="middle" fill="#38BDF8" fontSize="9.5" fontWeight="bold">
            {isHighLow ? 'High-Low Asymmetric Hem' : isALine ? 'Flared A-Line (No Slits)' : 'Straight 38" Kurti Hem'}
          </text>
        </g>
      )}
    </g>
  );
};
