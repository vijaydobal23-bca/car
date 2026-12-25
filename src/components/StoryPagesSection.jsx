import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HEADLIGHT_OPTIONS } from '../data/studioContent.js';
import { fetchGlbArrayBuffer } from '../utils/glbCache.js';
import RevealText from './RevealText.jsx';

const TARGET_CAR_LENGTH = 4.65;
const STREAMLINE_COUNT = 26;
const WAVE_BAR_COUNT = 28;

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

function buildSoftboxEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b0e14);

  const brightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const coolMat = new THREE.MeshBasicMaterial({ color: 0xaad4ff });

  for (const [x, y, z, w, h] of [
    [-2.5, 5.4, 0, 0.75, 13],
    [0, 5.9, 0, 1.0, 13],
    [2.5, 5.4, 0, 0.75, 13],
  ]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), brightMat);
    m.position.set(x, y, z);
    m.rotation.x = Math.PI / 2;
    envScene.add(m);
  }

  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(12, 1.9), coolMat);
    panel.position.set(side * 7.8, 2.2, 0);
    panel.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
    envScene.add(panel);
  }

  const rt = pmrem.fromScene(envScene, 0.04);
  disposeObjectTree(envScene);
  pmrem.dispose();
  return rt;
}

function createGlowSpriteTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 2, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(255,255,255,0.62)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(256, 256, 18, 256, 256, 248);
  grad.addColorStop(0, 'rgba(0,0,0,0.92)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.52)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  return new THREE.CanvasTexture(c);
}

/**
 * Generates aerodynamic wind-tunnel streamline curves flowing over the Lamborghini wedge.
 */
function buildWindStreamlines() {
  const group = new THREE.Group();
  const ribbons = [];

  for (let i = 0; i < STREAMLINE_COUNT; i++) {
    const lane = i / (STREAMLINE_COUNT - 1); // 0..1
    const zOffset = (lane - 0.5) * 3.1;
    const baseHeight = 0.25 + ((i * 37) % 100) / 100 * 1.45;
    const phase = (i * 1.73) % (Math.PI * 2);
    const speed = 1.6 + ((i * 23) % 10) * 0.14;

    const pts = [];
    const segs = 36;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs; // 0..1 across X
      const x = THREE.MathUtils.lerp(-5.8, 5.8, u);
      // Aerodynamic hump mimicking air sweeping cleanly over a wedge supercar
      const hump =
        Math.exp(-Math.pow((x - 0.1) / 2.2, 2)) *
        Math.max(0.18, 1.38 - baseHeight * 0.45) *
        Math.exp(-Math.abs(zOffset) * 0.28);
      pts.push(new THREE.Vector3(x, baseHeight + hump, zOffset));
    }

    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 28, 0.009 + (i % 3 === 0 ? 0.005 : 0), 4, false);
    // Keep only a sliding glowing dash via drawRange
    const indexCount = geo.index ? geo.index.count : geo.attributes.position.count;
    const mat = new THREE.MeshBasicMaterial({
      color: i % 4 === 0 ? 0x67e8f9 : 0xdbeafe,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);
    ribbons.push({ mesh, mat, indexCount, phase, speed });
  }

  return { group, ribbons };
}

export default function StoryPagesSection({ modelUrl = '/lambo.glb', customization }) {
  const wrapperRef = useRef(null);
  const canvasRef = useRef(null);
  const [revving, setRevving] = useState(false);
  const [sceneActive, setSceneActive] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [modelError, setModelError] = useState(null);

  // Direct DOM refs for 60fps scroll choreography (zero React re-renders on scroll)
  const bgLayer1Ref = useRef(null);
  const bgLayer2Ref = useRef(null);
  const page1GroupRef = useRef(null);
  const page2GroupRef = useRef(null);
  const p1LinesRef = useRef([]);
  const p2LinesRef = useRef([]);
  const scanLineRef = useRef(null);
  const rpmArcRef = useRef(null);
  const rpmTextRef = useRef(null);
  const speedTextRef = useRef(null);
  const waveBarsRef = useRef([]);
  const coordRef = useRef(null);
  const wipeBarRef = useRef(null);
  const navPillRef = useRef(null);
  const stageBadgeRef = useRef(null);

  const customRef = useRef(customization);
  customRef.current = customization;
  const revvingRef = useRef(revving);
  revvingRef.current = revving;
  const applyCustomRef = useRef(null);

  useEffect(() => {
    applyCustomRef.current?.(customization);
  }, [customization, modelReady]);

  // Lazy-mount WebGL only when approaching this section so we don't parse 3x 40MB GLBs on page load
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return undefined;

    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSceneActive(true);
        }
      },
      { rootMargin: '600px 0px' }
    );
    obs.observe(wrapper);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!sceneActive) return undefined;
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapper || !canvas) return undefined;

    let disposed = false;
    setModelReady(false);
    setModelError(null);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      console.error('StoryPages WebGL init failed:', err);
      setModelError('WebGL unavailable for this section');
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;

    const onContextLost = (e) => {
      e.preventDefault();
      setModelError('WebGL context lost — scroll or reload to restore');
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);

    const scene = new THREE.Scene();
    const envRT = buildSoftboxEnv(renderer);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 1.15;

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 1.35, 7.6);
    camera.lookAt(0, 0.62, 0);

    // Dynamic lighting shifts from cold Wind-Tunnel Cyan (Page 1) -> Molten Crimson (Page 2)
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0b0e14, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xeef6ff, 2.0);
    keyLight.position.set(5, 8, 7);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.65);
    rimLight.position.set(-7, 4.5, -5);
    scene.add(rimLight);

    const accentPoint = new THREE.PointLight(0x22d3ee, 2.4, 14, 1.6);
    accentPoint.position.set(0, 2.2, -3.5);
    scene.add(accentPoint);

    // Glowing architectural scan ring underneath the car
    const ringOuter = new THREE.Mesh(
      new THREE.RingGeometry(2.85, 2.9, 96),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ringOuter.rotation.x = -Math.PI / 2;
    ringOuter.position.y = 0.01;
    scene.add(ringOuter);

    const ringInner = new THREE.Mesh(
      new THREE.RingGeometry(2.25, 2.275, 96),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
      })
    );
    ringInner.rotation.x = -Math.PI / 2;
    ringInner.position.y = 0.008;
    scene.add(ringInner);

    // Live wind-tunnel aerodynamic streamlines
    const wind = buildWindStreamlines();
    scene.add(wind.group);

    // Car root moves continuously from Page 1 -> dramatic head-on apex -> Page 2
    const carRoot = new THREE.Group();
    scene.add(carRoot);

    const shadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 5.6),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.012;
    carRoot.add(shadowPlane);

    const carModelPivot = new THREE.Group();
    carRoot.add(carModelPivot);

    const glowTex = createGlowSpriteTexture();
    const haloGroup = new THREE.Group();
    carModelPivot.add(haloGroup);

    const handles = {
      attached: false,
      bodyPaint: [],
      wheels: [],
      calipers: [],
      lights: [],
      lensGlass: [],
      axles: [],
      halos: [],
    };

    const applyCustomization = (mods) => {
      if (!mods || !handles.attached) return;

      for (const entry of handles.bodyPaint) {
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
        mat.needsUpdate = true;
      }

      for (const entry of handles.wheels) {
        if (mods.wheelColor === 'original') entry.mat.color.copy(entry.original.color);
        else entry.mat.color.set(mods.wheelColor);
      }

      for (const entry of handles.calipers) {
        if (mods.caliperColor === 'original') entry.mat.color.copy(entry.original.color);
        else entry.mat.color.set(mods.caliperColor);
      }

      const hl = getHeadlightColors(mods.headlightColor);
      for (const entry of handles.lights) {
        if (entry.mat.emissive) entry.mat.emissive.set(hl.emissive);
      }
      for (const entry of handles.lensGlass) {
        if (entry.mat.emissive) entry.mat.emissive.set(hl.emissive);
      }
      for (const h of handles.halos) {
        h.mat.color.set(hl.halo);
      }
    };
    applyCustomRef.current = applyCustomization;

    // Parse from shared cached ArrayBuffer (zero extra 40 MB download)
    const maxAnisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const loader = new GLTFLoader();
    fetchGlbArrayBuffer(modelUrl)
      .then((buffer) => {
        if (disposed) return;
        loader.parse(
          buffer,
          '',
          (gltf) => {
            if (disposed) {
              disposeObjectTree(gltf.scene);
              return;
            }

            const model = gltf.scene;
            const seenMats = new Set();

            model.traverse((child) => {
              if (!child.isMesh || !child.material) return;
              const list = Array.isArray(child.material) ? child.material : [child.material];
              for (const m of list) {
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
                };

                if (/vehicle_generic_smallspecmap_(PRIMARY|SECONDARY)|emc180_SECONDARY/i.test(name)) {
                  handles.bodyPaint.push({ mat: m, original: snapshot });
                } else if (/^rims_1|^carpaint_rims/i.test(name)) {
                  handles.wheels.push({ mat: m, original: snapshot });
                } else if (/^Caliper/i.test(name)) {
                  handles.calipers.push({ mat: m, original: snapshot });
                } else if (/hltex1_diff/i.test(name)) {
                  handles.lights.push({ mat: m, original: snapshot });
                }
              }
            });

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

            // Front (-Z) & Rear (+Z) lens glass clones
            model.traverse((child) => {
              if (!child.isMesh || !child.material || child.material.name !== 'glass_light') return;
              const meshBox = new THREE.Box3().setFromObject(child);
              const meshCenter = meshBox.getCenter(new THREE.Vector3());
              if (meshCenter.z < -scaledSize.z * 0.25 || meshCenter.z > scaledSize.z * 0.3) {
                const cloned = child.material.clone();
                child.material = cloned;
                handles.lensGlass.push({ mat: cloned });
              }
            });

            // Real spinning axle pivots
            const frontSpin = [];
            const rearSpin = [];
            let frontTire = null;
            let rearTire = null;
            model.traverse((child) => {
              if (!child.isMesh || child.isSkinnedMesh || !child.material) return;
              const matName = Array.isArray(child.material)
                ? child.material[0]?.name || ''
                : child.material.name || '';
              if (/^Caliper/i.test(matName)) return;

              const isFront =
                /^(front_tires|rims_1|carpaint_rims|carpaint_rims_0|rotors|ext_plastics|metal|Engexttex1Mtl|redbodylight)$/i.test(
                  matName
                ) || matName === 'front_tires.001';
              const isRear =
                /^(rear_tires|rear_tires_0|rims_1|carpaint_rims_0|rotors|ext_plastics|metal|Engexttex1Mtl|redbodylight)\.001$/i.test(
                  matName
                );
              if (matName === 'front_tires.001') frontTire = child;
              if (matName === 'rear_tires.001') rearTire = child;
              if (isFront) frontSpin.push(child);
              else if (isRear) rearSpin.push(child);
            });

            carModelPivot.add(model);
            carModelPivot.updateMatrixWorld(true);

            const makeAxle = (tireMesh, meshes) => {
              if (!tireMesh || meshes.length === 0) return;
              // Compute axle center in carModelPivot's LOCAL space so carRoot's scroll
              // position/rotation never offsets the tires when GLB parsing completes.
              const invPivot = new THREE.Matrix4().copy(carModelPivot.matrixWorld).invert();
              if (!tireMesh.geometry.boundingBox) tireMesh.geometry.computeBoundingBox();
              const toLocal = new THREE.Matrix4().multiplyMatrices(invPivot, tireMesh.matrixWorld);
              const localBox = new THREE.Box3()
                .copy(tireMesh.geometry.boundingBox)
                .applyMatrix4(toLocal);
              const tCenter = localBox.getCenter(new THREE.Vector3());
              const tSize = localBox.getSize(new THREE.Vector3());
              const pivot = new THREE.Group();
              pivot.position.set(0, tCenter.y, tCenter.z);
              carModelPivot.add(pivot);
              pivot.updateMatrixWorld(true);
              for (const mesh of meshes) pivot.attach(mesh);
              handles.axles.push({ pivot, radius: Math.max(0.25, tSize.y * 0.5) });
            };
            makeAxle(frontTire, frontSpin);
            makeAxle(rearTire, rearSpin);

            // Light halos
            const hlX = scaledSize.x * 0.34;
            const hlY = scaledSize.y * 0.54;
            const hlZ = -scaledSize.z * 0.39;
            const tlX = scaledSize.x * 0.3;
            const tlY = scaledSize.y * 0.64;
            const tlZ = scaledSize.z * 0.46;
            const activeHl = getHeadlightColors(customRef.current?.headlightColor);

            for (const end of ['front', 'rear']) {
              for (const side of [-1, 1]) {
                const haloMat = new THREE.SpriteMaterial({
                  map: glowTex,
                  color: new THREE.Color(activeHl.halo),
                  transparent: true,
                  opacity: 0.78,
                  blending: THREE.AdditiveBlending,
                  depthWrite: false,
                });
                const sprite = new THREE.Sprite(haloMat);
                sprite.scale.set(0.95, 0.54, 1);
                if (end === 'front') sprite.position.set(side * hlX, hlY, hlZ - 0.08);
                else sprite.position.set(side * tlX, tlY, tlZ + 0.08);
                haloGroup.add(sprite);
                handles.halos.push({ sprite, mat: haloMat, end });
              }
            }

            handles.attached = true;
            applyCustomization(customRef.current);
            setModelReady(true);
          },
          (err) => {
            if (!disposed) {
              console.error('StoryPages GLB parse failed:', err);
              setModelError('Failed to parse lambo.glb');
            }
          }
        );
      })
      .catch((err) => {
        if (!disposed) {
          console.error('StoryPages GLB load failed:', err);
          setModelError('Failed to load lambo.glb');
        }
      });

    let isVisible = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
      },
      { threshold: 0.01 }
    );
    observer.observe(wrapper);

    const resize = () => {
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', resize);
    resize();

    const updateSplitLines = (refs, visibility) => {
      refs.forEach((el, idx) => {
        if (!el) return;
        const local = THREE.MathUtils.clamp((visibility - idx * 0.07) / 0.62, 0, 1);
        const eased = 1 - Math.pow(1 - local, 3);
        el.style.transform = `translate3d(0, ${(1 - eased) * 115}%, 0)`;
        el.style.opacity = String(eased);
      });
    };

    const readProgress = () => {
      const rect = wrapper.getBoundingClientRect();
      const maxTravel = Math.max(1, wrapper.offsetHeight - window.innerHeight);
      return THREE.MathUtils.clamp(-rect.top / maxTravel, 0, 1);
    };

    const colorCyan = new THREE.Color(0x38bdf8);
    const colorCrimson = new THREE.Color(0xff2a2a);
    const colorCoolKey = new THREE.Color(0xeef6ff);
    const colorWarmKey = new THREE.Color(0xffd6c9);
    const colorTemp = new THREE.Color();

    const worldHlPos = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    const localForward = new THREE.Vector3(0, 0, -1);
    const localBackward = new THREE.Vector3(0, 0, 1);
    const worldDir = new THREE.Vector3();

    const clock = new THREE.Clock();
    let elapsed = 0;
    let smoothP = 0;
    let prevP = 0;
    let wheelAngle = 0;
    let revLevel = 0;
    let frameId = 0;

    const animate = () => {
      frameId = window.requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      if (!isVisible) return;

      elapsed += dt;
      const targetP = readProgress();
      smoothP = THREE.MathUtils.lerp(smoothP, targetP, 1 - Math.exp(-5.5 * dt));
      const e = easeInOutCubic(smoothP);
      const vel = Math.abs(smoothP - prevP) / Math.max(dt, 0.001);

      // Rev boost state for Page 2's interactive V12 button
      const revTarget = revvingRef.current ? 1 : 0;
      revLevel = THREE.MathUtils.lerp(revLevel, revTarget, 1 - Math.exp(-7 * dt));

      // Color world crossfade: Cold Wind-Tunnel Cyan (0) -> Molten Crimson Redline (1)
      const moodMix = THREE.MathUtils.clamp((smoothP - 0.3) / 0.42, 0, 1);
      colorTemp.lerpColors(colorCyan, colorCrimson, moodMix);
      rimLight.color.copy(colorTemp);
      accentPoint.color.copy(colorTemp);
      accentPoint.intensity = 2.4 + moodMix * 2.2 + revLevel * 3.0;
      ringOuter.material.color.copy(colorTemp);
      keyLight.color.lerpColors(colorCoolKey, colorWarmKey, moodMix);

      // Continuous sweeping car motion from Page 1 (profile right-facing) -> head-on surge -> Page 2 (power stance left)
      const isCompact = camera.aspect < 1.1;
      const carX = THREE.MathUtils.lerp(isCompact ? 0 : 0.35, isCompact ? 0 : -1.05, e);
      const carZ = Math.sin(e * Math.PI) * 1.45; // surges right toward camera mid-scroll!
      // At p=0: pure dramatic profile facing RIGHT (yaw = -PI/2);
      // sweeps through head-on (yaw = -PI) and settles into menacing rear/front 3/4 on Page 2
      const carYaw = THREE.MathUtils.lerp(
        -Math.PI * 0.5 - 0.12,
        -Math.PI * 1.5 + 0.46,
        e
      );

      // Subtle chassis shake when revving V12 on Page 2
      const vibX = revLevel * Math.sin(elapsed * 58) * 0.018;
      const vibY = revLevel * Math.cos(elapsed * 46) * 0.012;

      carRoot.position.set(carX + vibX, vibY, carZ);
      carRoot.rotation.y = carYaw;
      carRoot.rotation.z = Math.sin(e * Math.PI) * 0.035;

      // Spin all 4 Lamborghini tires smoothly with scroll travel + rev boost
      wheelAngle -= (smoothP - prevP) * 32 + (1 - moodMix) * dt * 2.6 + revLevel * dt * 16;
      prevP = smoothP;
      handles.axles.forEach(({ pivot }) => {
        pivot.rotation.x = wheelAngle;
      });

      // Scan rings gently rotate & breathe
      ringOuter.position.set(carX * 0.5, 0.01, carZ * 0.35);
      ringOuter.scale.setScalar(1 + Math.sin(elapsed * 1.8) * 0.025 + revLevel * 0.08);
      ringInner.position.set(carX * 0.5, 0.008, carZ * 0.35);

      // Animate wind-tunnel streamline dashes (flow strongly on Page 1, whip off into red streak mode on Page 2)
      wind.group.visible = moodMix < 0.96;
      wind.ribbons.forEach((r) => {
        const dashLen = Math.floor(r.indexCount * (0.28 + Math.min(0.22, vel * 0.35)));
        const cycle = (elapsed * r.speed * (1 + vel * 2.5) + r.phase) % (Math.PI * 2);
        // Flow from front nose (+X) backward across the roof to the diffuser (-X)
        const startRatio = 1 - cycle / (Math.PI * 2);
        const rawStart = Math.floor(startRatio * Math.max(1, r.indexCount - dashLen));
        // Keep triangle drawRange aligned to multiples of 3
        const alignedStart = rawStart - (rawStart % 3);
        const alignedLen = dashLen - (dashLen % 3);
        r.mesh.geometry.setDrawRange(alignedStart, alignedLen);
        r.mat.opacity = (1 - moodMix) * (0.34 + Math.min(0.55, vel * 0.6));
      });

      // Dynamic camera arc: low sweeping profile -> rising dramatic power reveal
      const baseDist = (isCompact ? 9.2 : 7.5) * Math.max(1, 1.0 / Math.max(camera.aspect, 0.58));
      camera.position.set(
        Math.sin(e * Math.PI) * 0.45 + vibX * 1.4,
        THREE.MathUtils.lerp(1.12, 1.55, e) - Math.sin(e * Math.PI) * 0.25 + vibY * 1.2,
        baseDist - Math.sin(e * Math.PI) * 0.5
      );
      camera.lookAt(0, 0.62, 0);

      // Headlights & taillights glow stronger on scroll motion, head-on pass, and revving!
      const ledsOn = Boolean(customRef.current?.headlights);
      const lightEnergy = ledsOn
        ? Math.min(1, 0.45 + Math.sin(e * Math.PI) * 0.55 + vel * 0.9 + revLevel * 0.85)
        : 0;
      for (const entry of handles.lights) {
        entry.mat.emissiveIntensity = ledsOn ? THREE.MathUtils.lerp(1.4, 6.2, lightEnergy) : 0.05;
      }
      for (const entry of handles.lensGlass) {
        entry.mat.emissiveIntensity = ledsOn ? THREE.MathUtils.lerp(0.6, 3.6, lightEnergy) : 0;
      }
      handles.halos.forEach(({ sprite, mat, end }) => {
        sprite.getWorldPosition(worldHlPos);
        toCam.subVectors(camera.position, worldHlPos).normalize();
        worldDir
          .copy(end === 'front' ? localForward : localBackward)
          .applyQuaternion(carRoot.quaternion)
          .normalize();
        const facing = THREE.MathUtils.clamp((toCam.dot(worldDir) + 0.18) / 0.68, 0, 1);
        mat.opacity = lightEnergy * 0.95 * facing;
        const s = THREE.MathUtils.lerp(0.8, 1.4, lightEnergy);
        sprite.scale.set(s, s * 0.55, 1);
      });

      // Crossfade the 2 starkly contrasting atmospheric backdrops
      if (bgLayer1Ref.current) bgLayer1Ref.current.style.opacity = String(1 - moodMix);
      if (bgLayer2Ref.current) bgLayer2Ref.current.style.opacity = String(moodMix);

      // Mid-transition diagonal wipe shimmer
      const wipeStrength = Math.sin(e * Math.PI);
      if (wipeBarRef.current) {
        wipeBarRef.current.style.opacity = String(wipeStrength * 0.25);
        wipeBarRef.current.style.transform = `translate3d(${(e - 0.5) * 140}vw, 0, 0) skewX(-18deg)`;
      }

      // Page 1 & Page 2 masked typography reveals
      const p1Vis = THREE.MathUtils.clamp(1 - (smoothP - 0.14) / 0.3, 0, 1);
      const p2Vis = THREE.MathUtils.clamp((smoothP - 0.52) / 0.34, 0, 1);
      updateSplitLines(p1LinesRef.current, p1Vis);
      updateSplitLines(p2LinesRef.current, p2Vis);

      if (page1GroupRef.current) {
        page1GroupRef.current.style.pointerEvents = p1Vis > 0.3 ? 'auto' : 'none';
      }
      if (page2GroupRef.current) {
        page2GroupRef.current.style.pointerEvents = p2Vis > 0.3 ? 'auto' : 'none';
      }

      // Sweeping vertical laser scanline on Page 1
      if (scanLineRef.current) {
        const scanX = ((elapsed * 0.28) % 1) * 100;
        scanLineRef.current.style.left = `${scanX}%`;
        scanLineRef.current.style.opacity = String((1 - moodMix) * 0.32);
      }

      // Live drafting coordinate readout
      if (coordRef.current) {
        const mach = (0.18 + Math.sin(e * Math.PI) * 0.12 + moodMix * 0.08 + revLevel * 0.06).toFixed(2);
        coordRef.current.textContent = `X ${carX >= 0 ? '+' : ''}${carX.toFixed(2)}  ·  YAW ${Math.round(
          THREE.MathUtils.radToDeg(carYaw)
        )}°  ·  MACH ${mach}`;
      }

      // Live RPM tachometer ring & digital speed on Page 2
      const rpm = Math.round(
        THREE.MathUtils.lerp(1200, 7400, p2Vis) +
          revLevel * 2100 +
          Math.sin(elapsed * 19) * (90 + revLevel * 260)
      );
      const clampedRpm = Math.min(9500, Math.max(950, rpm));
      const rpmPct = (clampedRpm - 900) / 8600;
      const circumference = 2 * Math.PI * 195;
      if (rpmArcRef.current) {
        rpmArcRef.current.style.strokeDashoffset = String(circumference * (1 - rpmPct * 0.72));
      }
      if (rpmTextRef.current) {
        rpmTextRef.current.textContent = `${clampedRpm.toLocaleString()} RPM`;
      }
      if (speedTextRef.current) {
        const kmh = Math.round(THREE.MathUtils.lerp(0, 294, p2Vis) + revLevel * 74);
        speedTextRef.current.textContent = String(Math.min(368, kmh)).padStart(3, '0');
      }

      // Live V12 harmonic exhaust waveform bars
      waveBarsRef.current.forEach((bar, i) => {
        if (!bar) return;
        const amp =
          0.18 +
          Math.abs(Math.sin(elapsed * (6.5 + revLevel * 9) + i * 0.52)) *
            (0.32 + revLevel * 0.5) *
            (0.45 + 0.55 * Math.sin((i / WAVE_BAR_COUNT) * Math.PI));
        bar.style.transform = `scaleY(${Math.max(0.12, amp)})`;
      });

      if (stageBadgeRef.current) {
        stageBadgeRef.current.textContent =
          smoothP < 0.5 ? '01 · WIND TUNNEL' : '02 · REDLINE DYNO';
      }
      if (navPillRef.current) {
        navPillRef.current.style.width = `${(smoothP * 100).toFixed(1)}%`;
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('webglcontextlost', onContextLost, false);
      observer.disconnect();
      applyCustomRef.current = null;
      disposeObjectTree(scene);
      envRT.dispose();
      renderer.dispose();
    };
  }, [modelUrl, sceneActive]);

  const circumference = 2 * Math.PI * 195;

  return (
    <section
      ref={wrapperRef}
      id="story-pages"
      className="relative z-30 w-full h-[280vh] bg-[#050507] border-t border-white/10"
    >
      <div className="sticky top-0 w-full h-screen min-h-[620px] overflow-hidden">
        {/* WORLD 1 BACKDROP: Cold Architectural Wind-Tunnel Cyan */}
        <div
          ref={bgLayer1Ref}
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 68% 54% at 52% 56%, rgba(14, 72, 110, 0.36) 0%, rgba(7, 13, 22, 0.96) 56%, #05080d 100%)',
          }}
        >
          {/* Drafting edge ruler ticks */}
          <div
            className="absolute inset-x-0 top-0 h-5 opacity-25"
            style={{
              backgroundImage:
                'repeating-linear-gradient(to right, rgba(125,211,252,0.5) 0, rgba(125,211,252,0.5) 1px, transparent 1px, transparent 28px)',
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-5 opacity-20"
            style={{
              backgroundImage:
                'repeating-linear-gradient(to right, rgba(125,211,252,0.45) 0, rgba(125,211,252,0.45) 1px, transparent 1px, transparent 28px)',
            }}
          />
          {/* Giant outlined numeral 01 */}
          <span
            aria-hidden="true"
            className="absolute top-[8%] right-[4%] sm:right-[7%] font-bold leading-none select-none"
            style={{
              fontSize: 'clamp(9rem, 26vw, 22rem)',
              color: 'transparent',
              WebkitTextStroke: '1px rgba(125, 211, 252, 0.14)',
            }}
          >
            01
          </span>
        </div>

        {/* WORLD 2 BACKDROP: Molten V12 Redline Crimson Darkroom */}
        <div
          ref={bgLayer2Ref}
          className="absolute inset-0 pointer-events-none"
          style={{
            opacity: 0,
            background:
              'radial-gradient(ellipse 64% 58% at 34% 55%, rgba(190, 22, 28, 0.42) 0%, rgba(28, 7, 9, 0.94) 55%, #080304 100%)',
          }}
        >
          {/* Giant outlined numeral 02 */}
          <span
            aria-hidden="true"
            className="absolute top-[6%] left-[4%] sm:left-[7%] font-bold leading-none select-none"
            style={{
              fontSize: 'clamp(9rem, 26vw, 22rem)',
              color: 'transparent',
              WebkitTextStroke: '1px rgba(255, 80, 80, 0.16)',
            }}
          >
            02
          </span>
        </div>

        {/* Sweeping laser scanline (Page 1 only) */}
        <div
          ref={scanLineRef}
          className="absolute inset-y-0 w-[1px] bg-gradient-to-b from-transparent via-cyan-300 to-transparent pointer-events-none z-10"
          style={{ left: '20%', opacity: 0.3 }}
        />

        {/* Mid-transition diagonal light wipe */}
        <div
          ref={wipeBarRef}
          className="absolute inset-y-0 left-0 w-[26vw] bg-gradient-to-r from-transparent via-white to-transparent pointer-events-none z-20 will-change-transform"
          style={{ opacity: 0 }}
        />

        {/* Top-left / top-right architectural telemetry corners */}
        <div className="absolute top-7 inset-x-6 sm:inset-x-10 z-30 flex items-center justify-between pointer-events-none text-[10px] uppercase tracking-[0.22em] text-zinc-400">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-white/80" />
            <span ref={stageBadgeRef}>01 · WIND TUNNEL</span>
          </div>
          <span ref={coordRef} className="font-mono text-zinc-400/90 tabular-nums hidden sm:inline">
            X +0.35 · YAW -97° · MACH 0.18
          </span>
        </div>

        {/* 3D WebGL Canvas (Single Lamborghini bridging both visual worlds) */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 z-10 block w-full h-full outline-none pointer-events-none"
        />

        {modelError ? (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-full bg-red-950/90 border border-red-500/40 text-xs text-red-100 backdrop-blur-md">
            {modelError}
          </div>
        ) : sceneActive && !modelReady ? (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-full glass-pill text-xs text-zinc-200 pointer-events-none">
            Preparing 3D stage…
          </div>
        ) : null}

        {/* Vertical left editorial margin label */}
        <div className="hidden lg:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 pointer-events-none">
          <span
            className="text-[9.5px] uppercase tracking-[0.34em] text-white/30 whitespace-nowrap"
            style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
          >
            Aerodynamic Study · Sant&apos;Agata Studio
          </span>
        </div>

        {/* PAGE 01 OVERLAY: WIND TUNNEL SCULPTURE */}
        <div
          ref={page1GroupRef}
          className="absolute inset-0 z-20 flex flex-col justify-between px-6 sm:px-12 lg:px-16 pt-20 pb-20 pointer-events-auto"
        >
          <div className="max-w-[540px]">
            <div className="overflow-hidden">
              <div
                ref={(el) => {
                  p1LinesRef.current[0] = el;
                }}
                className="will-change-transform flex items-center gap-3 text-[10.5px] uppercase tracking-[0.24em] text-cyan-300 font-semibold"
              >
                <span>
                  <RevealText effect="scramble" delay={100}>Chapter 01</RevealText>
                </span>
                <span className="w-8 h-[1px] bg-cyan-300/60" />
                <span>
                  <RevealText effect="scramble" delay={220}>Airflow Architecture</RevealText>
                </span>
              </div>
            </div>
            <h2
              className="mt-3 text-white leading-[0.94] uppercase"
              style={{
                fontSize: 'clamp(3rem, 6.4vw, 5.8rem)',
              }}
            >
              <span className="block overflow-hidden">
                <span
                  ref={(el) => {
                    p1LinesRef.current[1] = el;
                  }}
                  className="block will-change-transform"
                >
                  Carved by
                </span>
              </span>
              <span className="block overflow-hidden">
                <span
                  ref={(el) => {
                    p1LinesRef.current[2] = el;
                  }}
                  className="block will-change-transform text-cyan-200"
                >
                  Velocity.
                </span>
              </span>
            </h2>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="overflow-hidden max-w-[360px]">
              <p
                ref={(el) => {
                  p1LinesRef.current[3] = el;
                }}
                className="will-change-transform text-[13px] sm:text-[14px] leading-[1.6] text-zinc-300/90"
              >
                Watch live laminar flow hug the razor wedge profile — channeling air over the canopy
                to generate relentless downforce without parasitic drag.
              </p>
            </div>
            <div className="overflow-hidden">
              <div
                ref={(el) => {
                  p1LinesRef.current[4] = el;
                }}
                className="will-change-transform flex items-center gap-6 border border-cyan-300/20 bg-slate-950/45 backdrop-blur-md rounded-full px-5 py-2.5 text-[11px] uppercase tracking-[0.16em]"
              >
                <span>
                  <strong className="text-white font-semibold tabular-nums">420 kg</strong>{' '}
                  <span className="text-cyan-200/70">Downforce</span>
                </span>
                <span className="w-[1px] h-3.5 bg-white/15" />
                <span>
                  <strong className="text-white font-semibold tabular-nums">0.29</strong>{' '}
                  <span className="text-cyan-200/70">Cd</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* PAGE 02 OVERLAY: MOLTEN V12 REDLINE DYNO + INTERACTIVE REV */}
        <div
          ref={page2GroupRef}
          className="absolute inset-0 z-20 flex flex-col justify-between px-6 sm:px-12 lg:px-16 pt-20 pb-20 pointer-events-none"
        >
          {/* Floating Live Circular Tachometer Arc (right side) */}
          <div className="hidden md:flex absolute right-10 lg:right-16 top-1/2 -translate-y-1/2 w-[310px] h-[310px] lg:w-[370px] lg:h-[370px] items-center justify-center pointer-events-none">
            <svg viewBox="0 0 440 440" className="w-full h-full -rotate-[215deg]">
              <circle
                cx="220"
                cy="220"
                r="195"
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="4"
                strokeDasharray={`${circumference * 0.72} ${circumference}`}
                strokeLinecap="round"
              />
              <circle
                ref={rpmArcRef}
                cx="220"
                cy="220"
                r="195"
                fill="none"
                stroke="url(#redlineGrad)"
                strokeWidth="6"
                strokeDasharray={circumference}
                strokeDashoffset={circumference}
                strokeLinecap="round"
              />
              <defs>
                <linearGradient id="redlineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#fde68a" />
                  <stop offset="55%" stopColor="#f97316" />
                  <stop offset="100%" stopColor="#ff1e2e" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <div className="text-[10px] uppercase tracking-[0.26em] text-red-300/80 font-semibold">
                V12 Speedometer
              </div>
              <div
                ref={speedTextRef}
                className="mt-1 text-[58px] lg:text-[72px] font-light tracking-[-0.04em] text-white leading-none tabular-nums"
              >
                000
              </div>
              <div className="mt-1 text-[10px] uppercase tracking-[0.28em] text-zinc-400">
                KM / H
              </div>
              <div
                ref={rpmTextRef}
                className="mt-3 px-3 py-1 rounded-full bg-red-500/15 border border-red-400/35 font-mono text-[11px] font-semibold text-red-200 tabular-nums"
              >
                1,200 RPM
              </div>
            </div>
          </div>

          <div className="max-w-[520px] md:ml-auto md:text-right md:mr-[360px] lg:mr-[430px] pointer-events-none">
            <div className="overflow-hidden">
              <div
                ref={(el) => {
                  p2LinesRef.current[0] = el;
                }}
                className="will-change-transform flex md:justify-end items-center gap-3 text-[10.5px] uppercase tracking-[0.24em] text-red-400 font-semibold"
                style={{ opacity: 0, transform: 'translate3d(0, 115%, 0)' }}
              >
                <span>
                  <RevealText effect="scramble" delay={100}>Chapter 02</RevealText>
                </span>
                <span className="w-8 h-[1px] bg-red-400/60" />
                <span>
                  <RevealText effect="scramble" delay={220}>Ignition Sequence</RevealText>
                </span>
              </div>
            </div>
            <h2
              className="mt-3 text-white leading-[0.94] uppercase"
              style={{
                fontSize: 'clamp(3rem, 6.4vw, 5.8rem)',
              }}
            >
              <span className="block overflow-hidden">
                <span
                  ref={(el) => {
                    p2LinesRef.current[1] = el;
                  }}
                  className="block will-change-transform"
                  style={{ opacity: 0, transform: 'translate3d(0, 115%, 0)' }}
                >
                  Pure
                </span>
              </span>
              <span className="block overflow-hidden">
                <span
                  ref={(el) => {
                    p2LinesRef.current[2] = el;
                  }}
                  className="block will-change-transform text-red-500"
                  style={{ opacity: 0, transform: 'translate3d(0, 115%, 0)' }}
                >
                  Instinct.
                </span>
              </span>
            </h2>
          </div>

          {/* Bottom row: live exhaust harmonic waveform + interactive HOLD TO REV button */}
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="overflow-hidden">
              <div
                ref={(el) => {
                  p2LinesRef.current[3] = el;
                }}
                className="will-change-transform flex flex-col gap-2"
                style={{ opacity: 0, transform: 'translate3d(0, 115%, 0)' }}
              >
                <div className="flex items-end gap-[3px] h-9">
                  {Array.from({ length: WAVE_BAR_COUNT }).map((_, i) => (
                    <span
                      key={i}
                      ref={(el) => {
                        waveBarsRef.current[i] = el;
                      }}
                      className="w-[3px] h-full rounded-full bg-gradient-to-t from-red-600 via-orange-400 to-amber-200 origin-bottom will-change-transform"
                      style={{ transform: 'scaleY(0.2)' }}
                    />
                  ))}
                </div>
                <span className="text-[10px] uppercase tracking-[0.22em] text-red-200/70">
                  6.5L NA V12 · Exhaust Harmonic Profile
                </span>
              </div>
            </div>

            <div className="overflow-hidden">
              <div
                ref={(el) => {
                  p2LinesRef.current[4] = el;
                }}
                className="will-change-transform flex items-center gap-3 pointer-events-auto"
                style={{ opacity: 0, transform: 'translate3d(0, 115%, 0)' }}
              >
                <button
                  onPointerDown={() => setRevving(true)}
                  onPointerUp={() => setRevving(false)}
                  onPointerLeave={() => setRevving(false)}
                  onPointerCancel={() => setRevving(false)}
                  onTouchEnd={() => setRevving(false)}
                  className={`px-6 py-3 rounded-full text-[11.5px] font-bold uppercase tracking-[0.18em] transition-all cursor-pointer select-none ${
                    revving
                      ? 'bg-red-500 text-white scale-95 shadow-[0_0_32px_rgba(255,30,46,0.75)]'
                      : 'bg-white text-zinc-950 hover:bg-red-500 hover:text-white shadow-[0_10px_30px_rgba(255,255,255,0.18)]'
                  }`}
                >
                  {revving ? 'Redlining · 9,500 RPM' : 'Hold to Rev V12'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom razor-thin chapter progress line */}
        <div className="absolute bottom-7 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 pointer-events-none">
          <span className="text-[9.5px] uppercase tracking-[0.22em] text-cyan-200/80">01</span>
          <div className="w-28 sm:w-44 h-[2px] rounded-full bg-white/15 overflow-hidden">
            <div
              ref={navPillRef}
              className="h-full bg-gradient-to-r from-cyan-300 via-white to-red-500"
              style={{ width: '0%' }}
            />
          </div>
          <span className="text-[9.5px] uppercase tracking-[0.22em] text-red-300/80">02</span>
        </div>
      </div>
    </section>
  );
}
