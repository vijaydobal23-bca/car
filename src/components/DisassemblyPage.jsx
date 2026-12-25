import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HEADLIGHT_OPTIONS } from '../data/studioContent.js';
import { fetchGlbArrayBuffer } from '../utils/glbCache.js';
import RevealText from './RevealText.jsx';

const TARGET_CAR_LENGTH = 4.65;

const STAGE_LABELS = [
  { id: 'doors', num: '01', label: 'Scissor Doors', detail: 'Dihedral Hinge · 62°' },
  { id: 'hood', num: '02', label: 'Bonnet & V12 Bay', detail: 'Dual-Lift Deck · Wing' },
  { id: 'optics', num: '03', label: 'LED Optics', detail: 'Matrix Lens Array' },
  { id: 'wheels', num: '04', label: 'Wheel Stacks', detail: 'Caliper · Rotor · Tire · Rim' },
];

const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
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
  envScene.background = new THREE.Color(0x0d1018);

  const brightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const coolMat = new THREE.MeshBasicMaterial({ color: 0xcfe2ff });

  for (const [x, y, z, w, h] of [
    [-2.5, 5.4, 0, 0.9, 13],
    [0, 5.9, 0, 1.25, 13],
    [2.5, 5.4, 0, 0.9, 13],
  ]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), brightMat);
    m.position.set(x, y, z);
    m.rotation.x = Math.PI / 2;
    envScene.add(m);
  }

  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.2), coolMat);
    panel.position.set(side * 7.6, 2.3, 0);
    panel.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
    envScene.add(panel);
  }

  const frontPanel = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.4), coolMat);
  frontPanel.position.set(0, 2.6, 8.2);
  frontPanel.rotation.y = Math.PI;
  envScene.add(frontPanel);

  const rt = pmrem.fromScene(envScene, 0.04);
  disposeObjectTree(envScene);
  pmrem.dispose();
  return rt;
}

/**
 * Splits a combined left+right wheel mesh into two independent meshes by triangle
 * centroid X inside carPivot local space so all 4 wheel stacks explode symmetrically.
 */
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
  if (/^Caliper/i.test(matName)) return 0.28;
  if (/^rotors/i.test(matName)) return 0.72;
  if (/^(front_tires|rear_tires)/i.test(matName)) return 1.24;
  return 1.82;
}

/**
 * Single-draw-call architectural blueprint floor (concentric rings + crosshairs).
 */
function createBlueprintFloor() {
  const group = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  for (const r of [2.6, 3.6, 4.8]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.018, 96), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    group.add(ring);
  }

  const crossPts = [
    new THREE.Vector3(-5.5, 0.003, 0),
    new THREE.Vector3(5.5, 0.003, 0),
    new THREE.Vector3(0, 0.003, -5.5),
    new THREE.Vector3(0, 0.003, 5.5),
  ];
  const crossGeo = new THREE.BufferGeometry().setFromPoints(crossPts);
  const crossMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.1,
  });
  group.add(new THREE.LineSegments(crossGeo, crossMat));
  return { group, ringMat };
}

export default function DisassemblyPage({ modelUrl = '/lambo.glb', customization }) {
  const wrapperRef = useRef(null);
  const canvasRef = useRef(null);
  const pctRef = useRef(null);
  const barRef = useRef(null);
  const phaseTitleRef = useRef(null);
  const calloutRefs = useRef([]);

  const [sceneActive, setSceneActive] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [modelError, setModelError] = useState(null);
  // Optional manual override so users can toggle full exploded blueprint vs assembled anytime
  const [manualExplode, setManualExplode] = useState(null);

  const customRef = useRef(customization);
  customRef.current = customization;
  const manualRef = useRef(manualExplode);
  manualRef.current = manualExplode;
  const applyCustomRef = useRef(null);

  useEffect(() => {
    applyCustomRef.current?.(customization);
  }, [customization, modelReady]);

  // Lazy-mount WebGL only when approaching Page 04
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return undefined;

    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setSceneActive(true);
      },
      { rootMargin: '550px 0px' }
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
      console.error('Disassembly WebGL init failed:', err);
      setModelError('WebGL unavailable for disassembly view');
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;

    const onContextLost = (e) => {
      e.preventDefault();
      setModelError('WebGL context lost — reload to restore');
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);

    const scene = new THREE.Scene();
    const envRT = buildSoftboxEnv(renderer);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 1.25;

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);

    // Dramatic high-contrast CAD lighting + warm glow inside the V12 engine bay
    scene.add(new THREE.HemisphereLight(0xf0f6ff, 0x0b0c10, 0.78));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(6, 10, 7);
    scene.add(keyLight);

    const redRim = new THREE.DirectionalLight(0xff4242, 1.5);
    redRim.position.set(-7, 5, -6);
    scene.add(redRim);

    const coolRim = new THREE.DirectionalLight(0x93c5fd, 1.25);
    coolRim.position.set(7, 4, -7);
    scene.add(coolRim);

    const engineBayLight = new THREE.PointLight(0xff2e2e, 0, 5.5, 1.8);
    engineBayLight.position.set(0, 1.1, 1.05);
    scene.add(engineBayLight);

    const blueprint = createBlueprintFloor();
    scene.add(blueprint.group);

    // Single draw-call CAD guide lines linking exploded parts back to chassis axes
    const guideLineMat = new THREE.LineBasicMaterial({
      color: 0xff3b3b,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const guidePositions = new Float32Array(12 * 2 * 3);
    const guideGeo = new THREE.BufferGeometry();
    guideGeo.setAttribute('position', new THREE.BufferAttribute(guidePositions, 3));
    const guideLines = new THREE.LineSegments(guideGeo, guideLineMat);
    scene.add(guideLines);

    const carPivot = new THREE.Group();
    scene.add(carPivot);

    // Track subtle mouse tilt for interactive inspection feel
    let pointerX = 0;
    let pointerY = 0;
    let smoothPX = 0;
    let smoothPY = 0;
    const onPointerMove = (e) => {
      pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const handles = {
      attached: false,
      bodyPaint: [],
      wheels: [],
      calipers: [],
      lights: [],
      lensGlass: [],
      bones: {
        doorLeft: null,
        doorRight: null,
        bonnet: null,
        boot: null,
        wing: null,
        headlightGlass: null,
        taillightGlass: null,
      },
      rest: {},
      explodeParts: [],
      axleZFront: -1.4,
      axleZRear: 1.2,
      axleY: 0.34,
      frontOpticZ: -1.8,
      rearOpticZ: 2.1,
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
        entry.mat.emissiveIntensity = mods.headlights ? 4.2 : 0.05;
      }
      for (const entry of handles.lensGlass) {
        if (entry.mat.emissive) entry.mat.emissive.set(hl.emissive);
        entry.mat.emissiveIntensity = mods.headlights ? 3.0 : 0;
      }
    };
    applyCustomRef.current = applyCustomization;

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

            const boneNameMap = {
              door_dside_f_28: 'doorLeft',
              door_pside_f_31: 'doorRight',
              bonnet_56: 'bonnet',
              boot_20: 'boot',
              wing_7_6: 'wing',
              headlight_glass_41: 'headlightGlass',
              taillight_glass_40: 'taillightGlass',
            };

            model.traverse((child) => {
              const key = boneNameMap[child.name];
              if (key) {
                handles.bones[key] = child;
                handles.rest[key] = {
                  pos: child.position.clone(),
                  quat: child.quaternion.clone(),
                };
              }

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

            // Normalize scale, center X/Z, sit tires flush on y = 0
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

            handles.frontOpticZ = -scaledSize.z * 0.4;
            handles.rearOpticZ = scaledSize.z * 0.46;

            // Clone front (-Z) & rear (+Z) lens glass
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

            carPivot.add(model);
            carPivot.updateMatrixWorld(true);
            const invPivot = new THREE.Matrix4().copy(carPivot.matrixWorld).invert();

            // Record exact axle coordinates for CAD axis guide lines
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
                  handles.axleZFront = c.z;
                  handles.axleY = c.y;
                } else {
                  handles.axleZRear = c.z;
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

            // Split combined wheel meshes into Left (-X) & Right (+X) CAD layers
            for (const { mesh, matName } of wheelMeshes) {
              const parent = mesh.parent;
              if (!parent) continue;
              const toLocal = new THREE.Matrix4().multiplyMatrices(invPivot, mesh.matrixWorld);
              const split = splitMeshLeftRight(mesh, toLocal);
              if (!split) continue;

              const dist = getWheelExplodeOffset(matName);
              const liftY = dist > 0.65 ? 0.14 : 0.04;

              if (split.singleSide) {
                const wrap = new THREE.Group();
                carPivot.add(wrap);
                wrap.attach(mesh);
                handles.explodeParts.push({
                  obj: wrap,
                  basePos: wrap.position.clone(),
                  offsetVec: new THREE.Vector3(split.singleSide * dist, liftY, 0),
                });
              } else {
                parent.add(split.left);
                parent.add(split.right);
                split.left.updateMatrixWorld(true);
                split.right.updateMatrixWorld(true);
                mesh.visible = false;

                const wrapL = new THREE.Group();
                const wrapR = new THREE.Group();
                carPivot.add(wrapL);
                carPivot.add(wrapR);
                wrapL.attach(split.left);
                wrapR.attach(split.right);

                handles.explodeParts.push(
                  {
                    obj: wrapL,
                    basePos: wrapL.position.clone(),
                    offsetVec: new THREE.Vector3(-dist, liftY, 0),
                  },
                  {
                    obj: wrapR,
                    basePos: wrapR.position.clone(),
                    offsetVec: new THREE.Vector3(dist, liftY, 0),
                  }
                );
              }
            }

            handles.attached = true;
            applyCustomization(customRef.current);
            setModelReady(true);
          },
          (err) => {
            if (!disposed) {
              console.error('Disassembly GLB parse failed:', err);
              setModelError('Failed to parse lambo.glb');
            }
          }
        );
      })
      .catch((err) => {
        if (!disposed) {
          console.error('Disassembly GLB load failed:', err);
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

    const readProgress = () => {
      const rect = wrapper.getBoundingClientRect();
      const effectiveTravel = Math.max(1, wrapper.offsetHeight - window.innerHeight * 1.4);
      return clamp(-rect.top / effectiveTravel, 0, 1);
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

    const axisX = new THREE.Vector3(1, 0, 0);
    const axisZ = new THREE.Vector3(0, 0, 1);
    const deltaQuat = new THREE.Quaternion();
    const clock = new THREE.Clock();
    let smoothP = 0;
    let lastPctInt = -1;
    let lastPhaseText = '';
    let frameId = 0;

    const animate = () => {
      frameId = window.requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      if (!isVisible) return;

      const targetP = manualRef.current !== null ? manualRef.current : readProgress();
      smoothP = THREE.MathUtils.lerp(smoothP, targetP, 1 - Math.exp(-5.5 * dt));
      smoothPX = THREE.MathUtils.lerp(smoothPX, pointerX, 1 - Math.exp(-4 * dt));
      smoothPY = THREE.MathUtils.lerp(smoothPY, pointerY, 1 - Math.exp(-4 * dt));

      // Staggered mechanical teardown phases
      const doorE = easeInOutCubic(clamp(smoothP / 0.36));
      const lidE = easeInOutCubic(clamp((smoothP - 0.12) / 0.38));
      const opticE = easeInOutCubic(clamp((smoothP - 0.28) / 0.38));
      const wheelE = easeInOutCubic(clamp((smoothP - 0.32) / 0.56));

      // Hover the entire chassis gently upward while wheels explode out
      carPivot.position.y = wheelE * 0.28;
      engineBayLight.position.set(0, 1.0 + carPivot.position.y, 1.0);
      engineBayLight.intensity = lidE * 4.5;

      // Doors swing sky-high & shift gently outward
      if (handles.bones.doorLeft && handles.rest.doorLeft) {
        deltaQuat.setFromAxisAngle(axisZ, -THREE.MathUtils.degToRad(64) * doorE);
        handles.bones.doorLeft.quaternion.copy(handles.rest.doorLeft.quat).multiply(deltaQuat);
        handles.bones.doorLeft.position.set(
          handles.rest.doorLeft.pos.x - 0.22 * doorE,
          handles.rest.doorLeft.pos.y,
          handles.rest.doorLeft.pos.z + 0.14 * doorE
        );
      }
      if (handles.bones.doorRight && handles.rest.doorRight) {
        deltaQuat.setFromAxisAngle(axisZ, THREE.MathUtils.degToRad(64) * doorE);
        handles.bones.doorRight.quaternion.copy(handles.rest.doorRight.quat).multiply(deltaQuat);
        handles.bones.doorRight.position.set(
          handles.rest.doorRight.pos.x + 0.22 * doorE,
          handles.rest.doorRight.pos.y,
          handles.rest.doorRight.pos.z + 0.14 * doorE
        );
      }

      // Bonnet, V12 engine deck & rear wing lift cleanly
      if (handles.bones.bonnet && handles.rest.bonnet) {
        deltaQuat.setFromAxisAngle(axisX, THREE.MathUtils.degToRad(48) * lidE);
        handles.bones.bonnet.quaternion.copy(handles.rest.bonnet.quat).multiply(deltaQuat);
        handles.bones.bonnet.position.set(
          handles.rest.bonnet.pos.x,
          handles.rest.bonnet.pos.y + 0.14 * lidE,
          handles.rest.bonnet.pos.z + 0.34 * lidE
        );
      }
      if (handles.bones.boot && handles.rest.boot) {
        deltaQuat.setFromAxisAngle(axisX, -THREE.MathUtils.degToRad(56) * lidE);
        handles.bones.boot.quaternion.copy(handles.rest.boot.quat).multiply(deltaQuat);
        handles.bones.boot.position.set(
          handles.rest.boot.pos.x,
          handles.rest.boot.pos.y - 0.14 * lidE,
          handles.rest.boot.pos.z + 0.38 * lidE
        );
      }
      if (handles.bones.wing && handles.rest.wing) {
        handles.bones.wing.position.set(
          handles.rest.wing.pos.x,
          handles.rest.wing.pos.y - 0.18 * lidE,
          handles.rest.wing.pos.z + 0.7 * lidE
        );
      }

      // Headlight & taillight lenses detach along car longitudinal axis
      if (handles.bones.headlightGlass && handles.rest.headlightGlass) {
        handles.bones.headlightGlass.position.set(
          handles.rest.headlightGlass.pos.x,
          handles.rest.headlightGlass.pos.y + 0.85 * opticE,
          handles.rest.headlightGlass.pos.z + 0.16 * opticE
        );
      }
      if (handles.bones.taillightGlass && handles.rest.taillightGlass) {
        handles.bones.taillightGlass.position.set(
          handles.rest.taillightGlass.pos.x,
          handles.rest.taillightGlass.pos.y - 0.85 * opticE,
          handles.rest.taillightGlass.pos.z + 0.16 * opticE
        );
      }

      // Explode all 4 split wheel stacks outward
      for (const part of handles.explodeParts) {
        part.obj.position.set(
          part.basePos.x + part.offsetVec.x * wheelE,
          part.basePos.y + part.offsetVec.y * wheelE,
          part.basePos.z + part.offsetVec.z * wheelE
        );
      }

      // Update glowing red CAD axis guide lines (1 draw call!)
      const cy = carPivot.position.y;
      const ay = handles.axleY + cy;
      const wx = 0.88 + wheelE * 1.9;
      setLineSegment(0, -wx, ay + 0.08 * wheelE, handles.axleZFront, wx, ay + 0.08 * wheelE, handles.axleZFront);
      setLineSegment(1, -wx, ay + 0.08 * wheelE, handles.axleZRear, wx, ay + 0.08 * wheelE, handles.axleZRear);
      // Front & rear optic axis rays
      const optF = opticE * 0.95;
      const optR = opticE * 0.95;
      setLineSegment(2, -0.72, 0.56 + cy, handles.frontOpticZ, -0.72, 0.66 + cy, handles.frontOpticZ - optF);
      setLineSegment(3, 0.72, 0.56 + cy, handles.frontOpticZ, 0.72, 0.66 + cy, handles.frontOpticZ - optF);
      setLineSegment(4, -0.68, 0.68 + cy, handles.rearOpticZ, -0.68, 0.78 + cy, handles.rearOpticZ + optR);
      setLineSegment(5, 0.68, 0.68 + cy, handles.rearOpticZ, 0.68, 0.78 + cy, handles.rearOpticZ + optR);
      // Vertical wing lift axis rays
      const wL = lidE * 0.8;
      setLineSegment(6, -0.65, 0.85 + cy, 1.9, -0.65, 0.85 + cy + wL, 1.9);
      setLineSegment(7, 0.65, 0.85 + cy, 1.9, 0.65, 0.85 + cy + wL, 1.9);
      // Door drop guidelines
      setLineSegment(8, -0.92, 0.72 + cy, -0.5, -1.16 * doorE - 0.92 * (1 - doorE), 0.72 + cy, -0.5);
      setLineSegment(9, 0.92, 0.72 + cy, -0.5, 1.16 * doorE + 0.92 * (1 - doorE), 0.72 + cy, -0.5);
      // Zero remaining unused slots
      setLineSegment(10, 0, 0, 0, 0, 0, 0);
      setLineSegment(11, 0, 0, 0, 0, 0, 0);
      guideGeo.attributes.position.needsUpdate = true;
      guideLineMat.opacity = Math.max(doorE, opticE, wheelE) * 0.55;

      // Sweeping 3/4 CAD showcase orbit + gentle interactive mouse parallax
      const angle = THREE.MathUtils.lerp(-0.92, 0.92, easeInOutCubic(smoothP)) + smoothPX * 0.24;
      const dist = (6.3 + wheelE * 2.5) * Math.max(1, 1.08 / Math.max(camera.aspect, 0.56));
      const camY = THREE.MathUtils.lerp(1.45, 2.55, wheelE) - smoothPY * 0.35;
      camera.position.set(Math.sin(angle) * dist, Math.max(0.75, camY), Math.cos(angle) * dist);
      camera.lookAt(0, 0.78 + cy * 0.6, 0);

      blueprint.group.rotation.y += dt * 0.04;
      blueprint.ringMat.opacity = 0.06 + wheelE * 0.1;

      const pctInt = Math.round(smoothP * 100);
      if (pctInt !== lastPctInt) {
        lastPctInt = pctInt;
        if (pctRef.current) pctRef.current.textContent = `${String(pctInt).padStart(2, '0')}%`;
        if (barRef.current) barRef.current.style.transform = `scaleX(${smoothP.toFixed(4)})`;
      }

      const phaseText =
        smoothP < 0.16
          ? 'ASSEMBLED CHASSIS'
          : smoothP < 0.38
            ? 'OPENING DOORS & V12 BAY'
            : smoothP < 0.62
              ? 'DETACHING LED OPTICS'
              : 'FULL EXPLODED BLUEPRINT';
      if (phaseText !== lastPhaseText && phaseTitleRef.current) {
        lastPhaseText = phaseText;
        phaseTitleRef.current.textContent = phaseText;
      }

      const phases = [doorE, lidE, opticE, wheelE];
      calloutRefs.current.forEach((el, idx) => {
        if (!el) return;
        const vis = clamp((phases[idx] - 0.08) / 0.6);
        el.style.opacity = String(0.28 + vis * 0.72);
        el.style.borderColor =
          vis > 0.5 ? 'rgba(239, 68, 68, 0.55)' : 'rgba(255, 255, 255, 0.1)';
      });

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost, false);
      observer.disconnect();
      applyCustomRef.current = null;
      disposeObjectTree(scene);
      envRT.dispose();
      renderer.dispose();
    };
  }, [modelUrl, sceneActive]);

  return (
    <section
      ref={wrapperRef}
      id="disassembly-page"
      className="relative z-30 w-full h-[300vh] bg-[#040406] border-t border-white/10"
    >
      <div
        className="sticky top-0 w-full h-screen min-h-[620px] overflow-hidden"
        style={{
          background:
            'radial-gradient(ellipse 68% 58% at 50% 50%, rgba(44, 14, 18, 0.45) 0%, rgba(8, 8, 12, 0.96) 58%, #040406 100%)',
        }}
      >
        {/* Top bar */}
        <div className="absolute top-7 inset-x-6 sm:inset-x-10 z-20 flex items-center justify-between text-[10px] uppercase tracking-[0.26em] text-zinc-400">
          <div className="flex items-center gap-3 pointer-events-none">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_10px_#ef4444]" />
            <RevealText effect="scramble">04 · EXPLODED ASSEMBLY</RevealText>
            <span className="hidden sm:inline text-zinc-600">|</span>
            <span ref={phaseTitleRef} className="hidden sm:inline text-red-400">
              ASSEMBLED CHASSIS
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() =>
                setManualExplode((prev) => (prev === null || prev < 0.5 ? 1 : 0))
              }
              className="px-3.5 py-1.5 rounded-full border border-white/15 bg-black/50 hover:bg-red-500 hover:border-red-500 text-[10px] uppercase tracking-[0.18em] text-zinc-100 transition-all cursor-pointer"
            >
              {manualExplode === 1 ? 'Reassemble' : 'Explode All'}
            </button>
            {manualExplode !== null && (
              <button
                onClick={() => setManualExplode(null)}
                className="hidden sm:inline px-2.5 py-1.5 rounded-full border border-white/10 text-[10px] uppercase tracking-[0.16em] text-zinc-400 hover:text-white cursor-pointer"
              >
                Sync Scroll
              </button>
            )}
            <span ref={pctRef} className="font-mono text-zinc-300 tabular-nums pointer-events-none">
              00%
            </span>
          </div>
        </div>

        {/* Left editorial title */}
        <div className="absolute top-16 sm:top-20 left-6 sm:left-10 z-20 pointer-events-none max-w-[420px]">
          <h2
            className="uppercase text-white leading-[0.92]"
            style={{ fontSize: 'clamp(2.2rem, 4.8vw, 4rem)' }}
          >
            <span className="block">
              <RevealText effect="mask" delay={80}>Engineered</RevealText>
            </span>
            <span className="block text-red-500">
              <RevealText effect="mask" delay={200}>Exposed.</RevealText>
            </span>
          </h2>
          <p className="mt-2.5 text-[12px] sm:text-[13px] text-zinc-400 leading-relaxed max-w-[290px]">
            <RevealText effect="clip" delay={320} duration={0.85}>
              Move your mouse to tilt the blueprint. Scroll — or hit Explode All — to separate every
              panel, optic, and wheel stack.
            </RevealText>
          </p>
        </div>

        {/* 3D Exploded Lamborghini Canvas */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 z-10 block w-full h-full outline-none pointer-events-none"
        />

        {modelError ? (
          <div className="absolute top-20 right-6 sm:right-10 z-30 px-4 py-1.5 rounded-full bg-red-950/90 border border-red-500/40 text-xs text-red-100 backdrop-blur-md">
            {modelError}
          </div>
        ) : sceneActive && !modelReady ? (
          <div className="absolute top-20 right-6 sm:right-10 z-30 px-4 py-1.5 rounded-full glass-pill text-xs text-zinc-200 pointer-events-none">
            Loading exploded blueprint…
          </div>
        ) : null}

        {/* Bottom assembly phase legend chips */}
        <div className="absolute bottom-12 inset-x-6 sm:inset-x-10 z-20 grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3 pointer-events-none">
          {STAGE_LABELS.map((item, idx) => (
            <div
              key={item.id}
              ref={(el) => {
                calloutRefs.current[idx] = el;
              }}
              className="rounded-xl border border-white/10 bg-black/60 backdrop-blur-md px-3.5 py-2.5 transition-colors"
              style={{ opacity: 0.28 }}
            >
              <div className="flex items-center gap-2 text-[9.5px] uppercase tracking-[0.2em] text-zinc-400">
                <span className="font-mono text-red-400">{item.num}</span>
                <span>{item.label}</span>
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-300">{item.detail}</div>
            </div>
          ))}
        </div>

        {/* Bottom progress bar */}
        <div className="absolute bottom-6 inset-x-6 sm:inset-x-10 z-20 pointer-events-none">
          <div className="w-full h-[1px] bg-white/12 overflow-hidden">
            <div
              ref={barRef}
              className="h-full w-full bg-gradient-to-r from-white via-red-400 to-red-600 origin-left will-change-transform"
              style={{ transform: 'scaleX(0)' }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
