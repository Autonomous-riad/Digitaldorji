import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RotateCw, RotateCcw, Check, Move3d } from 'lucide-react';
import { FabricDetails, StitchingSpecifications } from '../../types/tailor';
import { GarmentSlug } from '../../utils/garmentSlug';
import { createFabricMaterialBundle, FabricMaterialBundle } from './fabricTextures';
import { buildAtelierStageFloor, buildTailorMannequin, MannequinProfile } from './mannequinBuilder';
import { disposeObject3D } from './geometryHelpers';
import {
  buildFormalShirt3D,
  buildPanjabi3D,
  buildTrouser3D,
  buildPajama3D,
  Garment3DContext,
} from './menGarments3D';
import {
  buildThreePiece3D,
  buildSareeBlouse3D,
  buildKurti3D,
  buildBurkha3D,
  buildKidsFrock3D,
} from './womenKidsGarments3D';

export interface Garment3DViewportProps {
  slug: GarmentSlug;
  gender: 'men' | 'women' | 'kids';
  customizations: Record<string, string>;
  stitchingSpecs: StitchingSpecifications;
  fabricDetails: FabricDetails;
  baseColor: string;
  stitchColor: string;
  isDarkCloth: boolean;
  isHorizontal: boolean;
  t: (en: string, bn: string) => string;
  onWebGLUnavailable: () => void;
}

type CameraPresetId = 'front' | 'back' | 'detailTop' | 'detailBottom';

interface CameraPresetSpec {
  id: CameraPresetId;
  labelEn: string;
  labelBn: string;
  pos: [number, number, number];
  target: [number, number, number];
}

// Module-level reusable math helpers (Zero GC in render loop)
const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function getMannequinProfile(slug: GarmentSlug, gender: 'men' | 'women' | 'kids'): MannequinProfile {
  if (slug === 'formal-trouser' || slug === 'pajama') return 'lower-trouser';
  if (slug === 'kids-frock' || gender === 'kids') return 'kids-upper';
  if (slug === 'three-piece' || slug === 'saree-blouse' || slug === 'kurti' || slug === 'burkha' || gender === 'women') {
    return 'women-upper';
  }
  return 'men-upper';
}

function getCameraPresets(slug: GarmentSlug): CameraPresetSpec[] {
  if (slug === 'formal-trouser' || slug === 'pajama') {
    return [
      { id: 'front', labelEn: 'Front', labelBn: 'সামনে', pos: [0.42, 1.02, 2.25], target: [0, 0.92, 0] },
      { id: 'back', labelEn: 'Back', labelBn: 'পেছনে', pos: [-0.36, 1.02, -2.25], target: [0, 0.92, 0] },
      { id: 'detailTop', labelEn: 'Waist', labelBn: 'কোমর', pos: [0.18, 1.56, 1.15], target: [0, 1.52, 0.04] },
      { id: 'detailBottom', labelEn: 'Hem', labelBn: 'মুহুরী', pos: [0.32, 0.42, 1.18], target: [0, 0.30, 0] },
    ];
  }
  if (slug === 'saree-blouse') {
    return [
      { id: 'front', labelEn: 'Front', labelBn: 'সামনে', pos: [0.36, 1.62, 1.55], target: [0, 1.58, 0] },
      { id: 'back', labelEn: 'Back', labelBn: 'পেছনে', pos: [-0.28, 1.64, -1.45], target: [0, 1.62, -0.02] },
      { id: 'detailTop', labelEn: 'Neck', labelBn: 'গলা', pos: [0.12, 1.76, 1.02], target: [0, 1.68, 0.04] },
      { id: 'detailBottom', labelEn: 'Sleeve', labelBn: 'হাতা', pos: [0.95, 1.62, 0.95], target: [0.22, 1.58, 0] },
    ];
  }
  if (slug === 'burkha' || slug === 'three-piece') {
    return [
      { id: 'front', labelEn: 'Front', labelBn: 'সামনে', pos: [0.48, 1.18, 2.68], target: [0, 1.05, 0] },
      { id: 'back', labelEn: 'Back', labelBn: 'পেছনে', pos: [-0.42, 1.18, -2.68], target: [0, 1.05, 0] },
      { id: 'detailTop', labelEn: 'Neck', labelBn: 'গলা', pos: [0.18, 1.78, 1.18], target: [0, 1.70, 0.04] },
      { id: 'detailBottom', labelEn: 'Hem', labelBn: 'নিচের ঘের', pos: [0.42, 0.56, 1.65], target: [0, 0.46, 0] },
    ];
  }
  if (slug === 'kids-frock') {
    return [
      { id: 'front', labelEn: 'Front', labelBn: 'সামনে', pos: [0.42, 1.24, 2.18], target: [0, 1.14, 0] },
      { id: 'back', labelEn: 'Back', labelBn: 'পেছনে', pos: [-0.36, 1.26, -2.12], target: [0, 1.16, 0] },
      { id: 'detailTop', labelEn: 'Bodice', labelBn: 'বডি', pos: [0.18, 1.54, 1.12], target: [0, 1.48, 0.02] },
      { id: 'detailBottom', labelEn: 'Skirt', labelBn: 'ঘের', pos: [0.44, 0.92, 1.48], target: [0, 0.92, 0] },
    ];
  }
  if (slug === 'kurti' || slug === 'panjabi') {
    return [
      { id: 'front', labelEn: 'Front', labelBn: 'সামনে', pos: [0.48, 1.32, 2.45], target: [0, 1.22, 0] },
      { id: 'back', labelEn: 'Back', labelBn: 'পেছনে', pos: [-0.42, 1.32, -2.45], target: [0, 1.22, 0] },
      { id: 'detailTop', labelEn: 'Collar', labelBn: 'কলার', pos: [0.20, 1.84, 1.12], target: [0, 1.74, 0.05] },
      { id: 'detailBottom', labelEn: 'Cuff', labelBn: 'হাতা/কাফ', pos: [1.06, 1.28, 0.95], target: [0.34, 1.22, 0.05] },
    ];
  }
  // Formal Shirt default
  return [
    { id: 'front', labelEn: 'Front', labelBn: 'সামনে', pos: [0.44, 1.54, 2.02], target: [0, 1.48, 0] },
    { id: 'back', labelEn: 'Back', labelBn: 'পেছনে', pos: [-0.38, 1.54, -2.02], target: [0, 1.48, 0] },
    { id: 'detailTop', labelEn: 'Collar', labelBn: 'কলার', pos: [0.22, 1.92, 1.02], target: [0, 1.82, 0.06] },
    { id: 'detailBottom', labelEn: 'Cuff', labelBn: 'কাফ', pos: [1.08, 1.24, 0.92], target: [0.38, 1.18, 0.06] },
  ];
}

function buildGarmentBySlug(slug: GarmentSlug, ctx: Garment3DContext): THREE.Group {
  switch (slug) {
    case 'formal-shirt':
      return buildFormalShirt3D(ctx);
    case 'panjabi':
      return buildPanjabi3D(ctx);
    case 'formal-trouser':
      return buildTrouser3D(ctx);
    case 'pajama':
      return buildPajama3D(ctx);
    case 'three-piece':
      return buildThreePiece3D(ctx);
    case 'saree-blouse':
      return buildSareeBlouse3D(ctx);
    case 'kurti':
      return buildKurti3D(ctx);
    case 'burkha':
      return buildBurkha3D(ctx);
    case 'kids-frock':
      return buildKidsFrock3D(ctx);
    default:
      return buildFormalShirt3D(ctx);
  }
}

export const Garment3DViewport: React.FC<Garment3DViewportProps> = ({
  slug,
  gender,
  customizations,
  stitchingSpecs,
  fabricDetails,
  baseColor,
  stitchColor,
  isDarkCloth,
  isHorizontal,
  t,
  onWebGLUnavailable,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [activePreset, setActivePreset] = useState<CameraPresetId>('front');
  const [autoSpin, setAutoSpin] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const presets = useMemo(() => getCameraPresets(slug), [slug]);
  const shopFabric = fabricDetails.fabricSource === 'shop_fabric' ? fabricDetails.selectedShopFabric : null;

  // Refs bridging React updates into the single persistent WebGL scene without tearing down the canvas
  const sceneStateRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    mannequinSlot: THREE.Group;
    garmentSlot: THREE.Group;
    currentMannequinProfile: MannequinProfile | null;
    currentMaterialBundle: FabricMaterialBundle | null;
    isSoftwareGl: boolean;
    maxAnisotropy: number;
    requestRender: () => void;
    transitionActive: boolean;
    autoSpin: boolean;
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
  } | null>(null);

  const onUnavailableRef = useRef(onWebGLUnavailable);
  onUnavailableRef.current = onWebGLUnavailable;

  // --- 1. Initialize Persistent Three.js Atelier Studio Once ---
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      onUnavailableRef.current();
      return;
    }

    const width = Math.max(container.clientWidth, 300);
    const height = Math.max(container.clientHeight, 320);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Scene & Dark Slate Navy Atelier Atmosphere
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#1A2333');
    scene.fog = new THREE.FogExp2(0x1a2333, 0.085);

    // Mandatory Studio Environment Reflection (RoomEnvironment IBL on every device)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Camera
    const initialPreset = getCameraPresets(slug)[0];
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 25);
    camera.position.set(...initialPreset.pos);

    // 3-Point Warm/Cool Bespoke Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xdce8ff, 0x1b2434, 0.85);
    scene.add(hemiLight);

    // Warm Key Light (front-right above)
    const keyLight = new THREE.DirectionalLight(0xfff4e4, 1.85);
    keyLight.position.set(2.4, 3.6, 2.8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 10;
    keyLight.shadow.camera.left = -1.6;
    keyLight.shadow.camera.right = 1.6;
    keyLight.shadow.camera.top = 2.4;
    keyLight.shadow.camera.bottom = -0.4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    // Cool Soft Fill Light (front-left)
    const fillLight = new THREE.DirectionalLight(0xcde0ff, 0.65);
    fillLight.position.set(-2.5, 2.0, 2.0);
    scene.add(fillLight);

    // Crisp Studio Rim Backlight (separates dark fabrics cleanly from dark atelier backdrop!)
    const rimLight = new THREE.DirectionalLight(0xe4eeff, 1.35);
    rimLight.position.set(-1.6, 2.8, -2.8);
    scene.add(rimLight);

    // Static Stage Floor + Contact Shadow
    const stageFloor = buildAtelierStageFloor();
    scene.add(stageFloor);

    // Dynamic Slots (Mannequin + Garment)
    const mannequinSlot = new THREE.Group();
    const garmentSlot = new THREE.Group();
    scene.add(mannequinSlot);
    scene.add(garmentSlot);

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialPreset.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 0.85;
    controls.maxDistance = 4.2;
    controls.minPolarAngle = Math.PI * 0.14;
    controls.maxPolarAngle = Math.PI * 0.54;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 0.85;
    controls.update();

    // On-Demand Coalesced Render Loop with Software-WebGL FenceSync Pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, 75);
            }
          };
          frameId = window.setTimeout(poll, 5);
          return;
        }
      } catch {
        // Fallback if WebGL1
      }
      frameId = window.setTimeout(cb, 80);
    }

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;

        const now = performance.now();
        const dt = Math.min((now - lastTime) / 1000, 0.08);
        lastTime = now;

        const st = sceneStateRef.current;
        let keepAnimating = false;

        if (st) {
          // Smooth exponentially damped camera transition to active preset
          if (st.transitionActive) {
            const lambda = isSoftwareGl ? 16 : 8.5;
            camera.position.x = THREE.MathUtils.damp(camera.position.x, st.targetPos.x, lambda, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, st.targetPos.y, lambda, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, st.targetPos.z, lambda, dt);
            controls.target.x = THREE.MathUtils.damp(controls.target.x, st.targetLook.x, lambda, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, st.targetLook.y, lambda, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, st.targetLook.z, lambda, dt);

            if (
              camera.position.distanceTo(st.targetPos) < 0.008 &&
              controls.target.distanceTo(st.targetLook) < 0.008
            ) {
              camera.position.copy(st.targetPos);
              controls.target.copy(st.targetLook);
              st.transitionActive = false;
            } else {
              keepAnimating = true;
            }
          }

          if (st.autoSpin && !st.transitionActive && !isSoftwareGl) {
            controls.autoRotate = true;
            controls.autoRotateSpeed = 1.65;
            keepAnimating = true;
          } else {
            controls.autoRotate = false;
          }
        }

        const controlsChanged = controls.update();
        if (controlsChanged && controls.enableDamping) {
          keepAnimating = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || keepAnimating)) {
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    };

    const handleControlStart = () => {
      if (sceneStateRef.current) {
        sceneStateRef.current.transitionActive = false;
        if (sceneStateRef.current.autoSpin) {
          sceneStateRef.current.autoSpin = false;
          setAutoSpin(false);
        }
      }
      setHasInteracted(true);
    };

    const handleControlChange = () => {
      requestRender();
    };

    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    // WebGL Context Loss & Recovery Handlers
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);

    // Coalesced, deduplicated ResizeObserver (defers canvas buffer resize to rAF to prevent ResizeObserver loops)
    let resizeRafId = 0;
    let lastW = width;
    let lastH = height;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const w = Math.max(Math.round(entry.contentRect.width), 200);
      const h = Math.max(Math.round(entry.contentRect.height), 260);
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      cancelAnimationFrame(resizeRafId);
      resizeRafId = requestAnimationFrame(() => {
        if (disposed) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        requestRender();
      });
    });
    ro.observe(container);

    const maxAnisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

    sceneStateRef.current = {
      scene,
      camera,
      renderer,
      controls,
      mannequinSlot,
      garmentSlot,
      currentMannequinProfile: null,
      currentMaterialBundle: null,
      isSoftwareGl,
      maxAnisotropy,
      requestRender,
      transitionActive: false,
      autoSpin: false,
      targetPos: _desiredPos.set(...initialPreset.pos).clone(),
      targetLook: _desiredTarget.set(...initialPreset.target).clone(),
    };

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      cancelAnimationFrame(resizeRafId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      if (sceneStateRef.current?.currentMaterialBundle) {
        sceneStateRef.current.currentMaterialBundle.dispose();
      }
      disposeObject3D(mannequinSlot);
      disposeObject3D(garmentSlot);
      disposeObject3D(stageFloor);
      envTarget.dispose();
      renderer.dispose();
      container.innerHTML = '';
      sceneStateRef.current = null;
    };
    // Mount WebGL canvas strictly once!
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- 2. Update Mannequin & Smoothly Reframe Camera Only When Garment Type Changes ---
  const prevSlugRef = useRef<GarmentSlug | null>(null);
  useEffect(() => {
    const st = sceneStateRef.current;
    if (!st) return;

    const neededProfile = getMannequinProfile(slug, gender);
    if (st.currentMannequinProfile !== neededProfile) {
      disposeObject3D(st.mannequinSlot);
      st.mannequinSlot.clear();
      const mannequin = buildTailorMannequin(neededProfile, st.maxAnisotropy);
      st.mannequinSlot.add(mannequin);
      st.currentMannequinProfile = neededProfile;
    }

    // Reframe camera smoothly only when switching to a different garment slug
    if (prevSlugRef.current !== slug) {
      prevSlugRef.current = slug;
      const front = getCameraPresets(slug)[0];
      st.targetPos.set(...front.pos);
      st.targetLook.set(...front.target);
      st.transitionActive = true;
      setActivePreset('front');
    }

    st.requestRender();
  }, [slug, gender]);

  // --- 3. Rebuild 3D Garment Meshes & PBR Materials Live Without Resetting Camera Angle ---
  useEffect(() => {
    const st = sceneStateRef.current;
    if (!st) return;

    // Dispose previous garment meshes & fabric materials cleanly
    disposeObject3D(st.garmentSlot);
    st.garmentSlot.clear();
    if (st.currentMaterialBundle) {
      st.currentMaterialBundle.dispose();
      st.currentMaterialBundle = null;
    }

    const buttonOpt = customizations['button_type'] || customizations['placket_design'] || 'mop_white_pearl';
    const materials = createFabricMaterialBundle(
      baseColor,
      stitchColor,
      isDarkCloth,
      shopFabric,
      buttonOpt,
      st.maxAnisotropy
    );
    st.currentMaterialBundle = materials;

    const garmentGroup = buildGarmentBySlug(slug, {
      customizations,
      stitchingSpecs,
      materials,
      isDarkCloth,
      isKids: gender === 'kids' || slug === 'kids-frock',
      maxAnisotropy: st.maxAnisotropy,
    });
    st.garmentSlot.add(garmentGroup);

    if (!st.isSoftwareGl) {
      st.renderer.compile(st.scene, st.camera);
    }
    st.requestRender();
  }, [slug, gender, customizations, stitchingSpecs, baseColor, stitchColor, isDarkCloth, shopFabric]);

  // Sync autoSpin state into scene ref
  useEffect(() => {
    const st = sceneStateRef.current;
    if (!st) return;
    st.autoSpin = autoSpin;
    if (autoSpin) {
      st.transitionActive = false;
      st.requestRender();
    }
  }, [autoSpin]);

  const handleSelectPreset = (preset: CameraPresetSpec) => {
    const st = sceneStateRef.current;
    if (!st) return;
    setActivePreset(preset.id);
    setAutoSpin(false);
    st.autoSpin = false;
    st.targetPos.set(...preset.pos);
    st.targetLook.set(...preset.target);
    st.transitionActive = true;
    st.requestRender();
  };

  const handleResetView = () => {
    const front = presets[0];
    if (front) handleSelectPreset(front);
  };

  return (
    <div
      className={`w-full ${
        isHorizontal ? 'h-[400px] sm:h-[460px] lg:h-full lg:min-h-[460px]' : 'aspect-[4/3] min-h-[320px]'
      } bg-[#1A2333] rounded-xl border border-[#9BA3B0]/60 relative shadow-inner overflow-hidden select-none`}
    >
      {/* Isolated WebGL Mount Container (absolute inset-0 so canvas dimensions never feed back into layout) */}
      <div
        ref={mountRef}
        className="absolute inset-0 cursor-grab active:cursor-grabbing"
        aria-label={t('Interactive 3D Garment Studio Canvas', 'ইন্টারেক্টিভ ৩ডি পোশাক স্টুডিও ক্যানভাস')}
      />

      {/* Quiet Top-Left Interaction Hint (Fades away once user drags) */}
      {!hasInteracted && !contextLost && (
        <div className="pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#141C2A]/90 border border-[#9BA3B0]/30 text-[11px] font-medium text-[#E8ECF2]">
          <Move3d className="w-3.5 h-3.5 text-[#D4A64A] shrink-0" />
          <span>{t('Drag to rotate 360° · Scroll to zoom', '৩৬০° ঘুরাতে ড্র্যাগ করুন · জুম করতে স্ক্রল করুন')}</span>
        </div>
      )}

      {/* Context Lost Recovery Notice */}
      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#1A2333]/95 text-[#FCFBF8] text-xs font-medium px-4 text-center">
          {t('Restoring 3D studio display...', '৩ডি স্টুডিও পুনরায় লোড হচ্ছে...')}
        </div>
      )}

      {/* Unified Compact Bottom Control Dock (Solid-translucent, zero backdrop-filter over WebGL, zero side occlusion) */}
      <div className="absolute bottom-2.5 inset-x-2.5 z-10 flex flex-col gap-2 bg-[#141B27]/95 border border-[#9BA3B0]/30 rounded-xl px-2.5 py-2 text-[#FCFBF8]">
        {/* Row 1: Quick Camera Angle Presets + Spin & Reset */}
        <div className="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1 shrink-0" role="group" aria-label={t('3D Camera Angles', '৩ডি ক্যামেরা অ্যাঙ্গেল')}>
            {presets.map((preset) => {
              const isActive = activePreset === preset.id && !autoSpin;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#FCFBF8] text-[#1E2530]'
                      : 'bg-[#232F42] text-[#DCE0E6] hover:bg-[#2F3E56] hover:text-[#FCFBF8]'
                  }`}
                >
                  {t(preset.labelEn, preset.labelBn)}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-[#9BA3B0]/25">
            <button
              type="button"
              onClick={() => setAutoSpin((prev) => !prev)}
              aria-pressed={autoSpin}
              title={t('Toggle 360° Turntable Spin', '৩৬০° অটো-ঘূর্ণন চালু/বন্ধ')}
              className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                autoSpin
                  ? 'bg-[#D4A64A] text-[#141B27]'
                  : 'bg-[#232F42] text-[#DCE0E6] hover:bg-[#2F3E56]'
              }`}
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('Spin', 'ঘোরান')}</span>
            </button>
            <button
              type="button"
              onClick={handleResetView}
              title={t('Reset Camera Angle', 'ক্যামেরা রিসেট করুন')}
              className="p-1.5 text-[#DCE0E6] bg-[#232F42] hover:bg-[#2F3E56] hover:text-[#FCFBF8] rounded-lg transition-colors cursor-pointer shrink-0"
              aria-label={t('Reset Camera Angle', 'ক্যামেরা রিসেট করুন')}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Row 2: Active Fabric Swatch + Sync Confirmation */}
        <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-[#9BA3B0]/20">
          <span className="text-[#DCE0E6] font-medium truncate flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-full border border-[#C5CBD4] shrink-0"
              style={{ backgroundColor: baseColor }}
            />
            <span className="truncate">
              {shopFabric
                ? `${shopFabric.nameEn} · ${shopFabric.pattern}`
                : t('Customer Own Fabric · Fine Cotton Weave', 'গ্রাহকের নিজস্ব কাপড় · প্রিমিয়াম কটন')}
            </span>
          </span>
          <span className="text-[#DCE0E6] font-semibold ml-3 shrink-0 flex items-center gap-1">
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            {t('Live 3D', 'লাইভ ৩ডি')}
          </span>
        </div>
      </div>
    </div>
  );
};

export default Garment3DViewport;
