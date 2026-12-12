import React from 'react';
import { StitchingSpecifications } from '../../types/tailor';

interface ShirtVisualizerProps {
  customizations: Record<string, string>;
  stitchingSpecs: StitchingSpecifications;
  baseColor: string;
  stitchColor: string;
  isDarkCloth: boolean;
  viewMode: 'realistic' | 'blueprint';
}

export const ShirtVisualizer: React.FC<ShirtVisualizerProps> = ({
  customizations,
  stitchingSpecs: _stitchingSpecs,
  baseColor: _baseColor,
  stitchColor,
  isDarkCloth: _isDarkCloth,
  viewMode,
}) => {
  const collar = customizations['collar_style'] || customizations['collar_type'] || 'pointed_classic';
  const sleeve = customizations['sleeve_length_style'] || customizations['sleeve_style'] || 'full_sleeve_round_cuff';
  const pocket = customizations['pocket_style'] || customizations['pocket_options'] || customizations['pocket_cut'] || 'single_patch_pocket';
  const fit = customizations['fit_style'] || 'smart_slim';
  const buttonType = customizations['button_type'] || 'mop_white_pearl';
  const placketType = customizations['placket_style'] || 'classic_standard_front';

  const isSlim = fit.includes('slim');
  const isLoose = fit.includes('comfort') || fit.includes('loose');

  const isFrenchCuff = sleeve.includes('french');
  const isAngledCuff = sleeve.includes('angled') || sleeve.includes('double_button');
  const isHalfSleeve = sleeve.includes('half') || sleeve.includes('short');
  const isThreeQuarter = sleeve.includes('three_quarter') || sleeve.includes('3_4');
  const isRollUpTab = sleeve.includes('rollup') || sleeve.includes('roll_up') || sleeve.includes('tab');

  const isConcealed = placketType.includes('concealed') || buttonType.includes('concealed');

  const isWeltPocket = pocket.includes('welt');
  const isJettedFlap = pocket.includes('jetted');
  const isDoubleFlap = pocket.includes('double') || pocket.includes('two');
  const isNoPocket = pocket === 'no_pocket_clean' || pocket.includes('no_pocket');

  // Torso side curves based on fit
  const leftTorsoX = isSlim ? 152 : isLoose ? 128 : 140;
  const rightTorsoX = isSlim ? 348 : isLoose ? 372 : 360;
  const waistInward = isSlim ? 168 : isLoose ? 132 : 152;
  const waistRightInward = isSlim ? 332 : isLoose ? 368 : 348;

  const buttonFill =
    buttonType.includes('horn') || buttonType.includes('dark')
      ? 'url(#hornButtonGrad)'
      : buttonType.includes('brass') || buttonType.includes('antique')
      ? 'url(#brassButtonGrad)'
      : buttonType.includes('silver') || buttonType.includes('metal')
      ? 'url(#silverButtonGrad)'
      : buttonType.includes('gold')
      ? 'url(#goldButtonGrad)'
      : 'url(#pearlButtonGrad)';

  const buttonStroke = buttonType.includes('horn')
    ? '#0F172A'
    : buttonType.includes('brass') || buttonType.includes('antique')
    ? '#78350F'
    : '#94A3B8';

  const strokeColor = viewMode === 'blueprint' ? '#38BDF8' : '#0F172A';

  return (
    <g id="garment-shirt-group">
      {/* 1. Back Under-Collar Shadow */}
      <ellipse cx="250" cy="115" rx="55" ry="18" fill="#000000" opacity="0.3" />
      <path d="M 205 110 C 230 126 270 126 295 110 C 285 125 215 125 205 110 Z" fill="#000000" opacity="0.4" />

      {/* 2. Main Torso Body */}
      <path
        d={`M 175 110 
            L 205 110 
            Q 250 126 295 110 
            L 325 110 
            C 340 120 375 155 365 200 
            L ${rightTorsoX} 200 
            Q ${waistRightInward} 340 ${rightTorsoX} 480 
            Q 250 510 ${leftTorsoX} 480 
            Q ${waistInward} 340 ${leftTorsoX} 200 
            L 135 200 
            C 125 155 160 120 175 110 Z`}
        fill="url(#fabTextureOxford)"
        stroke={strokeColor}
        strokeWidth={viewMode === 'blueprint' ? '1.5' : '1.2'}
      />

      {/* Volumetric Shading & Fit Contour Lines */}
      {viewMode === 'realistic' && (
        <>
          <path
            d={`M 175 110 L 205 110 Q 250 126 295 110 L 325 110 C 340 120 375 155 365 200 L ${rightTorsoX} 200 Q ${waistRightInward} 340 ${rightTorsoX} 480 Q 250 510 ${leftTorsoX} 480 Q ${waistInward} 340 ${leftTorsoX} 200 L 135 200 C 125 155 160 120 175 110 Z`}
            fill="url(#bodyShadingHoriz)"
            style={{ mixBlendMode: 'multiply' }}
          />
          <path
            d={`M 175 110 L 205 110 Q 250 126 295 110 L 325 110 C 340 120 375 155 365 200 L ${rightTorsoX} 200 Q ${waistRightInward} 340 ${rightTorsoX} 480 Q 250 510 ${leftTorsoX} 480 Q ${waistInward} 340 ${leftTorsoX} 200 L 135 200 C 125 155 160 120 175 110 Z`}
            fill="url(#bodyShadingVert)"
          />

          {/* Natural Fabric Creases & Fit Taper Darts */}
          <path d="M 175 220 Q 200 240 235 235" stroke="#000000" strokeWidth="1.2" opacity="0.12" fill="none" />
          <path d="M 325 220 Q 300 240 265 235" stroke="#000000" strokeWidth="1.2" opacity="0.12" fill="none" />
          <path d={`M ${leftTorsoX + 5} 330 Q 200 350 235 345`} stroke="#000000" strokeWidth="1.4" opacity="0.14" fill="none" />
          <path d={`M ${rightTorsoX - 5} 330 Q 300 350 265 345`} stroke="#000000" strokeWidth="1.4" opacity="0.14" fill="none" />
          {isSlim && (
            <>
              <path d="M 192 290 Q 198 355 190 420" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="3 2" opacity="0.5" fill="none" />
              <path d="M 308 290 Q 302 355 310 420" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="3 2" opacity="0.5" fill="none" />
            </>
          )}
          {isLoose && (
            <>
              <path d="M 155 245 Q 150 360 148 470" stroke="#000000" strokeWidth="1.2" opacity="0.1" fill="none" />
              <path d="M 345 245 Q 350 360 352 470" stroke="#000000" strokeWidth="1.2" opacity="0.1" fill="none" />
            </>
          )}
        </>
      )}

      {/* 3. Sleeves */}
      {isHalfSleeve ? (
        <g id="shirt-half-sleeves">
          {/* Left Half Sleeve */}
          <path
            d="M 175 110 L 105 170 L 125 235 L 145 200 Z"
            fill="url(#fabTextureOxford)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
          <polygon points="105,170 95,190 120,245 125,235" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1" filter="url(#softLayerShadow)" />
          <line x1="97" y1="192" x2="122" y2="242" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="3 2" />

          {/* Right Half Sleeve */}
          <path
            d="M 325 110 L 395 170 L 375 235 L 355 200 Z"
            fill="url(#fabTextureOxford)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
          <polygon points="395,170 405,190 380,245 375,235" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1" filter="url(#softLayerShadow)" />
          <line x1="403" y1="192" x2="378" y2="242" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="3 2" />
        </g>
      ) : isThreeQuarter ? (
        <g id="shirt-three-quarter-sleeves">
          {/* Left 3/4 Sleeve */}
          <path
            d="M 175 110 L 95 215 L 88 320 L 132 312 L 144 235 L 145 200 Z"
            fill="url(#fabTextureOxford)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
          {viewMode === 'realistic' && (
            <path d="M 175 110 L 95 215 L 88 320 L 132 312 L 144 235 L 145 200 Z" fill="url(#sleeveShadingLeft)" />
          )}
          <g filter="url(#softLayerShadow)">
            <polygon points="86,314 134,306 132,329 84,337" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.1" />
            <line x1="87" y1="319" x2="132" y2="311" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
            <circle cx="110" cy="322" r="3" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />
          </g>

          {/* Right 3/4 Sleeve */}
          <path
            d="M 325 110 L 405 215 L 412 320 L 368 312 L 356 235 L 355 200 Z"
            fill="url(#fabTextureOxford)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
          {viewMode === 'realistic' && (
            <path d="M 325 110 L 405 215 L 412 320 L 368 312 L 356 235 L 355 200 Z" fill="url(#sleeveShadingRight)" />
          )}
          <g filter="url(#softLayerShadow)">
            <polygon points="366,306 414,314 416,337 368,329" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.1" />
            <line x1="368" y1="311" x2="413" y2="319" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
            <circle cx="390" cy="322" r="3" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />
          </g>
        </g>
      ) : isRollUpTab ? (
        <g id="shirt-rollup-tab-sleeves">
          {/* Left Rolled Sleeve + Buttoned Strap Tab */}
          <path
            d="M 175 110 L 98 205 L 94 295 L 136 286 L 145 200 Z"
            fill="url(#fabTextureOxford)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
          {viewMode === 'realistic' && (
            <path d="M 175 110 L 98 205 L 94 295 L 136 286 L 145 200 Z" fill="url(#sleeveShadingLeft)" />
          )}
          <g filter="url(#softLayerShadow)">
            {/* Thick Rolled Band */}
            <polygon points="90,276 138,268 136,300 88,308" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
            <line x1="91" y1="286" x2="137" y2="278" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
            {/* Buttoned Tab Loop holding the roll */}
            <polygon points="108,244 120,242 123,294 111,296" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1" />
            <circle cx="115" cy="256" r="3.4" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />
          </g>

          {/* Right Rolled Sleeve + Buttoned Strap Tab */}
          <path
            d="M 325 110 L 402 205 L 406 295 L 364 286 L 355 200 Z"
            fill="url(#fabTextureOxford)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
          {viewMode === 'realistic' && (
            <path d="M 325 110 L 402 205 L 406 295 L 364 286 L 355 200 Z" fill="url(#sleeveShadingRight)" />
          )}
          <g filter="url(#softLayerShadow)">
            <polygon points="362,268 410,276 412,308 364,300" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
            <line x1="363" y1="278" x2="409" y2="286" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
            <polygon points="380,242 392,244 389,296 377,294" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1" />
            <circle cx="385" cy="256" r="3.4" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />
          </g>
        </g>
      ) : (
        <g id="shirt-full-sleeves">
          {/* Left Full Sleeve */}
          <path
            d="M 175 110 L 85 240 L 70 395 L 115 390 L 140 250 L 145 200 Z"
            fill="url(#fabTextureOxford)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
          {viewMode === 'realistic' && (
            <path d="M 175 110 L 85 240 L 70 395 L 115 390 L 140 250 L 145 200 Z" fill="url(#sleeveShadingLeft)" />
          )}

          {/* Left Cuff (French vs Angled Double Button vs Round Barrel) */}
          <g filter="url(#softLayerShadow)">
            {isFrenchCuff ? (
              <>
                <polygon points="62,388 118,383 115,425 58,430" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
                <line x1="60" y1="408" x2="116" y2="403" stroke={strokeColor} strokeWidth="0.8" opacity="0.45" />
                <line x1="65" y1="393" x2="115" y2="388" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
                <circle cx="90" cy="409" r="4.8" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.8" />
                <rect x="88.5" y="405" width="3" height="8" rx="1.5" fill="#FFFFFF" opacity="0.6" />
              </>
            ) : isAngledCuff ? (
              <>
                {/* Chamfered Angled Double-Button Cuff */}
                <polygon points="66,390 116,385 114,418 106,424 64,426 62,400" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
                <line x1="68" y1="394" x2="114" y2="389" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
                <circle cx="84" cy="408" r="3.2" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />
                <circle cx="98" cy="406" r="3.2" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />
              </>
            ) : (
              <>
                {/* Standard Single Button Rounded Cuff */}
                <path
                  d="M 66 393 L 116 388 L 114 414 Q 114 420 107 420 L 70 423 Q 64 423 64 417 Z"
                  fill="url(#fabTextureOxford)"
                  stroke={strokeColor}
                  strokeWidth="1.2"
                />
                <line x1="68" y1="397" x2="114" y2="392" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
                <circle cx="90" cy="406" r="3.5" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />
              </>
            )}
          </g>

          {/* Right Full Sleeve */}
          <path
            d="M 325 110 L 415 240 L 430 395 L 385 390 L 360 250 L 355 200 Z"
            fill="url(#fabTextureOxford)"
            stroke={strokeColor}
            strokeWidth="1.2"
          />
          {viewMode === 'realistic' && (
            <path d="M 325 110 L 415 240 L 430 395 L 385 390 L 360 250 L 355 200 Z" fill="url(#sleeveShadingRight)" />
          )}

          {/* Right Cuff */}
          <g filter="url(#softLayerShadow)">
            {isFrenchCuff ? (
              <>
                <polygon points="382,383 438,388 442,430 385,425" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
                <line x1="384" y1="403" x2="440" y2="408" stroke={strokeColor} strokeWidth="0.8" opacity="0.45" />
                <line x1="385" y1="388" x2="435" y2="393" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
                <circle cx="410" cy="409" r="4.8" fill="url(#goldButtonGrad)" stroke="#78350F" strokeWidth="0.8" />
                <rect x="408.5" y="405" width="3" height="8" rx="1.5" fill="#FFFFFF" opacity="0.6" />
              </>
            ) : isAngledCuff ? (
              <>
                <polygon points="384,385 434,390 438,400 436,426 394,424 386,418" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
                <line x1="386" y1="389" x2="432" y2="394" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
                <circle cx="402" cy="406" r="3.2" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />
                <circle cx="416" cy="408" r="3.2" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />
              </>
            ) : (
              <>
                <path
                  d="M 384 388 L 434 393 L 436 417 Q 436 423 430 423 L 393 420 Q 386 420 386 414 Z"
                  fill="url(#fabTextureOxford)"
                  stroke={strokeColor}
                  strokeWidth="1.2"
                />
                <line x1="386" y1="392" x2="432" y2="397" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
                <circle cx="410" cy="406" r="3.5" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />
              </>
            )}
          </g>
        </g>
      )}

      {/* 4. Center Placket & Buttons */}
      <g id="shirt-front-placket">
        <rect
          x="238"
          y="118"
          width="24"
          height="370"
          fill="url(#fabTextureOxford)"
          stroke={strokeColor}
          strokeWidth="0.9"
          filter="url(#softLayerShadow)"
        />
        <line x1="240" y1="118" x2="240" y2="488" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="3 2" />
        <line x1="260" y1="118" x2="260" y2="488" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="3 2" />

        {!isConcealed ? (
          [160, 210, 260, 310, 360, 410, 460].map((y, idx) => (
            <g key={`btn-${idx}`} filter="url(#softLayerShadow)">
              <line x1="250" y1={y - 7} x2="250" y2={y + 7} stroke="#475569" strokeWidth="1" strokeDasharray="1.5 1" />
              <circle cx="250" cy={y} r="5.5" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.8" />
              <circle cx="248" cy={y - 2} r="0.7" fill="#1E293B" />
              <circle cx="252" cy={y - 2} r="0.7" fill="#1E293B" />
              <circle cx="248" cy={y + 2} r="0.7" fill="#1E293B" />
              <circle cx="252" cy={y + 2} r="0.7" fill="#1E293B" />
              <line x1="248" y1={y - 2} x2="252" y2={y + 2} stroke={stitchColor} strokeWidth="0.6" />
              <line x1="252" y1={y - 2} x2="248" y2={y + 2} stroke={stitchColor} strokeWidth="0.6" />
            </g>
          ))
        ) : (
          <g>
            <line x1="250" y1="120" x2="250" y2="488" stroke={stitchColor} strokeWidth="1.2" strokeDasharray="5 3" />
          </g>
        )}
      </g>

      {/* 5. Chest Pockets */}
      {!isNoPocket && (
        <g id="shirt-chest-pocket" filter="url(#softLayerShadow)">
          {isWeltPocket ? (
            /* Sleek Inset Welt Pocket Slit */
            <g>
              <rect x="166" y="212" width="54" height="8" rx="1.5" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1" />
              <line x1="168" y1="216" x2="218" y2="216" stroke="#0F172A" strokeWidth="1.2" />
              <line x1="166" y1="212" x2="166" y2="220" stroke="#D97706" strokeWidth="1.6" />
              <line x1="220" y1="212" x2="220" y2="220" stroke="#D97706" strokeWidth="1.6" />
            </g>
          ) : isJettedFlap ? (
            /* Single Jetted Pocket with Flap Cover */
            <g>
              <line x1="166" y1="216" x2="220" y2="216" stroke="#0F172A" strokeWidth="1.4" />
              <polygon points="163,210 223,210 223,231 193,241 163,231" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1" />
              <polyline points="166,213 166,229 193,238 220,229 220,213" fill="none" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
              <circle cx="193" cy="228" r="3.4" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />
            </g>
          ) : (
            <>
              {/* Left Patch / Utility Pocket */}
              <g>
                <path
                  d="M 165 210 L 220 210 L 220 272 Q 220 280 213 280 L 172 280 Q 165 280 165 272 Z"
                  fill="url(#fabTextureOxford)"
                  stroke={strokeColor}
                  strokeWidth="1"
                />
                <line x1="165" y1="218" x2="220" y2="218" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
                <path
                  d="M 168 212 L 217 212 L 217 271 Q 217 276 212 276 L 173 276 Q 168 276 168 271 Z"
                  fill="none"
                  stroke={stitchColor}
                  strokeWidth="0.8"
                  strokeDasharray="2.5 1.5"
                />
                {isDoubleFlap && (
                  <g>
                    {/* Center utility box pleat */}
                    <line x1="192.5" y1="234" x2="192.5" y2="278" stroke={stitchColor} strokeWidth="0.9" opacity="0.65" />
                    <polygon points="163,205 222,205 222,226 192.5,237 163,226" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="0.95" />
                    <circle cx="192.5" cy="224" r="3.5" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.6" />
                  </g>
                )}
              </g>

              {/* Right Chest Utility Pocket */}
              {isDoubleFlap && (
                <g>
                  <path
                    d="M 280 210 L 335 210 L 335 272 Q 335 280 328 280 L 287 280 Q 280 280 280 272 Z"
                    fill="url(#fabTextureOxford)"
                    stroke={strokeColor}
                    strokeWidth="1"
                  />
                  <line x1="280" y1="218" x2="335" y2="218" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
                  <line x1="307.5" y1="234" x2="307.5" y2="278" stroke={stitchColor} strokeWidth="0.9" opacity="0.65" />
                  <polygon points="278,205 337,205 337,226 307.5,237 278,226" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="0.95" />
                  <circle cx="307.5" cy="224" r="3.5" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.6" />
                </g>
              )}
            </>
          )}
        </g>
      )}

      {/* 6. Realistic Collar Variations */}
      <g id="shirt-collar-layer" filter="url(#deepCollarShadow)">
        {collar.includes('mandarin') || collar.includes('band') ? (
          <g id="collar-mandarin">
            <path
              d="M 195 110 C 215 130 285 130 305 110 L 302 92 C 280 108 220 108 198 92 Z"
              fill="url(#fabTextureOxford)"
              stroke={strokeColor}
              strokeWidth="1.2"
            />
            <path d="M 199 95 C 220 110 280 110 301 95" fill="none" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2.5 1.5" />
            <circle cx="250" cy="115" r="4" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />
          </g>
        ) : collar.includes('wingtip') || collar.includes('tux') ? (
          /* Formal Tuxedo Wingtip Collar */
          <g id="collar-wingtip">
            {/* High Standing Neck Band */}
            <path
              d="M 196 112 C 215 128 285 128 304 112 L 300 84 C 280 98 220 98 200 84 Z"
              fill="url(#fabTextureOxford)"
              stroke={strokeColor}
              strokeWidth="1.2"
            />
            {/* Folded Left Wing Tip */}
            <polygon points="204,90 236,118 198,124" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
            <line x1="204" y1="94" x2="201" y2="120" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2 1.5" />
            {/* Folded Right Wing Tip */}
            <polygon points="296,90 264,118 302,124" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
            <line x1="296" y1="94" x2="299" y2="120" stroke={stitchColor} strokeWidth="0.8" strokeDasharray="2 1.5" />
            {/* Formal Center Stud */}
            <circle cx="250" cy="120" r="4.2" fill="url(#hornButtonGrad)" stroke="#94A3B8" strokeWidth="0.8" />
          </g>
        ) : collar === 'spread_wide' || collar.includes('spread') ? (
          <g id="collar-spread">
            <polygon points="205,108 250,126 148,146 190,95" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
            <line x1="192" y1="98" x2="152" y2="144" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />
            <line x1="152" y1="144" x2="246" y2="125" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />

            <polygon points="295,108 250,126 352,146 310,95" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
            <line x1="308" y1="98" x2="348" y2="144" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />
            <line x1="348" y1="144" x2="254" y2="125" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />
            <circle cx="250" cy="126" r="4.2" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.8" />
          </g>
        ) : collar === 'button_down' || collar.includes('button_down') ? (
          <g id="collar-button-down">
            <polygon points="205,108 250,126 185,168 190,95" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
            <line x1="192" y1="98" x2="187" y2="164" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />
            <circle cx="192" cy="158" r="3.2" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />

            <polygon points="295,108 250,126 315,168 310,95" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
            <line x1="308" y1="98" x2="313" y2="164" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />
            <circle cx="308" cy="158" r="3.2" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.7" />
            <circle cx="250" cy="126" r="4.2" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.8" />
          </g>
        ) : collar === 'club_round' || collar.includes('club') || collar.includes('round') ? (
          <g id="collar-club-round">
            <path d="M 190 95 L 205 108 L 250 126 L 198 156 Q 178 154 182 132 Z" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
            <path d="M 310 95 L 295 108 L 250 126 L 302 156 Q 322 154 318 132 Z" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
            <circle cx="250" cy="126" r="4.2" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.8" />
          </g>
        ) : (
          <g id="collar-pointed-classic">
            <polygon points="205,108 250,126 175,165 190,95" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
            <line x1="192" y1="98" x2="178" y2="162" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />
            <line x1="178" y1="162" x2="246" y2="125" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />

            <polygon points="295,108 250,126 325,165 310,95" fill="url(#fabTextureOxford)" stroke={strokeColor} strokeWidth="1.2" />
            <line x1="308" y1="98" x2="322" y2="162" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />
            <line x1="322" y1="162" x2="254" y2="125" stroke={stitchColor} strokeWidth="0.9" strokeDasharray="2.5 1.5" />
            <circle cx="250" cy="126" r="4.2" fill={buttonFill} stroke={buttonStroke} strokeWidth="0.8" />
          </g>
        )}
      </g>

      {/* 7. Blueprint Technical Overlay */}
      {viewMode === 'blueprint' && (
        <g id="blueprint-shirt-specs">
          <line x1="130" y1="110" x2="175" y2="110" stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
          <text x="110" y="105" fill="#F59E0B" fontSize="9" fontWeight="bold">0.5" Shoulder Seam</text>

          <line x1="110" y1="200" x2="140" y2="200" stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
          <text x="75" y="195" fill="#F59E0B" fontSize="9" fontWeight="bold">Armhole 16 SPI</text>

          <line x1="250" y1="480" x2="250" y2="520" stroke="#38BDF8" strokeWidth="1" strokeDasharray="2 2" />
          <text x="250" y="535" textAnchor="middle" fill="#38BDF8" fontSize="10" fontWeight="bold">1.25" Curved Tail Hem (Twin-Needle)</text>

          <line x1={leftTorsoX} y1="340" x2={leftTorsoX - 30} y2="340" stroke="#F59E0B" strokeWidth="1" strokeDasharray="2 2" />
          <text x={leftTorsoX - 35} y="343" textAnchor="end" fill="#F59E0B" fontSize="9" fontWeight="bold">
            {isSlim ? 'Slim Taper (-2.5")' : isLoose ? 'Relaxed Cut (+3")' : 'Regular Classic'}
          </text>
        </g>
      )}
    </g>
  );
};
