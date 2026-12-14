import * as THREE from 'three';
import type { ModelBlueprint, PartSpec, ShadingMode, SurfaceFinish } from '../types/model3d';

export interface ProceduralTexturePack {
  bumpMaps: Record<SurfaceFinish, THREE.CanvasTexture>;
  floorGrid: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeBumpCanvas(
  finish: SurfaceFinish,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  if (finish === 'brushed_steel' || finish === 'anodized_metal') {
    const streakCount = finish === 'brushed_steel' ? 280 : 140;
    for (let i = 0; i < streakCount; i++) {
      const y = (i * 37) % size;
      const shade = 110 + ((i * 29) % 38);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, size, finish === 'brushed_steel' ? 1 : 2);
    }
  } else if (finish === 'rubber_grip') {
    // Crisp diamond knurl pattern
    ctx.strokeStyle = '#a8a8a8';
    ctx.lineWidth = 2;
    const step = 16;
    for (let i = -size; i < size * 2; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(i + size, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
    }
  } else if (finish === 'wood_grain') {
    for (let y = 0; y < size; y++) {
      const wave = Math.sin(y * 0.14) * 18 + Math.sin(y * 0.43) * 8;
      const shade = Math.max(60, Math.min(200, Math.round(128 + wave)));
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, size, 1);
    }
  } else {
    // Subtle micro-grain for ceramic, polymer, alloy
    for (let i = 0; i < 650; i++) {
      const x = (i * 73) % size;
      const y = (i * 131) % size;
      const shade = 118 + ((i * 19) % 22);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

function makeFloorGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#151a22';
  ctx.fillRect(0, 0, size, size);

  // Minor grid lines (every 64px)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= size; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Major meter line
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(16, 16);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createProceduralTexturePack(maxAnisotropy: number): ProceduralTexturePack {
  const finishes: SurfaceFinish[] = [
    'anodized_metal',
    'brushed_steel',
    'matte_polymer',
    'ceramic_glaze',
    'optical_glass',
    'rubber_grip',
    'wood_grain',
    'painted_alloy',
  ];

  const bumpMaps = {} as Record<SurfaceFinish, THREE.CanvasTexture>;
  for (const finish of finishes) {
    bumpMaps[finish] = makeBumpCanvas(finish, maxAnisotropy);
  }
  const floorGrid = makeFloorGridTexture(maxAnisotropy);
  const contactShadow = makeContactShadowTexture();

  return {
    bumpMaps,
    floorGrid,
    contactShadow,
    dispose: () => {
      Object.values(bumpMaps).forEach((tex) => tex.dispose());
      floorGrid.dispose();
      contactShadow.dispose();
    },
  };
}

export function createPartGeometry(part: PartSpec): THREE.BufferGeometry {
  const d = part.dimensions;
  const seg = Math.max(8, Math.min(48, d.radialSegments ?? 28));

  switch (part.geometry) {
    case 'box':
      return new THREE.BoxGeometry(d.width ?? 0.5, d.height ?? 0.5, d.depth ?? 0.5, 1, 1, 1);

    case 'cylinder':
      return new THREE.CylinderGeometry(
        d.radiusTop ?? d.radius ?? 0.25,
        d.radiusBottom ?? d.radius ?? 0.25,
        d.height ?? 0.5,
        seg,
        1
      );

    case 'cone':
      return new THREE.ConeGeometry(d.radius ?? d.radiusBottom ?? 0.25, d.height ?? 0.5, seg, 1);

    case 'sphere':
      return new THREE.SphereGeometry(d.radius ?? 0.25, seg, Math.max(12, Math.round(seg * 0.75)));

    case 'torus':
      return new THREE.TorusGeometry(d.radius ?? 0.3, d.tube ?? 0.05, 16, Math.max(24, seg));

    case 'capsule':
      return new THREE.CapsuleGeometry(d.radius ?? 0.16, d.length ?? 0.36, 8, seg);

    case 'lathe': {
      const pts =
        d.lathePoints && d.lathePoints.length >= 2
          ? d.lathePoints.map(([r, y]) => new THREE.Vector2(Math.max(0.002, r), y))
          : [new THREE.Vector2(0.01, 0), new THREE.Vector2(0.25, 0), new THREE.Vector2(0.25, 0.5)];
      const geo = new THREE.LatheGeometry(pts, seg);
      geo.computeVertexNormals();
      return geo;
    }

    case 'extrude': {
      const rawPts =
        d.extrudePoints && d.extrudePoints.length >= 3
          ? d.extrudePoints
          : [
              [-0.25, -0.25],
              [0.25, -0.25],
              [0.25, 0.25],
              [-0.25, 0.25],
            ];
      const shape = new THREE.Shape();
      shape.moveTo(rawPts[0][0], rawPts[0][1]);
      for (let i = 1; i < rawPts.length; i++) {
        shape.lineTo(rawPts[i][0], rawPts[i][1]);
      }
      shape.closePath();

      const depth = d.extrudeDepth ?? 0.16;
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        steps: 1,
        bevelEnabled: true,
        bevelThickness: d.bevelThickness ?? 0.015,
        bevelSize: d.bevelSize ?? 0.015,
        bevelSegments: 3,
      });
      // Center along extrusion depth Z so position matches math bounds
      geo.translate(0, 0, -depth * 0.5);
      geo.computeVertexNormals();
      return geo;
    }

    case 'tube': {
      const rawPts =
        d.tubePoints && d.tubePoints.length >= 2
          ? d.tubePoints.map(([x, y, z]) => new THREE.Vector3(x, y, z))
          : [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.4, 0)];
      const curve = new THREE.CatmullRomCurve3(rawPts, Boolean(d.tubeClosed));
      const tubularSegments = Math.max(20, rawPts.length * 10);
      return new THREE.TubeGeometry(curve, tubularSegments, d.tubeRadius ?? 0.03, Math.min(18, seg), Boolean(d.tubeClosed));
    }
  }
}

export function createPartMaterial(
  part: PartSpec,
  shadingMode: ShadingMode,
  textures: ProceduralTexturePack,
  isSelected: boolean,
  isSoftwareGl: boolean
): THREE.Material {
  if (shadingMode === 'normals') {
    return new THREE.MeshNormalMaterial({ flatShading: false });
  }

  if (shadingMode === 'clay') {
    return new THREE.MeshStandardMaterial({
      color: isSelected ? '#f59e0b' : '#cbd5e1',
      roughness: 0.72,
      metalness: 0.04,
    });
  }

  const m = part.material;
  const isGlass = m.finish === 'optical_glass' || (m.opacity !== undefined && m.opacity < 0.95);
  const bumpScale =
    m.finish === 'rubber_grip'
      ? 0.018
      : m.finish === 'brushed_steel' || m.finish === 'wood_grain'
        ? 0.008
        : m.finish === 'optical_glass'
          ? 0
          : 0.004;

  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(m.color),
    roughness: m.roughness,
    metalness: m.metalness,
    clearcoat: m.clearcoat ?? (m.finish === 'ceramic_glaze' || isGlass ? 0.85 : 0.08),
    clearcoatRoughness: isGlass ? 0.06 : 0.25,
    bumpMap: bumpScale > 0 ? textures.bumpMaps[m.finish] : null,
    bumpScale,
    emissive: new THREE.Color(isSelected ? '#d97706' : m.emissive ?? '#000000'),
    emissiveIntensity: isSelected ? 0.35 : m.emissiveIntensity ?? 0,
    wireframe: shadingMode === 'wireframe',
  });

  if (isGlass) {
    mat.transparent = true;
    mat.opacity = isSoftwareGl ? Math.min(0.45, m.opacity ?? 0.45) : m.opacity ?? 0.55;
    mat.transmission = isSoftwareGl ? 0 : 0.45;
    mat.ior = 1.52;
    mat.depthWrite = false;
  }

  return mat;
}

export function buildBlueprintGroup(
  blueprint: ModelBlueprint,
  shadingMode: ShadingMode,
  textures: ProceduralTexturePack,
  selectedPartId: string | null,
  isSoftwareGl: boolean
): {
  group: THREE.Group;
  dispose: () => void;
  actualTriangles: number;
  actualVertices: number;
} {
  const group = new THREE.Group();
  group.name = blueprint.name;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  let actualTriangles = 0;
  let actualVertices = 0;

  for (const part of blueprint.parts) {
    if (part.visible === false) continue;

    const geo = createPartGeometry(part);
    const mat = createPartMaterial(part, shadingMode, textures, part.id === selectedPartId, isSoftwareGl);
    geometries.push(geo);
    materials.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = part.name;
    mesh.position.set(part.position[0], part.position[1], part.position[2]);
    mesh.rotation.set(part.rotation[0], part.rotation[1], part.rotation[2]);
    mesh.scale.set(part.scale[0], part.scale[1], part.scale[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.renderOrder = part.material.finish === 'optical_glass' ? 2 : 1;

    mesh.userData = {
      partId: part.id,
      basePosition: new THREE.Vector3(part.position[0], part.position[1], part.position[2]),
      explodeVector: new THREE.Vector3(part.explodeVector[0], part.explodeVector[1], part.explodeVector[2]),
    };

    if (geo.index) {
      actualTriangles += Math.round(geo.index.count / 3);
    } else if (geo.attributes.position) {
      actualTriangles += Math.round(geo.attributes.position.count / 3);
    }
    if (geo.attributes.position) {
      actualVertices += geo.attributes.position.count;
    }

    // Subtle crisp edge overlay when in wireframe mode so users read true topology
    if (shadingMode === 'wireframe') {
      const edgeGeo = new THREE.EdgesGeometry(geo, 22);
      const edgeMat = new THREE.LineBasicMaterial({
        color: part.id === selectedPartId ? 0xf59e0b : 0x38bdf8,
        transparent: true,
        opacity: 0.72,
      });
      geometries.push(edgeGeo);
      materials.push(edgeMat);
      const edges = new THREE.LineSegments(edgeGeo, edgeMat);
      mesh.add(edges);
    }

    group.add(mesh);
  }

  return {
    group,
    actualTriangles,
    actualVertices,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
