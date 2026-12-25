import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HEADLIGHT_OPTIONS } from '../data/studioContent.js';
import { fetchGlbArrayBuffer } from '../utils/glbCache.js';
import RevealText from './RevealText.jsx';

const TARGET_CAR_LENGTH = 4.6;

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

export default function TunnelFooter({
  modelUrl = '/lambo.glb',
  customization,
  onOpenModal,
  onBackToTop,
}) {
  const sectionRef = useRef(null);
  const canvasRef = useRef(null);
  const [playing, setPlaying] = useState(() => {
    if (typeof window === 'undefined') return true;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [tunnelActive, setTunnelActive] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [modelError, setModelError] = useState(null);

  const playingRef = useRef(playing);
  playingRef.current = playing;

  const customRef = useRef(customization);
  customRef.current = customization;

  const applyCustomRef = useRef(null);

  // Sync studio customization (paint, finish, wheels, calipers, lights) to the tunnel Lamborghini
  useEffect(() => {
    applyCustomRef.current?.(customization);
  }, [customization, modelReady]);

  // Lazy-init the tunnel WebGL context only when approaching the footer
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return undefined;

    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setTunnelActive(true);
        }
      },
      { rootMargin: '600px 0px' }
    );
    obs.observe(section);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!tunnelActive) return undefined;
    const section = sectionRef.current;
    const canvas = canvasRef.current;
    if (!section || !canvas) return undefined;

    let disposed = false;
    setModelReady(false);
    setModelError(null);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      console.error('Tunnel WebGL init failed:', err);
      setModelError('WebGL unavailable for tunnel');
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const onContextLost = (e) => {
      e.preventDefault();
      setModelError('WebGL context lost — reload to restore');
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050506);
    scene.fog = new THREE.Fog(0x050506, 18, 62);

    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 120);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x111114, 0.65));
    const sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.position.set(2, 8, 6);
    scene.add(sun);

    const glow = (c) => new THREE.MeshBasicMaterial({ color: c });
    const white = glow(0xf4f8ff);
    const dimStrip = glow(0x55585e);
    const yellow = glow(0x8a7418);
    const mat = (color, metalness, roughness) =>
      new THREE.MeshStandardMaterial({ color, metalness, roughness });

    // Instanced tunnel geometry: collapses 640+ draw calls down to 3 draw calls!
    const LENGTH = 128;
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

    const whiteInst = new THREE.InstancedMesh(unitBox, white, stripSpecs.length);
    const dimInst = new THREE.InstancedMesh(unitBox, dimStrip, reflectSpecs.length);
    const yellowInst = new THREE.InstancedMesh(unitBox, yellow, laneSpecs.length);
    scene.add(whiteInst, dimInst, yellowInst);

    const updateTunnelInstances = (offsetZ) => {
      for (let i = 0; i < stripSpecs.length; i++) {
        const s = stripSpecs[i];
        let z = ((s.z - offsetZ + 64) % LENGTH + LENGTH) % LENGTH - 64;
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
        const z = ((l.z - offsetZ + 64) % LENGTH + LENGTH) % LENGTH - 64;
        dummy.position.set(l.x, l.y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.14, 0.01, 2);
        dummy.updateMatrix();
        yellowInst.setMatrixAt(i, dummy.matrix);
      }
      yellowInst.instanceMatrix.needsUpdate = true;
    };
    updateTunnelInstances(0);

    // Round ribs every 8 units
    const moving = [];
    const ribGeo = new THREE.TorusGeometry(9.2, 0.12, 8, 72, Math.PI);
    const ribMat = mat(0x2a2d32, 0.6, 0.5);
    for (let z = -62; z < 64; z += 8) {
      const rib = new THREE.Mesh(ribGeo, ribMat);
      rib.position.z = z;
      scene.add(rib);
      moving.push(rib);
    }

    // See-through floor lets the dim mirrored strips show as reflections
    const road = new THREE.Mesh(
      unitBox,
      new THREE.MeshStandardMaterial({
        color: 0x222326,
        roughness: 0.5,
        metalness: 0.4,
        transparent: true,
        opacity: 0.82,
      })
    );
    road.scale.set(40, 0.02, LENGTH);
    road.position.set(0, -0.02, 0);
    scene.add(road);

    // Live reflections of the tunnel strips (128px cube map cuts GPU cost 4x with identical glossy feel)
    const cubeTarget = new THREE.WebGLCubeRenderTarget(128);
    const cube = new THREE.CubeCamera(0.1, 100, cubeTarget);
    cube.position.y = 1;
    scene.add(cube);

    // Car container drives toward +Z while tunnel strips stream toward -Z
    const car = new THREE.Group();
    scene.add(car);

    const glowTex = createGlowTexture();
    const carHandles = {
      attached: false,
      bodyPaint: [],
      wheels: [],
      calipers: [],
      lights: [],
      headlightGlass: [],
      axles: [],
      halos: [],
    };

    const haloGroup = new THREE.Group();
    car.add(haloGroup);

    const applyCustomization = (mods) => {
      if (!mods || !carHandles.attached) return;

      for (const entry of carHandles.bodyPaint) {
        const { mat: m, original } = entry;
        if (mods.paint === 'original') {
          m.color.copy(original.color);
        } else {
          m.color.set(mods.paint);
        }

        if (mods.finish === 'satin') {
          m.roughness = 0.36;
          if ('clearcoat' in m) {
            m.clearcoat = 0.25;
            m.clearcoatRoughness = 0.35;
          }
        } else if (mods.paint === 'original') {
          m.roughness = original.roughness;
          if ('clearcoat' in m) {
            m.clearcoat = original.clearcoat;
            m.clearcoatRoughness = original.clearcoatRoughness;
          }
        } else {
          m.roughness = 0.16;
          if ('clearcoat' in m) {
            m.clearcoat = 1.0;
            m.clearcoatRoughness = 0.06;
          }
        }
        m.needsUpdate = true;
      }

      for (const entry of carHandles.wheels) {
        if (mods.wheelColor === 'original') {
          entry.mat.color.copy(entry.original.color);
        } else {
          entry.mat.color.set(mods.wheelColor);
        }
      }

      for (const entry of carHandles.calipers) {
        if (mods.caliperColor === 'original') {
          entry.mat.color.copy(entry.original.color);
        } else {
          entry.mat.color.set(mods.caliperColor);
        }
      }

      const hlColors = getHeadlightColors(mods.headlightColor);
      for (const entry of carHandles.lights) {
        if (entry.mat.emissive) entry.mat.emissive.set(hlColors.emissive);
        entry.mat.emissiveIntensity = mods.headlights ? 3.8 : 0.05;
      }
      for (const entry of carHandles.headlightGlass) {
        if (entry.mat.emissive) entry.mat.emissive.set(hlColors.emissive);
        entry.mat.emissiveIntensity = mods.headlights ? 2.4 : 0;
      }
      for (const h of carHandles.halos) {
        h.mat.color.set(hlColors.halo);
      }
    };
    applyCustomRef.current = applyCustomization;

    // Parse an isolated instance from the shared ArrayBuffer cache (zero extra download, zero cross-context GPU errors)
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
            // Raw lambo.glb faces -Z; rotate PI so it drives forward into +Z
            model.rotation.set(0, Math.PI, 0);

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
                  m.envMap = cubeTarget.texture;
                  m.envMapIntensity = 1.45;
                  carHandles.bodyPaint.push({ mat: m, original: snapshot });
                } else if (/glass_1|CAR_GLASS/i.test(name)) {
                  m.envMap = cubeTarget.texture;
                  m.envMapIntensity = 1.6;
                } else if (/^rims_1|^carpaint_rims/i.test(name)) {
                  m.envMap = cubeTarget.texture;
                  m.envMapIntensity = 1.25;
                  carHandles.wheels.push({ mat: m, original: snapshot });
                } else if (/^Caliper/i.test(name)) {
                  carHandles.calipers.push({ mat: m, original: snapshot });
                } else if (/hltex1_diff/i.test(name)) {
                  carHandles.lights.push({ mat: m, original: snapshot });
                }
              }
            });

            // Normalize to 4.6 units long, centered X/Z, tires flush on y = 0
            model.updateMatrixWorld(true);
            const rawBox = new THREE.Box3().setFromObject(model);
            const rawSize = rawBox.getSize(new THREE.Vector3());
            const horizontalLength = Math.max(rawSize.x, rawSize.z);
            const scale = horizontalLength > 0 ? TARGET_CAR_LENGTH / horizontalLength : 1;

            model.scale.setScalar(scale);
            model.updateMatrixWorld(true);

            const scaledBox = new THREE.Box3().setFromObject(model);
            const scaledSize = scaledBox.getSize(new THREE.Vector3());
            const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
            model.position.x -= scaledCenter.x;
            model.position.z -= scaledCenter.z;
            model.position.y -= scaledBox.min.y;
            model.updateMatrixWorld(true);

            // Clone front (+Z) & rear (-Z) lens materials so both glow with the selected color
            model.traverse((child) => {
              if (!child.isMesh || !child.material || child.material.name !== 'glass_light') return;
              const meshBox = new THREE.Box3().setFromObject(child);
              const meshCenter = meshBox.getCenter(new THREE.Vector3());
              const isFrontLens = meshCenter.z > scaledSize.z * 0.25;
              const isRearLens = meshCenter.z < -scaledSize.z * 0.3;
              if (isFrontLens || isRearLens) {
                const lensMat = child.material.clone();
                child.material = lensMat;
                carHandles.headlightGlass.push({ mat: lensMat });
              }
            });

            // Subtle glowing corner halos on front (+Z) & rear (-Z) lights
            const hlX = scaledSize.x * 0.34;
            const hlY = scaledSize.y * 0.54;
            const hlZ = scaledSize.z * 0.39;
            const tlX = scaledSize.x * 0.3;
            const tlY = scaledSize.y * 0.64;
            const tlZ = -scaledSize.z * 0.46;

            const activeHl = getHeadlightColors(customRef.current?.headlightColor);
            for (const end of ['front', 'rear']) {
              for (const side of [-1, 1]) {
                const haloMat = new THREE.SpriteMaterial({
                  map: glowTex,
                  color: new THREE.Color(activeHl.halo),
                  transparent: true,
                  opacity: 0.7,
                  blending: THREE.AdditiveBlending,
                  depthWrite: false,
                });
                const sprite = new THREE.Sprite(haloMat);
                sprite.scale.set(0.95, 0.52, 1);
                if (end === 'front') {
                  sprite.position.set(side * hlX, hlY, hlZ + 0.08);
                } else {
                  sprite.position.set(side * tlX, tlY, tlZ - 0.08);
                }
                haloGroup.add(sprite);
                carHandles.halos.push({ sprite, mat: haloMat, end });
              }
            }

            // Build real spinning axle pivots for front & rear tires/rims/rotors
            // (in lambo.glb, wheels are static non-skinned meshes under Flcaliper1/Rlcaliper1, not bound to wheel_* bones)
            const frontSpinMeshes = [];
            const rearSpinMeshes = [];
            let frontTireMesh = null;
            let rearTireMesh = null;

            model.traverse((child) => {
              if (!child.isMesh || child.isSkinnedMesh || !child.material) return;
              const matName = Array.isArray(child.material)
                ? child.material[0]?.name || ''
                : child.material.name || '';
              if (/^Caliper/i.test(matName)) return; // keep brake calipers stationary

              const isFront =
                /^(front_tires|rims_1|carpaint_rims|carpaint_rims_0|rotors|ext_plastics|metal|Engexttex1Mtl|redbodylight)$/i.test(
                  matName
                ) || matName === 'front_tires.001';
              const isRear =
                /^(rear_tires|rear_tires_0|rims_1|carpaint_rims_0|rotors|ext_plastics|metal|Engexttex1Mtl|redbodylight)\.001$/i.test(
                  matName
                );

              if (matName === 'front_tires.001') frontTireMesh = child;
              if (matName === 'rear_tires.001') rearTireMesh = child;

              if (isFront) frontSpinMeshes.push(child);
              else if (isRear) rearSpinMeshes.push(child);
            });

            car.add(model);
            car.updateMatrixWorld(true);

            const createAxlePivot = (tireMesh, meshes) => {
              if (!tireMesh || meshes.length === 0) return;
              // Compute axle center in car's LOCAL space so any live bounce never offsets the tires
              const invCar = new THREE.Matrix4().copy(car.matrixWorld).invert();
              if (!tireMesh.geometry.boundingBox) tireMesh.geometry.computeBoundingBox();
              const toLocal = new THREE.Matrix4().multiplyMatrices(invCar, tireMesh.matrixWorld);
              const localBox = new THREE.Box3()
                .copy(tireMesh.geometry.boundingBox)
                .applyMatrix4(toLocal);
              const tireCenter = localBox.getCenter(new THREE.Vector3());
              const tireSize = localBox.getSize(new THREE.Vector3());
              // Center X at 0 so both left & right tires rotate evenly around the axle line
              const pivot = new THREE.Group();
              pivot.position.set(0, tireCenter.y, tireCenter.z);
              car.add(pivot);
              pivot.updateMatrixWorld(true);
              for (const mesh of meshes) {
                pivot.attach(mesh);
              }
              carHandles.axles.push({
                pivot,
                radius: Math.max(0.25, tireSize.y * 0.5),
              });
            };

            createAxlePivot(frontTireMesh, frontSpinMeshes);
            createAxlePivot(rearTireMesh, rearSpinMeshes);

            carHandles.attached = true;
            applyCustomization(customRef.current);
            setModelReady(true);
          },
          (err) => {
            if (!disposed) {
              console.error('Tunnel GLB parse failed:', err);
              setModelError('Failed to parse lambo.glb');
            }
          }
        );
      })
      .catch((err) => {
        if (!disposed) {
          console.error('Tunnel GLB load failed:', err);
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
    observer.observe(section);

    const resize = () => {
      const width = section.clientWidth || window.innerWidth;
      const height = section.clientHeight || window.innerHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(height, 1);
      camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', resize);
    resize();

    const readFooterProgress = () => {
      const rect = section.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      return THREE.MathUtils.clamp((vh - rect.top) / (rect.height + vh * 0.5), 0, 1);
    };

    const clock = new THREE.Clock();
    const worldHlPos = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    const worldForward = new THREE.Vector3(0, 0, 1);
    const worldBackward = new THREE.Vector3(0, 0, -1);
    let time = 0;
    let tunnelOffset = 0;
    let current = 0;
    let cubeFrame = 0;
    let frameId = 0;

    const animate = () => {
      frameId = window.requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      if (!isVisible) return;

      if (playingRef.current) {
        time += dt;
        const step = 18 * dt;
        tunnelOffset += step;
        updateTunnelInstances(tunnelOffset);
        for (const o of moving) {
          o.position.z -= step;
          if (o.position.z < -64) o.position.z += LENGTH;
        }
        carHandles.axles.forEach(({ pivot, radius }) => {
          // Car drives toward +Z; positive rotation.x rolls top of tires forward toward +Z
          pivot.rotation.x += step / radius;
        });
        car.position.y = Math.sin(time * 14) * 0.008;
      }

      const target = readFooterProgress();
      current = THREE.MathUtils.lerp(current, target, 1 - Math.exp(-5 * dt));

      // Orbit closely around the speeding Lamborghini
      const r = current * Math.PI * 2 + (playingRef.current ? time * 0.08 : 0);
      const d = (4.0 - Math.sin(current * Math.PI) * 0.25) * Math.max(1, 1 / camera.aspect);
      camera.position.set(Math.sin(r) * d, 0.72 + Math.sin(current * Math.PI) * 0.85, Math.cos(r) * d);
      camera.lookAt(0, 0.65, 0);

      // Keep front & rear light halos visible only from their matching viewing hemisphere
      const ledsOn = Boolean(customRef.current?.headlights);
      carHandles.halos.forEach(({ sprite, mat: haloMat, end }) => {
        sprite.getWorldPosition(worldHlPos);
        toCam.subVectors(camera.position, worldHlPos).normalize();
        const dir = end === 'front' ? worldForward : worldBackward;
        const facing = THREE.MathUtils.clamp((toCam.dot(dir) + 0.18) / 0.68, 0, 1);
        haloMat.opacity = ledsOn ? 0.78 * facing : 0;
      });

      // Throttle live CubeCamera reflection refresh to every 3rd frame while playing (3x faster GPU!)
      if (cubeFrame === 0 || (playingRef.current && cubeFrame % 3 === 0)) {
        car.visible = false;
        road.visible = false;
        cube.update(renderer, scene);
        car.visible = true;
        road.visible = true;
      }
      cubeFrame += 1;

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
      cubeTarget.dispose();
      renderer.dispose();
    };
  }, [modelUrl, tunnelActive]);

  return (
    <footer
      ref={sectionRef}
      id="tunnel-footer"
      className="relative z-30 w-full h-screen min-h-[600px] overflow-hidden bg-[#050506] border-t border-white/10"
    >
      {/* Infinite 3D Tunnel Canvas */}
      <canvas ref={canvasRef} className="block w-full h-full outline-none" />

      {modelError ? (
        <div className="absolute top-10 right-6 sm:right-10 z-20 px-4 py-1.5 rounded-full bg-red-950/90 border border-red-500/40 text-xs text-red-100 backdrop-blur-md">
          {modelError}
        </div>
      ) : tunnelActive && !modelReady ? (
        <div className="absolute top-10 right-6 sm:right-10 z-20 px-4 py-1.5 rounded-full glass-pill text-xs text-zinc-200 pointer-events-none">
          Loading tunnel car…
        </div>
      ) : null}

      {/* Subtle top vignette blending from Page 04 */}
      <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-[#050507] via-[#050507]/50 to-transparent pointer-events-none" />

      {/* Subtle bottom vignette for crisp footer legibility */}
      <div className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-[#050506] via-[#050506]/80 to-transparent pointer-events-none" />

      {/* Top Row: Editorial Headline + Private Consultation CTA */}
      <div className="absolute top-10 sm:top-14 inset-x-5 sm:inset-x-9 lg:inset-x-12 flex flex-col sm:flex-row sm:items-start justify-between gap-5">
        <div className="pointer-events-none max-w-[460px]">
          <div className="text-[10.5px] uppercase tracking-[0.22em] text-zinc-400 font-semibold flex items-center gap-2.5">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_8px_#ef4444]" />
            <RevealText effect="scramble" delay={80}>After Hours · Endless Drive</RevealText>
          </div>
          <h2
            className="mt-2.5 text-[30px] sm:text-[46px] uppercase tracking-[0.02em] text-white leading-[0.98] drop-shadow-[0_6px_24px_rgba(0,0,0,0.8)]"
          >
            <RevealText effect="mask" delay={160}>Built to Keep Moving.</RevealText>
          </h2>
          <p className="mt-2.5 text-[12.5px] sm:text-[13.5px] leading-[1.6] text-zinc-300/85">
            <RevealText effect="clip" delay={300} duration={0.9}>
              Bespoke carbon aerodynamics, forged center-lock wheels, and V12 calibration crafted for
              private collectors worldwide.
            </RevealText>
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-2 shrink-0">
          <button
            onClick={() => onOpenModal('contact')}
            className="px-5 py-2.5 rounded-full bg-white hover:bg-red-500 text-zinc-950 hover:text-white text-[12px] font-semibold tracking-wide transition-all cursor-pointer shadow-[0_10px_28px_rgba(0,0,0,0.5)]"
          >
            Book Private Consultation →
          </button>
          <span className="text-[10px] uppercase tracking-[0.2em] text-zinc-400">
            Limited · 12 Commissions / Year
          </span>
        </div>
      </div>

      {/* Centered Editorial Closing Message */}
      <div className="absolute inset-0 z-10 pointer-events-none flex flex-col items-center justify-center px-6 text-center">
        <span className="text-[10px] sm:text-[11px] uppercase tracking-[0.34em] text-zinc-300/80 font-medium">
          <RevealText effect="scramble" delay={120}>Ready to Commission</RevealText>
        </span>
        <h3
          className="mt-2.5 uppercase text-white leading-[0.95] tracking-[0.02em] drop-shadow-[0_10px_34px_rgba(0,0,0,0.92)]"
          style={{
            fontSize: 'clamp(2.4rem, 6.2vw, 5.4rem)',
          }}
        >
          <RevealText effect="split" delay={200}>The Road Is</RevealText>{' '}
          <span className="text-red-500">
            <RevealText effect="mask" delay={460}>Yours.</RevealText>
          </span>
        </h3>
        <p className="mt-2.5 max-w-[440px] text-[12px] sm:text-[13.5px] text-zinc-300/80 leading-relaxed drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)]">
          <RevealText effect="clip" delay={560} duration={0.85}>
            Crafted to outlast trends. Engineered to own every mile.
          </RevealText>
        </p>
      </div>

      {/* Bottom Structured Footer Bar */}
      <div className="absolute inset-x-5 sm:inset-x-9 lg:inset-x-12 bottom-[calc(18px+env(safe-area-inset-bottom,0px))] flex flex-col gap-4">
        {/* Main columns row */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-4 border-b border-white/12">
          {/* Left: Drive Control + Brand */}
          <div className="flex flex-wrap items-center gap-3.5">
            <button
              onClick={() => setPlaying((p) => !p)}
              className="bg-[#f2f3f4] hover:bg-white text-[#050506] border-0 rounded-lg px-5 py-2 text-xs font-bold uppercase tracking-[0.14em] cursor-pointer transition-transform active:scale-95 shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
            >
              {playing ? 'Pause' : 'Play'}
            </button>
            <div className="leading-tight">
              <div className="text-[15px] font-semibold tracking-[-0.02em] text-white">
                turbotweak
              </div>
              <div className="text-[11px] text-zinc-400">
                Sant&apos;Agata · Los Angeles · Mon–Sat 09:00–19:00
              </div>
            </div>
          </div>

          {/* Center: Navigation Links */}
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-zinc-300">
            {[
              { key: 'specs', label: 'Specs' },
              { key: 'faq', label: 'FAQ' },
              { key: 'about', label: 'About us' },
              { key: 'contact', label: 'Contact' },
              { key: 'privacy', label: 'Privacy' },
              { key: 'terms', label: 'Terms' },
            ].map((item) => (
              <button
                key={item.key}
                onClick={() => onOpenModal(item.key)}
                className="hover:text-white transition-colors cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Right: Direct Email + Back to top */}
          <div className="flex items-center gap-3 sm:gap-4">
            <a
              href="mailto:studio@turbotweak.io"
              className="hidden sm:inline text-[12px] text-zinc-300 hover:text-white transition-colors"
            >
              studio@turbotweak.io
            </a>
            <button
              onClick={onBackToTop}
              className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-[11.5px] font-medium text-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              Back to top ↑
            </button>
          </div>
        </div>

        {/* Bottom Copyright & Disclaimer Strip */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[10.5px] text-zinc-500">
          <span>© 2026 turbotweak Atelier. All rights reserved.</span>
          <span>
            3D previews are illustrative · Direct line:{' '}
            <span className="text-zinc-400">+39 051 959 7611</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
