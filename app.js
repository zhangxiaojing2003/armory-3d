import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { WeaponEnergyFX, FX_PRESETS, detectWeaponPreset } from './energy_fx.js';
import { evaluateInspectTimeline } from './weapon_anim.js';
import { LivingWeaponEnergy, installLivingEmissiveShader } from './living_energy.js';
import { ModaoShatterEngine } from './modao_shatter.js';

// ---------------------------------------------------------------------------
// DOM references
// ---------------------------------------------------------------------------
const elCanvas = document.getElementById('stage-canvas');
const elStageWrap = document.getElementById('stage-wrap');
const elAssetDir = document.getElementById('asset-directory');
const elActiveTitle = document.getElementById('active-title');
const elActiveMeta = document.getElementById('active-meta');
const elAssetCount = document.getElementById('asset-count');
const elAssetSearch = document.getElementById('asset-search');
const elPartsList = document.getElementById('parts-list');
const elPartsTitle = document.getElementById('parts-title');
const elPartsBadge = document.getElementById('parts-badge');
const elLoading = document.getElementById('loading-scrim');
const elToast = document.getElementById('toast');

const elScultaFooter = document.getElementById('sculta-footer');
const elScultaStatus = document.getElementById('sculta-status');
const elBtnRebuild = document.getElementById('btn-rebuild');

const elBtnF3d = document.getElementById('btn-open-f3d');
const elBtnFinder = document.getElementById('btn-reveal-finder');
const elBtnBlender = document.getElementById('btn-open-blender');
const elBtnShare = document.getElementById('btn-share-link');
const elBtnMobileModels = document.getElementById('btn-mobile-models');
const elBtnMobileControls = document.getElementById('btn-mobile-controls');
const elBtnTogglePanels = document.getElementById('btn-toggle-panels');
const elTogglePanelsLabel = document.getElementById('toggle-panels-label');
const elLibraryTitle = document.getElementById('library-title');
const elBtnZoomOut = document.getElementById('btn-zoom-out');
const elBtnZoomReset = document.getElementById('btn-zoom-reset');
const elBtnZoomIn = document.getElementById('btn-zoom-in');

const elBloomToggle = document.getElementById('toggle-bloom');
const elBloomStrength = document.getElementById('slider-bloom');
const elBloomVal = document.getElementById('val-bloom');
const elExposure = document.getElementById('slider-exposure');
const elExposureVal = document.getElementById('val-exposure');
const elFxToggle = document.getElementById('toggle-fx');
const elFxSelect = document.getElementById('select-fx');
const elFxSlider = document.getElementById('slider-fx');
const elFxVal = document.getElementById('val-fx');
const elExplode = document.getElementById('slider-explode');
const elExplodeVal = document.getElementById('val-explode');
const elDragToggle = document.getElementById('toggle-drag');
const elDragTools = document.getElementById('drag-tools');
const elDragSelectedLabel = document.getElementById('drag-selected-label');
const elBtnResetParts = document.getElementById('btn-reset-parts');
const elAutoRotate = document.getElementById('toggle-rotate');
const elFloorToggle = document.getElementById('toggle-floor');

const elAnimToggle = document.getElementById('btn-anim-play');
const elAnimScrub = document.getElementById('slider-anim');
const elAnimStage = document.getElementById('anim-stage-label');
const elAnimReset = document.getElementById('btn-anim-reset');

// ---------------------------------------------------------------------------
// Three.js Renderer, Scene, Lighting & Post-Processing
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({
  canvas: elCanvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x11141a);

const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.002, 50);
const controls = new OrbitControls(camera, elCanvas);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.enableZoom = true;
controls.zoomSpeed = 1.25;
controls.zoomToCursor = true;
controls.autoRotate = false;
controls.autoRotateSpeed = 1.4;

// 1:1 WebGL port of Blender 5.2 shared/lookdev/hero_weapon_lookdev.py (setup_armory_strip_studio)
// Uses sigma=0 sharp PMREM + deep obsidian falloff bands alternating with razor-crisp HDR strip lights
// so high-metalness chrome/titanium/24K-gold gleams like liquid metal (never chalky matte grey)
// while Selective Bloom keeps reflections 100% glare-free.
function buildSoftStudioEnvironment(pmremGenerator) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x06080d);

  // 1. High-contrast 360° vertical-gradient Studio Reflection Dome (1:1 port of hero_weapon_lookdev.py)
  // Crisp alternating obsidian channels + razor-bright overhead & horizon bands make satin chrome & titanium gleam like liquid metal
  const domeCanvas = document.createElement('canvas');
  domeCanvas.width = 64;
  domeCanvas.height = 512;
  const ctx = domeCanvas.getContext('2d');
  // Canvas y=0 is zenith (Z=1.0), y=512 is nadir (Z=0.0)
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.00, '#2a3548'); // subtle cool ceiling
  g.addColorStop(0.11, '#121824');
  g.addColorStop(0.17, '#06080e'); // deep obsidian contrast border
  g.addColorStop(0.205, '#ffffff'); // razor-crisp 360° overhead liquid-silver strip (Z~0.79)
  g.addColorStop(0.245, '#e8f1ff');
  g.addColorStop(0.285, '#070a11'); // deep dark contrast channel (carves crisp chrome specular!)
  g.addColorStop(0.44, '#080c14');
  g.addColorStop(0.495, '#f6faff'); // sharp 360° horizon silver strip (Z~0.49)
  g.addColorStop(0.525, '#cfe0fa');
  g.addColorStop(0.57, '#070a10'); // deep lower contrast band
  g.addColorStop(0.78, '#101622'); // subtle lower bounce
  g.addColorStop(1.00, '#161d2a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 512);

  const domeTex = new THREE.CanvasTexture(domeCanvas);
  domeTex.colorSpace = THREE.SRGBColorSpace;
  domeTex.needsUpdate = true;

  const domeMat = new THREE.MeshBasicMaterial({
    map: domeTex,
    color: new THREE.Color(1.85, 1.90, 1.98),
    side: THREE.BackSide
  });
  const domeMesh = new THREE.Mesh(new THREE.SphereGeometry(24, 64, 32), domeMat);
  envScene.add(domeMesh);

  // 2. Narrow High-HDR Studio Strip Softboxes (faithful to hero_weapon_lookdev.py Area Lights)
  const addPanel = (w, h, pos, lookAt, colorHex, lum) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(lum),
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(mesh);
  };

  // Overhead narrow longitudinal key strip (paints liquid-silver streak along barrel, dragon crest & rails!)
  addPanel(18, 2.2, [0, 8.2, 1.4], [0, 0, 0], 0xf8fbff, 4.40);
  // Front-Left cool-silver fill strip (reveals sculpted titanium scales, linkages & receiver chamfers cleanly)
  addPanel(13.0, 2.6, [-2.2, 2.4, 8.8], [0, 0, 0], 0xedf5ff, 3.10);
  // Rear-Right cool-ice rim strip (carves bright silhouette highlights & lights right chamber/stock)
  addPanel(13.5, 2.2, [2.6, 3.0, -8.6], [0, 0, 0], 0xe0efff, 3.45);
  // Right-Front warm champagne accent strip (keeps Hurricane Dragon & Lucia 24K gold rich & gleaming)
  addPanel(8.0, 2.1, [8.8, 2.8, 4.4], [0, 0, 0], 0xfff0d2, 2.45);
  // Left-Front cool bevel accent strip (highlights barrel fluting, suppressor & optic chamfers)
  addPanel(7.5, 2.0, [-8.8, 2.2, 3.6], [0, 0, 0], 0xd8eaff, 2.25);
  // Subtle lower bounce strip (gives lower jaw blade, receiver undersides & magwell metallic definition)
  addPanel(15, 5.5, [0, -6.2, 2.2], [0, 0, 0], 0x4b5870, 1.25);

  // sigma = 0.0 preserves razor-sharp mirror/satin reflections at low roughness (zero artificial haze!)
  const rt = pmremGenerator.fromScene(envScene, 0.0);
  envScene.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      if (o.material.map) o.material.map.dispose();
      o.material.dispose();
    }
  });
  return rt.texture;
}

const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = buildSoftStudioEnvironment(pmrem);
scene.environment = envTex;
scene.environmentIntensity = 1.15;

// Sculptural 3-point accent lights balanced for AgX + high-contrast liquid metal (low ambient haze)
const hemiLight = new THREE.HemisphereLight(0xdce8fa, 0x12161f, 0.16);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfffbf4, 0.92);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.bias = -0.00015;
keyLight.shadow.normalBias = 0.006;
keyLight.shadow.radius = 3.5;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xcce0ff, 0.26);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xffebd0, 0.70);
scene.add(rimLight);

// Localized tight-radius physical sapphire core accent lights for M4A1-Thor
// (Bounces genuine electric sapphire blue onto neighboring chrome linkages & dragon scales just like Blender Cycles!)
const thorReactorLight = new THREE.PointLight(0x1688ff, 0.0, 0.24, 2.0);
const thorEyesLight = new THREE.PointLight(0x28a0ff, 0.0, 0.20, 2.0);
scene.add(thorReactorLight, thorEyesLight);

// Ground shadow + subtle scale grid
const floorGroup = new THREE.Group();
const shadowMat = new THREE.ShadowMaterial({ opacity: 0.34 });
const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), shadowMat);
shadowPlane.rotation.x = -Math.PI / 2;
shadowPlane.position.y = -0.0002;
shadowPlane.receiveShadow = true;
floorGroup.add(shadowPlane);

let gridHelper = new THREE.GridHelper(2, 20, 0x384152, 0x202631);
gridHelper.position.y = -0.0001;
floorGroup.add(gridHelper);
scene.add(floorGroup);

// True Dual-Pass Selective Bloom Pipeline
// Pass 1 (bloomComposer): renders ONLY pure emissive maps + 3D energy arcs (all metal surfaces masked to pure black occluders)
// Pass 2 (finalComposer): renders clean anti-glare PBR scene and additively composites Pass 1 glow + ACES tone mapping
const renderPass = new RenderPass(scene, camera);

// Half-resolution Selective Bloom composer cuts GPU fillrate by 4x with identical smooth halo!
const bloomW = Math.max(256, Math.floor(window.innerWidth * 0.5));
const bloomH = Math.max(256, Math.floor(window.innerHeight * 0.5));
const bloomComposer = new EffectComposer(renderer);
bloomComposer.setPixelRatio(1);
bloomComposer.setSize(bloomW, bloomH);
bloomComposer.renderToScreen = false;
bloomComposer.addPass(renderPass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(bloomW, bloomH),
  0.42,  // smooth emissive/arc glow strength
  0.42,  // tight refined halo
  0.18   // low threshold is completely safe because metallic specular is 100% masked out of this pass!
);
bloomComposer.addPass(bloomPass);

const mixPass = new ShaderPass(
  new THREE.ShaderMaterial({
    uniforms: {
      baseTexture: { value: null },
      bloomTexture: { value: bloomComposer.renderTarget2.texture }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D baseTexture;
      uniform sampler2D bloomTexture;
      varying vec2 vUv;
      void main() {
        gl_FragColor = texture2D(baseTexture, vUv) + vec4(1.0) * texture2D(bloomTexture, vUv);
      }
    `,
    defines: {}
  }),
  'baseTexture'
);
mixPass.needsSwap = true;

const finalComposer = new EffectComposer(renderer);
finalComposer.addPass(renderPass);
finalComposer.addPass(mixPass);
finalComposer.addPass(new OutputPass());

// Pure black depth-occluder for non-emissive surfaces during Selective Bloom Pass
const darkOccluderMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
// Transparent non-emissive decal cards (e.g. laser-etched markings) must NOT cast opaque black blocks in Pass 1
const invisibleBloomMat = new THREE.MeshBasicMaterial({ visible: false });
const pureBlackBg = new THREE.Color(0x000000);

const energyFx = new WeaponEnergyFX(scene);
const livingEnergy = new LivingWeaponEnergy(scene);
const modaoShatter = new ModaoShatterEngine();

// Interactive per-part TransformControls using a world-centroid proxy object
// (so gizmo always snaps cleanly to the part's real geometric center even when mesh origin is at (0,0,0))
const dragProxy = new THREE.Object3D();
dragProxy.name = '__armory_drag_proxy__';
scene.add(dragProxy);

const transformControls = new TransformControls(camera, elCanvas);
transformControls.setSpace('world');
transformControls.setSize(0.85);
const gizmoHelper = transformControls.getHelper();
gizmoHelper.visible = false;
scene.add(gizmoHelper);

const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();

// ---------------------------------------------------------------------------
// Application State
// ---------------------------------------------------------------------------
const state = {
  publicStatic: false,
  assets: [],
  formatFilter: 'all',  // all | glb | fbx
  searchQuery: '',
  activeAsset: null,
  f3dAvailable: false,
  mode: 'pbr',          // pbr | wire | clay
  env: 'armory',        // armory | light | steel | black
  bloomEnabled: true,
  bloomStrength: 0.42,
  exposure: 1.08,
  fxEnabled: true,
  fxStyle: 'auto',      // auto | thor | modao | dragon | lucia | optic
  fxIntensity: 1.00,
  explode: 0.0,
  dragEnabled: false,
  gizmoMode: 'translate', // translate | rotate
  showFloor: true,
  rootGroup: null,
  modelRadius: 0.5,
  modelCenter: new THREE.Vector3(0, 0.2, 0),
  baseCameraDist: 1.0,
  parts: [],
  selectedPartId: null,
  mixer: null,
  animAction: null,
  animDuration: 0,
  animPlaying: false,
  animProgress: 0.0,      // 0..1 scrubbable progress
  animCycleSec: 6.5,      // duration of procedural inspect showcase loop
  animStageText: '待机展示',
  weaponAnimQuat: new THREE.Quaternion(),
  weaponAnimOffset: new THREE.Vector3(),
  thorArcSurge: 0.0,
  hasEmissiveMaterials: false,
  activePreset: 'optic',
  loadSeq: 0
};

const clayMaterial = new THREE.MeshStandardMaterial({
  color: 0xd9dde3,
  metalness: 0.12,
  roughness: 0.48
});

const clayWireBase = new THREE.MeshStandardMaterial({
  color: 0xcfd5de,
  metalness: 0.1,
  roughness: 0.55,
  polygonOffset: true,
  polygonOffsetFactor: 1,
  polygonOffsetUnits: 1
});

// Wire local Draco WASM decoder directly into GLTFLoader (zero external CDN latency!)
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('./three/examples/jsm/libs/draco/gltf/');
dracoLoader.setDecoderConfig({ type: 'wasm' });
dracoLoader.preload();

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);
const fbxLoader = new FBXLoader();
const texLoader = new THREE.TextureLoader();

// In-memory LRU binary cache (makes switching back to visited or prefetched models instantaneous!)
const MAX_BUFFER_CACHE_BYTES = 80 * 1024 * 1024;
const modelBufferCache = new Map(); // url -> ArrayBuffer
let modelBufferCacheBytes = 0;

function putCachedBuffer(url, buf) {
  if (!buf || buf.byteLength > MAX_BUFFER_CACHE_BYTES * 0.6) return;
  if (modelBufferCache.has(url)) {
    modelBufferCacheBytes -= modelBufferCache.get(url).byteLength;
    modelBufferCache.delete(url);
  }
  while (modelBufferCacheBytes + buf.byteLength > MAX_BUFFER_CACHE_BYTES && modelBufferCache.size > 0) {
    const oldestKey = modelBufferCache.keys().next().value;
    modelBufferCacheBytes -= modelBufferCache.get(oldestKey).byteLength;
    modelBufferCache.delete(oldestKey);
  }
  modelBufferCache.set(url, buf);
  modelBufferCacheBytes += buf.byteLength;
}

function getAssetFetchUrl(asset, cacheBustUrl = null) {
  if (cacheBustUrl) return cacheBustUrl;
  const raw = asset.model_url || asset.glb_url;
  if (state.publicStatic || !asset.mtime) return raw;
  const sep = raw.includes('?') ? '&' : '?';
  return `${raw}${sep}v=${Math.round(asset.mtime)}`;
}

async function fetchArrayBufferWithProgress(url, onProgress, signal) {
  if (modelBufferCache.has(url)) {
    const cached = modelBufferCache.get(url);
    // Refresh LRU order
    modelBufferCache.delete(url);
    modelBufferCache.set(url, cached);
    return cached;
  }
  const resp = await fetch(url, { signal, cache: 'force-cache' });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const total = parseInt(resp.headers.get('content-length') || '0', 10) || 0;
  if (!resp.body || !resp.body.getReader) {
    const buf = await resp.arrayBuffer();
    putCachedBuffer(url, buf);
    return buf;
  }
  const reader = resp.body.getReader();
  const chunks = [];
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    if (onProgress) onProgress(loaded, total);
  }
  const out = new Uint8Array(loaded);
  let offset = 0;
  for (const ch of chunks) {
    out.set(ch, offset);
    offset += ch.byteLength;
  }
  const buf = out.buffer;
  putCachedBuffer(url, buf);
  return buf;
}

function prefetchNextAsset(currentAsset) {
  if (!state.assets.length || !currentAsset) return;
  const glbs = state.assets.filter((a) => a.format === 'glb' && a.id !== currentAsset.id);
  const next = glbs[0];
  if (!next) return;
  const url = getAssetFetchUrl(next);
  if (modelBufferCache.has(url)) return;
  const runPrefetch = () => {
    fetchArrayBufferWithProgress(url, null, undefined).catch(() => {});
  };
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(runPrefetch, { timeout: 2500 });
  } else {
    setTimeout(runPrefetch, 1200);
  }
}
const clock = new THREE.Clock();
let toastTimer = null;

function showToast(msg) {
  elToast.textContent = msg;
  elToast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elToast.classList.remove('visible'), 2600);
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

// ---------------------------------------------------------------------------
// Environment & Shading Controls
// ---------------------------------------------------------------------------
const ENV_PRESETS = {
  armory: { bg: 0x0d1016, envInt: 1.15, hemi: 0.16, key: 0.92, fill: 0.26, rim: 0.70, shadowOp: 0.42, gridA: 0x3b4456, gridB: 0x1c212c, bloomThresh: 0.20 },
  light:  { bg: 0xdce0e6, envInt: 1.20, hemi: 0.42, key: 0.96, fill: 0.34, rim: 0.46, shadowOp: 0.22, gridA: 0x9aa3b2, gridB: 0xc2c8d2, bloomThresh: 0.26 },
  steel:  { bg: 0x0b121c, envInt: 1.15, hemi: 0.15, key: 0.84, fill: 0.30, rim: 0.78, shadowOp: 0.44, gridA: 0x2c425e, gridB: 0x152233, bloomThresh: 0.20 },
  black:  { bg: 0x040507, envInt: 0.90, hemi: 0.08, key: 0.68, fill: 0.16, rim: 0.72, shadowOp: 0.0,  gridA: 0x232934, gridB: 0x11151b, bloomThresh: 0.16 }
};

function applyEnv(envKey) {
  state.env = envKey;
  const p = ENV_PRESETS[envKey] || ENV_PRESETS.armory;
  elStageWrap.dataset.env = envKey;
  scene.background = new THREE.Color(p.bg);
  scene.environmentIntensity = p.envInt;
  hemiLight.intensity = p.hemi;
  keyLight.intensity = p.key;
  fillLight.intensity = p.fill;
  rimLight.intensity = p.rim;
  shadowMat.opacity = p.shadowOp;
  bloomPass.threshold = p.bloomThresh;
  rebuildGrid(state.modelRadius, p.gridA, p.gridB);

  document.querySelectorAll('#seg-env button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.env === envKey);
  });
}

function applyEnergyFx() {
  const autoPreset = detectWeaponPreset(state.activeAsset);
  const chosenPreset = state.fxStyle === 'auto' ? autoPreset : state.fxStyle;
  energyFx.applyPreset(chosenPreset);
  energyFx.setIntensity(state.fxIntensity);
  elFxVal.textContent = state.fxIntensity.toFixed(2);
  if (elFxSelect && elFxSelect.options[0]) {
    const label = FX_PRESETS[autoPreset]?.label || '默认';
    elFxSelect.options[0].textContent = `自动 (${label})`;
  }
  const show = state.fxEnabled && state.mode === 'pbr';
  energyFx.setEnabled(show);
  livingEnergy.setPreset(chosenPreset);
  livingEnergy.setIntensity(state.fxIntensity);
  livingEnergy.setEnabled(state.mode === 'pbr');
  modaoShatter.setIntensity(state.fxIntensity);
}

function applyBloom() {
  const active = state.bloomEnabled && state.mode === 'pbr';
  bloomPass.strength = state.bloomStrength;
  mixPass.enabled = active;
  elBloomVal.textContent = state.bloomStrength.toFixed(2);
}

function ensurePartWireframe(part) {
  if (part.wireObj || !part.obj || !part.obj.geometry) return part.wireObj;
  const wfGeo = new THREE.WireframeGeometry(part.obj.geometry);
  const wfMat = new THREE.LineBasicMaterial({ color: 0x1b2432, transparent: true, opacity: 0.72 });
  const wf = new THREE.LineSegments(wfGeo, wfMat);
  wf.visible = false;
  part.obj.add(wf);
  part.wireObj = wf;
  return wf;
}

function applyMode(modeKey) {
  state.mode = modeKey;
  document.querySelectorAll('#seg-mode button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === modeKey);
  });

  for (const part of state.parts) {
    const isTransparentDecal = Boolean(
      part.origMat && !Array.isArray(part.origMat) && part.origMat.transparent && part.origMat.name !== 'coated_optic_glass'
    );
    const hideDecalExploded = isTransparentDecal && state.explode > 0.02;
    const isShatteredModao = Boolean(
      part.isModaoShards && modaoShatter.active &&
      (modaoShatter.lastState.shatter > 0.005 || modaoShatter.lastState.hoverTremble > 0.005)
    );
    if (modeKey === 'wire' && !isTransparentDecal) {
      ensurePartWireframe(part);
    }
    if (part.wireObj) part.wireObj.visible = (modeKey === 'wire') && part.visible && !isTransparentDecal && !isShatteredModao;
    if (modeKey === 'pbr') {
      part.obj.visible = part.visible && !hideDecalExploded;
      part.obj.material = part.origMat;
    } else if (modeKey === 'wire') {
      part.obj.visible = part.visible && !isTransparentDecal;
      part.obj.material = part.wireBaseMat || clayWireBase;
    } else {
      part.obj.visible = part.visible && !isTransparentDecal;
      part.obj.material = part.clayMat || clayMaterial;
    }
  }
  applyBloom();
  applyEnergyFx();
}

// ---------------------------------------------------------------------------
// Unified Per-Part Composite Transform Pipeline
// Cleanly composes: base rest pose + inspect timeline + explode slider + user free drag
// ---------------------------------------------------------------------------
function getPartTargetWorldCenter(part) {
  const spread = state.modelRadius * 0.72 * state.explode;
  // Compose rigid whole-weapon animation gesture (e.g. M4A1-Thor FPS reload tilt & slam kick) around modelCenter
  const rel = part.restCenterWorld
    .clone()
    .addScaledVector(part.explodeDir, spread)
    .add(part.animOffset)
    .sub(state.modelCenter);
  rel.applyQuaternion(state.weaponAnimQuat);
  return rel
    .add(state.modelCenter)
    .add(state.weaponAnimOffset)
    .add(part.manualOffset);
}

function applyCompositePartTransforms() {
  if (!state.parts.length) return;
  const totalWorldRot = new THREE.Quaternion();
  const parentWorldQuat = new THREE.Quaternion();
  const parentWorldScale = new THREE.Vector3();
  const rotatedPivotWorld = new THREE.Vector3();
  const deltaWorld = new THREE.Vector3();

  for (const part of state.parts) {
    const obj = part.obj;
    const targetCenterWorld = getPartTargetWorldCenter(part);

    // Total world-space rotation: manual drag -> whole-weapon reload gesture -> local part anim
    totalWorldRot.copy(part.manualQuat).multiply(state.weaponAnimQuat).multiply(part.animQuat);

    if (obj.parent) {
      obj.parent.getWorldQuaternion(parentWorldQuat);
      obj.parent.getWorldScale(parentWorldScale);
      const invParentQ = parentWorldQuat.clone().invert();
      // obj.quaternion = invParentQ * totalWorldRot * origWorldQuat
      obj.quaternion.copy(invParentQ).multiply(totalWorldRot).multiply(part.origWorldQuat);
    } else {
      obj.quaternion.copy(totalWorldRot).multiply(part.origWorldQuat);
    }

    obj.position.copy(part.origPos);
    obj.updateMatrixWorld(true);

    // Measure where the local centroid landed after rotation, then translate cleanly to targetCenterWorld
    rotatedPivotWorld.copy(part.pivotInLocal).applyMatrix4(obj.matrixWorld);
    deltaWorld.subVectors(targetCenterWorld, rotatedPivotWorld);

    if (obj.parent) {
      const invParentQ = parentWorldQuat.clone().invert();
      deltaWorld.applyQuaternion(invParentQ);
      deltaWorld.set(
        parentWorldScale.x ? deltaWorld.x / parentWorldScale.x : deltaWorld.x,
        parentWorldScale.y ? deltaWorld.y / parentWorldScale.y : deltaWorld.y,
        parentWorldScale.z ? deltaWorld.z / parentWorldScale.z : deltaWorld.z
      );
    }
    obj.position.add(deltaWorld);
    obj.updateMatrixWorld(true);
  }

  // Keep SOCKET_* empties welded 1:1 with the animated weapon rigid-body transform!
  if (state.vfxSockets) {
    for (const sock of Object.values(state.vfxSockets)) {
      if (!sock || !sock.userData) continue;
      if (!sock.userData._restWorldPos) {
        sock.updateMatrixWorld(true);
        sock.userData._restWorldPos = new THREE.Vector3().setFromMatrixPosition(sock.matrixWorld);
      }
      const pRel = sock.userData._restWorldPos.clone().sub(state.modelCenter);
      pRel.applyQuaternion(state.weaponAnimQuat);
      pRel.add(state.modelCenter).add(state.weaponAnimOffset);
      if (sock.parent) {
        sock.parent.updateMatrixWorld(true);
        sock.position.copy(sock.parent.worldToLocal(pRel));
      } else {
        sock.position.copy(pRel);
      }
      sock.updateMatrixWorld(true);
    }
  }
}

function syncDragProxyToSelectedPart() {
  if (!state.dragEnabled || !state.selectedPartId) {
    transformControls.detach();
    gizmoHelper.visible = false;
    return;
  }
  const part = state.parts.find((p) => p.id === state.selectedPartId);
  if (!part || !part.visible) {
    transformControls.detach();
    gizmoHelper.visible = false;
    return;
  }
  const center = getPartTargetWorldCenter(part);
  dragProxy.position.copy(center);
  dragProxy.quaternion.identity();
  dragProxy.updateMatrixWorld(true);
  transformControls.setMode(state.gizmoMode);
  transformControls.attach(dragProxy);
  gizmoHelper.visible = true;
}

function syncSliderProgress(sliderEl) {
  if (!sliderEl) return;
  const min = parseFloat(sliderEl.min || '0');
  const max = parseFloat(sliderEl.max || '100');
  const val = parseFloat(sliderEl.value || '0');
  const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
  sliderEl.style.setProperty('--slider-progress', `${pct.toFixed(2)}%`);
}

function syncAllSliders() {
  document.querySelectorAll('input[type="range"]').forEach(syncSliderProgress);
}

function applyExplode(amount) {
  state.explode = amount;
  elExplodeVal.textContent = Math.round(amount * 100) + '%';
  syncSliderProgress(elExplode);
  // Hide thin transparent decal overlay cards while exploded so disembodied stickers don't float in midair
  if (state.mode === 'pbr') {
    for (const part of state.parts) {
      const isDecal = Boolean(
        part.origMat && !Array.isArray(part.origMat) && part.origMat.transparent && part.origMat.name !== 'coated_optic_glass'
      );
      if (isDecal) part.obj.visible = part.visible && state.explode <= 0.02;
    }
  }
  applyCompositePartTransforms();
  if (!_isDraggingPart) syncDragProxyToSelectedPart();
}

function setAnimProgress(t) {
  state.animProgress = THREE.MathUtils.clamp(t, 0, 1);
  if (elAnimScrub) {
    elAnimScrub.value = String(state.animProgress);
    syncSliderProgress(elAnimScrub);
  }

  if (state.mixer && state.animAction && state.animDuration > 0) {
    state.animAction.time = state.animProgress * state.animDuration;
    state.mixer.update(0);
    state.animStageText = '内置骨骼动画';
    const b = Math.sin(state.animProgress * Math.PI) * 0.5;
    energyFx.setAnimBoost(b);
    livingEnergy.setAnimBoost(b);
  } else {
    const presetKey = detectWeaponPreset(state.activeAsset);
    const info = evaluateInspectTimeline(presetKey, state.parts, state.animProgress);
    state.animStageText = (presetKey !== 'modao' && state.animProgress <= 0.001) ? '待机展示' : info.stageLabel;
    if (info.weaponQuat) state.weaponAnimQuat.copy(info.weaponQuat);
    else state.weaponAnimQuat.identity();
    if (info.weaponOffset) state.weaponAnimOffset.copy(info.weaponOffset);
    else state.weaponAnimOffset.set(0, 0, 0);
    state.thorArcSurge = info.thorState ? (info.thorState.arcSurge || 0) : 0;
    energyFx.setAnimBoost(info.fxBoost);
    energyFx.setModaoState(info.modaoState || null);
    energyFx.setThorState(info.thorState || null);
    energyFx.setStormState(info.stormState || null);
    energyFx.setLuciaState(info.luciaState || null);
    livingEnergy.setAnimBoost(info.fxBoost);
    if (info.modaoState) {
      modaoShatter.applyState(info.modaoState);
      if (state.mode === 'wire') {
        const hideWf = info.modaoState.shatter > 0.005 || info.modaoState.hoverTremble > 0.005;
        for (const p of state.parts) {
          if (p.isModaoShards && p.wireObj) p.wireObj.visible = p.visible && !hideWf;
        }
      }
    }
    applyCompositePartTransforms();
    if (!_isDraggingPart) syncDragProxyToSelectedPart();
  }

  const pct = Math.round(state.animProgress * 100);
  if (elAnimStage) {
    elAnimStage.textContent = `${pct}% · ${state.animStageText}`;
  }
  wakeRender();
}

function setAnimPlaying(flag) {
  state.animPlaying = Boolean(flag);
  if (state.animAction) {
    state.animAction.paused = !state.animPlaying;
  }
  if (elAnimToggle) {
    elAnimToggle.textContent = state.animPlaying ? '暂停' : '播放';
    elAnimToggle.classList.toggle('playing', state.animPlaying);
  }
  wakeRender();
}

function rebuildGrid(radius, colA, colB) {
  floorGroup.remove(gridHelper);
  gridHelper.geometry.dispose();
  const span = Math.max(0.2, Math.ceil(radius * 4.5 * 10) / 10);
  gridHelper = new THREE.GridHelper(span, 20, colA, colB);
  gridHelper.position.y = -0.0001;
  gridHelper.visible = state.showFloor;
  floorGroup.add(gridHelper);
  shadowPlane.scale.setScalar(span * 1.5);
  shadowPlane.visible = state.showFloor;
}

// ---------------------------------------------------------------------------
// Camera Presets
// ---------------------------------------------------------------------------
function positionLightsForRadius(r) {
  const d = Math.max(0.15, r * 2.4);
  keyLight.position.set(d * 1.1, d * 1.7, d * 1.2);
  keyLight.shadow.camera.near = d * 0.2;
  keyLight.shadow.camera.far = d * 6.0;
  const s = r * 1.6;
  keyLight.shadow.camera.left = -s;
  keyLight.shadow.camera.right = s;
  keyLight.shadow.camera.top = s;
  keyLight.shadow.camera.bottom = -s;
  keyLight.shadow.normalBias = Math.max(0.0025, r * 0.010);
  keyLight.shadow.camera.updateProjectionMatrix();

  fillLight.position.set(-d * 1.1, d * 0.75, d * 1.35);
  rimLight.position.set(-d * 0.85, d * 1.35, -d * 1.55);
}

function setCameraView(view) {
  const r = Math.max(0.03, state.modelRadius);
  const c = state.modelCenter.clone();
  const vFovRad = THREE.MathUtils.degToRad(camera.fov);
  // Account for visible left/right desktop sidebars so wide weapons & hypercars NEVER clip behind sidebars!
  const desktopSidebars = window.innerWidth > 900 ? 500 : 0;
  const usableW = Math.max(360, window.innerWidth - desktopSidebars);
  const usableH = Math.max(320, window.innerHeight - 110);
  const effAspect = Math.min(camera.aspect, usableW / usableH);
  const hFovRad = 2 * Math.atan(Math.tan(vFovRad * 0.5) * effAspect);
  const limitingFov = Math.min(vFovRad, hFovRad);
  const dist = r / Math.sin(limitingFov * 0.5) * 1.24;
  state.baseCameraDist = dist;

  camera.near = Math.max(0.0005, dist * 0.002);
  camera.far = Math.max(20, dist * 60);
  camera.updateProjectionMatrix();

  controls.minDistance = Math.max(0.005, r * 0.14);
  controls.maxDistance = Math.max(2.0, r * 16.0);

  // Flush any residual damping momentum before snapping to preset view
  const prevDamp = controls.enableDamping;
  controls.enableDamping = false;
  controls.target.copy(c);

  if (view === 'hero') {
    camera.position.set(c.x + dist * 0.72, c.y + dist * 0.26, c.z + dist * 0.64);
  } else if (view === 'side') {
    camera.position.set(c.x, c.y + dist * 0.09, c.z + dist * 1.18);
  } else if (view === 'top') {
    camera.position.set(c.x + 0.001, c.y + dist * 1.20, c.z + dist * 0.08);
  } else if (view === 'rear') {
    camera.position.set(c.x - dist * 0.72, c.y + dist * 0.26, c.z - dist * 0.64);
  }
  camera.lookAt(c);
  controls.update();
  controls.enableDamping = prevDamp;
  updateZoomBadge();

  document.querySelectorAll('#seg-view button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
}

window.__armoryDebug = () => ({
  cam: camera.position.toArray().map((v) => +v.toFixed(4)),
  target: controls.target.toArray().map((v) => +v.toFixed(4)),
  center: state.modelCenter.toArray().map((v) => +v.toFixed(4)),
  radius: +state.modelRadius.toFixed(4),
  modelPos: state.rootGroup?.children[0]?.position.toArray().map((v) => +v.toFixed(4)),
  animProgress: +state.animProgress.toFixed(4),
  animStage: state.animStageText,
  modaoShards: modaoShatter.shardCount,
  modaoState: modaoShatter.active ? modaoShatter.lastState : null
});

function zoomByFactor(factor) {
  const offset = camera.position.clone().sub(controls.target);
  const curDist = offset.length();
  const nextDist = THREE.MathUtils.clamp(curDist * factor, controls.minDistance, controls.maxDistance);
  offset.setLength(nextDist);
  camera.position.copy(controls.target).add(offset);
  controls.update();
  updateZoomBadge();
}

function updateZoomBadge() {
  if (!elBtnZoomReset || !state.baseCameraDist) return;
  const curDist = camera.position.distanceTo(controls.target);
  if (curDist <= 1e-6) return;
  const pct = Math.round((state.baseCameraDist / curDist) * 100);
  elBtnZoomReset.textContent = `${pct}%`;
}

// ---------------------------------------------------------------------------
// Load & Inspect GLB Model
// ---------------------------------------------------------------------------
function makeBloomOnlyMaterial(origMat) {
  const convertOne = (m) => {
    if (!m) return darkOccluderMat;
    if (m.name === 'coated_optic_glass') return darkOccluderMat;
    const hasEmissiveMap = Boolean(m.emissiveMap);
    const hasEmissiveColor = Boolean(m.emissive && m.emissive.getHex() > 0);
    if (!hasEmissiveMap && !hasEmissiveColor) {
      return m.transparent ? invisibleBloomMat : darkOccluderMat;
    }
    const baseCol = hasEmissiveColor ? m.emissive.clone() : new THREE.Color(0xffffff);
    const mul = hasEmissiveMap ? 1.15 : 1.35;
    baseCol.multiplyScalar(mul);
    return new THREE.MeshBasicMaterial({
      color: baseCol,
      map: m.emissiveMap || null,
      side: m.side ?? THREE.FrontSide
    });
  };
  return Array.isArray(origMat) ? origMat.map(convertOne) : convertOne(origMat);
}

function disposeCurrentModel() {
  transformControls.detach();
  gizmoHelper.visible = false;
  modaoShatter.dispose();
  if (state.mixer) {
    state.mixer.stopAllAction();
    state.mixer = null;
    state.animAction = null;
  }
  for (const part of state.parts) {
    if (part.isModaoShards) continue; // Disposed cleanly by modaoShatter.dispose()
    if (part.bloomMat && part.bloomMat !== darkOccluderMat && part.bloomMat !== invisibleBloomMat) {
      const bm = Array.isArray(part.bloomMat) ? part.bloomMat : [part.bloomMat];
      bm.forEach((m) => { if (m && m !== darkOccluderMat && m !== invisibleBloomMat) m.dispose(); });
    }
  }
  if (state.rootGroup) {
    state.rootGroup.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    scene.remove(state.rootGroup);
    state.rootGroup = null;
  }
  state.parts = [];
  state.selectedPartId = null;
  if (elDragSelectedLabel) elDragSelectedLabel.textContent = '点击模型任意模块即可拖动';
}

function selectPart(part) {
  if (!part) {
    state.selectedPartId = null;
    highlightPart(null);
    if (elDragSelectedLabel) elDragSelectedLabel.textContent = '点击模型任意模块即可拖动';
  } else {
    state.selectedPartId = part.id;
    highlightPart(part);
    if (elDragSelectedLabel) elDragSelectedLabel.textContent = `已选：${part.name}`;
  }
  syncDragProxyToSelectedPart();
  renderPartsList();
}

function renderPartsList() {
  elPartsTitle.textContent = `独立分件 (${state.parts.length})`;
  if (elPartsBadge) elPartsBadge.textContent = String(state.parts.length);
  elPartsList.innerHTML = '';
  for (const part of state.parts) {
    const li = document.createElement('li');
    li.className = 'part-row' + (part.id === state.selectedPartId ? ' selected' : '') + (!part.visible ? ' dimmed' : '');

    const nameSpan = document.createElement('span');
    nameSpan.className = 'part-name';
    nameSpan.textContent = part.name;
    nameSpan.title = part.name;

    const visBtn = document.createElement('button');
    visBtn.className = 'part-vis-btn';
    visBtn.textContent = part.visible ? '隐' : '显';
    visBtn.title = part.visible ? '隐藏该分件' : '显示该分件';
    visBtn.onclick = (e) => {
      e.stopPropagation();
      part.visible = !part.visible;
      part.obj.visible = part.visible;
      if (part.wireObj) part.wireObj.visible = (state.mode === 'wire') && part.visible;
      if (state.selectedPartId === part.id && !part.visible) syncDragProxyToSelectedPart();
      renderPartsList();
    };

    li.onclick = () => {
      if (state.selectedPartId === part.id) {
        selectPart(null);
      } else {
        selectPart(part);
      }
    };

    li.appendChild(nameSpan);
    li.appendChild(visBtn);
    elPartsList.appendChild(li);
  }
}

function highlightPart(targetPart) {
  for (const part of state.parts) {
    const mats = Array.isArray(part.origMat) ? part.origMat : [part.origMat];
    for (const m of mats) {
      if (!m || !('emissive' in m)) continue;
      if (!m.userData._baseEmissive) {
        m.userData._baseEmissive = m.emissive.clone();
        m.userData._baseEmissiveInt = m.emissiveIntensity ?? 1.0;
      }
      if (targetPart && part.id === targetPart.id) {
        m.emissive.setHex(0xe58f3c);
        m.emissiveIntensity = Math.max(0.55, m.userData._baseEmissiveInt);
      } else {
        m.emissive.copy(m.userData._baseEmissive);
        m.emissiveIntensity = m.userData._baseEmissiveInt;
      }
    }
  }
}

function updateActionButtons(asset, preserveStatus = false) {
  elBtnF3d.disabled = !state.f3dAvailable || !asset;
  elBtnFinder.disabled = !asset;
  elBtnBlender.disabled = !asset || !asset.blend_path;

  if (asset && asset.sculta_path) {
    elScultaFooter.classList.remove('hidden');
    if (!preserveStatus) {
      elScultaStatus.className = 'sculta-status-line';
      elScultaStatus.textContent = `已监听 ${asset.sculta_path.split('/').pop()}，保存即自动编译刷新`;
    }
  } else {
    elScultaFooter.classList.add('hidden');
  }
}

function buildFbxPbrMaterial(pbrTextures) {
  const opts = {
    color: 0xffffff,
    metalness: pbrTextures.metalnessMap ? 1.0 : 0.35,
    roughness: pbrTextures.roughnessMap ? 1.0 : 0.45
  };
  const loadTex = (url, isSrgb) => {
    const t = texLoader.load(url);
    t.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  };
  if (pbrTextures.map) opts.map = loadTex(pbrTextures.map, true);
  if (pbrTextures.metalnessMap) opts.metalnessMap = loadTex(pbrTextures.metalnessMap, false);
  if (pbrTextures.roughnessMap) opts.roughnessMap = loadTex(pbrTextures.roughnessMap, false);
  if (pbrTextures.normalMap) opts.normalMap = loadTex(pbrTextures.normalMap, false);
  if (pbrTextures.aoMap) {
    opts.aoMap = loadTex(pbrTextures.aoMap, false);
    // Crevice shading is already baked cleanly into BaseColor; suppress raw Cycles AO soot
    opts.aoMapIntensity = 0.0;
  }
  if (pbrTextures.emissiveMap) {
    opts.emissive = new THREE.Color(0xffffff);
    opts.emissiveMap = loadTex(pbrTextures.emissiveMap, true);
    opts.emissiveIntensity = 2.6;
  }
  return new THREE.MeshStandardMaterial(opts);
}

function upgradeFbxMaterials(model, asset) {
  const pbr = asset.pbr_textures || {};
  const hasExternalPbr = Object.keys(pbr).length > 0;
  const sharedPbrMat = hasExternalPbr ? buildFbxPbrMaterial(pbr) : null;

  // Count distinct original material names so multi-material FBX models without matching single-atlas maps stay safe
  const origNames = new Set();
  model.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const arr = Array.isArray(obj.material) ? obj.material : [obj.material];
    arr.forEach((m) => origNames.add(m.name || 'default'));
  });

  model.traverse((obj) => {
    if (!obj.isMesh) return;
    // Ensure uv2 exists for aoMap if needed
    if (obj.geometry && obj.geometry.attributes.uv && !obj.geometry.attributes.uv1) {
      obj.geometry.setAttribute('uv1', obj.geometry.attributes.uv);
    }

    if (sharedPbrMat && origNames.size <= 2) {
      obj.material = sharedPbrMat;
      return;
    }

    const upgradeOne = (m) => {
      if (!m) return m;
      if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) return m;
      const std = new THREE.MeshStandardMaterial({
        name: m.name,
        color: m.color ? m.color.clone() : new THREE.Color(0xcccccc),
        map: m.map || null,
        normalMap: m.normalMap || null,
        emissive: m.emissive ? m.emissive.clone() : new THREE.Color(0x000000),
        emissiveMap: m.emissiveMap || null,
        emissiveIntensity: m.emissiveMap ? 2.4 : 1.0,
        metalness: 0.45,
        roughness: 0.42,
        transparent: Boolean(m.transparent),
        opacity: m.opacity ?? 1.0
      });
      if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
      if (std.emissiveMap) std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      return std;
    };

    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(upgradeOne);
    } else if (obj.material) {
      obj.material = upgradeOne(obj.material);
    }
  });
}

function finalizeLoadedModel(model, animations, asset, preserveCamera) {
  disposeCurrentModel();

  const wrapper = new THREE.Group();
  wrapper.add(model);
  wrapper.updateMatrixWorld(true);

  // Normalize Blender/Autodesk FBX centimeter units (>4.0m bounding span -> scale x0.01 to meters)
  const preBox = new THREE.Box3().setFromObject(model);
  const preSize = new THREE.Vector3();
  preBox.getSize(preSize);
  const maxDim = Math.max(preSize.x, preSize.y, preSize.z);
  if (asset.format === 'fbx' && maxDim > 4.0) {
    model.scale.multiplyScalar(0.01);
    wrapper.updateMatrixWorld(true);
  }

  if (asset.format === 'fbx') {
    upgradeFbxMaterials(model, asset);
  }

  const rawBox = new THREE.Box3().setFromObject(model);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  // Center horizontally on X/Z, sit cleanly on Y=0
  model.position.x -= rawCenter.x;
  model.position.z -= rawCenter.z;
  model.position.y -= rawBox.min.y;
  wrapper.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(wrapper);
  const sphere = new THREE.Sphere();
  finalBox.getBoundingSphere(sphere);
  state.modelRadius = Math.max(0.02, sphere.radius);
  state.modelCenter.copy(sphere.center);

  // Reset emissive flag & VFX socket cache before traversing new model
  state.hasEmissiveMaterials = false;
  state.vfxSockets = {};
  // Inspect meshes, tune glass/emissives, build explosion vectors (lazy wireframes)
  let totalTris = 0;
  let idx = 0;
  const modelCenterWorld = sphere.center.clone();

  model.traverse((obj) => {
    if (!obj.isMesh) {
      if (obj.name && obj.name.startsWith('SOCKET_')) {
        state.vfxSockets[obj.name] = obj;
      }
      return;
    }
    idx++;
    if (obj.geometry.index) {
      totalTris += obj.geometry.index.count / 3;
    } else if (obj.geometry.attributes.position) {
      totalTris += obj.geometry.attributes.position.count / 3;
    }
    obj.castShadow = true;
    obj.receiveShadow = true;

    if (obj.material && obj.material.name === 'coated_optic_glass') {
      obj.material = new THREE.MeshPhysicalMaterial({
        color: 0x6ba8d6,
        metalness: 0.05,
        roughness: 0.06,
        transmission: 0.80,
        ior: 1.5,
        thickness: 0.003,
        transparent: true,
        opacity: 0.42
      });
      obj.castShadow = false;
    } else if (obj.material && (obj.material.name === 'reticle_cyan' || obj.material.name === 'reticle_red')) {
      obj.material.emissiveIntensity = 3.2;
      obj.castShadow = false;
    } else if (obj.material) {
      // Preserve full original 4K PBR fidelity, clearcoat & anisotropic texture sharpness
      // (Selective Bloom isolates metal reflections, so full crisp specular never blows out!)
      const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        const isThorPbr = (m.name || '').includes('M4A1_Thor');
        if ('envMapIntensity' in m) {
          // Boost liquid-chrome IBL reflection contrast on M4A1-Thor metallic chrome armor (matches v5_baked4k!)
          m.envMapIntensity = isThorPbr ? 1.65 : 1.08;
        }
        if (isThorPbr) {
          // Tighten metallic satin roughness while keeping clearcoat off so matte black grip/mag/suppressor stay deep obsidian!
          if (typeof m.roughness === 'number') m.roughness = 0.86;
          if ('clearcoat' in m) {
            m.clearcoat = 0.0;
          }
        }
        // Blender Cycles renders NEVER apply glTF-only ORM.R occlusionTexture on Principled BSDF
        // (clean artistic crevice shading is already baked inside BaseColor). Keeping aoMapIntensity=1.0
        // causes broken 0-value Cycles AO bake patches on overlapping/sculpted parts (e.g. Thor dragon head,
        // Lucia pearl ceramic & gold wings, Hurricane Dragon drum) to turn into dirty black soot in WebGL.
        if (m.aoMap && m.roughnessMap && m.aoMap === m.roughnessMap) {
          m.aoMapIntensity = 0.0;
        }
        for (const texKey of ['map', 'normalMap', 'metalnessMap', 'roughnessMap', 'aoMap', 'emissiveMap']) {
          if (m[texKey]) {
            m[texKey].anisotropy = maxAniso;
          }
        }
        if (m.emissiveMap || (m.emissive && m.emissive.getHex() > 0)) {
          if ((m.emissiveIntensity ?? 1.0) > 1.8) {
            m.emissiveIntensity = 1.8;
          } else if ((m.emissiveIntensity ?? 1.0) < 1.3) {
            m.emissiveIntensity = 1.45;
          }
        }
      }
    }

    const pBox = new THREE.Box3().setFromObject(obj);
    const restCenterWorld = new THREE.Vector3();
    pBox.getCenter(restCenterWorld);
    const dir = restCenterWorld.clone().sub(modelCenterWorld);
    if (dir.lengthSq() < 1e-8) {
      dir.set(0, 1, 0);
    } else {
      dir.normalize();
    }

    const origWorldQuat = new THREE.Quaternion();
    obj.getWorldQuaternion(origWorldQuat);
    const pivotInLocal = obj.worldToLocal(restCenterWorld.clone());

    // Lazy wireframe: skip building WireframeGeometry on load (saves 1-3s main-thread stall on high-poly models!)
    const wf = null;

    let bloomMat = null;
    let partClayMat = null;
    let partWireBaseMat = null;
    let isModaoShards = false;
    if ((obj.name || '').toLowerCase().includes('thousand_shards')) {
      const bound = modaoShatter.bindShardsMesh(obj, clayMaterial, clayWireBase);
      if (bound) {
        isModaoShards = true;
        bloomMat = bound.bloomMat;
        partClayMat = bound.clayMat;
        partWireBaseMat = bound.wireBaseMat;
      }
    }
    if (!isModaoShards) {
      bloomMat = makeBloomOnlyMaterial(obj.material);
      if (bloomMat !== darkOccluderMat && bloomMat !== invisibleBloomMat) {
        state.hasEmissiveMaterials = true;
      }
      installLivingEmissiveShader(obj.material, livingEnergy.sharedUniforms, false);
      installLivingEmissiveShader(bloomMat, livingEnergy.sharedUniforms, true);
    }

    state.parts.push({
      id: `${idx}_${obj.name || 'part'}`,
      name: obj.name || `Part_${idx}`,
      obj,
      origPos: obj.position.clone(),
      origQuat: obj.quaternion.clone(),
      origWorldQuat,
      restCenterWorld,
      pivotInLocal,
      explodeDir: dir,
      animOffset: new THREE.Vector3(),
      animQuat: new THREE.Quaternion(),
      manualOffset: new THREE.Vector3(),
      manualQuat: new THREE.Quaternion(),
      origMat: obj.material,
      bloomMat,
      clayMat: partClayMat,
      wireBaseMat: partWireBaseMat,
      isModaoShards,
      wireObj: wf,
      visible: true
    });
  });

  state.rootGroup = wrapper;
  scene.add(wrapper);

  // Bind weapon-specific VFX & real-time living energy shaders BEFORE applying initial timeline frame
  const detectedFx = detectWeaponPreset(asset);
  state.activePreset = detectedFx;
  energyFx.bindModel(state.parts, state.modelCenter, state.modelRadius, detectedFx, state.vfxSockets);
  livingEnergy.bindModel(state.parts, state.modelCenter, detectedFx);

  // Built-in GLB animations or procedural inspect timeline
  if (animations && animations.length > 0) {
    state.mixer = new THREE.AnimationMixer(model);
    const clip = animations[0];
    state.animDuration = clip.duration;
    state.animAction = state.mixer.clipAction(clip);
    state.animAction.play();
    state.animAction.paused = true;
  } else {
    state.animDuration = 0;
  }
  state.animCycleSec = detectedFx === 'modao' ? 13.0 : (detectedFx === 'stormbreaker' ? 11.5 : (detectedFx === 'mjolnir' ? 9.5 : 6.5));
  setAnimPlaying(false);
  // Modao lands on 92% (F330 Awakened Hero Hold: full fractured blade visible + scabbard cleanly parked below)
  // while 0%->100% scrubs 1:1 through F001 Sheathed -> Unsheathe -> Shatter Whip Arc -> Snap-Back -> Hero Hold!
  const defaultAnim = detectedFx === 'modao' ? 0.92 : 0;
  const initAnim = state._pendingAnim !== null && state._pendingAnim !== undefined ? state._pendingAnim : defaultAnim;
  state._pendingAnim = null;
  setAnimProgress(initAnim);

  positionLightsForRadius(state.modelRadius);
  const envP = ENV_PRESETS[state.env] || ENV_PRESETS.armory;
  rebuildGrid(state.modelRadius, envP.gridA, envP.gridB);

  if (!preserveCamera) {
    setCameraView('hero');
  }

  applyMode(state.mode);
  applyExplode(state.explode);
  renderPartsList();
  wakeRender();

  const mmX = (rawSize.x * 1000).toFixed(1);
  const mmY = (rawSize.y * 1000).toFixed(1);
  const mmZ = (rawSize.z * 1000).toFixed(1);
  const fmtLabel = (asset.format || 'glb').toUpperCase();
  if (elActiveTitle) elActiveTitle.textContent = asset.name;
  elActiveMeta.textContent = `${fmtLabel} · ${Math.round(rawSize.x * 1000)}×${Math.round(rawSize.z * 1000)}×${Math.round(rawSize.y * 1000)} mm · ${Math.round(totalTris).toLocaleString()} 面 · ${state.parts.length} 件`;
  elActiveMeta.title = `${asset.name} · ${fmtLabel} · ${mmX} × ${mmZ} × ${mmY} mm · ${Math.round(totalTris).toLocaleString()} 三角面 · ${state.parts.length} 分件`;

  elLoading.classList.remove('visible');
  document.body.dataset.ready = 'true';
  prefetchNextAsset(asset);
}

let _activeAbortController = null;

function loadAsset(asset, opts = {}) {
  const { preserveCamera = false, cacheBustUrl = null } = opts;
  const seq = ++state.loadSeq;
  if (_activeAbortController) {
    _activeAbortController.abort();
    _activeAbortController = null;
  }
  const abortCtrl = new AbortController();
  _activeAbortController = abortCtrl;

  state.activeAsset = asset;
  updateActionButtons(asset, preserveCamera);

  document.querySelectorAll('.asset-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.id === asset.id);
  });

  const baseUrl = getAssetFetchUrl(asset, cacheBustUrl);
  const isCached = modelBufferCache.has(baseUrl);
  if (!preserveCamera) {
    elLoading.textContent = isCached ? `极速切换 ${asset.name}...` : `正在加载 ${asset.name}...`;
    elLoading.classList.add('visible');
  }
  document.body.dataset.ready = 'false';

  const onError = (err) => {
    if (seq !== state.loadSeq || err?.name === 'AbortError') return;
    console.error('Model load failed:', err);
    elLoading.classList.remove('visible');
    showToast(`模型加载失败：${err.message || err}`);
    document.body.dataset.ready = 'error';
  };

  // Sync URL query param quietly for easy sharing without polluting history
  if (!asset.id.startsWith('local_') && window.history && window.history.replaceState) {
    const u = new URL(window.location.href);
    u.searchParams.set('asset', asset.filename || asset.id);
    window.history.replaceState(null, '', u.toString());
  }

  if (asset.format === 'fbx') {
    if (asset.resource_base_url) {
      fbxLoader.setResourcePath(asset.resource_base_url);
    }
    fbxLoader.load(
      baseUrl,
      (fbxObj) => {
        if (seq !== state.loadSeq) return;
        finalizeLoadedModel(fbxObj, fbxObj.animations || [], asset, preserveCamera);
      },
      (xhr) => {
        if (!preserveCamera && xhr && xhr.lengthComputable && xhr.total > 0) {
          const pct = Math.min(99, Math.round((xhr.loaded / xhr.total) * 100));
          elLoading.textContent = `正在加载 ${asset.name} · ${pct}% (${formatBytes(xhr.loaded)} / ${formatBytes(xhr.total)})`;
        }
      },
      onError
    );
  } else {
    fetchArrayBufferWithProgress(
      baseUrl,
      (loaded, total) => {
        if (preserveCamera || seq !== state.loadSeq) return;
        if (total > 0) {
          const pct = Math.min(99, Math.round((loaded / total) * 100));
          elLoading.textContent = `正在加载 ${asset.name} · ${pct}% (${formatBytes(loaded)} / ${formatBytes(total)})`;
        } else {
          elLoading.textContent = `正在加载 ${asset.name} · ${formatBytes(loaded)}`;
        }
      },
      abortCtrl.signal
    )
      .then((buffer) => {
        if (seq !== state.loadSeq) return;
        if (!preserveCamera) elLoading.textContent = `正在解析几何与贴图 · ${asset.name}...`;
        // Slice buffer only if needed? parse() reads without mutating ArrayBuffer (except worker transfers in Draco)
        // Pass a copy when Draco might transfer underlying buffer to WebWorker so LRU cache stays intact!
        gltfLoader.parse(
          buffer.slice(0),
          '',
          (gltf) => {
            if (seq !== state.loadSeq) return;
            finalizeLoadedModel(gltf.scene, gltf.animations || [], asset, preserveCamera);
          },
          onError
        );
      })
      .catch(onError);
  }
}

// ---------------------------------------------------------------------------
// Populate Directory & Wire SSE Hot-Reload
// ---------------------------------------------------------------------------
function getAssetIconSvg(item) {
  const key = `${item.id || ''} ${item.name || ''} ${item.group || ''}`.toLowerCase();
  if (key.includes('chiron') || key.includes('bugatti') || key.includes('超跑')) {
    return '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 12.5L5.2 7.8C5.6 7 6.4 6.5 7.3 6.5H12.7C13.6 6.5 14.4 7 14.8 7.8L17 12.5M2.5 12.5H17.5V15H2.5V12.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="5.8" cy="15" r="1.4" fill="currentColor"/><circle cx="14.2" cy="15" r="1.4" fill="currentColor"/></svg>';
  }
  if (key.includes('stormbreaker') || key.includes('战斧') || key.includes('mjolnir') || key.includes('锤')) {
    return '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M11 3L16 6.5L12.5 11.5L7.5 8L11 3Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M9.8 9.8L4 16.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  }
  if (key.includes('tangdao') || key.includes('modao') || key.includes('刀') || key.includes('剑')) {
    return '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M16.5 3.5L6.5 13.5M16.5 3.5L14 9L8.5 14.5M5.5 11.5L8.5 14.5M6.5 13.5L3.5 16.5" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  if (key.includes('m4a1') || key.includes('dragon') || key.includes('thor') || key.includes('龙') || key.includes('枪')) {
    return '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M2.5 9.5H17.5M6 9.5L4.5 14.5M10.5 9.5L11.5 13.5M5.5 7.2H13.5V9.5H5.5V7.2Z" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  return '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 2.5L16.5 6.2V13.8L10 17.5L3.5 13.8V6.2L10 2.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M10 10L16.5 6.2M10 10L3.5 6.2M10 10V17.5" stroke="currentColor" stroke-width="1.2" opacity="0.6"/></svg>';
}

function buildDirectory(assets) {
  elAssetDir.innerHTML = '';
  const query = (state.searchQuery || '').trim().toLowerCase();
  const filtered = assets.filter((a) => {
    if (state.formatFilter !== 'all' && a.format !== state.formatFilter) return false;
    if (!query) return true;
    const hay = `${a.name || ''} ${a.group || ''} ${a.format || ''} ${a.filename || ''} ${a.id || ''}`.toLowerCase();
    return hay.includes(query);
  });

  if (elAssetCount) {
    elAssetCount.textContent = `${filtered.length} 项`;
  }

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-search-state';
    empty.textContent = query ? `未找到匹配「${state.searchQuery.trim()}」的资产` : '当前筛选下暂无资产';
    elAssetDir.appendChild(empty);
    return;
  }

  const byGroup = new Map();
  for (const a of filtered) {
    if (!byGroup.has(a.group)) byGroup.set(a.group, []);
    byGroup.get(a.group).push(a);
  }

  for (const [groupName, items] of byGroup.entries()) {
    const h = document.createElement('div');
    h.className = 'group-heading';
    h.textContent = groupName;
    elAssetDir.appendChild(h);

    const ul = document.createElement('ul');
    ul.className = 'asset-list';

    for (const item of items) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'asset-item' + (state.activeAsset && state.activeAsset.id === item.id ? ' active' : '');
      btn.dataset.id = item.id;

      const thumb = document.createElement('span');
      thumb.className = 'asset-thumb';
      thumb.innerHTML = getAssetIconSvg(item);

      const body = document.createElement('span');
      body.className = 'asset-body';

      const topRow = document.createElement('span');
      topRow.className = 'asset-top-row';

      const nameEl = document.createElement('span');
      nameEl.className = 'asset-name';
      nameEl.textContent = item.name;
      nameEl.title = item.name;

      const fmt = (item.format || 'glb').toUpperCase();
      const fmtTag = document.createElement('span');
      fmtTag.className = 'asset-fmt-tag';
      fmtTag.textContent = fmt;

      topRow.appendChild(nameEl);
      topRow.appendChild(fmtTag);

      const subEl = document.createElement('span');
      subEl.className = 'asset-sub tabular';
      const partsNote = item.meta.meshes ? ` · ${item.meta.meshes} 件` : '';
      let suffix = '';
      if (item.sculta_path) suffix = ' · 热重载';
      else if (item.format === 'fbx' && item.pbr_textures && Object.keys(item.pbr_textures).length > 0) suffix = ' · 4K 贴图';
      else if (item.meta.has_emissive) suffix = ' · 自发光';
      subEl.textContent = `${formatBytes(item.size_bytes)}${partsNote}${suffix}`;

      body.appendChild(topRow);
      body.appendChild(subEl);
      btn.appendChild(thumb);
      btn.appendChild(body);
      btn.onclick = () => {
        elExplode.value = '0';
        state.explode = 0;
        elExplodeVal.textContent = '0%';
        syncSliderProgress(elExplode);
        closeMobileDrawers();
        loadAsset(item);
      };
      li.appendChild(btn);
      ul.appendChild(li);
    }
    elAssetDir.appendChild(ul);
  }
}

async function initApp() {
  let data = null;
  const isLocalHost = ['127.0.0.1', 'localhost', '::1'].includes(location.hostname);

  if (isLocalHost) {
    // Skip failing ./manifest.json 404 round-trip on local dev server!
    try {
      const res = await fetch('/api/assets');
      if (res.ok) data = await res.json();
    } catch (_) {}
  }

  if (!data) {
    try {
      const staticRes = await fetch('./manifest.json', { cache: 'no-cache' });
      if (staticRes.ok) {
        const ct = staticRes.headers.get('content-type') || '';
        if (ct.includes('json')) {
          data = await staticRes.json();
          if (data && data.mode === 'public_static') {
            state.publicStatic = true;
          }
        }
      }
    } catch (_) {}
  }

  if (!data && !state.publicStatic) {
    const res = await fetch('/api/assets');
    data = await res.json();
  }
  if (state.publicStatic) {
    document.body.classList.add('public-mode');
    if (elLibraryTitle) elLibraryTitle.textContent = '武器展馆';
  }

  state.assets = (data && data.assets) || [];
  state.f3dAvailable = Boolean(data && data.f3d_available);
  buildDirectory(state.assets);

  // Allow URL query ?asset=<substring>&env=<env>&explode=<0..1>&mode=<mode>
  const q = new URLSearchParams(location.search);
  const wantAsset = q.get('asset');
  const wantEnv = q.get('env');
  const wantMode = q.get('mode');
  const wantExplode = q.get('explode');
  const wantAnim = q.get('anim');

  if (wantEnv && ENV_PRESETS[wantEnv]) applyEnv(wantEnv);
  else applyEnv('armory');

  if (wantMode && ['pbr', 'wire', 'clay'].includes(wantMode)) {
    state.mode = wantMode;
  }
  if (wantExplode !== null) {
    const ev = Math.max(0, Math.min(1, parseFloat(wantExplode) || 0));
    state.explode = ev;
    elExplode.value = String(ev);
    elExplodeVal.textContent = Math.round(ev * 100) + '%';
  }
  if (wantAnim !== null) {
    state._pendingAnim = Math.max(0, Math.min(1, parseFloat(wantAnim) || 0));
  }

  let initial =
    state.assets.find((a) => a.id.toLowerCase().includes('stormbreaker_v5')) ||
    state.assets.find((a) => a.id.toLowerCase().includes('stormbreaker_v4')) ||
    state.assets.find((a) => a.id.toLowerCase().includes('stormbreaker_v3')) ||
    state.assets.find((a) => a.id.toLowerCase().includes('stormbreaker_v2')) ||
    state.assets.find((a) => a.id.toLowerCase().includes('thor')) ||
    state.assets[0];
  if (wantAsset) {
    const match = state.assets.find((a) =>
      a.id.toLowerCase().includes(wantAsset.toLowerCase()) ||
      (a.filename || '').toLowerCase().includes(wantAsset.toLowerCase()) ||
      a.name.toLowerCase().includes(wantAsset.toLowerCase())
    );
    if (match) initial = match;
  }
  if (initial) {
    loadAsset(initial);
  }

  // Subscribe to Sculta hot-reload SSE only in local server mode
  if (!state.publicStatic) {
    const es = new EventSource('/api/events');
    es.addEventListener('sculta_rebuilt', (ev) => {
      const info = JSON.parse(ev.data);
      if (info.ok) {
        const msg = `热重载完成 · ${info.elapsed_ms} ms · ${info.parts_count} 分件 · ${info.watertight ? '水密正常' : '非流形警告'}`;
        if (state.activeAsset && state.activeAsset.glb_path === info.glb_path) {
          elScultaStatus.className = 'sculta-status-line ok tabular';
          elScultaStatus.textContent = msg;
          loadAsset(state.activeAsset, { preserveCamera: true, cacheBustUrl: info.glb_url });
        }
        showToast(msg);
      } else {
        const errMsg = `编译出错：${info.error}`;
        if (state.activeAsset && state.activeAsset.sculta_path === info.sculta_path) {
          elScultaStatus.className = 'sculta-status-line err';
          elScultaStatus.textContent = errMsg;
        }
        showToast(errMsg);
      }
    });
  }
}

// ---------------------------------------------------------------------------
// UI Event Bindings
// ---------------------------------------------------------------------------
document.querySelectorAll('#seg-fmt button').forEach((btn) => {
  btn.onclick = () => {
    state.formatFilter = btn.dataset.fmt;
    document.querySelectorAll('#seg-fmt button').forEach((b) => {
      b.classList.toggle('active', b.dataset.fmt === state.formatFilter);
    });
    buildDirectory(state.assets);
  };
});

document.querySelectorAll('#seg-mode button').forEach((btn) => {
  btn.onclick = () => applyMode(btn.dataset.mode);
});

// Drag-and-drop any local .glb or .fbx file straight onto the 3D canvas
window.addEventListener('dragover', (e) => {
  e.preventDefault();
});

window.addEventListener('drop', (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext !== 'glb' && ext !== 'gltf' && ext !== 'fbx') {
    showToast('仅支持拖入 .glb / .gltf / .fbx 文件');
    return;
  }
  const blobUrl = URL.createObjectURL(file);
  const droppedAsset = {
    id: `local_${file.name}_${Date.now()}`,
    name: file.name,
    filename: file.name,
    format: ext === 'fbx' ? 'fbx' : 'glb',
    model_url: blobUrl,
    glb_url: blobUrl,
    model_path: null,
    glb_path: null,
    blend_path: null,
    sculta_path: null,
    pbr_textures: {},
    meta: {}
  };
  elExplode.value = '0';
  state.explode = 0;
  elExplodeVal.textContent = '0%';
  loadAsset(droppedAsset, { cacheBustUrl: blobUrl });
  showToast(`已载入本地文件：${file.name}`);
});

document.querySelectorAll('#seg-env button').forEach((btn) => {
  btn.onclick = () => applyEnv(btn.dataset.env);
});

document.querySelectorAll('#seg-view button').forEach((btn) => {
  btn.onclick = () => setCameraView(btn.dataset.view);
});

elBloomToggle.onchange = () => {
  state.bloomEnabled = elBloomToggle.checked;
  applyBloom();
  applyEnergyFx();
};

elBloomStrength.oninput = () => {
  state.bloomStrength = parseFloat(elBloomStrength.value);
  applyBloom();
  applyEnergyFx();
};

elExposure.oninput = () => {
  state.exposure = parseFloat(elExposure.value);
  renderer.toneMappingExposure = state.exposure;
  elExposureVal.textContent = state.exposure.toFixed(2);
};

elFxToggle.onchange = () => {
  state.fxEnabled = elFxToggle.checked;
  applyEnergyFx();
};

elFxSelect.onchange = () => {
  state.fxStyle = elFxSelect.value;
  if (state.fxStyle !== 'auto' && !state.fxEnabled) {
    state.fxEnabled = true;
    elFxToggle.checked = true;
  }
  applyEnergyFx();
};

elFxSlider.oninput = () => {
  state.fxIntensity = parseFloat(elFxSlider.value);
  applyEnergyFx();
};

elExplode.oninput = () => {
  applyExplode(parseFloat(elExplode.value));
};

// Free Per-Part Dragging via TransformControls + Raycaster picking
let _isDraggingPart = false;
let _justFinishedDragAt = 0;
const _dragStartProxyPos = new THREE.Vector3();
const _dragStartProxyQuat = new THREE.Quaternion();
const _dragStartManualOffset = new THREE.Vector3();
const _dragStartManualQuat = new THREE.Quaternion();

transformControls.addEventListener('dragging-changed', (event) => {
  const dragging = Boolean(event.value);
  controls.enabled = !dragging;
  _isDraggingPart = dragging;
  if (!dragging) _justFinishedDragAt = performance.now();
  const part = state.parts.find((p) => p.id === state.selectedPartId);
  if (!part) return;
  if (dragging) {
    _dragStartProxyPos.copy(dragProxy.position);
    _dragStartProxyQuat.copy(dragProxy.quaternion);
    _dragStartManualOffset.copy(part.manualOffset);
    _dragStartManualQuat.copy(part.manualQuat);
  } else {
    syncDragProxyToSelectedPart();
  }
});

transformControls.addEventListener('objectChange', () => {
  if (!_isDraggingPart) return;
  const part = state.parts.find((p) => p.id === state.selectedPartId);
  if (!part) return;
  const deltaPos = dragProxy.position.clone().sub(_dragStartProxyPos);
  part.manualOffset.copy(_dragStartManualOffset).add(deltaPos);

  const deltaQuat = dragProxy.quaternion.clone().multiply(_dragStartProxyQuat.clone().invert());
  part.manualQuat.copy(deltaQuat).multiply(_dragStartManualQuat);

  applyCompositePartTransforms();
});

elDragToggle.onchange = () => {
  state.dragEnabled = elDragToggle.checked;
  elDragTools.classList.toggle('hidden', !state.dragEnabled);
  if (state.dragEnabled) {
    if (!state.selectedPartId && state.parts.length > 0) {
      // Auto-select a recognizable interactive part (magazine/scabbard/drum/cap) or first part
      const fav = state.parts.find((p) => /magazine|scabbard|suppressor|rotarydrum|plasmablade|battery_cap/i.test(p.name)) || state.parts[0];
      selectPart(fav);
    } else {
      syncDragProxyToSelectedPart();
    }
    showToast('已开启自由拖拽：点击任意模块即可拖动坐标轴');
  } else {
    syncDragProxyToSelectedPart();
  }
};

document.querySelectorAll('#seg-gizmo button').forEach((btn) => {
  btn.onclick = () => {
    state.gizmoMode = btn.dataset.gmode;
    document.querySelectorAll('#seg-gizmo button').forEach((b) => {
      b.classList.toggle('active', b.dataset.gmode === state.gizmoMode);
    });
    transformControls.setMode(state.gizmoMode);
  };
});

elBtnResetParts.onclick = () => {
  for (const part of state.parts) {
    part.manualOffset.set(0, 0, 0);
    part.manualQuat.identity();
  }
  elExplode.value = '0';
  state.explode = 0;
  elExplodeVal.textContent = '0%';
  setAnimPlaying(false);
  const restAnim = detectWeaponPreset(state.activeAsset) === 'modao' ? 0.92 : 0;
  setAnimProgress(restAnim);
  applyCompositePartTransforms();
  syncDragProxyToSelectedPart();
  showToast('全部模块已恢复出厂装配位置');
};

// Direct click/tap picking on 3D canvas when free-drag mode is enabled
let _pickDownX = 0;
let _pickDownY = 0;
elCanvas.addEventListener('pointerdown', (e) => {
  _pickDownX = e.clientX;
  _pickDownY = e.clientY;
  if (window.innerWidth <= 900) closeMobileDrawers();
});

elCanvas.addEventListener('pointerup', (e) => {
  if (!state.dragEnabled || _isDraggingPart || !state.parts.length) return;
  if (performance.now() - _justFinishedDragAt < 180) return;
  const distSq = (e.clientX - _pickDownX) ** 2 + (e.clientY - _pickDownY) ** 2;
  if (distSq > 36) return; // Ignore orbit drags (> 6px movement)

  const rect = elCanvas.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);

  const visibleMeshes = state.parts
    .filter((p) => {
      if (!p.visible) return false;
      // Skip transparent surface decal overlays so clicks always pick the actual 3D solid weapon part underneath!
      if (p.origMat && !Array.isArray(p.origMat) && p.origMat.transparent && p.origMat.name !== 'coated_optic_glass') {
        return false;
      }
      return true;
    })
    .map((p) => p.obj);
  const hits = raycaster.intersectObjects(visibleMeshes, false);
  if (hits.length > 0) {
    const hitObj = hits[0].object;
    const matched = state.parts.find((p) => p.obj === hitObj);
    if (matched) {
      selectPart(matched);
      showToast(`已选中模块：${matched.name}`);
    }
  }
});

elAutoRotate.onchange = () => {
  controls.autoRotate = elAutoRotate.checked;
};

elFloorToggle.onchange = () => {
  state.showFloor = elFloorToggle.checked;
  gridHelper.visible = state.showFloor;
  shadowPlane.visible = state.showFloor;
};

elAnimToggle.onclick = () => {
  if (!state.animPlaying && detectWeaponPreset(state.activeAsset) === 'modao' && state.animProgress >= 0.85) {
    setAnimProgress(0);
  }
  setAnimPlaying(!state.animPlaying);
};

elAnimScrub.oninput = () => {
  if (state.animPlaying) setAnimPlaying(false);
  setAnimProgress(parseFloat(elAnimScrub.value));
};

elAnimReset.onclick = () => {
  setAnimPlaying(false);
  setAnimProgress(0);
};

function closeMobileDrawers() {
  document.body.classList.remove('mobile-left-open', 'mobile-right-open');
}

elBtnMobileModels.onclick = () => {
  const wasOpen = document.body.classList.contains('mobile-left-open');
  closeMobileDrawers();
  if (!wasOpen) document.body.classList.add('mobile-left-open');
};

elBtnMobileControls.onclick = () => {
  const wasOpen = document.body.classList.contains('mobile-right-open');
  closeMobileDrawers();
  if (!wasOpen) document.body.classList.add('mobile-right-open');
};

if (elBtnShare) {
  elBtnShare.onclick = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('已复制当前模型展示链接');
    } catch (_) {
      showToast('请直接复制浏览器地址栏链接');
    }
  };
}

elBtnTogglePanels.onclick = () => {
  document.body.classList.toggle('panels-hidden');
  const hidden = document.body.classList.contains('panels-hidden');
  if (elTogglePanelsLabel) {
    elTogglePanelsLabel.textContent = hidden ? '显示面板' : '纯净视图';
  } else {
    elBtnTogglePanels.textContent = hidden ? '显示面板' : '纯净视图';
  }
};

// Inspector 3-tab switcher (光效 / 拆解 / 分件)
const inspectorTabButtons = Array.from(document.querySelectorAll('.inspector-tabs [role="tab"]'));
function activateInspectorTab(tabBtn) {
  if (!tabBtn) return;
  inspectorTabButtons.forEach((btn) => {
    const isActive = btn === tabBtn;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
    const panel = document.getElementById(btn.getAttribute('aria-controls'));
    if (panel) panel.hidden = !isActive;
  });
}
inspectorTabButtons.forEach((btn, idx) => {
  btn.addEventListener('click', () => activateInspectorTab(btn));
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = (idx + (e.key === 'ArrowRight' ? 1 : -1) + inspectorTabButtons.length) % inspectorTabButtons.length;
      inspectorTabButtons[next].focus();
      activateInspectorTab(inspectorTabButtons[next]);
    }
  });
});

// Live asset library search
if (elAssetSearch) {
  elAssetSearch.addEventListener('input', () => {
    state.searchQuery = elAssetSearch.value;
    buildDirectory(state.assets);
  });
  elAssetSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && elAssetSearch.value) {
      elAssetSearch.value = '';
      state.searchQuery = '';
      buildDirectory(state.assets);
    }
  });
}

// Keep custom slider fill tracks synced
document.querySelectorAll('input[type="range"]').forEach((slider) => {
  slider.addEventListener('input', () => syncSliderProgress(slider));
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') {
    e.preventDefault();
    elAnimToggle.click();
    return;
  }
  if (e.key === '1') { setCameraView('hero'); return; }
  if (e.key === '2') { setCameraView('side'); return; }
  if (e.key === '3') { setCameraView('top'); return; }
  if (e.key === '4') { setCameraView('rear'); return; }
  if (e.key === 'h' || e.key === 'H') elBtnTogglePanels.click();
  if (e.key === 'r' || e.key === 'R') setCameraView('hero');
  if (e.key === 'w' || e.key === 'W') applyMode(state.mode === 'wire' ? 'pbr' : 'wire');
  if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomByFactor(0.80); }
  if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomByFactor(1.25); }
});

elBtnZoomIn.onclick = () => zoomByFactor(0.78);
elBtnZoomOut.onclick = () => zoomByFactor(1.28);
elBtnZoomReset.onclick = () => setCameraView('hero');

// Native macOS Safari trackpad pinch-to-zoom (gesturestart / gesturechange)
let _gestureLastScale = 1.0;
elCanvas.addEventListener('gesturestart', (e) => {
  e.preventDefault();
  _gestureLastScale = e.scale || 1.0;
}, { passive: false });

elCanvas.addEventListener('gesturechange', (e) => {
  e.preventDefault();
  const cur = e.scale || 1.0;
  if (_gestureLastScale > 0 && cur > 0) {
    const ratio = _gestureLastScale / cur;
    zoomByFactor(ratio);
    _gestureLastScale = cur;
  }
}, { passive: false });

elCanvas.addEventListener('gestureend', (e) => {
  e.preventDefault();
  _gestureLastScale = 1.0;
}, { passive: false });

// Keep live zoom percentage synced when wheel-zooming
controls.addEventListener('change', updateZoomBadge);

async function runAction(action, path) {
  const res = await fetch('/api/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, path })
  });
  const data = await res.json();
  showToast(data.ok ? data.message : (data.error || '操作失败'));
}

elBtnF3d.onclick = () => state.activeAsset && runAction('open_f3d', state.activeAsset.glb_path);
elBtnFinder.onclick = () => state.activeAsset && runAction('reveal_finder', state.activeAsset.glb_path);
elBtnBlender.onclick = () => state.activeAsset && state.activeAsset.blend_path && runAction('open_blender', state.activeAsset.blend_path);

elBtnRebuild.onclick = async () => {
  if (!state.activeAsset || !state.activeAsset.sculta_path) return;
  elBtnRebuild.disabled = true;
  elScultaStatus.className = 'sculta-status-line';
  elScultaStatus.textContent = '正在重新编译...';
  try {
    await fetch('/api/rebuild', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sculta_path: state.activeAsset.sculta_path })
    });
  } finally {
    elBtnRebuild.disabled = false;
  }
};

// ---------------------------------------------------------------------------
// Adaptive Power & Frame-Rate Scheduler (MacBook Air / Multi-Tab Friendly)
//   - Tab hidden (document.hidden): 0 fps (stops rAF completely -> 0% GPU!)
//   - Window unfocused: 12 fps with VFX/anim, or 0 fps when static & idle
//   - Focused & interacting / playing animation: full 60 fps
//   - Focused & idle > 2.5s: 30 fps with live VFX, or 0 fps when static
// ---------------------------------------------------------------------------
let _rafId = 0;
let _lastRenderMs = 0;
let _lastInteractionMs = performance.now();
let _windowFocused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
let _justResumedFromHidden = false;

function wakeRender() {
  _lastInteractionMs = performance.now();
  if (!document.hidden && !_rafId) {
    _justResumedFromHidden = true;
    _rafId = requestAnimationFrame(animate);
  }
}

controls.addEventListener('change', wakeRender);
['pointerdown', 'wheel', 'keydown', 'input', 'click', 'touchstart'].forEach((evt) => {
  window.addEventListener(evt, wakeRender, { passive: true });
});
window.addEventListener('focus', () => {
  _windowFocused = true;
  wakeRender();
});
window.addEventListener('blur', () => {
  _windowFocused = false;
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (_rafId) {
      cancelAnimationFrame(_rafId);
      _rafId = 0;
    }
  } else {
    _justResumedFromHidden = true;
    wakeRender();
  }
});

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const bw = Math.max(256, Math.floor(w * 0.5));
  const bh = Math.max(256, Math.floor(h * 0.5));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  bloomComposer.setSize(bw, bh);
  finalComposer.setSize(w, h);
  bloomPass.setSize(bw, bh);
  wakeRender();
});

function animate(nowMs = performance.now()) {
  if (document.hidden) {
    _rafId = 0;
    return;
  }

  const idleSec = (nowMs - _lastInteractionMs) * 0.001;
  const hasLiveMotion = Boolean(
    state.animPlaying ||
    (state.mode === 'pbr' && (state.fxEnabled || state.hasEmissiveMaterials))
  );

  // Stop rendering completely when static & idle > 1.5s (wakes instantly on any pointer/UI/control event)
  if (!hasLiveMotion && idleSec > 1.5) {
    _rafId = 0;
    return;
  }

  _rafId = requestAnimationFrame(animate);

  // Adaptive frame pacing: 60fps active -> 30fps focused idle -> 12fps unfocused background window
  let minFrameMs = 0;
  if (!_windowFocused) {
    minFrameMs = 83; // ~12 fps when window is unfocused
  } else if (!state.animPlaying && idleSec > 2.5) {
    minFrameMs = 33; // ~30 fps when focused & resting with ambient VFX (cuts GPU heat ~50%)
  }
  if (minFrameMs > 0 && (nowMs - _lastRenderMs) < minFrameMs) {
    return;
  }
  _lastRenderMs = nowMs;

  let dt = clock.getDelta();
  if (_justResumedFromHidden) {
    dt = 0.016;
    _justResumedFromHidden = false;
  }
  dt = Math.min(0.10, dt);
  if (state.animPlaying) {
    if (state.mixer && state.animAction && state.animDuration > 0) {
      state.mixer.update(dt);
      const nextP = (state.animAction.time % state.animDuration) / state.animDuration;
      setAnimProgress(nextP);
    } else {
      const nextP = (state.animProgress + dt / state.animCycleSec) % 1.0;
      setAnimProgress(nextP);
    }
  }
  controls.update();
  energyFx.update(dt, camera);
  livingEnergy.update(dt);
  modaoShatter.update(dt);

  // Sync localized electric sapphire core lights on M4A1-Thor, Mjolnir & Stormbreaker
  const isThorFamily = state.mode === 'pbr' && state.parts.length > 0 &&
    (state.activePreset === 'thor' || state.activePreset === 'mjolnir' || state.activePreset === 'stormbreaker');
  if (isThorFamily) {
    const tNow = clock.elapsedTime;
    const surge = state.thorArcSurge || 0;
    if (state.activePreset === 'thor') {
      const reactPart = state.parts.find((p) => p.visible && p.name.toLowerCase().includes('reactor_ring'));
      const eyePart = state.parts.find((p) => p.visible && p.name.toLowerCase().includes('dragon_eyes_glow'));
      if (reactPart) {
        const rb = new THREE.Box3().setFromObject(reactPart.obj);
        const rc = new THREE.Vector3();
        rb.getCenter(rc);
        thorReactorLight.position.set(rc.x, rc.y + 0.004, rb.max.z + 0.018);
        thorReactorLight.intensity = (0.42 + 0.10 * Math.sin(tNow * 3.8) + surge * 0.45) * Math.max(0.5, state.fxIntensity);
      } else {
        thorReactorLight.intensity = 0;
      }
      if (eyePart) {
        const eb = new THREE.Box3().setFromObject(eyePart.obj);
        const ec = new THREE.Vector3();
        eb.getCenter(ec);
        thorEyesLight.position.set(ec.x, ec.y + 0.008, ec.z + 0.042);
        thorEyesLight.intensity = (0.28 + 0.08 * Math.sin(tNow * 4.5 + 1.2) + surge * 0.38) * Math.max(0.5, state.fxIntensity);
      } else {
        thorEyesLight.intensity = 0;
      }
    } else if (state.fxEnabled) {
      // Dynamic ice-blue Asgardian lightning relight hugging Mjolnir head / Stormbreaker blade!
      const stormSurge = Math.max(surge, energyFx.asgardSurge || 0);
      const stDemo = energyFx.stormState;
      const impFlash = stDemo ? (stDemo.impactFlash || 0) : 0;
      const demoFlash = stDemo ? Math.max(stDemo.skyStrike || 0, (stDemo.impactPower || 0) * 1.15, impFlash * 1.55, (stDemo.bifrostBeam || 0) * 0.55) : 0;
      livingEnergy.setAnimBoost(Math.max(energyFx.animBoost || 0, stormSurge * 0.85, demoFlash * 1.15));
      const headPart = state.parts.find((p) => p.visible && /head_body|axe_blade|hammer_poll/i.test(p.name || ''));
      if (headPart) {
        const hb = new THREE.Box3().setFromObject(headPart.obj);
        const hc = new THREE.Vector3();
        hb.getCenter(hc);
        thorReactorLight.distance = 0.78 + demoFlash * 0.72;
        thorEyesLight.distance = 0.65 + demoFlash * 0.55;
        thorReactorLight.position.set(hc.x - 0.04, Math.max(0.06, hc.y + 0.14 - impFlash * 0.16), hc.z + 0.22);
        thorReactorLight.intensity = (0.36 + 0.14 * Math.sin(tNow * 11.0) + stormSurge * 0.90 + demoFlash * 1.95) * Math.max(0.5, state.fxIntensity);
        thorEyesLight.position.set(hc.x + 0.06, Math.max(0.04, hc.y - 0.08 - impFlash * 0.04), hc.z - 0.18);
        thorEyesLight.intensity = (0.24 + 0.10 * Math.cos(tNow * 13.5) + stormSurge * 0.62 + demoFlash * 1.35) * Math.max(0.5, state.fxIntensity);
      } else {
        thorReactorLight.intensity = 0;
        thorEyesLight.intensity = 0;
      }
    } else {
      thorReactorLight.intensity = 0;
      thorEyesLight.intensity = 0;
    }
  } else {
    thorReactorLight.intensity = 0;
    thorEyesLight.intensity = 0;
  }

  const needsBloomPass = state.bloomEnabled && state.mode === 'pbr' && (state.hasEmissiveMaterials || state.fxEnabled);
  if (needsBloomPass) {
    // Pass 1: Pure Emissive + Weapon VFX Selective Bloom (mask metal & gizmo out -> zero glare)
    const savedBg = scene.background;
    const savedFloor = floorGroup.visible;
    const savedGizmo = gizmoHelper.visible;
    scene.background = pureBlackBg;
    floorGroup.visible = false;
    gizmoHelper.visible = false;
    for (const part of state.parts) {
      part.obj.material = part.bloomMat;
    }

    bloomComposer.render();

    // Restore full PBR materials, floor & transform gizmo for Pass 2
    scene.background = savedBg;
    floorGroup.visible = savedFloor;
    gizmoHelper.visible = savedGizmo;
    for (const part of state.parts) {
      part.obj.material = part.origMat;
    }
    mixPass.enabled = true;
  } else {
    mixPass.enabled = false;
  }

  finalComposer.render();
}

// Sync default slider displays & auto-collapse panels on narrow viewports
renderer.toneMappingExposure = state.exposure;
elBloomStrength.value = String(state.bloomStrength);
elExposure.value = String(state.exposure);
elExposureVal.textContent = state.exposure.toFixed(2);

function syncResponsivePanels() {
  if (window.innerWidth <= 900) {
    closeMobileDrawers();
  }
}
syncResponsivePanels();
window.addEventListener('resize', () => {
  if (window.innerWidth <= 900) {
    closeMobileDrawers();
  }
});

applyBloom();
syncAllSliders();
wakeRender();
initApp();
