import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CAMERA_KEYS, HEADLIGHT_OPTIONS } from '../data/studioContent.js';

const TARGET_CAR_LENGTH = 4.6;
const TARGET_WIDTH_COVERAGE = 0.58;
const STREAMLINE_COUNT = 22;
const WAVE_BAR_COUNT = 28;

const FOCUS_PRESETS = {
  doors: {
    pos: [-4.1, 1.85, -1.6],
    look: [-0.7, 1.05, -0.15],
    explode: 0.72,
    label: 'SCISSOR DOORS',
  },
  bay: {
    pos: [3.2, 2.35, 3.85],
    look: [0, 1.05, 1.1],
    explode: 0.88,
    label: 'V12 BAY & AERO',
  },
  optics: {
    pos: [-2.2, 1.05, -4.4],
    look: [0, 0.72, -1.9],
    explode: 0.92,
    label: 'LED OPTICS',
  },
  wheels: {
    pos: [3.85, 1.12, -2.95],
    look: [1.35, 0.56, -1.1],
    explode: 1.0,
    label: 'WHEEL STACKS',
  },
};

const DISASSEMBLY_PIN_ANCHORS = [
  { pos: new THREE.Vector3(-1.35, 1.32, -0.35), offset: [-68, -42] },
  { pos: new THREE.Vector3(0, 1.48, 1.25), offset: [58, -44] },
  { pos: new THREE.Vector3(0.75, 0.72, -2.55), offset: [62, 34] },
  { pos: new THREE.Vector3(2.45, 0.56, -1.25), offset: [42, 42] },
];

const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const lerp = THREE.MathUtils.lerp;
const easeSmooth = (t) => t * t * (3 - 2 * t);
const easeInOutCubic = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

function getHeadlightColors(colorId) {
  return HEADLIGHT_OPTIONS.find((opt) => opt.id === colorId) || HEADLIGHT_OPTIONS[1];
}

function disposeObjectTree(root) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        materials.add(mat);
        for (const value of Object.values(mat)) {
          if (value && value.isTexture) textures.add(value);
        }
      }
    }
  });
  for (const tex of textures) tex.dispose();
  for (const mat of materials) mat.dispose();
  for (const geo of geometries) geo.dispose();
}

function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(256, 256, 24, 256, 256, 244);
  grad.addColorStop(0, 'rgba(0,0,0,0.92)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.54)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  return new THREE.CanvasTexture(c);
}

function createGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 2, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.2, 'rgba(255,255,255,0.62)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function buildSoftboxEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b0e14);

  const bright = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const cool = new THREE.MeshBasicMaterial({ color: 0xd0d8e8 });

  for (const [x, y, z, w, h] of [
    [-2.4, 5.4, 0, 0.8, 13],
    [0, 5.9, 0, 1.1, 13],
    [2.4, 5.4, 0, 0.8, 13],
  ]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, h), bright);
    strip.position.set(x, y, z);
    strip.rotation.x = Math.PI / 2;
    envScene.add(strip);
  }
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.0), cool);
    panel.position.set(side * 7.6, 2.2, 0);
    panel.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
    envScene.add(panel);
  }
  const frontPanel = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.2), cool);
  frontPanel.position.set(0, 2.6, 8.2);
  frontPanel.rotation.y = Math.PI;
  envScene.add(frontPanel);

  const rt = pmrem.fromScene(envScene, 0.04);
  disposeObjectTree(envScene);
  pmrem.dispose();
  return rt;
}

function buildWindStreamlines() {
  const group = new THREE.Group();
  const ribbons = [];
  for (let i = 0; i < STREAMLINE_COUNT; i++) {
    const lane = i / (STREAMLINE_COUNT - 1);
    const zOffset = (lane - 0.5) * 3.1;
    const baseHeight = 0.25 + (((i * 37) % 100) / 100) * 1.45;
    const phase = (i * 1.73) % (Math.PI * 2);
    const speed = 1.6 + ((i * 23) % 10) * 0.14;

    const pts = [];
    for (let s = 0; s <= 32; s++) {
      const x = lerp(-5.8, 5.8, s / 32);
      const hump =
        Math.exp(-Math.pow((x - 0.1) / 2.2, 2)) *
        Math.max(0.18, 1.38 - baseHeight * 0.45) *
        Math.exp(-Math.abs(zOffset) * 0.28);
      pts.push(new THREE.Vector3(x, baseHeight + hump, zOffset));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 28, 0.004 + (i % 4 === 0 ? 0.003 : 0), 4, false);
    const indexCount = geo.index ? geo.index.count : geo.attributes.position.count;
    const mat = new THREE.MeshBasicMaterial({
      color: i % 5 === 0 ? 0xffffff : 0xb4b8c2,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);
    ribbons.push({ mesh, mat, indexCount, phase, speed });
  }
  return { group, ribbons };
}

function splitMeshLeftRight(mesh, toLocalMatrix) {
  const geo = mesh.geometry;
  const posAttr = geo.attributes.position;
  if (!posAttr) return null;

  const index = geo.index;
  const triCount = index ? index.count / 3 : posAttr.count / 3;
  const leftIdx = [];
  const rightIdx = [];
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

    vA.fromBufferAttribute(posAttr, i0).applyMatrix4(toLocalMatrix);
    vB.fromBufferAttribute(posAttr, i1).applyMatrix4(toLocalMatrix);
    vC.fromBufferAttribute(posAttr, i2).applyMatrix4(toLocalMatrix);
    const cx = (vA.x + vB.x + vC.x) / 3;

    if (cx < 0) leftIdx.push(i0, i1, i2);
    else rightIdx.push(i0, i1, i2);
  }

  if (leftIdx.length === 0 || rightIdx.length === 0) {
    return { singleSide: leftIdx.length > 0 ? -1 : 1 };
  }

  const makeHalf = (indices) => {
    const halfGeo = geo.clone();
    halfGeo.setIndex(indices);
    const halfMesh = new THREE.Mesh(halfGeo, mesh.material);
    halfMesh.position.copy(mesh.position);
    halfMesh.quaternion.copy(mesh.quaternion);
    halfMesh.scale.copy(mesh.scale);
    return halfMesh;
  };
  return { left: makeHalf(leftIdx), right: makeHalf(rightIdx) };
}

function getWheelExplodeOffset(matName) {
  if (/^Caliper/i.test(matName)) return 0.3;
  if (/^rotors/i.test(matName)) return 0.78;
  if (/^(front_tires|rear_tires)/i.test(matName)) return 1.32;
  return 1.94;
}

function createFloorDial() {
  const group = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  for (const r of [2.4, 3.5, 4.9]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.015, 96), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    group.add(ring);
  }
  const tickPts = [
    new THREE.Vector3(-5.8, 0.003, 0),
    new THREE.Vector3(5.8, 0.003, 0),
    new THREE.Vector3(0, 0.003, -5.8),
    new THREE.Vector3(0, 0.003, 5.8),
  ];
  for (let deg = 0; deg < 360; deg += 15) {
    const rad = THREE.MathUtils.degToRad(deg);
    const inner = deg % 45 === 0 ? 3.2 : 3.36;
    tickPts.push(
      new THREE.Vector3(Math.cos(rad) * inner, 0.003, Math.sin(rad) * inner),
      new THREE.Vector3(Math.cos(rad) * 3.5, 0.003, Math.sin(rad) * 3.5)
    );
  }
  group.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(tickPts),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14 })
    )
  );
  return { group, ringMat };
}

/**
 * Single shared WebGLRenderer + single lambo.glb GPU instance driving ALL 4 3D sections
 * (Hero Studio, Story Wind-Tunnel/Dyno, Exploded Disassembly, and Infinite Tunnel Footer)
 * using scissor/viewport clipping — 4x less VRAM, 1x network download, 1x shader compile.
 */
export default function SharedCarStage({
  modelUrl = '/lambo.glb',
  customization,
  autoTour,
  customizerPinned,
  onStopAutoTour,
  onLoadState,
  heroRefs,
  slotsRef,
}) {
  const canvasRef = useRef(null);

  const propsRef = useRef({
    customization,
    autoTour,
    customizerPinned,
    onStopAutoTour,
    onLoadState,
    heroRefs,
  });
  propsRef.current = {
    customization,
    autoTour,
    customizerPinned,
    onStopAutoTour,
    onLoadState,
    heroRefs,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let disposed = false;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.24;
    renderer.autoClear = false;

    const onContextLost = (e) => {
      e.preventDefault();
      propsRef.current.onLoadState?.({ error: 'WebGL context lost — reload to restore' });
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);

    // One shared softbox PMREM environment across Hero, Story & Disassembly
    const softboxEnvRT = buildSoftboxEnvironment(renderer);
    const shadowTex = createContactShadowTexture();
    const glowTex = createGlowTexture();

    // =========================================================================
    // SHARED RIG: Holds the ONE single loaded lambo.glb instance
    // =========================================================================
    const carRig = new THREE.Group();
    const bodyPivot = new THREE.Group();
    carRig.add(bodyPivot);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 5.5),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.008;
    carRig.add(shadowPlane);

    // Optional Hero carbon aero mods
    const carbonMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#14161a'),
      metalness: 0.45,
      roughness: 0.34,
      clearcoat: 0.65,
      clearcoatRoughness: 0.2,
    });
    const gtWingGroup = new THREE.Group();
    gtWingGroup.visible = false;
    gtWingGroup.scale.y = 0.01;
    bodyPivot.add(gtWingGroup);

    const aeroSplitterGroup = new THREE.Group();
    aeroSplitterGroup.visible = false;
    aeroSplitterGroup.scale.z = 0.01;
    bodyPivot.add(aeroSplitterGroup);

    const fenderAnchor = new THREE.Object3D();
    bodyPivot.add(fenderAnchor);

    // Shared 4-corner light halos (front faces -Z, rear faces +Z inside bodyPivot)
    const haloGroup = new THREE.Group();
    bodyPivot.add(haloGroup);
    const halos = [];
    for (const end of ['front', 'rear']) {
      for (const side of [-1, 1]) {
        const haloMat = new THREE.SpriteMaterial({
          map: glowTex,
          color: new THREE.Color('#ff1e1e'),
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(haloMat);
        sprite.scale.set(0.95, 0.54, 1);
        haloGroup.add(sprite);
        halos.push({ sprite, mat: haloMat, side, end });
      }
    }

    const carHandles = {
      loaded: false,
      length: TARGET_CAR_LENGTH,
      height: 1.18,
      axleY: 0.34,
      axleZFront: -1.4,
      axleZRear: 1.2,
      frontOpticZ: -1.8,
      rearOpticZ: 2.1,
      bodyPaint: [],
      glassMats: [],
      wheelMats: [],
      caliperMats: [],
      lightMats: [],
      lensGlassMats: [],
      bones: {
        doorLeft: null,
        doorRight: null,
        bonnet: null,
        boot: null,
        wing: null,
        headlightGlass: null,
        taillightGlass: null,
        exhaust: null,
        windows: null,
      },
      rest: {},
      wheelParts: [], // { obj, basePos, side, dist, liftY, spins, radius }
    };

    const applyCustomization = (mods, useTunnelEnv = false) => {
      if (!carHandles.loaded) return;

      const tunnelTex = useTunnelEnv ? cubeTarget.texture : null;
      for (const entry of carHandles.bodyPaint) {
        const { mat, original } = entry;
        if (mods.paint === 'original') mat.color.copy(original.color);
        else mat.color.set(mods.paint);

        if (mods.finish === 'satin') {
          mat.roughness = 0.36;
          if ('clearcoat' in mat) {
            mat.clearcoat = 0.25;
            mat.clearcoatRoughness = 0.35;
          }
        } else if (mods.paint === 'original') {
          mat.roughness = original.roughness;
          if ('clearcoat' in mat) {
            mat.clearcoat = original.clearcoat;
            mat.clearcoatRoughness = original.clearcoatRoughness;
          }
        } else {
          mat.roughness = 0.14;
          if ('clearcoat' in mat) {
            mat.clearcoat = 1.0;
            mat.clearcoatRoughness = 0.06;
          }
        }
        if (mat.envMap !== tunnelTex) {
          mat.envMap = tunnelTex;
          mat.envMapIntensity = useTunnelEnv ? 1.45 : 1.0;
          mat.needsUpdate = true;
        }
      }

      for (const m of carHandles.glassMats) {
        if (m.envMap !== tunnelTex) {
          m.envMap = tunnelTex;
          m.envMapIntensity = useTunnelEnv ? 1.6 : 1.0;
          m.needsUpdate = true;
        }
      }

      for (const entry of carHandles.wheelMats) {
        if (mods.wheelColor === 'original') entry.mat.color.copy(entry.original.color);
        else entry.mat.color.set(mods.wheelColor);
        if (entry.mat.envMap !== tunnelTex) {
          entry.mat.envMap = tunnelTex;
          entry.mat.envMapIntensity = useTunnelEnv ? 1.25 : 1.0;
          entry.mat.needsUpdate = true;
        }
      }

      for (const entry of carHandles.caliperMats) {
        if (mods.caliperColor === 'original') entry.mat.color.copy(entry.original.color);
        else entry.mat.color.set(mods.caliperColor);
      }

      const hl = getHeadlightColors(mods.headlightColor);
      for (const entry of carHandles.lightMats) {
        if (entry.mat.emissive) entry.mat.emissive.set(hl.emissive);
      }
      for (const entry of carHandles.lensGlassMats) {
        if (entry.mat.emissive) entry.mat.emissive.set(hl.emissive);
      }
      for (const h of halos) {
        h.mat.color.set(hl.halo);
      }
    };

    const resetCarPose = () => {
      carRig.position.set(0, 0, 0);
      carRig.rotation.set(0, 0, 0);
      carRig.scale.set(1, 1, 1);
      bodyPivot.position.set(0, 0, 0);
      bodyPivot.rotation.set(0, 0, 0);
      shadowPlane.visible = true;
      gtWingGroup.visible = false;
      aeroSplitterGroup.visible = false;

      for (const key of Object.keys(carHandles.bones)) {
        const bone = carHandles.bones[key];
        const rest = carHandles.rest[key];
        if (bone && rest) {
          bone.position.copy(rest.pos);
          bone.quaternion.copy(rest.quat);
        }
      }

      for (const part of carHandles.wheelParts) {
        part.obj.position.copy(part.basePos);
        part.obj.rotation.set(0, 0, 0);
      }
    };

    // =========================================================================
    // SCENE 1: HERO STUDIO (turntable + softbox)
    // =========================================================================
    const heroScene = new THREE.Scene();
    heroScene.environment = softboxEnvRT.texture;
    heroScene.environmentIntensity = 1.0;
    const heroCamera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    heroScene.add(new THREE.HemisphereLight(0xdbeafe, 0x09090b, 0.55));
    const heroKey = new THREE.DirectionalLight(0xffffff, 1.5);
    heroKey.position.set(4, 8, 6);
    heroScene.add(heroKey);
    const heroRim = new THREE.DirectionalLight(0x93c5fd, 0.95);
    heroRim.position.set(-6, 4, -6);
    heroScene.add(heroRim);

    const turntable = new THREE.Mesh(
      new THREE.CylinderGeometry(3.45, 3.6, 0.14, 72),
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#0c0d11'),
        metalness: 0.6,
        roughness: 0.28,
        clearcoat: 0.4,
      })
    );
    turntable.position.y = -0.07;
    heroScene.add(turntable);

    const turntableRing = new THREE.Mesh(
      new THREE.RingGeometry(3.41, 3.46, 96),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
      })
    );
    turntableRing.rotation.x = -Math.PI / 2;
    turntableRing.position.y = 0.004;
    heroScene.add(turntableRing);

    // =========================================================================
    // SCENE 2: STORY PAGES (Monochrome Studio Wind-Tunnel -> Crimson Dyno)
    // =========================================================================
    const storyScene = new THREE.Scene();
    storyScene.environment = softboxEnvRT.texture;
    storyScene.environmentIntensity = 1.15;
    const storyCamera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    storyScene.add(new THREE.HemisphereLight(0xf4f4f5, 0x09090b, 0.78));
    const storyKey = new THREE.DirectionalLight(0xffffff, 2.2);
    storyKey.position.set(5, 8, 7);
    storyScene.add(storyKey);
    const storyRim = new THREE.DirectionalLight(0xe4e4e7, 1.4);
    storyRim.position.set(-7, 4.5, -5);
    storyScene.add(storyRim);
    const storyAccent = new THREE.PointLight(0xffffff, 1.2, 14, 1.8);
    storyAccent.position.set(0, 2.4, -3.6);
    storyScene.add(storyAccent);

    const storyRingOuter = new THREE.Mesh(
      new THREE.RingGeometry(2.85, 2.868, 96),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    storyRingOuter.rotation.x = -Math.PI / 2;
    storyRingOuter.position.y = 0.01;
    storyScene.add(storyRingOuter);

    const storyRingInner = new THREE.Mesh(
      new THREE.RingGeometry(2.25, 2.262, 96),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.07,
        side: THREE.DoubleSide,
      })
    );
    storyRingInner.rotation.x = -Math.PI / 2;
    storyRingInner.position.y = 0.008;
    storyScene.add(storyRingInner);

    const wind = buildWindStreamlines();
    storyScene.add(wind.group);

    // =========================================================================
    // SCENE 3: EXPLODED DISASSEMBLY (Dial + Red CAD Axis Lines + V12 Bay Glow)
    // =========================================================================
    const disScene = new THREE.Scene();
    disScene.environment = softboxEnvRT.texture;
    disScene.environmentIntensity = 1.28;
    const disCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    const disCamPos = new THREE.Vector3(0, 1.5, 7.2);
    const disCamLook = new THREE.Vector3(0, 0.65, 0);
    const disTargetPos = new THREE.Vector3();
    const disTargetLook = new THREE.Vector3();

    disScene.add(new THREE.HemisphereLight(0xf4f4f5, 0x09090b, 0.8));
    const disKey = new THREE.DirectionalLight(0xffffff, 2.25);
    disKey.position.set(6, 10, 7);
    disScene.add(disKey);
    const disRedRim = new THREE.DirectionalLight(0xff3838, 1.55);
    disRedRim.position.set(-7, 5, -6);
    disScene.add(disRedRim);
    const disFill = new THREE.DirectionalLight(0xe4e4e7, 1.15);
    disFill.position.set(7, 4, -7);
    disScene.add(disFill);
    const engineBayLight = new THREE.PointLight(0xff2b2b, 0, 6.0, 1.8);
    disScene.add(engineBayLight);

    const floorDial = createFloorDial();
    disScene.add(floorDial.group);

    const guidePositions = new Float32Array(12 * 2 * 3);
    const guideGeo = new THREE.BufferGeometry();
    guideGeo.setAttribute('position', new THREE.BufferAttribute(guidePositions, 3));
    const guideLineMat = new THREE.LineBasicMaterial({
      color: 0xff3b3b,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disScene.add(new THREE.LineSegments(guideGeo, guideLineMat));

    // =========================================================================
    // SCENE 4: INFINITE TUNNEL FOOTER (Instanced Strips + Live 128px CubeCamera)
    // =========================================================================
    const tunnelScene = new THREE.Scene();
    tunnelScene.background = new THREE.Color(0x050506);
    tunnelScene.fog = new THREE.Fog(0x050506, 18, 62);
    const tunnelCamera = new THREE.PerspectiveCamera(50, 1, 0.1, 120);
    tunnelScene.add(new THREE.HemisphereLight(0xffffff, 0x111114, 0.65));
    const tunnelSun = new THREE.DirectionalLight(0xffffff, 1.1);
    tunnelSun.position.set(2, 8, 6);
    tunnelScene.add(tunnelSun);

    const TUNNEL_LEN = 128;
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const dummy = new THREE.Object3D();
    const stripSpecs = [];
    const reflectSpecs = [];
    const laneSpecs = [];
    for (let z = -64; z < 64; z += 4) {
      for (let deg = 10; deg <= 170; deg += 20) {
        const a = (deg * Math.PI) / 180;
        const x = Math.cos(a) * 9;
        const y = Math.sin(a) * 9;
        stripSpecs.push({ x, y, z, rz: a - Math.PI / 2 });
        reflectSpecs.push({ x, y: -y * 0.12 - 0.1, z });
      }
      laneSpecs.push({ x: -3.6, y: 0.01, z });
      laneSpecs.push({ x: 3.6, y: 0.01, z });
    }
    const whiteInst = new THREE.InstancedMesh(
      unitBox,
      new THREE.MeshBasicMaterial({ color: 0xf4f8ff }),
      stripSpecs.length
    );
    const dimInst = new THREE.InstancedMesh(
      unitBox,
      new THREE.MeshBasicMaterial({ color: 0x55585e }),
      reflectSpecs.length
    );
    const yellowInst = new THREE.InstancedMesh(
      unitBox,
      new THREE.MeshBasicMaterial({ color: 0x8a7418 }),
      laneSpecs.length
    );
    tunnelScene.add(whiteInst, dimInst, yellowInst);

    const updateTunnelInstances = (offsetZ) => {
      for (let i = 0; i < stripSpecs.length; i++) {
        const s = stripSpecs[i];
        const z = (((s.z - offsetZ + 64) % TUNNEL_LEN) + TUNNEL_LEN) % TUNNEL_LEN - 64;
        dummy.position.set(s.x, s.y, z);
        dummy.rotation.set(0, 0, s.rz);
        dummy.scale.set(0.14, 0.06, 2.8);
        dummy.updateMatrix();
        whiteInst.setMatrixAt(i, dummy.matrix);

        const r = reflectSpecs[i];
        dummy.position.set(r.x, r.y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.12, 0.01, 2.8);
        dummy.updateMatrix();
        dimInst.setMatrixAt(i, dummy.matrix);
      }
      whiteInst.instanceMatrix.needsUpdate = true;
      dimInst.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < laneSpecs.length; i++) {
        const l = laneSpecs[i];
        const z = (((l.z - offsetZ + 64) % TUNNEL_LEN) + TUNNEL_LEN) % TUNNEL_LEN - 64;
        dummy.position.set(l.x, l.y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.14, 0.01, 2);
        dummy.updateMatrix();
        yellowInst.setMatrixAt(i, dummy.matrix);
      }
      yellowInst.instanceMatrix.needsUpdate = true;
    };
    updateTunnelInstances(0);

    const tunnelRibs = [];
    const ribGeo = new THREE.TorusGeometry(9.2, 0.12, 8, 72, Math.PI);
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x2a2d32, metalness: 0.6, roughness: 0.5 });
    for (let z = -62; z < 64; z += 8) {
      const rib = new THREE.Mesh(ribGeo, ribMat);
      rib.position.z = z;
      tunnelScene.add(rib);
      tunnelRibs.push(rib);
    }

    const tunnelRoad = new THREE.Mesh(
      unitBox,
      new THREE.MeshStandardMaterial({
        color: 0x222326,
        roughness: 0.5,
        metalness: 0.4,
        transparent: true,
        opacity: 0.82,
      })
    );
    tunnelRoad.scale.set(40, 0.02, TUNNEL_LEN);
    tunnelRoad.position.set(0, -0.02, 0);
    tunnelScene.add(tunnelRoad);

    const cubeTarget = new THREE.WebGLCubeRenderTarget(128);
    const cubeCam = new THREE.CubeCamera(0.1, 100, cubeTarget);
    cubeCam.position.y = 1;
    tunnelScene.add(cubeCam);

    // =========================================================================
    // LOAD lambo.glb EXACTLY ONCE INTO GPU MEMORY
    // =========================================================================
    const maxAnisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const loader = new GLTFLoader();
    propsRef.current.onLoadState?.({ progress: 0, loaded: false, error: null });

    loader.load(
      modelUrl,
      (gltf) => {
        if (disposed) {
          disposeObjectTree(gltf.scene);
          return;
        }

        const model = gltf.scene;
        const seenMats = new Set();
        const boneNameMap = {
          door_dside_f_28: 'doorLeft',
          door_pside_f_31: 'doorRight',
          bonnet_56: 'bonnet',
          boot_20: 'boot',
          wing_7_6: 'wing',
          headlight_glass_41: 'headlightGlass',
          taillight_glass_40: 'taillightGlass',
          exhaust_85: 'exhaust',
          windows_59: 'windows',
        };

        model.traverse((child) => {
          const bKey = boneNameMap[child.name];
          if (bKey) {
            carHandles.bones[bKey] = child;
            carHandles.rest[bKey] = {
              pos: child.position.clone(),
              quat: child.quaternion.clone(),
            };
          }

          if (!child.isMesh || !child.material) return;
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const m of mats) {
            if (!m) continue;
            if (m.map) m.map.anisotropy = maxAnisotropy;
            if (m.normalMap) m.normalMap.anisotropy = maxAnisotropy;
            if (m.roughnessMap) m.roughnessMap.anisotropy = maxAnisotropy;
            if (m.metalnessMap) m.metalnessMap.anisotropy = maxAnisotropy;

            if (seenMats.has(m)) continue;
            seenMats.add(m);

            const name = m.name || '';
            const snapshot = {
              color: m.color ? m.color.clone() : new THREE.Color(0xffffff),
              roughness: m.roughness ?? 0.3,
              clearcoat: 'clearcoat' in m ? m.clearcoat : 0,
              clearcoatRoughness: 'clearcoatRoughness' in m ? m.clearcoatRoughness : 0,
              emissiveIntensity: m.emissiveIntensity ?? 0,
            };

            if (/vehicle_generic_smallspecmap_(PRIMARY|SECONDARY)|emc180_SECONDARY/i.test(name)) {
              carHandles.bodyPaint.push({ mat: m, original: snapshot });
            } else if (/glass_1|CAR_GLASS/i.test(name)) {
              carHandles.glassMats.push(m);
            } else if (/^rims_1|^carpaint_rims/i.test(name)) {
              carHandles.wheelMats.push({ mat: m, original: snapshot });
            } else if (/^Caliper/i.test(name)) {
              carHandles.caliperMats.push({ mat: m, original: snapshot });
            } else if (/hltex1_diff/i.test(name)) {
              carHandles.lightMats.push({ mat: m, original: snapshot });
            }
          }
        });

        // Normalize to 4.6 units long, center X/Z, sit tires flush on y = 0 (raw faces -Z)
        model.updateMatrixWorld(true);
        const rawBox = new THREE.Box3().setFromObject(model);
        const rawSize = rawBox.getSize(new THREE.Vector3());
        const scale =
          Math.max(rawSize.x, rawSize.z) > 0
            ? TARGET_CAR_LENGTH / Math.max(rawSize.x, rawSize.z)
            : 1;

        model.scale.setScalar(scale);
        model.updateMatrixWorld(true);
        const scaledBox = new THREE.Box3().setFromObject(model);
        const scaledSize = scaledBox.getSize(new THREE.Vector3());
        const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
        model.position.x -= scaledCenter.x;
        model.position.z -= scaledCenter.z;
        model.position.y -= scaledBox.min.y;
        model.updateMatrixWorld(true);

        carHandles.length = Math.max(scaledSize.x, scaledSize.z);
        carHandles.height = scaledSize.y;
        carHandles.frontOpticZ = -scaledSize.z * 0.4;
        carHandles.rearOpticZ = scaledSize.z * 0.46;

        // Separate front (-Z) & rear (+Z) lens glass clones
        model.traverse((child) => {
          if (!child.isMesh || !child.material || child.material.name !== 'glass_light') return;
          const meshBox = new THREE.Box3().setFromObject(child);
          const meshCenter = meshBox.getCenter(new THREE.Vector3());
          if (meshCenter.z < -scaledSize.z * 0.25 || meshCenter.z > scaledSize.z * 0.3) {
            const cloned = child.material.clone();
            cloned.emissive = new THREE.Color('#ff1a1a');
            cloned.emissiveIntensity = 0;
            child.material = cloned;
            carHandles.lensGlassMats.push({ mat: cloned });
          }
        });

        // Position shared halos & fender leader-line anchor
        const hlX = scaledSize.x * 0.34;
        const hlY = scaledSize.y * 0.54;
        const hlZ = -scaledSize.z * 0.39;
        const tlX = scaledSize.x * 0.3;
        const tlY = scaledSize.y * 0.64;
        const tlZ = scaledSize.z * 0.46;
        halos.forEach(({ sprite, side, end }) => {
          if (end === 'front') sprite.position.set(side * hlX, hlY, hlZ - 0.08);
          else sprite.position.set(side * tlX, tlY, tlZ + 0.08);
        });
        fenderAnchor.position.set(scaledSize.x * 0.42, scaledSize.y * 0.54, -scaledSize.z * 0.28);

        // Optional Hero Carbon GT Wing & Front Splitter
        const wingY = scaledSize.y * 0.94;
        const wingZ = scaledSize.z * 0.44;
        const wingBlade = new THREE.Mesh(
          new THREE.BoxGeometry(scaledSize.x * 0.84, 0.04, 0.34),
          carbonMat
        );
        wingBlade.position.set(0, wingY, wingZ);
        wingBlade.rotation.x = -0.08;
        gtWingGroup.add(wingBlade);
        for (const side of [-1, 1]) {
          const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.34, 0.18), carbonMat);
          pylon.position.set(side * 0.44, wingY - 0.18, wingZ - 0.04);
          gtWingGroup.add(pylon);
          const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.4), carbonMat);
          endplate.position.set(side * scaledSize.x * 0.42, wingY, wingZ);
          gtWingGroup.add(endplate);
        }
        const splitterBlade = new THREE.Mesh(
          new THREE.BoxGeometry(scaledSize.x * 0.92, 0.03, 0.32),
          carbonMat
        );
        splitterBlade.position.set(0, 0.11, -scaledSize.z * 0.47);
        aeroSplitterGroup.add(splitterBlade);

        // Split all non-skinned wheel meshes ONCE into hub-centered Left/Right pivots
        bodyPivot.add(model);
        carRig.updateMatrixWorld(true);
        const invPivot = new THREE.Matrix4().copy(bodyPivot.matrixWorld).invert();

        const wheelMeshes = [];
        model.traverse((child) => {
          if (!child.isMesh || child.isSkinnedMesh || !child.material) return;
          const matName = Array.isArray(child.material)
            ? child.material[0]?.name || ''
            : child.material.name || '';
          if (matName === 'front_tires.001' || matName === 'rear_tires.001') {
            if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
            const toLocal = new THREE.Matrix4().multiplyMatrices(invPivot, child.matrixWorld);
            const b = new THREE.Box3().copy(child.geometry.boundingBox).applyMatrix4(toLocal);
            const c = b.getCenter(new THREE.Vector3());
            if (matName === 'front_tires.001') {
              carHandles.axleZFront = c.z;
              carHandles.axleY = c.y;
            } else {
              carHandles.axleZRear = c.z;
            }
          }
          if (
            /^(Caliper|rotors|front_tires|rear_tires|rear_tires_0|rims_1|carpaint_rims|carpaint_rims_0|ext_plastics|metal|Engexttex1Mtl|redbodylight)(\.001)?$/i.test(
              matName
            )
          ) {
            wheelMeshes.push({ mesh: child, matName });
          }
        });

        for (const { mesh, matName } of wheelMeshes) {
          const parent = mesh.parent;
          if (!parent) continue;
          const toLocal = new THREE.Matrix4().multiplyMatrices(invPivot, mesh.matrixWorld);
          const split = splitMeshLeftRight(mesh, toLocal);
          if (!split) continue;

          const dist = getWheelExplodeOffset(matName);
          const isCaliper = /^Caliper/i.test(matName);
          const liftY = dist > 0.7 ? 0.16 : 0.04;

          const registerHalf = (halfObj, sideSign) => {
            const halfGeo = halfObj.geometry;
            if (!halfGeo.boundingBox) halfGeo.computeBoundingBox();
            const halfToPivot = new THREE.Matrix4().multiplyMatrices(invPivot, halfObj.matrixWorld);
            const halfBox = new THREE.Box3().copy(halfGeo.boundingBox).applyMatrix4(halfToPivot);
            const halfCenter = halfBox.getCenter(new THREE.Vector3());
            const halfSize = halfBox.getSize(new THREE.Vector3());

            const wrap = new THREE.Group();
            wrap.position.copy(halfCenter);
            bodyPivot.add(wrap);
            wrap.updateMatrixWorld(true);
            wrap.attach(halfObj);

            carHandles.wheelParts.push({
              obj: wrap,
              basePos: wrap.position.clone(),
              side: sideSign,
              dist,
              liftY,
              rolls: !isCaliper,
              spinsExplode: dist > 0.7,
              radius: Math.max(0.25, halfSize.y * 0.5),
            });
          };

          if (split.singleSide) {
            registerHalf(mesh, split.singleSide);
          } else {
            parent.add(split.left);
            parent.add(split.right);
            split.left.updateMatrixWorld(true);
            split.right.updateMatrixWorld(true);
            mesh.visible = false;
            registerHalf(split.left, -1);
            registerHalf(split.right, 1);
          }
        }

        carHandles.loaded = true;
        applyCustomization(propsRef.current.customization, false);
        propsRef.current.onLoadState?.({ progress: 100, loaded: true, error: null });
      },
      (event) => {
        if (disposed) return;
        if (event.lengthComputable && event.total > 0) {
          propsRef.current.onLoadState?.({
            progress: Math.min(99, Math.round((event.loaded / event.total) * 100)),
            loaded: false,
            error: null,
          });
        }
      },
      (err) => {
        if (disposed) return;
        console.error('Failed to load lambo.glb:', err);
        propsRef.current.onLoadState?.({
          progress: 0,
          loaded: false,
          error: 'Failed to load lambo.glb',
        });
      }
    );

    // =========================================================================
    // INPUT & RESIZE HANDLERS
    // =========================================================================
    let vw = window.innerWidth;
    let vh = window.innerHeight;
    let cachedSpecsRect = null;
    const updateSpecsRect = () => {
      const el = propsRef.current.heroRefs?.specsCard?.current;
      cachedSpecsRect = el ? el.getBoundingClientRect() : null;
    };
    const resize = () => {
      vw = window.innerWidth;
      vh = Math.max(1, window.innerHeight);
      renderer.setSize(vw, vh, false);
      updateSpecsRect();
    };
    window.addEventListener('resize', resize);
    resize();

    let pointerX = 0;
    let pointerY = 0;
    let smoothPX = 0;
    let smoothPY = 0;
    const onPointerMove = (e) => {
      pointerX = (e.clientX / Math.max(1, vw) - 0.5) * 2;
      pointerY = (e.clientY / Math.max(1, vh) - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const getStudioMaxScroll = () => {
      const track = document.getElementById('scroll-track');
      return Math.max(1, (track ? track.offsetHeight : document.documentElement.scrollHeight) - vh);
    };

    const setScissorRect = (rect, clearOpaqueHex = null) => {
      const left = Math.max(0, Math.floor(rect.left));
      const right = Math.min(vw, Math.ceil(rect.right));
      const top = Math.max(0, Math.floor(rect.top));
      const bottom = Math.min(vh, Math.ceil(rect.bottom));
      const w = right - left;
      const h = bottom - top;
      if (w <= 0 || h <= 0) return null;

      const glY = vh - bottom;
      renderer.setViewport(rect.left, vh - rect.bottom, rect.width, rect.height);
      renderer.setScissor(left, glY, w, h);
      renderer.setScissorTest(true);
      if (clearOpaqueHex !== null) {
        renderer.setClearColor(clearOpaqueHex, 1);
        renderer.clear(true, true, true);
      } else {
        renderer.clearDepth();
      }
      return { width: rect.width, height: rect.height };
    };

    const setLineSegment = (idx, ax, ay, az, bx, by, bz) => {
      const o = idx * 6;
      guidePositions[o] = ax;
      guidePositions[o + 1] = ay;
      guidePositions[o + 2] = az;
      guidePositions[o + 3] = bx;
      guidePositions[o + 4] = by;
      guidePositions[o + 5] = bz;
    };

    // Per-section animated state
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();
    const worldHlPos = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    const worldDir = new THREE.Vector3();
    const localForward = new THREE.Vector3(0, 0, -1);
    const localBackward = new THREE.Vector3(0, 0, 1);
    const axisX = new THREE.Vector3(1, 0, 0);
    const axisZ = new THREE.Vector3(0, 0, 1);
    const deltaQuat = new THREE.Quaternion();
    const colorStudio = new THREE.Color(0xe4e4e7);
    const colorCrimson = new THREE.Color(0xef4444);
    const colorCoolKey = new THREE.Color(0xffffff);
    const colorWarmKey = new THREE.Color(0xffe0d6);
    const colorTemp = new THREE.Color();

    let elapsed = 0;
    let heroSmooth = 0;
    let heroPrevTarget = 0;
    let heroGlow = 0;
    let heroDoor = 0;
    let heroWingY = 0.01;
    let heroSplitZ = 0.01;
    let heroBodyY = 0;
    let lastHeroDeg = -1;
    let lastHeroPhase = '';
    let lastHeroPct = '';
    let lastHeroZone = null;
    let lastShowRight = null;
    let lastChapter = -1;
    let lastInFooter = null;
    let lastHintHidden = false;
    let lastHeroFov = 45;

    let storySmooth = 0;
    let storyPrev = 0;
    let storyWheelAngle = 0;
    let storyRev = 0;

    let disSmooth = 0;
    let disLastPct = -1;
    let disLastPhase = '';

    let tunnelOffset = 0;
    let tunnelWheel = 0;
    let tunnelSmooth = 0;
    let tunnelTime = 0;
    let cubeFrame = 0;

    let frameId = 0;

    const updateHalos = (cam, parentQuat, energy) => {
      halos.forEach(({ sprite, mat, end }) => {
        sprite.getWorldPosition(worldHlPos);
        toCam.subVectors(cam.position, worldHlPos).normalize();
        worldDir
          .copy(end === 'front' ? localForward : localBackward)
          .applyQuaternion(parentQuat)
          .normalize();
        const facing = clamp((toCam.dot(worldDir) + 0.18) / 0.68);
        mat.opacity = energy * 0.92 * facing;
        const s = lerp(0.75, 1.35, energy);
        sprite.scale.set(s, s * 0.56, 1);
      });
    };

    const animate = () => {
      frameId = window.requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt;

      smoothPX = lerp(smoothPX, pointerX, 1 - Math.exp(-4 * dt));
      smoothPY = lerp(smoothPY, pointerY, 1 - Math.exp(-4 * dt));

      const {
        customization: mods,
        autoTour: touring,
        customizerPinned: pinned,
        onStopAutoTour: stopTour,
        heroRefs: hRefs,
      } = propsRef.current;

      // Clear full shared canvas transparent each frame
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, vw, vh);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);

      // -----------------------------------------------------------------------
      // 1. HERO STUDIO (active while scrolled inside or near #scroll-track)
      // -----------------------------------------------------------------------
      const studioMax = getStudioMaxScroll();
      if (touring) {
        const nextY = window.scrollY + studioMax * dt * 0.055;
        if (nextY >= studioMax) {
          window.scrollTo(0, studioMax);
          stopTour?.();
        } else {
          window.scrollTo(0, nextY);
        }
      }

      const heroTarget = clamp(window.scrollY / studioMax);
      const scrollVelocity = Math.abs(heroTarget - heroPrevTarget) / Math.max(dt, 0.001);
      heroPrevTarget = heroTarget;
      heroSmooth = reducedMotion
        ? heroTarget
        : lerp(heroSmooth, heroTarget, 1 - Math.exp(-5 * dt));

      const inFooter = window.scrollY > studioMax + vh * 0.12;
      if (inFooter !== lastInFooter) {
        lastInFooter = inFooter;
        if (hRefs?.bottomHud?.current) {
          hRefs.bottomHud.current.style.opacity = inFooter ? '0' : '1';
          hRefs.bottomHud.current.style.pointerEvents = inFooter ? 'none' : 'auto';
        }
      }

      const inHeroZone = !inFooter && (heroSmooth < 0.09 || heroSmooth > 0.93);
      if (inHeroZone !== lastHeroZone) {
        lastHeroZone = inHeroZone;
        if (hRefs?.heroLeft?.current) {
          hRefs.heroLeft.current.style.opacity = inHeroZone ? '1' : '0';
          hRefs.heroLeft.current.style.transform = inHeroZone ? 'translateY(0)' : 'translateY(-18px)';
          hRefs.heroLeft.current.style.pointerEvents = inHeroZone ? 'auto' : 'none';
        }
        if (hRefs?.calloutSvg?.current) {
          hRefs.calloutSvg.current.style.opacity = inHeroZone ? '1' : '0';
        }
      }
      const showRight = !inFooter && (inHeroZone || pinned);
      if (showRight !== lastShowRight) {
        lastShowRight = showRight;
        if (hRefs?.heroRight?.current) {
          hRefs.heroRight.current.style.opacity = showRight ? '1' : '0';
          hRefs.heroRight.current.style.pointerEvents = showRight ? 'auto' : 'none';
        }
      }

      const heroVisible = touring || window.scrollY <= studioMax + vh * 1.1;
      if (heroVisible && hRefs) {
        const angle = heroSmooth * 360;
        let i = 0;
        while (i < CAMERA_KEYS.length - 2 && angle > CAMERA_KEYS[i + 1][0]) i++;
        const a = CAMERA_KEYS[i];
        const b = CAMERA_KEYS[i + 1];
        const t = easeSmooth(clamp((angle - a[0]) / (b[0] - a[0])));
        const fov = lerp(a[3], b[3], t);
        const fovTan = 2 * Math.tan(THREE.MathUtils.degToRad(fov / 2));
        const aspect = vw / vh;
        const widthFitDist = carHandles.length / TARGET_WIDTH_COVERAGE / (fovTan * aspect);
        const heightFitDist = carHandles.height / 0.62 / fovTan;
        const baseFitDist = Math.max(widthFitDist, heightFitDist, carHandles.length * 0.88);
        const dist = baseFitDist * lerp(a[1], b[1], t);
        const lookY = carHandles.height * 0.5;
        const rad = THREE.MathUtils.degToRad(angle);

        heroCamera.aspect = aspect;
        heroCamera.position.set(Math.sin(rad) * dist, lookY + lerp(a[2], b[2], t), Math.cos(rad) * dist);
        if (Math.abs(fov - lastHeroFov) > 0.01) {
          heroCamera.fov = fov;
          lastHeroFov = fov;
        }
        heroCamera.updateProjectionMatrix();
        heroCamera.lookAt(0, lookY, 0);

        if (carHandles.loaded) {
          resetCarPose();
          applyCustomization(mods, false);
          carRig.rotation.y = -Math.PI / 2;

          // Aftermarket hero toggles
          heroWingY = lerp(heroWingY, mods.wing ? 1 : 0.01, Math.min(1, dt * 10));
          gtWingGroup.visible = mods.wing || heroWingY > 0.03;
          gtWingGroup.scale.y = heroWingY;

          heroSplitZ = lerp(heroSplitZ, mods.splitter ? 1 : 0.01, Math.min(1, dt * 10));
          aeroSplitterGroup.visible = mods.splitter || heroSplitZ > 0.03;
          aeroSplitterGroup.scale.z = heroSplitZ;

          heroBodyY = lerp(heroBodyY, mods.lowered ? -0.05 : 0, Math.min(1, dt * 8));
          bodyPivot.position.y = heroBodyY;

          // Hydraulic scissor doors
          heroDoor = lerp(heroDoor, mods.doorsOpen ? 1 : 0, 1 - Math.exp(-4.5 * dt));
          const doorAng = THREE.MathUtils.degToRad(58) * heroDoor;
          if (carHandles.bones.doorLeft && carHandles.rest.doorLeft) {
            deltaQuat.setFromAxisAngle(axisZ, -doorAng);
            carHandles.bones.doorLeft.quaternion.copy(carHandles.rest.doorLeft.quat).multiply(deltaQuat);
          }
          if (carHandles.bones.doorRight && carHandles.rest.doorRight) {
            deltaQuat.setFromAxisAngle(axisZ, doorAng);
            carHandles.bones.doorRight.quaternion.copy(carHandles.rest.doorRight.quat).multiply(deltaQuat);
          }

          // Scroll-reactive lights
          const scrollingNow = scrollVelocity > 0.008 || touring || Math.abs(heroTarget - heroSmooth) > 0.004;
          const frontProx = Math.max(0, 1 - Math.abs(angle - 110) / 85);
          const rearProx = Math.max(0, 1 - Math.abs(angle - 265) / 85);
          const glowTarget = mods.headlights
            ? Math.min(1, scrollingNow ? 1 : Math.max(0.25, Math.max(frontProx, rearProx) * 0.85))
            : 0;
          heroGlow = lerp(heroGlow, glowTarget, 1 - Math.exp(-(glowTarget > heroGlow ? 9 : 2.2) * dt));
          for (const e of carHandles.lightMats) {
            const base = e.original.emissiveIntensity || 1;
            e.mat.emissiveIntensity = mods.headlights ? lerp(base * 0.9, 5.5, heroGlow) : 0.05;
          }
          for (const e of carHandles.lensGlassMats) {
            e.mat.emissiveIntensity = mods.headlights ? lerp(0.25, 3.2, heroGlow) : 0;
          }

          heroScene.add(carRig);
          carRig.updateMatrixWorld(true);
          updateHalos(heroCamera, carRig.quaternion, heroGlow);

          // Render hero full-viewport scissor
          setScissorRect({ left: 0, top: 0, right: vw, bottom: vh, width: vw, height: vh });
          renderer.render(heroScene, heroCamera);
        }

        // Dirty-checked Hero DOM HUD updates
        if (!lastHintHidden && hRefs.scrollHint?.current && heroTarget > 0.02) {
          lastHintHidden = true;
          hRefs.scrollHint.current.style.opacity = '0';
        }
        const degInt = Math.round(angle);
        if (degInt !== lastHeroDeg && hRefs.hudAngle?.current) {
          lastHeroDeg = degInt;
          hRefs.hudAngle.current.textContent = `${degInt}° / 360°`;
        }
        const phaseLabel = (t < 0.5 ? a : b)[4];
        if (phaseLabel !== lastHeroPhase && hRefs.hudPhase?.current) {
          lastHeroPhase = phaseLabel;
          hRefs.hudPhase.current.textContent = phaseLabel.toUpperCase();
        }
        const pctStr = `${(heroSmooth * 100).toFixed(2)}%`;
        if (pctStr !== lastHeroPct) {
          lastHeroPct = pctStr;
          if (hRefs.scrubberFill?.current) hRefs.scrubberFill.current.style.width = pctStr;
          if (hRefs.scrubberThumb?.current) hRefs.scrubberThumb.current.style.left = pctStr;
        }
        let activeChapter = 0;
        if (!inFooter) {
          if (heroSmooth >= 0.12 && heroSmooth < 0.27) activeChapter = 1;
          else if (heroSmooth >= 0.28 && heroSmooth < 0.43) activeChapter = 2;
          else if (heroSmooth >= 0.44 && heroSmooth < 0.62) activeChapter = 3;
          else if (heroSmooth >= 0.64 && heroSmooth < 0.85) activeChapter = 4;
        }
        if (activeChapter !== lastChapter && hRefs.chapterRefs?.current) {
          lastChapter = activeChapter;
          hRefs.chapterRefs.current.forEach((el, idx) => {
            if (!el) return;
            const isVis = idx + 1 === activeChapter;
            el.classList.toggle('chapter-visible', isVis);
            el.classList.toggle('chapter-hidden', !isVis);
          });
        }
        if (
          inHeroZone &&
          vw >= 768 &&
          carHandles.loaded &&
          hRefs.specsCard?.current &&
          hRefs.calloutLine?.current &&
          hRefs.calloutDot?.current &&
          hRefs.calloutRing?.current
        ) {
          if (!cachedSpecsRect) updateSpecsRect();
          fenderAnchor.getWorldPosition(projVec);
          projVec.project(heroCamera);
          const sx = (projVec.x * 0.5 + 0.5) * vw;
          const sy = (-projVec.y * 0.5 + 0.5) * vh;
          const rect = cachedSpecsRect || hRefs.specsCard.current.getBoundingClientRect();
          const cardX = rect.left;
          const cardY = rect.top + rect.height * 0.36;
          hRefs.calloutLine.current.setAttribute(
            'points',
            `${cardX},${cardY} ${cardX - 42},${cardY} ${sx},${sy}`
          );
          hRefs.calloutDot.current.setAttribute('cx', String(sx));
          hRefs.calloutDot.current.setAttribute('cy', String(sy));
          hRefs.calloutRing.current.setAttribute('cx', String(sx));
          hRefs.calloutRing.current.setAttribute('cy', String(sy));
        }
      }

      // -----------------------------------------------------------------------
      // 2. STORY PAGES (Wind Tunnel -> Crimson Redline Dyno)
      // -----------------------------------------------------------------------
      const story = slotsRef.current.story;
      if (story?.stageEl && story?.wrapperEl) {
        const rect = story.stageEl.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < vh) {
          const wRect = story.wrapperEl.getBoundingClientRect();
          const maxTravel = Math.max(1, story.wrapperEl.offsetHeight - vh);
          const targetP = clamp(-wRect.top / maxTravel);
          storySmooth = lerp(storySmooth, targetP, 1 - Math.exp(-5.5 * dt));
          const e = easeInOutCubic(storySmooth);
          const vel = Math.abs(storySmooth - storyPrev) / Math.max(dt, 0.001);
          storyRev = lerp(storyRev, story.revving ? 1 : 0, 1 - Math.exp(-7 * dt));

          const moodMix = clamp((storySmooth - 0.3) / 0.42);
          colorTemp.lerpColors(colorStudio, colorCrimson, moodMix);
          storyRim.color.copy(colorTemp);
          storyAccent.color.copy(colorTemp);
          storyAccent.intensity = 1.2 + moodMix * 2.8 + storyRev * 2.6;
          storyRingOuter.material.color.copy(colorTemp);
          storyRingOuter.material.opacity = 0.12 + moodMix * 0.18;
          storyKey.color.lerpColors(colorCoolKey, colorWarmKey, moodMix);

          const aspect = rect.width / Math.max(1, rect.height);
          const isCompact = aspect < 1.1;
          const carX = lerp(isCompact ? 0 : 0.35, isCompact ? 0 : -1.05, e);
          const carZ = Math.sin(e * Math.PI) * 1.45;
          const carYaw = lerp(-Math.PI * 0.5 - 0.12, -Math.PI * 1.5 + 0.46, e);
          const vibX = storyRev * Math.sin(elapsed * 58) * 0.018;
          const vibY = storyRev * Math.cos(elapsed * 46) * 0.012;

          storyRingOuter.position.set(carX * 0.5, 0.01, carZ * 0.35);
          storyRingOuter.scale.setScalar(1 + Math.sin(elapsed * 1.8) * 0.025 + storyRev * 0.08);
          storyRingInner.position.set(carX * 0.5, 0.008, carZ * 0.35);

          wind.group.visible = moodMix < 0.96;
          if (wind.group.visible) {
            wind.ribbons.forEach((r) => {
              const dashLen = Math.floor(r.indexCount * (0.28 + Math.min(0.22, vel * 0.35)));
              const cycle = (elapsed * r.speed * (1 + vel * 2.5) + r.phase) % (Math.PI * 2);
              const startRatio = 1 - cycle / (Math.PI * 2);
              const rawStart = Math.floor(startRatio * Math.max(1, r.indexCount - dashLen));
              r.mesh.geometry.setDrawRange(rawStart - (rawStart % 3), dashLen - (dashLen % 3));
              r.mat.opacity = (1 - moodMix) * (0.18 + Math.min(0.32, vel * 0.4));
            });
          }

          storyWheelAngle -= (storySmooth - storyPrev) * 32 + (1 - moodMix) * dt * 2.6 + storyRev * dt * 16;
          storyPrev = storySmooth;

          const baseDist = (isCompact ? 9.2 : 7.5) * Math.max(1, 1 / Math.max(aspect, 0.58));
          storyCamera.aspect = aspect;
          storyCamera.position.set(
            Math.sin(e * Math.PI) * 0.45 + vibX * 1.4,
            lerp(1.12, 1.55, e) - Math.sin(e * Math.PI) * 0.25 + vibY * 1.2,
            baseDist - Math.sin(e * Math.PI) * 0.5
          );
          storyCamera.updateProjectionMatrix();
          storyCamera.lookAt(0, 0.62, 0);

          if (carHandles.loaded && setScissorRect(rect)) {
            resetCarPose();
            applyCustomization(mods, false);
            carRig.position.set(carX + vibX, vibY, carZ);
            carRig.rotation.set(0, carYaw, Math.sin(e * Math.PI) * 0.035);
            for (const part of carHandles.wheelParts) {
              if (part.rolls) part.obj.rotation.x = storyWheelAngle;
            }
            const lightEnergy = mods.headlights
              ? Math.min(1, 0.45 + Math.sin(e * Math.PI) * 0.55 + vel * 0.9 + storyRev * 0.85)
              : 0;
            for (const en of carHandles.lightMats) {
              en.mat.emissiveIntensity = mods.headlights ? lerp(1.4, 6.2, lightEnergy) : 0.05;
            }
            for (const en of carHandles.lensGlassMats) {
              en.mat.emissiveIntensity = mods.headlights ? lerp(0.6, 3.6, lightEnergy) : 0;
            }
            storyScene.add(carRig);
            carRig.updateMatrixWorld(true);
            updateHalos(storyCamera, carRig.quaternion, lightEnergy);
            renderer.render(storyScene, storyCamera);
          }

          // Drive Story DOM overlays
          const sRefs = story.refs;
          if (sRefs) {
            if (sRefs.bgLayer1?.current) sRefs.bgLayer1.current.style.opacity = String(1 - moodMix);
            if (sRefs.bgLayer2?.current) sRefs.bgLayer2.current.style.opacity = String(moodMix);
            if (sRefs.wipeBar?.current) {
              sRefs.wipeBar.current.style.opacity = String(Math.sin(e * Math.PI) * 0.25);
              sRefs.wipeBar.current.style.transform = `translate3d(${(e - 0.5) * 140}vw, 0, 0) skewX(-18deg)`;
            }
            const p1Vis = clamp(1 - (storySmooth - 0.14) / 0.3);
            const p2Vis = clamp((storySmooth - 0.52) / 0.34);
            const updateLines = (arr, vis) =>
              arr?.forEach((el, idx) => {
                if (!el) return;
                const local = clamp((vis - idx * 0.07) / 0.62);
                const eased = 1 - Math.pow(1 - local, 3);
                el.style.transform = `translate3d(0, ${(1 - eased) * 115}%, 0)`;
                el.style.opacity = String(eased);
              });
            updateLines(sRefs.p1Lines?.current, p1Vis);
            updateLines(sRefs.p2Lines?.current, p2Vis);
            if (sRefs.page1Group?.current)
              sRefs.page1Group.current.style.pointerEvents = p1Vis > 0.3 ? 'auto' : 'none';
            if (sRefs.page2Group?.current)
              sRefs.page2Group.current.style.pointerEvents = p2Vis > 0.3 ? 'auto' : 'none';
            if (sRefs.coord?.current) {
              const kmhLabel = Math.round(350 * (0.3 + Math.sin(e * Math.PI) * 0.35 + moodMix * 0.35));
              sRefs.coord.current.textContent =
                storySmooth < 0.5
                  ? `WIND TUNNEL · ${kmhLabel} KM/H`
                  : `DYNO TEST · ${Math.round(THREE.MathUtils.radToDeg(carYaw))}°`;
            }
            const rpm = Math.min(
              9500,
              Math.max(
                950,
                Math.round(lerp(1200, 7400, p2Vis) + storyRev * 2100 + Math.sin(elapsed * 19) * (90 + storyRev * 260))
              )
            );
            const rpmPct = (rpm - 900) / 8600;
            const circ = 2 * Math.PI * 195;
            if (sRefs.rpmArc?.current) sRefs.rpmArc.current.style.strokeDashoffset = String(circ * (1 - rpmPct * 0.72));
            if (sRefs.rpmText?.current) sRefs.rpmText.current.textContent = `${rpm.toLocaleString()} RPM`;
            if (sRefs.speedText?.current)
              sRefs.speedText.current.textContent = String(Math.min(368, Math.round(lerp(0, 294, p2Vis) + storyRev * 74))).padStart(3, '0');
            sRefs.waveBars?.current?.forEach((bar, idx) => {
              if (!bar) return;
              const amp =
                0.18 +
                Math.abs(Math.sin(elapsed * (6.5 + storyRev * 9) + idx * 0.52)) *
                  (0.32 + storyRev * 0.5) *
                  (0.45 + 0.55 * Math.sin((idx / WAVE_BAR_COUNT) * Math.PI));
              bar.style.transform = `scaleY(${Math.max(0.12, amp)})`;
            });
            if (sRefs.stageBadge?.current)
              sRefs.stageBadge.current.textContent = storySmooth < 0.5 ? '01 · WIND TUNNEL' : '02 · REDLINE DYNO';
            if (sRefs.navPill?.current)
              sRefs.navPill.current.style.width = `${(storySmooth * 100).toFixed(1)}%`;
          }
        }
      }

      // -----------------------------------------------------------------------
      // 3. EXPLODED DISASSEMBLY PAGE
      // -----------------------------------------------------------------------
      const dis = slotsRef.current.disassembly;
      if (dis?.stageEl && dis?.wrapperEl) {
        const rect = dis.stageEl.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < vh) {
          const wRect = dis.wrapperEl.getBoundingClientRect();
          const effectiveTravel = Math.max(1, dis.wrapperEl.offsetHeight - vh * 1.35);
          const focusId = dis.activeFocus;
          const preset = focusId ? FOCUS_PRESETS[focusId] : null;
          const targetP = focusId === 'full' ? 1 : preset ? preset.explode : clamp(-wRect.top / effectiveTravel);
          disSmooth = lerp(disSmooth, targetP, 1 - Math.exp(-5.2 * dt));

          const doorE = easeInOutCubic(clamp(disSmooth / 0.34));
          const lidE = easeInOutCubic(clamp((disSmooth - 0.1) / 0.38));
          const opticE = easeInOutCubic(clamp((disSmooth - 0.24) / 0.38));
          const wheelE = easeInOutCubic(clamp((disSmooth - 0.3) / 0.54));

          const aspect = rect.width / Math.max(1, rect.height);
          const aspectPad = Math.max(1, 1.12 / Math.max(aspect, 0.56));
          const cy = wheelE * 0.34;
          disCamera.aspect = aspect;
          if (preset) {
            disTargetPos.set(
              preset.pos[0] * aspectPad + smoothPX * 0.35,
              Math.max(0.65, preset.pos[1] - smoothPY * 0.25),
              preset.pos[2] * aspectPad
            );
            disTargetLook.set(preset.look[0], preset.look[1] + cy * 0.6, preset.look[2]);
          } else {
            const angle = lerp(-1.15, 1.05, easeInOutCubic(disSmooth)) + smoothPX * 0.28;
            const dist = (6.1 + wheelE * 2.55) * aspectPad;
            disTargetPos.set(
              Math.sin(angle) * dist,
              Math.max(0.72, lerp(1.25, 2.45, wheelE) - smoothPY * 0.35),
              Math.cos(angle) * dist
            );
            disTargetLook.set(0, 0.76 + cy * 0.55, 0);
          }
          disCamPos.lerp(disTargetPos, 1 - Math.exp(-5 * dt));
          disCamLook.lerp(disTargetLook, 1 - Math.exp(-5 * dt));
          disCamera.position.copy(disCamPos);
          disCamera.updateProjectionMatrix();
          disCamera.lookAt(disCamLook);

          floorDial.group.rotation.y += dt * 0.045;
          floorDial.ringMat.opacity = 0.06 + wheelE * 0.12;
          engineBayLight.position.set(0, 1.05 + cy, 1.0);
          engineBayLight.intensity = lidE * (3.6 + Math.sin(elapsed * 5.2) * 1.1);

          // Update CAD guide lines
          const ay = carHandles.axleY + cy;
          const wx = 0.88 + wheelE * 2.02;
          setLineSegment(0, -wx, ay + 0.1 * wheelE, carHandles.axleZFront, wx, ay + 0.1 * wheelE, carHandles.axleZFront);
          setLineSegment(1, -wx, ay + 0.1 * wheelE, carHandles.axleZRear, wx, ay + 0.1 * wheelE, carHandles.axleZRear);
          setLineSegment(2, -0.72, 0.56 + cy, carHandles.frontOpticZ, -0.72, 0.68 + cy, carHandles.frontOpticZ - opticE);
          setLineSegment(3, 0.72, 0.56 + cy, carHandles.frontOpticZ, 0.72, 0.68 + cy, carHandles.frontOpticZ - opticE);
          setLineSegment(4, -0.68, 0.68 + cy, carHandles.rearOpticZ, -0.68, 0.8 + cy, carHandles.rearOpticZ + opticE);
          setLineSegment(5, 0.68, 0.68 + cy, carHandles.rearOpticZ, 0.68, 0.8 + cy, carHandles.rearOpticZ + opticE);
          setLineSegment(6, -0.65, 0.85 + cy, 1.9, -0.65, 0.85 + cy + lidE * 0.88, 1.9);
          setLineSegment(7, 0.65, 0.85 + cy, 1.9, 0.65, 0.85 + cy + lidE * 0.88, 1.9);
          setLineSegment(8, -0.92, 0.72 + cy, -0.5, -1.24 * doorE - 0.92 * (1 - doorE), 0.72 + cy, -0.5);
          setLineSegment(9, 0.92, 0.72 + cy, -0.5, 1.24 * doorE + 0.92 * (1 - doorE), 0.72 + cy, -0.5);
          setLineSegment(10, 0, 0.45 + cy, 2.05, 0, 0.45 + cy, 2.05 + 0.62 * lidE);
          setLineSegment(11, 0, 0, 0, 0, 0, 0);
          guideGeo.attributes.position.needsUpdate = true;
          guideLineMat.opacity = Math.max(doorE, opticE, wheelE) * 0.6;

          if (carHandles.loaded && setScissorRect(rect)) {
            resetCarPose();
            applyCustomization(mods, false);
            bodyPivot.position.y = cy;
            shadowPlane.visible = false;

            const applyBone = (name, rx, ry, rz, px, py, pz) => {
              const bone = carHandles.bones[name];
              const rest = carHandles.rest[name];
              if (!bone || !rest) return;
              if (rx || rz) {
                deltaQuat.setFromAxisAngle(rx ? axisX : axisZ, rx || rz);
                bone.quaternion.copy(rest.quat).multiply(deltaQuat);
              }
              bone.position.set(rest.pos.x + px, rest.pos.y + py, rest.pos.z + pz);
            };
            applyBone('doorLeft', 0, 0, -THREE.MathUtils.degToRad(64) * doorE, -0.28 * doorE, 0, 0.18 * doorE);
            applyBone('doorRight', 0, 0, THREE.MathUtils.degToRad(64) * doorE, 0.28 * doorE, 0, 0.18 * doorE);
            applyBone('bonnet', THREE.MathUtils.degToRad(50) * lidE, 0, 0, 0, 0.18 * lidE, 0.38 * lidE);
            applyBone('boot', -THREE.MathUtils.degToRad(58) * lidE, 0, 0, 0, -0.16 * lidE, 0.44 * lidE);
            applyBone('wing', 0, 0, 0, 0, -0.24 * lidE, 0.78 * lidE);
            applyBone('exhaust', 0, 0, 0, 0, -0.56 * lidE, 0);
            applyBone('windows', 0, 0, 0, 0, 0, 0.26 * lidE);
            applyBone('headlightGlass', 0, 0, 0, 0, 0.92 * opticE, 0.18 * opticE);
            applyBone('taillightGlass', 0, 0, 0, 0, -0.92 * opticE, 0.18 * opticE);

            for (const part of carHandles.wheelParts) {
              part.obj.position.set(
                part.basePos.x + part.side * part.dist * wheelE,
                part.basePos.y + part.liftY * wheelE,
                part.basePos.z
              );
              if (part.spinsExplode) {
                part.obj.rotation.x = part.side * wheelE * Math.PI * 1.1;
              }
            }

            for (const en of carHandles.lightMats) {
              en.mat.emissiveIntensity = mods.headlights ? 4.4 : 0.05;
            }
            for (const en of carHandles.lensGlassMats) {
              en.mat.emissiveIntensity = mods.headlights ? 3.2 : 0;
            }

            disScene.add(carRig);
            carRig.updateMatrixWorld(true);
            updateHalos(disCamera, carRig.quaternion, mods.headlights ? 0.55 : 0);
            renderer.render(disScene, disCamera);
          }

          // Drive Disassembly SVG leader-line pins & HUD
          const dRefs = dis.refs;
          if (dRefs) {
            const showPins = vw >= 768 && disSmooth > 0.28;
            const pinOpacity = showPins ? clamp((disSmooth - 0.28) / 0.28) : 0;
            DISASSEMBLY_PIN_ANCHORS.forEach((anchor, idx) => {
              const lEl = dRefs.pinEls?.current?.[idx];
              const lnEl = dRefs.pinLines?.current?.[idx];
              const dtEl = dRefs.pinDots?.current?.[idx];
              if (!lEl || !lnEl || !dtEl) return;
              if (!showPins) {
                lEl.style.opacity = '0';
                lEl.style.pointerEvents = 'none';
                lnEl.style.opacity = '0';
                dtEl.style.opacity = '0';
                return;
              }
              projVec.copy(anchor.pos);
              projVec.y += cy;
              projVec.project(disCamera);
              if (projVec.z > 1) {
                lEl.style.opacity = '0';
                lEl.style.pointerEvents = 'none';
                lnEl.style.opacity = '0';
                dtEl.style.opacity = '0';
                return;
              }
              const sx = (projVec.x * 0.5 + 0.5) * rect.width;
              const sy = (-projVec.y * 0.5 + 0.5) * rect.height;
              const lx = sx + anchor.offset[0];
              const ly = sy + anchor.offset[1];
              dtEl.setAttribute('cx', sx.toFixed(1));
              dtEl.setAttribute('cy', sy.toFixed(1));
              dtEl.style.opacity = String(pinOpacity);
              lnEl.setAttribute('x1', sx.toFixed(1));
              lnEl.setAttribute('y1', sy.toFixed(1));
              lnEl.setAttribute('x2', lx.toFixed(1));
              lnEl.setAttribute('y2', ly.toFixed(1));
              lnEl.style.opacity = String(pinOpacity * 0.72);
              lEl.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translate(-50%, -50%)`;
              lEl.style.opacity = String(pinOpacity);
              lEl.style.pointerEvents = pinOpacity > 0.15 ? 'auto' : 'none';
            });

            const pctInt = Math.round(disSmooth * 100);
            if (pctInt !== disLastPct) {
              disLastPct = pctInt;
              if (dRefs.pct?.current) dRefs.pct.current.textContent = `${String(pctInt).padStart(2, '0')}%`;
              if (dRefs.bar?.current) dRefs.bar.current.style.transform = `scaleX(${disSmooth.toFixed(4)})`;
            }
            const phaseText = preset
              ? `INSPECTING · ${preset.label}`
              : disSmooth < 0.14
                ? 'ASSEMBLED CHASSIS'
                : disSmooth < 0.36
                  ? 'OPENING DOORS & V12 BAY'
                  : disSmooth < 0.62
                    ? 'DETACHING OPTICS & EXHAUST'
                    : 'FULL EXPLODED BLUEPRINT';
            if (phaseText !== disLastPhase && dRefs.phaseTitle?.current) {
              disLastPhase = phaseText;
              dRefs.phaseTitle.current.textContent = phaseText;
            }
          }
        }
      }

      // -----------------------------------------------------------------------
      // 4. INFINITE TUNNEL FOOTER (rendered last so overlap cleanly covers Page 04!)
      // -----------------------------------------------------------------------
      const tunnel = slotsRef.current.tunnel;
      if (tunnel?.stageEl) {
        const rect = tunnel.stageEl.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < vh) {
          if (tunnel.playing) {
            tunnelTime += dt;
            const step = 18 * dt;
            tunnelOffset += step;
            updateTunnelInstances(tunnelOffset);
            for (const rib of tunnelRibs) {
              rib.position.z -= step;
              if (rib.position.z < -64) rib.position.z += TUNNEL_LEN;
            }
            tunnelWheel += step / 0.34;
          }

          const target = clamp((vh - rect.top) / (rect.height + vh * 0.5));
          tunnelSmooth = lerp(tunnelSmooth, target, 1 - Math.exp(-5 * dt));

          const aspect = rect.width / Math.max(1, rect.height);
          const r = tunnelSmooth * Math.PI * 2 + (tunnel.playing ? tunnelTime * 0.08 : 0);
          const d = (4.0 - Math.sin(tunnelSmooth * Math.PI) * 0.25) * Math.max(1, 1 / aspect);
          tunnelCamera.aspect = aspect;
          tunnelCamera.position.set(Math.sin(r) * d, 0.72 + Math.sin(tunnelSmooth * Math.PI) * 0.85, Math.cos(r) * d);
          tunnelCamera.updateProjectionMatrix();
          tunnelCamera.lookAt(0, 0.65, 0);

          if (setScissorRect(rect, 0x050506)) {
            if (cubeFrame === 0 || (tunnel.playing && cubeFrame % 3 === 0)) {
              carRig.visible = false;
              tunnelRoad.visible = false;
              renderer.setScissorTest(false);
              cubeCam.update(renderer, tunnelScene);
              carRig.visible = true;
              tunnelRoad.visible = true;
              setScissorRect(rect, 0x050506);
            }
            cubeFrame += 1;

            if (carHandles.loaded) {
              resetCarPose();
              applyCustomization(mods, true);
              carRig.rotation.y = Math.PI;
              carRig.position.y = tunnel.playing ? Math.sin(tunnelTime * 14) * 0.008 : 0;
              shadowPlane.visible = false;
              for (const part of carHandles.wheelParts) {
                if (part.rolls) part.obj.rotation.x = -tunnelWheel;
              }
              for (const en of carHandles.lightMats) {
                en.mat.emissiveIntensity = mods.headlights ? 3.8 : 0.05;
              }
              for (const en of carHandles.lensGlassMats) {
                en.mat.emissiveIntensity = mods.headlights ? 2.4 : 0;
              }
              tunnelScene.add(carRig);
              carRig.updateMatrixWorld(true);
              updateHalos(tunnelCamera, carRig.quaternion, mods.headlights ? 0.78 : 0);
            }
            renderer.render(tunnelScene, tunnelCamera);
          }
        }
      }

      renderer.setScissorTest(false);
    };
    animate();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost, false);
      disposeObjectTree(heroScene);
      disposeObjectTree(storyScene);
      disposeObjectTree(disScene);
      disposeObjectTree(tunnelScene);
      disposeObjectTree(carRig);
      softboxEnvRT.dispose();
      cubeTarget.dispose();
      shadowTex.dispose();
      glowTex.dispose();
      renderer.dispose();
    };
  }, [modelUrl, slotsRef]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-10 block w-full h-full pointer-events-none outline-none"
    />
  );
}
