import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CameraPreset, ModelBlueprint, ShadingMode } from '../types/model3d';
import {
  buildBlueprintGroup,
  createProceduralTexturePack,
  type ProceduralTexturePack,
} from '../utils/meshBuilder';

interface Viewport3DProps {
  blueprint: ModelBlueprint;
  shadingMode: ShadingMode;
  explodeAmount: number;
  selectedPartId: string | null;
  cameraPreset: { preset: CameraPreset; seq: number };
  onSelectPart: (partId: string | null) => void;
  onMeshStats?: (stats: { triangles: number; vertices: number }) => void;
}

// Pre-allocated scratch vectors (zero GC in render callback)
const _scratchPos = new THREE.Vector3();
const _scratchTarget = new THREE.Vector3();
const _scratchPointer = new THREE.Vector2();
const _scratchBox = new THREE.Box3();
const _scratchSize = new THREE.Vector3();
const _scratchCenter = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function Viewport3D({
  blueprint,
  shadingMode,
  explodeAmount,
  selectedPartId,
  cameraPreset,
  onSelectPart,
  onMeshStats,
}: Viewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Refs bridging React props to imperative Three.js scene without re-creating renderer
  const onSelectPartRef = useRef(onSelectPart);
  const onMeshStatsRef = useRef(onMeshStats);
  onSelectPartRef.current = onSelectPart;
  onMeshStatsRef.current = onMeshStats;

  const sceneApiRef = useRef<{
    rebuildModel: (bp: ModelBlueprint, mode: ShadingMode, selId: string | null) => void;
    setExplodeTarget: (amount: number) => void;
    applyCameraPreset: (preset: CameraPreset) => void;
  } | null>(null);

  // Mount WebGLRenderer & studio lighting rig ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    const scene = new THREE.Scene();
    const bgHex = 0x11151b;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.062);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 80);
    camera.position.set(1.85, 1.35, 2.25);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    // Studio Environment Reflections (PMREM + RoomEnvironment) on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Warm/Cool 3-Point Studio Lighting Rig
    const hemiFill = new THREE.HemisphereLight(0xa5c8f0, 0x1c222d, 0.85);
    scene.add(hemiFill);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
    keyLight.position.set(3.2, 4.8, 3.0);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.camera.left = -2.2;
    keyLight.shadow.camera.right = 2.2;
    keyLight.shadow.camera.top = 2.2;
    keyLight.shadow.camera.bottom = -2.2;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.95);
    rimLight.position.set(-3.4, 2.6, -2.8);
    scene.add(rimLight);

    // Procedural Textures & Calibrated Studio Floor
    const textures: ProceduralTexturePack = createProceduralTexturePack(
      renderer.capabilities.getMaxAnisotropy()
    );

    const floorGeo = new THREE.PlaneGeometry(32, 32);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.floorGrid,
      roughness: 0.88,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.002;
    floor.receiveShadow = true;
    scene.add(floor);

    // Subtle brushed turntable plinth ring
    const ringGeo = new THREE.RingGeometry(0.92, 0.96, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x334155,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.004;
    scene.add(ringMesh);

    // Soft radial contact shadow disc directly beneath the model
    const shadowGeo = new THREE.CircleGeometry(1.15, 48);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const contactShadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadowMesh.rotation.x = -Math.PI / 2;
    contactShadowMesh.position.y = 0.009;
    scene.add(contactShadowMesh);

    // Subtle origin coordinate triad
    const axesHelper = new THREE.AxesHelper(0.38);
    axesHelper.position.set(-0.98, 0.012, -0.98);
    scene.add(axesHelper);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.55;
    controls.maxDistance = 12;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.target.set(0, 0.52, 0);
    controls.update();

    // Active model state
    const modelContainer = new THREE.Group();
    scene.add(modelContainer);
    let currentModelDispose: (() => void) | null = null;
    let currentModelGroup: THREE.Group | null = null;
    let modelCenterY = 0.52;
    let modelRadius = 0.8;

    // Smooth transition state (exploded view + camera presets)
    let currentExplode = 0;
    let targetExplode = 0;
    let camAnimActive = false;
    const desiredCamPos = new THREE.Vector3();
    const desiredCamTarget = new THREE.Vector3();

    // Coalesced on-demand render loop with software-WebGL afterDraw sync
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function applyExplodeOffsets(amount: number) {
      if (!currentModelGroup) return;
      for (const child of currentModelGroup.children) {
        const base = child.userData.basePosition as THREE.Vector3 | undefined;
        const vec = child.userData.explodeVector as THREE.Vector3 | undefined;
        if (base && vec) {
          child.position.copy(base).addScaledVector(vec, amount);
        }
      }
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        let needsMoreFrames = false;

        // Smooth explode interpolation
        if (Math.abs(currentExplode - targetExplode) > 0.001) {
          currentExplode = isSoftwareGl
            ? targetExplode
            : THREE.MathUtils.damp(currentExplode, targetExplode, 9, dt);
          if (Math.abs(currentExplode - targetExplode) <= 0.002) {
            currentExplode = targetExplode;
          } else {
            needsMoreFrames = true;
          }
          applyExplodeOffsets(currentExplode);
        }

        // Smooth scripted camera transition
        if (camAnimActive) {
          if (isSoftwareGl) {
            camera.position.copy(desiredCamPos);
            controls.target.copy(desiredCamTarget);
            camAnimActive = false;
          } else {
            const alpha = 1 - Math.exp(-8 * dt);
            camera.position.lerp(desiredCamPos, alpha);
            controls.target.lerp(desiredCamTarget, alpha);
            if (
              camera.position.distanceToSquared(desiredCamPos) < 0.0004 &&
              controls.target.distanceToSquared(desiredCamTarget) < 0.0004
            ) {
              camera.position.copy(desiredCamPos);
              controls.target.copy(desiredCamTarget);
              camAnimActive = false;
            } else {
              needsMoreFrames = true;
            }
          }
        }

        const controlsUpdated = controls.update();
        if (controlsUpdated && !isSoftwareGl) {
          // Allow OrbitControls damping to settle smoothly
          if (
            camera.position.distanceToSquared(_scratchPos) > 1e-6 ||
            controls.target.distanceToSquared(_scratchTarget) > 1e-6
          ) {
            needsMoreFrames = true;
          }
        }
        _scratchPos.copy(camera.position);
        _scratchTarget.copy(controls.target);

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMoreFrames) {
            requestRender();
          }
        };

        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    const handleControlStart = () => {
      camAnimActive = false;
    };
    const handleControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    // Raycast selection on click (distinguish click from drag)
    const raycaster = new THREE.Raycaster();
    let pointerDownX = 0;
    let pointerDownY = 0;

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) > 5) return;
      if (!currentModelGroup) return;
      const rect = canvas.getBoundingClientRect();
      _scratchPointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _scratchPointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(_scratchPointer, camera);
      const hits = raycaster.intersectObjects(currentModelGroup.children, false);
      if (hits.length > 0) {
        const partId = hits[0].object.userData.partId as string | undefined;
        onSelectPartRef.current(partId ?? null);
      } else {
        onSelectPartRef.current(null);
      }
    };

    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointerup', handlePointerUp);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
      requestRender();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || disposed) return;
      const w = Math.max(1, Math.round(entry.contentRect.width));
      const h = Math.max(1, Math.round(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    const rebuildModel = (bp: ModelBlueprint, mode: ShadingMode, selId: string | null) => {
      if (currentModelGroup) {
        modelContainer.remove(currentModelGroup);
      }
      if (currentModelDispose) {
        currentModelDispose();
        currentModelDispose = null;
      }

      const built = buildBlueprintGroup(bp, mode, textures, selId, isSoftwareGl);
      currentModelGroup = built.group;
      currentModelDispose = built.dispose;
      modelContainer.add(built.group);

      _scratchBox.setFromObject(built.group);
      _scratchBox.getSize(_scratchSize);
      _scratchBox.getCenter(_scratchCenter);
      modelCenterY = Math.max(0.2, _scratchCenter.y);
      modelRadius = Math.max(0.45, Math.max(_scratchSize.x, _scratchSize.y, _scratchSize.z) * 0.72);

      // Fit contact shadow disc and ring cleanly to subject footprint
      const footprint = Math.max(0.55, Math.max(_scratchSize.x, _scratchSize.z) * 0.85);
      contactShadowMesh.scale.set(footprint, footprint, 1);

      applyExplodeOffsets(currentExplode);
      onMeshStatsRef.current?.({
        triangles: built.actualTriangles,
        vertices: built.actualVertices,
      });

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
      requestRender();
    };

    const setExplodeTarget = (amount: number) => {
      targetExplode = amount;
      requestRender();
    };

    const applyCameraPreset = (preset: CameraPreset) => {
      const dist = Math.max(1.75, modelRadius * 3.15);
      desiredCamTarget.set(0, modelCenterY, 0);
      if (preset === 'front') {
        desiredCamPos.set(0, modelCenterY + 0.08, dist);
      } else if (preset === 'side') {
        desiredCamPos.set(dist, modelCenterY + 0.08, 0);
      } else if (preset === 'top') {
        desiredCamPos.set(0.01, modelCenterY + dist * 1.15, 0.25);
      } else {
        desiredCamPos.set(dist * 0.68, modelCenterY + dist * 0.44, dist * 0.82);
      }
      camAnimActive = true;
      requestRender();
    };

    sceneApiRef.current = { rebuildModel, setExplodeTarget, applyCameraPreset };

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      controls.dispose();
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      if (currentModelDispose) currentModelDispose();
      floorGeo.dispose();
      floorMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      axesHelper.dispose();
      textures.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
      sceneApiRef.current = null;
    };
  }, []);

  // Sync blueprint, shading mode, and part selection into live Three.js scene
  useEffect(() => {
    sceneApiRef.current?.rebuildModel(blueprint, shadingMode, selectedPartId);
  }, [blueprint, shadingMode, selectedPartId]);

  // Sync exploded view slider
  useEffect(() => {
    sceneApiRef.current?.setExplodeTarget(explodeAmount);
  }, [explodeAmount]);

  // Sync camera presets
  useEffect(() => {
    if (cameraPreset.seq > 0) {
      sceneApiRef.current?.applyCameraPreset(cameraPreset.preset);
    }
  }, [cameraPreset]);

  return (
    <div className="relative w-full h-full bg-[#11151b]">
      <div
        ref={mountRef}
        data-testid="three-viewport"
        className="absolute inset-0 w-full h-full"
      />
      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#11151b]/95 text-slate-200">
          <div className="max-w-sm text-center p-6 border border-slate-700 rounded-lg bg-[#171d26]">
            <p className="font-display text-lg font-semibold mb-2">WebGL Context Paused</p>
            <p className="text-sm text-slate-400">
              Your browser temporarily reclaimed the 3D context. It will restore automatically.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
