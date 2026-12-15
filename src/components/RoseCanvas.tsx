import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  ATLAS_COLS,
  ATLAS_ROWS,
  buildMessageTokenSequence,
  createGlyphAtlasTexture,
  createPetalTexture,
} from '../rose/brickTextures';
import {
  buildRoseLettersData,
  createFloatingPetalGeometry,
  createLetterQuadGeometry,
  createRosePetalSurfaceGeometry,
} from '../rose/roseGeometry';
import { PALETTE_PRESETS, PalettePreset, RenderMode, RoseStats } from '../rose/types';

export interface RoseCanvasHandle {
  resetView: () => void;
  scatterPetals: () => void;
  captureSnapshot: () => string | null;
}

interface RoseCanvasProps {
  mode: RenderMode;
  palette: PalettePreset;
  message: string;
  buildProgress: number;
  autoOrbit: boolean;
  onStatsReady?: (stats: RoseStats) => void;
  onDoubleClickRose?: () => void;
}

interface FloatingPetalState {
  angle: number;
  radius: number;
  y: number;
  speedY: number;
  speedAngle: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  scale: number;
  burstVel: THREE.Vector3;
  burstLife: number;
}

const LETTER_VERTEX_SHADER = /* glsl */ `
  attribute float aBuildOrder;
  attribute float aMatType;
  attribute float aRandom;
  attribute float aGlyphIndex;
  attribute float aWordTint;

  uniform float uBuildProgress;
  uniform float uTime;
  uniform float uMode;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  varying float vMatType;
  varying float vRandom;
  varying float vGlyphIndex;
  varying float vWordTint;
  varying float vBuildFlash;
  varying float vVisible;

  mat3 rotateAxis(vec3 axis, float angle) {
    float s = sin(angle);
    float c = cos(angle);
    float oc = 1.0 - c;
    return mat3(
      oc * axis.x * axis.x + c,           oc * axis.x * axis.y - axis.z * s, oc * axis.z * axis.x + axis.y * s,
      oc * axis.x * axis.y + axis.z * s,  oc * axis.y * axis.y + c,          oc * axis.y * axis.z - axis.x * s,
      oc * axis.z * axis.x - axis.y * s,  oc * axis.y * axis.z + axis.x * s, oc * axis.z * axis.z + c
    );
  }

  void main() {
    float span = 0.085;
    float localBuild = clamp((uBuildProgress - aBuildOrder + span) / span, 0.0, 1.0);
    float inv = 1.0 - localBuild;
    float ease = 1.0 - inv * inv * inv;

    // In Velvet Petals mode (uMode == 2), keep delicate embroidered letters slightly smaller
    float modeScale = (uMode > 1.5 && aMatType < 1.5) ? 0.72 : 1.0;
    float scaleFactor = ease * modeScale;
    vVisible = localBuild > 0.005 ? 1.0 : 0.0;

    vec3 spinAxis = normalize(vec3(sin(aRandom * 19.3), cos(aRandom * 7.1), sin(aRandom * 31.7) + 0.1));
    mat3 animRot = rotateAxis(spinAxis, inv * 2.1);

    vec3 localP = animRot * (position * scaleFactor);
    vec4 worldBase = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);

    // Gentle living breeze sway
    float swayAmp = smoothstep(-1.5, 0.8, worldBase.y) * 0.016;
    vec3 breeze = vec3(
      sin(uTime * 1.1 + worldBase.y * 2.2 + worldBase.z) * swayAmp,
      cos(uTime * 0.9 + worldBase.x * 2.0) * swayAmp * 0.4,
      cos(uTime * 1.05 + worldBase.y * 2.0 + worldBase.x) * swayAmp
    );

    vec3 instNormal = normalize(mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0));
    vec3 flyOffset = instNormal * (inv * 0.75) + vec3(
      sin(aRandom * 43.1) * inv * 0.35,
      inv * 0.42,
      cos(aRandom * 29.7) * inv * 0.35
    );

    vec4 transformed = instanceMatrix * vec4(localP, 1.0);
    transformed.xyz += flyOffset + breeze;

    vWorldPos = (modelMatrix * transformed).xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * (animRot * normal));
    vUv = uv;
    vMatType = aMatType;
    vRandom = aRandom;
    vGlyphIndex = aGlyphIndex;
    vWordTint = aWordTint;
    vBuildFlash = smoothstep(0.02, 0.35, localBuild) * (1.0 - smoothstep(0.65, 1.0, localBuild));

    gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
  }
`;

const LETTER_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uGlyphAtlas;
  uniform vec2 uAtlasGrid;
  uniform vec3 uLetterDeep;
  uniform vec3 uLetterMid;
  uniform vec3 uLetterBright;
  uniform vec3 uLetterHighlight;
  uniform vec3 uLetterGlow;
  uniform vec3 uStemDeep;
  uniform vec3 uStemBright;
  uniform vec3 uCursorWorld;
  uniform float uCursorActive;
  uniform float uTime;
  uniform float uMode;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  varying float vMatType;
  varying float vRandom;
  varying float vGlyphIndex;
  varying float vWordTint;
  varying float vBuildFlash;
  varying float vVisible;

  void main() {
    if (vVisible < 0.5 || vGlyphIndex < 0.0) discard;

    float col = mod(vGlyphIndex, uAtlasGrid.x);
    float row = floor(vGlyphIndex / uAtlasGrid.x);

    // Slight inset so strokes never bleed from neighboring atlas cells
    vec2 paddedUv = mix(vec2(0.06), vec2(0.94), vUv);
    vec2 atlasUv = (vec2(col, row) + paddedUv) / uAtlasGrid;

    vec4 tex = texture2D(uGlyphAtlas, atlasUv);
    float core = smoothstep(0.32, 0.68, tex.r);
    float contour = smoothstep(0.14, 0.45, tex.g);

    // Discard everything outside the letter silhouette — ZERO rectangular blocks!
    if (contour < 0.08 && core < 0.08) discard;

    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorldPos);

    // Three-point studio lighting on the 3D rose surface
    vec3 L1 = normalize(vec3(-0.48, 0.76, 0.62));
    vec3 L2 = normalize(vec3(0.75, 0.22, -0.62));
    vec3 L3 = normalize(vec3(0.0, -0.65, 0.45));

    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0) * 0.45;
    float diff3 = max(dot(N, L3), 0.0) * 0.22;

    vec3 H1 = normalize(L1 + V);
    float spec = pow(max(dot(N, H1), 0.0), 36.0);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5);

    // Interactive cursor warm shimmer
    float cDist = length(vWorldPos - uCursorWorld);
    float cursorGlow = exp(-cDist * cDist * 2.6) * uCursorActive;

    vec3 baseCol;
    vec3 outlineCol;
    if (vMatType < 1.5) {
      float shadeMix = clamp(diff1 * 0.65 + vMatType * 0.22 + vRandom * 0.2, 0.0, 1.0);
      vec3 midMix = mix(uLetterDeep, uLetterMid, smoothstep(0.0, 0.55, shadeMix));
      baseCol = mix(midMix, uLetterBright, smoothstep(0.45, 1.0, shadeMix));
      // Subtle warm highlight variation across I / LOVE / YOU words
      baseCol = mix(baseCol, uLetterHighlight, vWordTint * (0.28 + diff1 * 0.22));
      outlineCol = uLetterDeep * 0.28;
    } else {
      baseCol = mix(uStemDeep, uStemBright, clamp(diff1 * 0.65 + vRandom * 0.35, 0.0, 1.0));
      outlineCol = uStemDeep * 0.28;
    }

    float pulse = 0.92 + 0.08 * sin(uTime * 1.9 + vRandom * 6.28 + vWorldPos.y * 2.5);
    vec3 lit = baseCol * (0.36 + diff1 * 0.92 + diff2 * 0.52 + diff3) * pulse;
    lit += uLetterHighlight * spec * (vMatType < 1.5 ? 0.55 : 0.25);
    lit += (vMatType < 1.5 ? uLetterBright : uStemBright) * fresnel * (0.55 + cursorGlow * 0.7);
    lit += uLetterGlow * cursorGlow * 0.55;
    lit += mix(uLetterBright, vec3(1.0, 0.84, 0.52), 0.55) * vBuildFlash * 1.45;

    // Deep contour rim separates overlapping petals in 3D space
    vec3 finalCol = mix(outlineCol, lit, core);
    float finalAlpha = max(core, contour * 0.85);
    if (finalAlpha < 0.32) discard;

    // In Velvet Petals mode (uMode == 2), give letters soft luminous embroidery blend
    if (uMode > 1.5 && vMatType < 1.5) {
      finalCol = mix(lit, uLetterHighlight * 1.18, 0.38);
      finalAlpha *= 0.88;
    }

    gl_FragColor = vec4(finalCol, finalAlpha);
  }
`;

const PETAL_SURFACE_VERTEX = /* glsl */ `
  attribute float aBuildOrder;
  attribute float aPetalR;

  uniform float uTime;
  uniform float uBuildProgress;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vBuildOrder;
  varying float vPetalR;

  void main() {
    vBuildOrder = aBuildOrder;
    vPetalR = aPetalR;

    vec3 p = position;
    float sway = smoothstep(-0.2, 0.9, p.y) * 0.015;
    p.x += sin(uTime * 1.1 + p.y * 2.2 + p.z) * sway;
    p.z += cos(uTime * 1.05 + p.y * 2.0 + p.x) * sway;

    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const PETAL_SURFACE_FRAGMENT = /* glsl */ `
  uniform float uBuildProgress;
  uniform float uMode;
  uniform vec3 uPetalDeep;
  uniform vec3 uPetalBright;
  uniform vec3 uLetterGlow;
  uniform vec3 uCursorWorld;
  uniform float uCursorActive;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vBuildOrder;
  varying float vPetalR;

  void main() {
    if (vBuildOrder > uBuildProgress || uMode < 0.5) discard;

    float edgeDist = uBuildProgress - vBuildOrder;
    float frontier = 1.0 - smoothstep(0.0, 0.045, edgeDist);

    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vWorldPos);

    vec3 L1 = normalize(vec3(-0.48, 0.76, 0.62));
    vec3 L2 = normalize(vec3(0.75, 0.22, -0.62));

    float diff = max(dot(N, L1), 0.0) * 0.8 + max(dot(N, L2), 0.0) * 0.45;
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);
    float sss = pow(clamp(dot(-V, L1) * 0.5 + 0.5, 0.0, 1.0), 2.2) * (0.35 + 0.65 * vPetalR);

    vec3 baseCol = mix(uPetalDeep, uPetalBright, pow(vPetalR, 0.8));
    vec3 col = baseCol * (0.24 + diff * 0.85) + uPetalBright * (fresnel * 0.55 + sss * 0.42);

    float cDist = length(vWorldPos - uCursorWorld);
    float cursorGlow = exp(-cDist * cDist * 2.4) * uCursorActive;
    col += uLetterGlow * cursorGlow * 0.35;
    col += mix(uPetalBright, vec3(1.0, 0.8, 0.55), 0.5) * frontier * 1.45;

    float alpha = 1.0;
    if (uMode < 1.5) {
      // Letters & Petals mode: soft translucent velvet petal glow behind letters
      alpha = 0.56;
    } else {
      // Velvet Petals mode: lush full silk body
      col *= 1.14;
      col += uPetalBright * smoothstep(0.86, 1.0, vPetalR) * 0.35;
    }

    gl_FragColor = vec4(col, alpha);
  }
`;

const DUST_VERTEX_SHADER = /* glsl */ `
  attribute float aGlyph;
  attribute float aSize;
  attribute float aPhase;

  uniform float uTime;
  uniform float uPixelRatio;

  varying float vGlyph;
  varying float vAlpha;

  void main() {
    vGlyph = aGlyph;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.0, -mvPos.z);
    vAlpha = clamp(0.32 + 0.48 * sin(uTime * 1.6 + aPhase) * 0.5 + 0.25, 0.14, 0.9);
    gl_PointSize = aSize * uPixelRatio * (270.0 / dist);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const DUST_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uGlyphAtlas;
  uniform vec2 uAtlasGrid;
  uniform vec3 uColor;

  varying float vGlyph;
  varying float vAlpha;

  void main() {
    float col = mod(vGlyph, uAtlasGrid.x);
    float row = floor(vGlyph / uAtlasGrid.x);
    vec2 uv = (vec2(col, row) + mix(vec2(0.06), vec2(0.94), gl_PointCoord)) / uAtlasGrid;
    float a = texture2D(uGlyphAtlas, uv).r;
    if (a < 0.12) discard;
    gl_FragColor = vec4(uColor * 1.38, a * vAlpha);
  }
`;

export const RoseCanvas = forwardRef<RoseCanvasHandle, RoseCanvasProps>(function RoseCanvas(
  { mode, palette, message, buildProgress, autoOrbit, onStatsReady, onDoubleClickRose },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const modeRef = useRef(mode);
  const paletteRef = useRef(palette);
  const buildRef = useRef(buildProgress);
  const autoOrbitRef = useRef(autoOrbit);
  const messageRef = useRef(message);

  const sceneApiRef = useRef<{
    resetView: () => void;
    scatterPetals: () => void;
    captureSnapshot: () => string | null;
    updateMessageGlyphs: (msg: string) => void;
    updatePaletteUniforms: (pal: PalettePreset) => void;
    updateModeUniforms: (m: RenderMode) => void;
  } | null>(null);

  modeRef.current = mode;
  paletteRef.current = palette;
  buildRef.current = buildProgress;
  autoOrbitRef.current = autoOrbit;
  messageRef.current = message;

  useImperativeHandle(ref, () => ({
    resetView: () => sceneApiRef.current?.resetView(),
    scatterPetals: () => sceneApiRef.current?.scatterPetals(),
    captureSnapshot: () => sceneApiRef.current?.captureSnapshot() ?? null,
  }));

  useEffect(() => {
    sceneApiRef.current?.updateMessageGlyphs(message);
  }, [message]);

  useEffect(() => {
    sceneApiRef.current?.updatePaletteUniforms(palette);
  }, [palette]);

  useEffect(() => {
    sceneApiRef.current?.updateModeUniforms(mode);
  }, [mode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser context.');
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('Graphics context paused. Reload to restore 3D sculpture.');
    };
    const handleContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(
      36,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      60
    );
    const defaultCamPos = new THREE.Vector3(0.45, 1.38, 4.95);
    const defaultTarget = new THREE.Vector3(0, -0.32, 0);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultTarget);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.minDistance = 2.0;
    controls.maxDistance = 10.0;
    controls.maxPolarAngle = Math.PI * 0.88;
    controls.minPolarAngle = 0.15;
    controls.autoRotate = autoOrbitRef.current;
    controls.autoRotateSpeed = 0.65;
    controls.update();

    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      0.44,
      0.55,
      0.74
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    let glyphAtlas = createGlyphAtlasTexture();
    const petalTex = createPetalTexture();

    const roseGroup = new THREE.Group();
    scene.add(roseGroup);

    const letterData = buildRoseLettersData();
    const letterGeo = createLetterQuadGeometry();

    const aBuildOrder = new THREE.InstancedBufferAttribute(letterData.buildOrder, 1);
    const aMatType = new THREE.InstancedBufferAttribute(letterData.materialType, 1);
    const aRandom = new THREE.InstancedBufferAttribute(letterData.randomSeed, 1);

    const glyphIndices = new Float32Array(letterData.count);
    const wordTints = new Float32Array(letterData.count);
    const seqData = letterData.seqIndex;

    const fillTokens = (msg: string) => {
      const tokens = buildMessageTokenSequence(msg);
      let wordToggle = 0;
      const wordMap = new Int32Array(tokens.length);
      for (let t = 0; t < tokens.length; t++) {
        wordMap[t] = wordToggle;
        if (tokens[t].isWordBreakAfter) wordToggle = 1 - wordToggle;
      }

      for (let i = 0; i < letterData.count; i++) {
        const s = seqData[i];
        const idx = s % tokens.length;
        glyphIndices[i] = tokens[idx].glyphIndex;
        wordTints[i] = wordMap[idx];
      }
    };
    fillTokens(messageRef.current);

    const aGlyphIndex = new THREE.InstancedBufferAttribute(glyphIndices, 1);
    const aWordTint = new THREE.InstancedBufferAttribute(wordTints, 1);

    letterGeo.setAttribute('aBuildOrder', aBuildOrder);
    letterGeo.setAttribute('aMatType', aMatType);
    letterGeo.setAttribute('aRandom', aRandom);
    letterGeo.setAttribute('aGlyphIndex', aGlyphIndex);
    letterGeo.setAttribute('aWordTint', aWordTint);

    const initialPal = PALETTE_PRESETS[paletteRef.current];
    const modeToFloat = (m: RenderMode) => (m === 'letters' ? 0 : m === 'hybrid' ? 1 : 2);

    const letterMaterial = new THREE.ShaderMaterial({
      vertexShader: LETTER_VERTEX_SHADER,
      fragmentShader: LETTER_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: true,
      alphaTest: 0.1,
      side: THREE.DoubleSide,
      uniforms: {
        uGlyphAtlas: { value: glyphAtlas },
        uAtlasGrid: { value: new THREE.Vector2(ATLAS_COLS, ATLAS_ROWS) },
        uBuildProgress: { value: buildRef.current },
        uTime: { value: 0 },
        uMode: { value: modeToFloat(modeRef.current) },
        uLetterDeep: { value: new THREE.Color(initialPal.letterDeep) },
        uLetterMid: { value: new THREE.Color(initialPal.letterMid) },
        uLetterBright: { value: new THREE.Color(initialPal.letterBright) },
        uLetterHighlight: { value: new THREE.Color(initialPal.letterHighlight) },
        uLetterGlow: { value: new THREE.Color(initialPal.letterGlow) },
        uStemDeep: { value: new THREE.Color(initialPal.stemDeep) },
        uStemBright: { value: new THREE.Color(initialPal.stemBright) },
        uCursorWorld: { value: new THREE.Vector3(0, 0, 0) },
        uCursorActive: { value: 0 },
      },
    });

    const lettersMesh = new THREE.InstancedMesh(letterGeo, letterMaterial, letterData.count);
    const tmpMat = new THREE.Matrix4();
    for (let i = 0; i < letterData.count; i++) {
      tmpMat.fromArray(letterData.matrices, i * 16);
      lettersMesh.setMatrixAt(i, tmpMat);
    }
    lettersMesh.instanceMatrix.needsUpdate = true;
    lettersMesh.frustumCulled = false;
    roseGroup.add(lettersMesh);

    // Velvet Petal Surface Mesh (visible in 'hybrid' and 'petals' modes; hidden in 'letters' mode)
    const petalSurfaceGeo = createRosePetalSurfaceGeometry();
    const petalSurfaceMaterial = new THREE.ShaderMaterial({
      vertexShader: PETAL_SURFACE_VERTEX,
      fragmentShader: PETAL_SURFACE_FRAGMENT,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uBuildProgress: { value: buildRef.current },
        uMode: { value: modeToFloat(modeRef.current) },
        uPetalDeep: { value: new THREE.Color(initialPal.petalDeep) },
        uPetalBright: { value: new THREE.Color(initialPal.petalBright) },
        uLetterGlow: { value: new THREE.Color(initialPal.letterGlow) },
        uCursorWorld: { value: new THREE.Vector3(0, 0, 0) },
        uCursorActive: { value: 0 },
      },
    });

    const petalSurfaceMesh = new THREE.Mesh(petalSurfaceGeo, petalSurfaceMaterial);
    petalSurfaceMesh.scale.setScalar(0.994);
    petalSurfaceMesh.visible = modeRef.current !== 'letters';
    roseGroup.add(petalSurfaceMesh);

    // Lighting for floating 3D petals
    const ambientLight = new THREE.AmbientLight('#ffe4e8', 0.48);
    scene.add(ambientLight);
    const keyLight = new THREE.DirectionalLight('#fff0f2', 1.7);
    keyLight.position.set(-2.5, 4.0, 3.2);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#ff2a55', 1.35);
    rimLight.position.set(3.2, 1.2, -3.0);
    scene.add(rimLight);

    // Floating 3D Swirling Rose Petals
    const FLOATING_PETAL_COUNT = 110;
    const floatingPetalGeo = createFloatingPetalGeometry();
    const floatingPetalMat = new THREE.MeshStandardMaterial({
      map: petalTex,
      color: new THREE.Color(initialPal.petalBright),
      emissive: new THREE.Color(initialPal.letterDeep),
      emissiveIntensity: 0.45,
      roughness: 0.42,
      metalness: 0.08,
      transparent: true,
      alphaTest: 0.1,
      side: THREE.DoubleSide,
    });
    const floatingPetals = new THREE.InstancedMesh(
      floatingPetalGeo,
      floatingPetalMat,
      FLOATING_PETAL_COUNT
    );
    floatingPetals.frustumCulled = false;
    scene.add(floatingPetals);

    const petalStates: FloatingPetalState[] = [];
    for (let i = 0; i < FLOATING_PETAL_COUNT; i++) {
      petalStates.push({
        angle: Math.random() * Math.PI * 2,
        radius: 0.95 + Math.random() * 2.1,
        y: -2.0 + Math.random() * 3.8,
        speedY: 0.08 + Math.random() * 0.14,
        speedAngle: (0.14 + Math.random() * 0.2) * (Math.random() > 0.5 ? 1 : -1),
        rotX: Math.random() * Math.PI * 2,
        rotY: Math.random() * Math.PI * 2,
        rotZ: Math.random() * Math.PI * 2,
        spinX: (Math.random() - 0.5) * 0.9,
        spinY: (Math.random() - 0.5) * 1.1,
        spinZ: (Math.random() - 0.5) * 0.7,
        scale: 0.48 + Math.random() * 0.82,
        burstVel: new THREE.Vector3(),
        burstLife: 0,
      });
    }

    // Floating "I LOVE YOU" Letter Dust
    const DUST_COUNT = 220;
    const dustPositions = new Float32Array(DUST_COUNT * 3);
    const dustGlyphs = new Float32Array(DUST_COUNT);
    const dustSizes = new Float32Array(DUST_COUNT);
    const dustPhases = new Float32Array(DUST_COUNT);
    const dustBase: Array<{ angle: number; rad: number; y: number; speedY: number; speedA: number }> = [];
    const dustTokens = buildMessageTokenSequence(messageRef.current);

    for (let i = 0; i < DUST_COUNT; i++) {
      const angle = Math.random() * Math.PI * 2;
      const rad = 0.65 + Math.random() * 2.6;
      const y = -2.2 + Math.random() * 4.2;
      dustBase.push({
        angle,
        rad,
        y,
        speedY: 0.06 + Math.random() * 0.1,
        speedA: 0.08 + Math.random() * 0.14,
      });
      dustPositions[i * 3] = Math.cos(angle) * rad;
      dustPositions[i * 3 + 1] = y;
      dustPositions[i * 3 + 2] = Math.sin(angle) * rad;
      dustGlyphs[i] = dustTokens[i % dustTokens.length].glyphIndex;
      dustSizes[i] = 0.16 + Math.random() * 0.18;
      dustPhases[i] = Math.random() * Math.PI * 2;
    }

    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    dustGeo.setAttribute('aGlyph', new THREE.BufferAttribute(dustGlyphs, 1));
    dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSizes, 1));
    dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhases, 1));

    const dustMat = new THREE.ShaderMaterial({
      vertexShader: DUST_VERTEX_SHADER,
      fragmentShader: DUST_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uGlyphAtlas: { value: glyphAtlas },
        uAtlasGrid: { value: new THREE.Vector2(ATLAS_COLS, ATLAS_ROWS) },
        uColor: { value: new THREE.Color(initialPal.letterGlow) },
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
      },
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);

    onStatsReady?.({
      letterCount: letterData.count,
      petalCount: 28,
      floatingPetalCount: FLOATING_PETAL_COUNT,
    });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        const refreshed = createGlyphAtlasTexture();
        const old = glyphAtlas;
        glyphAtlas = refreshed;
        letterMaterial.uniforms.uGlyphAtlas.value = refreshed;
        dustMat.uniforms.uGlyphAtlas.value = refreshed;
        old.dispose();
      });
    }

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(99, 99);
    const targetCursorWorld = new THREE.Vector3();
    const smoothCursorWorld = new THREE.Vector3();
    let targetCursorActive = 0;
    let smoothCursorActive = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(petalSurfaceMesh, false);
      if (hits.length > 0) {
        targetCursorWorld.copy(hits[0].point);
        targetCursorActive = 1;
      } else {
        targetCursorActive = 0;
      }
    };

    const handlePointerLeave = () => {
      targetCursorActive = 0;
    };

    const handleDblClick = () => {
      onDoubleClickRose?.();
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);
    renderer.domElement.addEventListener('dblclick', handleDblClick);

    sceneApiRef.current = {
      resetView: () => {
        camera.position.copy(defaultCamPos);
        controls.target.copy(defaultTarget);
        controls.update();
      },
      scatterPetals: () => {
        for (let i = 0; i < FLOATING_PETAL_COUNT; i++) {
          const st = petalStates[i];
          if (i % 2 === 0 || st.burstLife <= 0.1) {
            const theta = Math.random() * Math.PI * 2;
            const speed = 1.4 + Math.random() * 2.2;
            st.angle = theta;
            st.radius = 0.25 + Math.random() * 0.45;
            st.y = -0.05 + Math.random() * 0.7;
            st.burstVel.set(
              Math.cos(theta) * speed,
              0.7 + Math.random() * 1.4,
              Math.sin(theta) * speed
            );
            st.burstLife = 1.0;
          }
        }
      },
      captureSnapshot: () => {
        composer.render();
        return renderer.domElement.toDataURL('image/png');
      },
      updateMessageGlyphs: (msg: string) => {
        const tokens = buildMessageTokenSequence(msg);
        let wordToggle = 0;
        const wordMap = new Int32Array(tokens.length);
        for (let t = 0; t < tokens.length; t++) {
          wordMap[t] = wordToggle;
          if (tokens[t].isWordBreakAfter) wordToggle = 1 - wordToggle;
        }
        for (let i = 0; i < letterData.count; i++) {
          const s = seqData[i];
          const idx = s % tokens.length;
          glyphIndices[i] = tokens[idx].glyphIndex;
          wordTints[i] = wordMap[idx];
        }
        aGlyphIndex.needsUpdate = true;
        aWordTint.needsUpdate = true;

        for (let i = 0; i < DUST_COUNT; i++) {
          dustGlyphs[i] = tokens[i % tokens.length].glyphIndex;
        }
        (dustGeo.attributes.aGlyph as THREE.BufferAttribute).needsUpdate = true;
      },
      updatePaletteUniforms: (palKey: PalettePreset) => {
        const p = PALETTE_PRESETS[palKey];
        letterMaterial.uniforms.uLetterDeep.value.set(p.letterDeep);
        letterMaterial.uniforms.uLetterMid.value.set(p.letterMid);
        letterMaterial.uniforms.uLetterBright.value.set(p.letterBright);
        letterMaterial.uniforms.uLetterHighlight.value.set(p.letterHighlight);
        letterMaterial.uniforms.uLetterGlow.value.set(p.letterGlow);
        letterMaterial.uniforms.uStemDeep.value.set(p.stemDeep);
        letterMaterial.uniforms.uStemBright.value.set(p.stemBright);

        petalSurfaceMaterial.uniforms.uPetalDeep.value.set(p.petalDeep);
        petalSurfaceMaterial.uniforms.uPetalBright.value.set(p.petalBright);
        petalSurfaceMaterial.uniforms.uLetterGlow.value.set(p.letterGlow);

        floatingPetalMat.color.set(p.petalBright);
        floatingPetalMat.emissive.set(p.letterDeep);
        dustMat.uniforms.uColor.value.set(p.letterGlow);
        rimLight.color.set(p.letterBright);
      },
      updateModeUniforms: (m: RenderMode) => {
        const val = modeToFloat(m);
        letterMaterial.uniforms.uMode.value = val;
        petalSurfaceMaterial.uniforms.uMode.value = val;
        petalSurfaceMesh.visible = m !== 'letters';
      },
    };

    const resize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(nextDpr);
      renderer.setSize(w, h);
      composer.setSize(w, h);
      bloomPass.setSize(w, h);
      dustMat.uniforms.uPixelRatio.value = nextDpr;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const petalDummy = new THREE.Object3D();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (!prefersReducedMotion) {
        elapsed += dt;
      }

      controls.autoRotate = autoOrbitRef.current && !prefersReducedMotion;
      controls.update();

      letterMaterial.uniforms.uTime.value = elapsed;
      letterMaterial.uniforms.uBuildProgress.value = buildRef.current;
      petalSurfaceMaterial.uniforms.uTime.value = elapsed;
      petalSurfaceMaterial.uniforms.uBuildProgress.value = buildRef.current;
      dustMat.uniforms.uTime.value = elapsed;

      smoothCursorWorld.lerp(targetCursorWorld, 0.14);
      smoothCursorActive += (targetCursorActive - smoothCursorActive) * 0.14;
      letterMaterial.uniforms.uCursorWorld.value.copy(smoothCursorWorld);
      letterMaterial.uniforms.uCursorActive.value = smoothCursorActive;
      petalSurfaceMaterial.uniforms.uCursorWorld.value.copy(smoothCursorWorld);
      petalSurfaceMaterial.uniforms.uCursorActive.value = smoothCursorActive;

      const activePetalFactor = THREE.MathUtils.smoothstep(buildRef.current, 0.2, 0.85);
      for (let i = 0; i < FLOATING_PETAL_COUNT; i++) {
        const st = petalStates[i];
        if (!prefersReducedMotion) {
          if (st.burstLife > 0.01) {
            st.burstLife = Math.max(0, st.burstLife - dt * 0.42);
            st.radius += st.burstVel.x * dt * 0.5;
            st.y += st.burstVel.y * dt;
            st.angle += st.speedAngle * dt * 2.2;
            st.burstVel.multiplyScalar(0.97);
          } else {
            st.angle += st.speedAngle * dt;
            st.y += st.speedY * dt;
            if (st.y > 2.1) {
              st.y = -2.1;
              st.radius = 0.9 + Math.random() * 2.0;
            }
          }
          st.rotX += st.spinX * dt;
          st.rotY += st.spinY * dt;
          st.rotZ += st.spinZ * dt;
        }

        const radialWave = st.radius + Math.sin(elapsed * 0.8 + i) * 0.12;
        petalDummy.position.set(
          Math.cos(st.angle) * radialWave,
          st.y,
          Math.sin(st.angle) * radialWave
        );
        petalDummy.rotation.set(st.rotX, st.rotY, st.rotZ);
        const s = st.scale * activePetalFactor * (1 + st.burstLife * 0.35);
        petalDummy.scale.setScalar(s);
        petalDummy.updateMatrix();
        floatingPetals.setMatrixAt(i, petalDummy.matrix);
      }
      floatingPetals.instanceMatrix.needsUpdate = true;

      if (!prefersReducedMotion) {
        const posAttr = dustGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < DUST_COUNT; i++) {
          const d = dustBase[i];
          d.angle += d.speedA * dt;
          d.y += d.speedY * dt;
          if (d.y > 2.2) d.y = -2.2;
          const r = d.rad + Math.sin(elapsed * 0.6 + i) * 0.1;
          posAttr.setXYZ(i, Math.cos(d.angle) * r, d.y, Math.sin(d.angle) * r);
        }
        posAttr.needsUpdate = true;
      }

      composer.render();
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      renderer.domElement.removeEventListener('dblclick', handleDblClick);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      controls.dispose();
      composer.dispose();
      letterGeo.dispose();
      letterMaterial.dispose();
      petalSurfaceGeo.dispose();
      petalSurfaceMaterial.dispose();
      floatingPetalGeo.dispose();
      floatingPetalMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      glyphAtlas.dispose();
      petalTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[#090206] text-rose-100 p-8 text-center">
        <div className="max-w-md space-y-3 border border-rose-500/20 bg-black/50 p-6 rounded-xl">
          <h2 className="font-display text-2xl font-semibold text-rose-200">
            3D Rose Renderer Unavailable
          </h2>
          <p className="text-sm text-rose-100/75">{webglError}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      aria-label="Interactive 3D Crimson Letter Rose sculpture"
    />
  );
});
