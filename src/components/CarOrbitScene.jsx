import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CAMERA_KEYS, HEADLIGHT_OPTIONS } from '../data/studioContent.js';
import { fetchGlbArrayBuffer } from '../utils/glbCache.js';

const TARGET_CAR_LENGTH = 4.6;
const TARGET_WIDTH_COVERAGE = 0.58;

const ease = (t) => t * t * (3 - 2 * t);
const lerp = THREE.MathUtils.lerp;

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
          if (value && value.isTexture) {
            textures.add(value);
          }
        }
      }
    }
  });

  for (const tex of textures) tex.dispose();
  for (const mat of materials) mat.dispose();
  for (const geo of geometries) geo.dispose();
}

function createContactShadowMesh() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(256, 256, 40, 256, 256, 240);
  grad.addColorStop(0, 'rgba(0,0,0,0.92)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.58)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(c);
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 5.4),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.008;
  return plane;
}

function createGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  // Pure white radial gradient so SpriteMaterial.color tints cleanly to White, Red, or Blue
  const grad = ctx.createRadialGradient(128, 128, 2, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.2, 'rgba(255,255,255,0.62)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function getHeadlightColors(colorId) {
  return HEADLIGHT_OPTIONS.find((opt) => opt.id === colorId) || HEADLIGHT_OPTIONS[1];
}

function buildSoftboxEnvironment(renderer) {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x060609);

  const softboxMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const softboxDimMat = new THREE.MeshBasicMaterial({ color: 0xb8c4d8 });

  // Overhead linear LED softbox strips for crisp hood & fender highlights
  const stripPositions = [
    [-2.2, 5.5, 0, 0.55, 11.5],
    [0.0, 5.8, 0, 0.75, 12.0],
    [2.2, 5.5, 0, 0.55, 11.5],
  ];
  for (const [x, y, z, w, h] of stripPositions) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, h), softboxMat);
    strip.position.set(x, y, z);
    strip.rotation.x = Math.PI / 2;
    envScene.add(strip);
  }

  // Side & front rim softbox panels
  const leftPanel = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.4), softboxDimMat);
  leftPanel.position.set(-7.5, 2.2, 0);
  leftPanel.rotation.y = Math.PI / 2;
  envScene.add(leftPanel);

  const rightPanel = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.4), softboxDimMat);
  rightPanel.position.set(7.5, 2.2, 0);
  rightPanel.rotation.y = -Math.PI / 2;
  envScene.add(rightPanel);

  const frontPanel = new THREE.Mesh(new THREE.PlaneGeometry(8, 0.9), softboxDimMat);
  frontPanel.position.set(0, 2.6, 8.0);
  frontPanel.rotation.y = Math.PI;
  envScene.add(frontPanel);

  const envRT = pmremGenerator.fromScene(envScene, 0.04);
  disposeObjectTree(envScene);
  pmremGenerator.dispose();
  return envRT;
}

export default function CarOrbitScene({
  modelUrl = '/lambo.glb',
  customization,
  autoTour,
  customizerPinned,
  onStopAutoTour,
  uiRefs,
}) {
  const canvasRef = useRef(null);
  const [loadProgress, setLoadProgress] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadError, setLoadError] = useState(null);

  // Keep latest reactive props accessible inside the rAF loop without re-initializing WebGL
  const stateRef = useRef({
    customization,
    autoTour,
    customizerPinned,
    onStopAutoTour,
    uiRefs,
  });
  stateRef.current = {
    customization,
    autoTour,
    customizerPinned,
    onStopAutoTour,
    uiRefs,
  };

  // Live material handle populated once lambo.glb loads
  const materialsRef = useRef({
    bodyPaint: [],
    wheels: [],
    calipers: [],
    lights: [],
    headlightGlass: [],
    halos: [],
  });

  // Apply customization changes directly to lambo.glb materials
  useEffect(() => {
    const mats = materialsRef.current;

    for (const entry of mats.bodyPaint) {
      const { mat, original } = entry;
      if (customization.paint === 'original') {
        mat.color.copy(original.color);
      } else {
        mat.color.set(customization.paint);
      }

      if (customization.finish === 'satin') {
        mat.roughness = 0.36;
        if ('clearcoat' in mat) {
          mat.clearcoat = 0.25;
          mat.clearcoatRoughness = 0.35;
        }
      } else if (customization.paint === 'original') {
        mat.roughness = original.roughness;
        if ('clearcoat' in mat) {
          mat.clearcoat = original.clearcoat;
          mat.clearcoatRoughness = original.clearcoatRoughness;
        }
      } else {
        mat.roughness = 0.18;
        if ('clearcoat' in mat) {
          mat.clearcoat = 1.0;
          mat.clearcoatRoughness = 0.08;
        }
      }
      mat.needsUpdate = true;
    }

    for (const entry of mats.wheels) {
      if (customization.wheelColor === 'original') {
        entry.mat.color.copy(entry.original.color);
      } else {
        entry.mat.color.set(customization.wheelColor);
      }
    }

    for (const entry of mats.calipers) {
      if (customization.caliperColor === 'original') {
        entry.mat.color.copy(entry.original.color);
      } else {
        entry.mat.color.set(customization.caliperColor);
      }
    }

    // Apply selected headlight color (White / Red / Blue) to emissives and halo sprites
    const hlColors = getHeadlightColors(customization.headlightColor);
    for (const entry of mats.lights) {
      if (entry.mat.emissive) {
        entry.mat.emissive.set(hlColors.emissive);
      }
      if (!customization.headlights) {
        entry.mat.emissiveIntensity = 0.05;
      }
    }
    for (const entry of mats.headlightGlass) {
      if (entry.mat.emissive) {
        entry.mat.emissive.set(hlColors.emissive);
      }
      if (!customization.headlights) {
        entry.mat.emissiveIntensity = 0;
      }
    }
    for (const haloMat of mats.halos) {
      haloMat.color.set(hlColors.halo);
    }
  }, [customization, isLoaded]);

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
    renderer.toneMappingExposure = 1.22;

    const scene = new THREE.Scene();

    // Procedural dark studio softbox environment
    const envRT = buildSoftboxEnvironment(renderer);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 1.0;

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);

    // Studio lighting matching the turbotweak setup
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x09090b, 0.55));

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    keyLight.position.set(4, 8, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.95);
    rimLight.position.set(-6, 4, -6);
    scene.add(rimLight);

    // Obsidian studio turntable platform + glowing edge ring
    const turntableGroup = new THREE.Group();
    scene.add(turntableGroup);

    const platformMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(3.45, 3.6, 0.14, 72),
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#0c0d11'),
        metalness: 0.6,
        roughness: 0.28,
        clearcoat: 0.4,
      })
    );
    platformMesh.position.y = -0.07;
    turntableGroup.add(platformMesh);

    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(3.41, 3.46, 96),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
      })
    );
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.004;
    turntableGroup.add(ringMesh);

    // Car group holds lambo.glb + contact shadow + optional carbon aero mods
    const carGroup = new THREE.Group();
    // lambo.glb faces -Z after its Sketchfab_model transform;
    // rotating -PI/2 aligns its front with +X (matching our Front/Back keyframes)
    carGroup.rotation.y = -Math.PI / 2;
    turntableGroup.add(carGroup);

    carGroup.add(createContactShadowMesh());

    const bodyPivot = new THREE.Group();
    carGroup.add(bodyPivot);

    // Toggleable carbon aero parts (created once model bounds are known)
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

    // 3D anchor attached to the Lamborghini's front-right fender for the SVG leader line
    const fenderAnchor = new THREE.Object3D();
    fenderAnchor.position.set(0.86, 0.64, -1.48);
    bodyPivot.add(fenderAnchor);

    // Scroll-reactive front & rear light halo rig (no floor reflection)
    const glowTex = createGlowTexture();
    const initialHl = getHeadlightColors(stateRef.current.customization.headlightColor);
    const headlightRig = {
      group: new THREE.Group(),
      halos: [],
    };
    bodyPivot.add(headlightRig.group);

    for (const end of ['front', 'rear']) {
      for (const side of [-1, 1]) {
        const haloMat = new THREE.SpriteMaterial({
          map: glowTex,
          color: new THREE.Color(initialHl.halo),
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const halo = new THREE.Sprite(haloMat);
        halo.scale.set(0.95, 0.55, 1);
        headlightRig.group.add(halo);
        headlightRig.halos.push({ sprite: halo, mat: haloMat, side, end });
      }
    }

    // Real car dimensions & vertical center (updated on load)
    const carDims = {
      length: TARGET_CAR_LENGTH,
      height: 1.18,
    };
    const lookAtTarget = new THREE.Vector3(0, 0.58, 0);

    // Rigged Lamborghini scissor door bones (verified from skin 0 JOINTS_0 weights)
    const doorBones = {
      left: null,
      right: null,
      leftRestQuat: null,
      rightRestQuat: null,
    };
    const doorAxisZ = new THREE.Vector3(0, 0, 1);
    const doorDeltaQuat = new THREE.Quaternion();
    let doorProgress = 0;

    const maxAnisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const loader = new GLTFLoader();

    materialsRef.current = {
      bodyPaint: [],
      wheels: [],
      calipers: [],
      lights: [],
      headlightGlass: [],
      halos: headlightRig.halos.map((h) => h.mat),
    };
    setLoadProgress(0);
    setIsLoaded(false);
    setLoadError(null);

    const handleLoadedGltf = (gltf) => {
      if (disposed) {
        disposeObjectTree(gltf.scene);
        return;
      }

      const model = gltf.scene;
      const seenMaterials = new Set();

      model.traverse((child) => {
        if (child.name === 'door_dside_f_28') {
          doorBones.left = child;
          doorBones.leftRestQuat = child.quaternion.clone();
        } else if (child.name === 'door_pside_f_31') {
          doorBones.right = child;
          doorBones.rightRestQuat = child.quaternion.clone();
        }
        if (!child.isMesh) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const mat of mats) {
          if (!mat) continue;
          if (mat.map) mat.map.anisotropy = maxAnisotropy;
          if (mat.normalMap) mat.normalMap.anisotropy = maxAnisotropy;
          if (mat.roughnessMap) mat.roughnessMap.anisotropy = maxAnisotropy;
          if (mat.metalnessMap) mat.metalnessMap.anisotropy = maxAnisotropy;

          if (seenMaterials.has(mat)) continue;
          seenMaterials.add(mat);

          const name = mat.name || '';
          const snapshot = {
            color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
            roughness: mat.roughness ?? 0.3,
            clearcoat: 'clearcoat' in mat ? mat.clearcoat : 0,
            clearcoatRoughness: 'clearcoatRoughness' in mat ? mat.clearcoatRoughness : 0,
            emissiveIntensity: mat.emissiveIntensity ?? 0,
          };

          if (/vehicle_generic_smallspecmap_(PRIMARY|SECONDARY)|emc180_SECONDARY/i.test(name)) {
            materialsRef.current.bodyPaint.push({ mat, original: snapshot });
          } else if (/^rims_1|^carpaint_rims/i.test(name)) {
            materialsRef.current.wheels.push({ mat, original: snapshot });
          } else if (/^Caliper/i.test(name)) {
            materialsRef.current.calipers.push({ mat, original: snapshot });
          } else if (/hltex1_diff/i.test(name)) {
            const activeHl = getHeadlightColors(stateRef.current.customization.headlightColor);
            if (mat.emissive) mat.emissive.set(activeHl.emissive);
            materialsRef.current.lights.push({ mat, original: snapshot });
          }
        }
      });

      // Normalize scale, center X/Z, and seat tires flush on the turntable (y = 0)
      model.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(model);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const horizontalLength = Math.max(rawSize.x, rawSize.z);
      const scale = horizontalLength > 0 ? TARGET_CAR_LENGTH / horizontalLength : 1;

      model.scale.multiplyScalar(scale);
      model.updateMatrixWorld(true);

      const scaledBox = new THREE.Box3().setFromObject(model);
      const scaledSize = scaledBox.getSize(new THREE.Vector3());
      const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
      model.position.x -= scaledCenter.x;
      model.position.z -= scaledCenter.z;
      model.position.y -= scaledBox.min.y;
      model.updateMatrixWorld(true);

      // Clone front (Object_55) and rear (Object_91) lens materials so both glow vivid red
      model.traverse((child) => {
        if (!child.isMesh || !child.material || child.material.name !== 'glass_light') return;
        const meshBox = new THREE.Box3().setFromObject(child);
        const meshCenter = meshBox.getCenter(new THREE.Vector3());
        const isFrontLens = meshCenter.z < -scaledSize.z * 0.25;
        const isRearLens = meshCenter.z > scaledSize.z * 0.3;
        if (isFrontLens || isRearLens) {
          const cloned = child.material.clone();
          const activeHl = getHeadlightColors(stateRef.current.customization.headlightColor);
          cloned.emissive = new THREE.Color(activeHl.emissive);
          cloned.emissiveIntensity = 0;
          child.material = cloned;
          materialsRef.current.headlightGlass.push({
            mat: cloned,
            original: { emissiveIntensity: 0 },
          });
        }
      });

      // Position front headlight & rear taillight red glow halos
      const hlX = scaledSize.x * 0.34;
      const hlY = scaledSize.y * 0.54;
      const hlZ = -scaledSize.z * 0.39;
      const tlX = scaledSize.x * 0.3;
      const tlY = scaledSize.y * 0.64;
      const tlZ = scaledSize.z * 0.46;
      headlightRig.halos.forEach(({ sprite, side, end }) => {
        if (end === 'front') {
          sprite.position.set(side * hlX, hlY, hlZ - 0.08);
        } else {
          sprite.position.set(side * tlX, tlY, tlZ + 0.08);
        }
      });

      carDims.length = Math.max(scaledSize.x, scaledSize.z);
      carDims.height = scaledSize.y;
      lookAtTarget.set(0, scaledSize.y * 0.5, 0);

      // Position fender leader-line anchor (in carGroup local coords: front is -Z, right is +X)
      fenderAnchor.position.set(
        scaledSize.x * 0.42,
        scaledSize.y * 0.54,
        -scaledSize.z * 0.28
      );

      // Build optional Carbon GT Wing aligned to rear deck (+Z in raw lambo coords)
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

      // Build optional Carbon Front Splitter aligned to front bumper (-Z in raw lambo coords)
      const splitterBlade = new THREE.Mesh(
        new THREE.BoxGeometry(scaledSize.x * 0.92, 0.03, 0.32),
        carbonMat
      );
      splitterBlade.position.set(0, 0.11, -scaledSize.z * 0.47);
      aeroSplitterGroup.add(splitterBlade);

      bodyPivot.add(model);
      setLoadProgress(100);
      setIsLoaded(true);
    };

    fetchGlbArrayBuffer(modelUrl, (pct) => {
      if (!disposed) setLoadProgress(pct);
    })
      .then((buffer) => {
        if (disposed) return;
        loader.parse(buffer, '', handleLoadedGltf, (err) => {
          if (disposed) return;
          console.error('Failed to parse GLB model:', err);
          setLoadError('Failed to parse lambo.glb');
        });
      })
      .catch((err) => {
        if (disposed) return;
        console.error('Failed to load GLB model:', err);
        setLoadError('Failed to load lambo.glb');
      });

    // Scroll orbit state (scoped to the 600vh #scroll-track so the footer tunnel sits cleanly below)
    let target = 0;
    let current = 0;
    const getStudioMaxScroll = () => {
      const track = document.getElementById('scroll-track');
      const trackHeight = track ? track.offsetHeight : document.documentElement.scrollHeight;
      return Math.max(1, trackHeight - window.innerHeight);
    };
    const readScroll = () => {
      const max = getStudioMaxScroll();
      target = Math.min(Math.max(window.scrollY / max, 0), 1);
    };
    window.addEventListener('scroll', readScroll, { passive: true });

    let cachedSpecsRect = null;
    const updateCachedSpecsRect = () => {
      const el = stateRef.current.uiRefs?.specsCard?.current;
      cachedSpecsRect = el ? el.getBoundingClientRect() : null;
    };

    const resize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(height, 1);
      camera.updateProjectionMatrix();
      readScroll();
      updateCachedSpecsRect();
    };
    window.addEventListener('resize', resize);
    resize();

    // Dirty-checked cache to avoid redundant DOM style/text writes every frame
    let lastDeg = -1;
    let lastPhase = '';
    let lastPct = '';
    let lastHeroZone = null;
    let lastShowRight = null;
    let lastChapter = -1;
    let lastInFooter = null;
    let lastHintHidden = false;
    let lastFov = camera.fov;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();
    const worldHlPos = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    // Car faces +X in world space after carGroup.rotation.y = -Math.PI / 2
    const worldForward = new THREE.Vector3(1, 0, 0);
    const worldBackward = new THREE.Vector3(-1, 0, 0);
    let prevTarget = 0;
    let scrollGlow = 0;
    let frameId = 0;

    const updateUI = (p, angle, phaseLabel) => {
      const { uiRefs: refs, customizerPinned: pinned } = stateRef.current;
      if (!refs) return;

      if (!lastHintHidden && refs.scrollHint?.current && target > 0.02) {
        lastHintHidden = true;
        refs.scrollHint.current.style.opacity = '0';
      }

      const degInt = Math.round(angle);
      if (degInt !== lastDeg && refs.hudAngle?.current) {
        lastDeg = degInt;
        refs.hudAngle.current.textContent = `${degInt}° / 360°`;
      }
      if (phaseLabel !== lastPhase && refs.hudPhase?.current) {
        lastPhase = phaseLabel;
        refs.hudPhase.current.textContent = phaseLabel.toUpperCase();
      }

      const pctStr = `${(p * 100).toFixed(2)}%`;
      if (pctStr !== lastPct) {
        lastPct = pctStr;
        if (refs.scrubberFill?.current) {
          refs.scrubberFill.current.style.width = pctStr;
        }
        if (refs.scrubberThumb?.current) {
          refs.scrubberThumb.current.style.left = pctStr;
        }
      }

      const inFooter = window.scrollY > getStudioMaxScroll() + window.innerHeight * 0.12;
      if (inFooter !== lastInFooter) {
        lastInFooter = inFooter;
        if (refs.bottomHud?.current) {
          refs.bottomHud.current.style.opacity = inFooter ? '0' : '1';
          refs.bottomHud.current.style.pointerEvents = inFooter ? 'none' : 'auto';
        }
      }

      const inHeroZone = !inFooter && (p < 0.09 || p > 0.93);
      if (inHeroZone !== lastHeroZone) {
        lastHeroZone = inHeroZone;
        if (refs.heroLeft?.current) {
          refs.heroLeft.current.style.opacity = inHeroZone ? '1' : '0';
          refs.heroLeft.current.style.transform = inHeroZone ? 'translateY(0)' : 'translateY(-18px)';
          refs.heroLeft.current.style.pointerEvents = inHeroZone ? 'auto' : 'none';
        }
        if (refs.calloutSvg?.current) {
          refs.calloutSvg.current.style.opacity = inHeroZone ? '1' : '0';
        }
      }

      const showRight = !inFooter && (inHeroZone || pinned);
      if (showRight !== lastShowRight) {
        lastShowRight = showRight;
        if (refs.heroRight?.current) {
          refs.heroRight.current.style.opacity = showRight ? '1' : '0';
          refs.heroRight.current.style.pointerEvents = showRight ? 'auto' : 'none';
        }
      }

      // Sync scroll chapter cards with our camera keyframes (70°, 120°, 180°, 260°)
      let activeChapter = 0;
      if (!inFooter) {
        if (p >= 0.12 && p < 0.27) activeChapter = 1;
        else if (p >= 0.28 && p < 0.43) activeChapter = 2;
        else if (p >= 0.44 && p < 0.62) activeChapter = 3;
        else if (p >= 0.64 && p < 0.85) activeChapter = 4;
      }

      if (activeChapter !== lastChapter && refs.chapterRefs?.current) {
        lastChapter = activeChapter;
        refs.chapterRefs.current.forEach((el, idx) => {
          if (!el) return;
          const isVis = idx + 1 === activeChapter;
          el.classList.toggle('chapter-visible', isVis);
          el.classList.toggle('chapter-hidden', !isVis);
        });
      }

      // Update dynamic 3D-to-2D SVG leader line using cached rect (avoids forced reflow per frame)
      if (
        inHeroZone &&
        window.innerWidth >= 768 &&
        refs.specsCard?.current &&
        refs.calloutLine?.current &&
        refs.calloutDot?.current &&
        refs.calloutRing?.current
      ) {
        if (!cachedSpecsRect) updateCachedSpecsRect();
        fenderAnchor.getWorldPosition(projVec);
        projVec.project(camera);

        const sx = (projVec.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-projVec.y * 0.5 + 0.5) * window.innerHeight;

        const rect = cachedSpecsRect || refs.specsCard.current.getBoundingClientRect();
        const cardX = rect.left;
        const cardY = rect.top + rect.height * 0.36;
        const elbowX = cardX - 42;

        refs.calloutLine.current.setAttribute(
          'points',
          `${cardX},${cardY} ${elbowX},${cardY} ${sx},${sy}`
        );
        refs.calloutDot.current.setAttribute('cx', String(sx));
        refs.calloutDot.current.setAttribute('cy', String(sy));
        refs.calloutRing.current.setAttribute('cx', String(sx));
        refs.calloutRing.current.setAttribute('cy', String(sy));
      }
    };

    const animate = () => {
      frameId = window.requestAnimationFrame(animate);

      const dt = Math.min(clock.getDelta(), 0.1);
      const { autoTour: touring, onStopAutoTour: stopTour, customization: mods } =
        stateRef.current;

      // Skip rendering entirely once scrolled past the hero studio so lower sections get 100% GPU
      if (!touring && window.scrollY > getStudioMaxScroll() + window.innerHeight * 1.15) {
        return;
      }

      // Auto-scroll 360° cinema tour (stops cleanly at the end of #scroll-track)
      if (touring) {
        const maxScroll = getStudioMaxScroll();
        const nextY = window.scrollY + maxScroll * dt * 0.055;
        if (nextY >= maxScroll) {
          window.scrollTo(0, maxScroll);
          stopTour?.();
        } else {
          window.scrollTo(0, nextY);
        }
      }

      // Damping: the camera glides smoothly toward the scroll position (exact previous logic)
      readScroll();
      const scrollVelocity = Math.abs(target - prevTarget) / Math.max(dt, 0.001);
      prevTarget = target;
      current = reducedMotionQuery.matches
        ? target
        : lerp(current, target, 1 - Math.exp(-5 * dt));

      // The angle follows scroll evenly, so the orbit never stalls
      const angle = current * 360;
      let i = 0;
      while (i < CAMERA_KEYS.length - 2 && angle > CAMERA_KEYS[i + 1][0]) i++;
      const a = CAMERA_KEYS[i];
      const b = CAMERA_KEYS[i + 1];
      const t = ease(THREE.MathUtils.clamp((angle - a[0]) / (b[0] - a[0]), 0, 1));

      const fov = lerp(a[3], b[3], t);
      const fovTan = 2 * Math.tan(THREE.MathUtils.degToRad(fov / 2));

      // Distance so the car covers ~70% of viewport width (safely framed on ultrawide/portrait)
      const widthFitDist = carDims.length / TARGET_WIDTH_COVERAGE / (fovTan * camera.aspect);
      const heightFitDist = carDims.height / 0.62 / fovTan;
      const baseFitDist = Math.max(widthFitDist, heightFitDist, carDims.length * 0.88);
      const dist = baseFitDist * lerp(a[1], b[1], t);

      const rad = THREE.MathUtils.degToRad(angle);
      camera.position.set(
        Math.sin(rad) * dist,
        lookAtTarget.y + lerp(a[2], b[2], t),
        Math.cos(rad) * dist
      );
      if (Math.abs(fov - lastFov) > 0.01) {
        camera.fov = fov;
        lastFov = fov;
        camera.updateProjectionMatrix();
      }
      camera.lookAt(lookAtTarget);

      // Scroll-reactive red front & rear glow: flares when scrolling or passing Front/Back views
      const isScrollingNow = scrollVelocity > 0.008 || touring || Math.abs(target - current) > 0.004;
      const frontProximity = Math.max(0, 1 - Math.abs(angle - 110) / 85);
      const rearProximity = Math.max(0, 1 - Math.abs(angle - 265) / 85);
      const viewBoost = Math.max(frontProximity, rearProximity) * 0.85;
      const glowTarget = mods.headlights
        ? Math.min(1, isScrollingNow ? 1 : Math.max(0.25, viewBoost))
        : 0;
      const glowRate = glowTarget > scrollGlow ? 9.0 : 2.2;
      scrollGlow = lerp(scrollGlow, glowTarget, 1 - Math.exp(-glowRate * dt));

      for (const entry of materialsRef.current.lights) {
        const base = entry.original.emissiveIntensity || 1.0;
        entry.mat.emissiveIntensity = mods.headlights ? lerp(base * 0.9, 5.5, scrollGlow) : 0.05;
      }
      for (const entry of materialsRef.current.headlightGlass) {
        entry.mat.emissiveIntensity = mods.headlights ? lerp(0.25, 3.2, scrollGlow) : 0;
      }

      headlightRig.halos.forEach(({ sprite, mat, end }) => {
        sprite.getWorldPosition(worldHlPos);
        toCam.subVectors(camera.position, worldHlPos).normalize();
        const dir = end === 'front' ? worldForward : worldBackward;
        const facing = THREE.MathUtils.clamp((toCam.dot(dir) + 0.18) / 0.68, 0, 1);
        mat.opacity = scrollGlow * 0.95 * facing;
        const s = lerp(0.75, 1.35, scrollGlow);
        sprite.scale.set(s, s * 0.56, 1);
      });

      // Smooth aftermarket mod animations
      const targetWingY = mods.wing ? 1 : 0.01;
      if (mods.wing) gtWingGroup.visible = true;
      gtWingGroup.scale.y += (targetWingY - gtWingGroup.scale.y) * Math.min(1, dt * 10);
      if (!mods.wing && gtWingGroup.scale.y < 0.03) gtWingGroup.visible = false;

      const targetSplitZ = mods.splitter ? 1 : 0.01;
      if (mods.splitter) aeroSplitterGroup.visible = true;
      aeroSplitterGroup.scale.z += (targetSplitZ - aeroSplitterGroup.scale.z) * Math.min(1, dt * 10);
      if (!mods.splitter && aeroSplitterGroup.scale.z < 0.03) aeroSplitterGroup.visible = false;

      const targetBodyY = mods.lowered ? -0.05 : 0;
      bodyPivot.position.y += (targetBodyY - bodyPivot.position.y) * Math.min(1, dt * 8);

      // Smooth hydraulic Lamborghini scissor-door animation
      const doorTarget = mods.doorsOpen ? 1 : 0;
      doorProgress = lerp(doorProgress, doorTarget, 1 - Math.exp(-4.5 * dt));
      const openAngle = THREE.MathUtils.degToRad(58) * doorProgress;
      if (doorBones.left && doorBones.leftRestQuat) {
        doorDeltaQuat.setFromAxisAngle(doorAxisZ, -openAngle);
        doorBones.left.quaternion.copy(doorBones.leftRestQuat).multiply(doorDeltaQuat);
      }
      if (doorBones.right && doorBones.rightRestQuat) {
        doorDeltaQuat.setFromAxisAngle(doorAxisZ, openAngle);
        doorBones.right.quaternion.copy(doorBones.rightRestQuat).multiply(doorDeltaQuat);
      }

      const phaseLabel = (t < 0.5 ? a : b)[4];
      updateUI(current, angle, phaseLabel);

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('scroll', readScroll);
      window.removeEventListener('resize', resize);
      disposeObjectTree(scene);
      envRT.dispose();
      renderer.dispose();
    };
  }, [modelUrl]);

  return (
    <>
      <div className="fixed inset-0 z-10">
        <canvas ref={canvasRef} className="studio-canvas" />
      </div>
      {loadError ? (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-red-900/90 border border-red-500/40 text-xs text-red-100 backdrop-blur-md">
          {loadError}
        </div>
      ) : !isLoaded ? (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full glass-pill text-xs text-zinc-200 tabular-nums pointer-events-none">
          Loading Lamborghini model… {loadProgress}%
        </div>
      ) : null}
    </>
  );
}
