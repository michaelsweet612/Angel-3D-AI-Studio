import type {
  BlueprintMetrics,
  ContourSample,
  GameEngineTarget,
  GeometryKind,
  ModelBlueprint,
  PartSpec,
  SurfaceFinish,
} from '../types/model3d';

const VALID_GEOMETRIES: Set<GeometryKind> = new Set([
  'box',
  'cylinder',
  'cone',
  'sphere',
  'torus',
  'capsule',
  'lathe',
  'extrude',
  'tube',
]);

const VALID_FINISHES: Set<SurfaceFinish> = new Set([
  'anodized_metal',
  'brushed_steel',
  'matte_polymer',
  'ceramic_glaze',
  'optical_glass',
  'rubber_grip',
  'wood_grain',
  'painted_alloy',
]);

export function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export function sanitizeHexColor(input: unknown, fallback = '#64748b'): string {
  if (typeof input !== 'string') return fallback;
  const trimmed = input.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function getLocalBounds(part: PartSpec): { min: [number, number, number]; max: [number, number, number] } {
  const d = part.dimensions;
  switch (part.geometry) {
    case 'box': {
      const hx = (d.width ?? 0.5) * 0.5;
      const hy = (d.height ?? 0.5) * 0.5;
      const hz = (d.depth ?? 0.5) * 0.5;
      return { min: [-hx, -hy, -hz], max: [hx, hy, hz] };
    }
    case 'cylinder': {
      const r = Math.max(d.radiusTop ?? 0.25, d.radiusBottom ?? 0.25, d.radius ?? 0.25);
      const hy = (d.height ?? 0.5) * 0.5;
      return { min: [-r, -hy, -r], max: [r, hy, r] };
    }
    case 'cone': {
      const r = d.radius ?? d.radiusBottom ?? 0.25;
      const hy = (d.height ?? 0.5) * 0.5;
      return { min: [-r, -hy, -r], max: [r, hy, r] };
    }
    case 'sphere': {
      const r = d.radius ?? 0.25;
      return { min: [-r, -r, -r], max: [r, r, r] };
    }
    case 'torus': {
      const r = (d.radius ?? 0.3) + (d.tube ?? 0.06);
      const t = d.tube ?? 0.06;
      return { min: [-r, -r, -t], max: [r, r, t] };
    }
    case 'capsule': {
      const r = d.radius ?? 0.18;
      const hy = (d.length ?? 0.4) * 0.5 + r;
      return { min: [-r, -hy, -r], max: [r, hy, r] };
    }
    case 'lathe': {
      const pts = d.lathePoints && d.lathePoints.length >= 2 ? d.lathePoints : [[0.2, 0], [0.2, 0.5]];
      let maxR = 0.01;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [r, y] of pts) {
        maxR = Math.max(maxR, Math.abs(r));
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      return { min: [-maxR, minY, -maxR], max: [maxR, maxY, maxR] };
    }
    case 'extrude': {
      const pts =
        d.extrudePoints && d.extrudePoints.length >= 3
          ? d.extrudePoints
          : [[-0.25, -0.25], [0.25, -0.25], [0.25, 0.25], [-0.25, 0.25]];
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [x, y] of pts) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      const bevel = d.bevelSize ?? 0.01;
      const depth = d.extrudeDepth ?? 0.2;
      const hz = depth * 0.5 + (d.bevelThickness ?? 0.01);
      return {
        min: [minX - bevel, minY - bevel, -hz],
        max: [maxX + bevel, maxY + bevel, hz],
      };
    }
    case 'tube': {
      const pts =
        d.tubePoints && d.tubePoints.length >= 2
          ? d.tubePoints
          : [[0, 0, 0], [0, 0.4, 0]];
      const r = d.tubeRadius ?? 0.04;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const [x, y, z] of pts) {
        minX = Math.min(minX, x - r);
        maxX = Math.max(maxX, x + r);
        minY = Math.min(minY, y - r);
        maxY = Math.max(maxY, y + r);
        minZ = Math.min(minZ, z - r);
        maxZ = Math.max(maxZ, z + r);
      }
      return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
    }
  }
}

function rotatePointXYZ(
  p: [number, number, number],
  rot: [number, number, number]
): [number, number, number] {
  const [rx, ry, rz] = rot;
  let [x, y, z] = p;

  // Rotate X
  if (rx !== 0) {
    const c = Math.cos(rx);
    const s = Math.sin(rx);
    const ny = y * c - z * s;
    const nz = y * s + z * c;
    y = ny;
    z = nz;
  }
  // Rotate Y
  if (ry !== 0) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const nx = x * c + z * s;
    const nz = -x * s + z * c;
    x = nx;
    z = nz;
  }
  // Rotate Z
  if (rz !== 0) {
    const c = Math.cos(rz);
    const s = Math.sin(rz);
    const nx = x * c - y * s;
    const ny = x * s + y * c;
    x = nx;
    y = ny;
  }
  return [x, y, z];
}

export function getPartWorldBounds(part: PartSpec): {
  min: [number, number, number];
  max: [number, number, number];
} {
  const local = getLocalBounds(part);
  const xs = [local.min[0] * part.scale[0], local.max[0] * part.scale[0]];
  const ys = [local.min[1] * part.scale[1], local.max[1] * part.scale[1]];
  const zs = [local.min[2] * part.scale[2], local.max[2] * part.scale[2]];

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        const [rx, ry, rz] = rotatePointXYZ([x, y, z], part.rotation);
        const wx = rx + part.position[0];
        const wy = ry + part.position[1];
        const wz = rz + part.position[2];
        if (wx < minX) minX = wx;
        if (wy < minY) minY = wy;
        if (wz < minZ) minZ = wz;
        if (wx > maxX) maxX = wx;
        if (wy > maxY) maxY = wy;
        if (wz > maxZ) maxZ = wz;
      }
    }
  }

  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

/**
 * Grounds a blueprint so its bottom sits flush at y = 0 and centers X/Z around the origin.
 */
export function normalizeBlueprintToGround(blueprint: ModelBlueprint): ModelBlueprint {
  const activeParts = blueprint.parts.filter((p) => p.visible !== false);
  if (activeParts.length === 0) return blueprint;

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const part of activeParts) {
    const b = getPartWorldBounds(part);
    minX = Math.min(minX, b.min[0]);
    minY = Math.min(minY, b.min[1]);
    minZ = Math.min(minZ, b.min[2]);
    maxX = Math.max(maxX, b.max[0]);
    maxY = Math.max(maxY, b.max[1]);
    maxZ = Math.max(maxZ, b.max[2]);
  }

  const centerX = (minX + maxX) * 0.5;
  const centerZ = (minZ + maxZ) * 0.5;
  const shiftY = -minY;

  const shiftedParts = blueprint.parts.map((part) => ({
    ...part,
    position: [
      Number((part.position[0] - centerX).toFixed(4)),
      Number((part.position[1] + shiftY).toFixed(4)),
      Number((part.position[2] - centerZ).toFixed(4)),
    ] as [number, number, number],
  }));

  return {
    ...blueprint,
    targetDimensions: {
      width: Number((maxX - minX).toFixed(3)),
      height: Number((maxY - minY).toFixed(3)),
      depth: Number((maxZ - minZ).toFixed(3)),
    },
    parts: shiftedParts,
  };
}

/**
 * Converts a point in canonical studio space (Right-handed, Y-Up, meters)
 * to the target game engine coordinate convention.
 */
export function convertPointForEngine(
  point: [number, number, number],
  engine: GameEngineTarget
): [number, number, number] {
  const [x, y, z] = point;
  switch (engine) {
    case 'unity':
      // Left-handed, Y-Up, meters (invert X)
      return [Number((-x).toFixed(4)), Number(y.toFixed(4)), Number(z.toFixed(4))];
    case 'unreal':
      // Left-handed, Z-Up, centimeters (1m = 100cm; X=depth, Y=right, Z=up)
      return [
        Number((z * 100).toFixed(2)),
        Number((x * 100).toFixed(2)),
        Number((y * 100).toFixed(2)),
      ];
    case 'blender':
      // Right-handed, Z-Up, meters (X=right, Y=-depth, Z=up)
      return [Number(x.toFixed(4)), Number((-z).toFixed(4)), Number(y.toFixed(4))];
    case 'godot':
    default:
      // Right-handed, Y-Up, meters (matches glTF 2.0 / Three.js)
      return [Number(x.toFixed(4)), Number(y.toFixed(4)), Number(z.toFixed(4))];
  }
}

export function getEngineSpec(engine: GameEngineTarget): {
  label: string;
  unitLabel: string;
  scaleFactor: number;
  upAxis: string;
  handedness: string;
} {
  switch (engine) {
    case 'unity':
      return {
        label: 'Unity',
        unitLabel: 'm',
        scaleFactor: 1,
        upAxis: 'Y-Up',
        handedness: 'Left-Handed',
      };
    case 'unreal':
      return {
        label: 'Unreal Engine 5',
        unitLabel: 'cm',
        scaleFactor: 100,
        upAxis: 'Z-Up',
        handedness: 'Left-Handed',
      };
    case 'blender':
      return {
        label: 'Blender',
        unitLabel: 'm',
        scaleFactor: 1,
        upAxis: 'Z-Up',
        handedness: 'Right-Handed',
      };
    case 'godot':
    default:
      return {
        label: 'Godot 4',
        unitLabel: 'm',
        scaleFactor: 1,
        upAxis: 'Y-Up',
        handedness: 'Right-Handed',
      };
  }
}

function estimatePartPolyCount(part: PartSpec): { vertices: number; triangles: number } {
  const seg = part.dimensions.radialSegments ?? 28;
  switch (part.geometry) {
    case 'box':
      return { vertices: 24, triangles: 12 };
    case 'cylinder':
      return { vertices: seg * 4 + 2, triangles: seg * 4 };
    case 'cone':
      return { vertices: seg * 2 + 2, triangles: seg * 2 };
    case 'sphere':
      return { vertices: seg * 16, triangles: seg * 30 };
    case 'torus':
      return { vertices: 18 * 36, triangles: 18 * 36 * 2 };
    case 'capsule':
      return { vertices: seg * 14, triangles: seg * 24 };
    case 'lathe': {
      const rings = Math.max(2, part.dimensions.lathePoints?.length ?? 6);
      return { vertices: (seg + 1) * rings, triangles: seg * (rings - 1) * 2 };
    }
    case 'extrude': {
      const contour = Math.max(3, part.dimensions.extrudePoints?.length ?? 6);
      return { vertices: contour * 12, triangles: contour * 16 };
    }
    case 'tube': {
      const tubular = Math.max(16, (part.dimensions.tubePoints?.length ?? 4) * 10);
      return { vertices: tubular * 14, triangles: tubular * 24 };
    }
  }
}

export function computeBlueprintMetrics(
  blueprint: ModelBlueprint,
  engine: GameEngineTarget = 'godot'
): BlueprintMetrics {
  const activeParts = blueprint.parts.filter((p) => p.visible !== false);

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  let estimatedVertices = 0;
  let estimatedTriangles = 0;
  let estimatedSurfaceAreaM2 = 0;
  let estimatedVolumeM3 = 0;

  let primary = 0;
  let secondary = 0;
  let accent = 0;

  for (const part of activeParts) {
    const b = getPartWorldBounds(part);
    minX = Math.min(minX, b.min[0]);
    minY = Math.min(minY, b.min[1]);
    minZ = Math.min(minZ, b.min[2]);
    maxX = Math.max(maxX, b.max[0]);
    maxY = Math.max(maxY, b.max[1]);
    maxZ = Math.max(maxZ, b.max[2]);

    const poly = estimatePartPolyCount(part);
    estimatedVertices += poly.vertices;
    estimatedTriangles += poly.triangles;

    const dx = Math.max(0.001, b.max[0] - b.min[0]);
    const dy = Math.max(0.001, b.max[1] - b.min[1]);
    const dz = Math.max(0.001, b.max[2] - b.min[2]);
    const shapeFill = part.geometry === 'box' ? 1 : part.geometry === 'cylinder' || part.geometry === 'lathe' ? 0.785 : 0.62;
    estimatedVolumeM3 += dx * dy * dz * shapeFill;
    estimatedSurfaceAreaM2 += 2 * (dx * dy + dy * dz + dx * dz) * 0.78;

    if (part.role === 'primary') primary++;
    else if (part.role === 'secondary') secondary++;
    else accent++;
  }

  if (activeParts.length === 0) {
    minX = minY = minZ = 0;
    maxX = maxY = maxZ = 0;
  }

  const sizeX = Math.max(0, maxX - minX);
  const sizeY = Math.max(0, maxY - minY);
  const sizeZ = Math.max(0, maxZ - minZ);

  const eng = getEngineSpec(engine);
  const engineX = Number((sizeX * eng.scaleFactor).toFixed(engine === 'unreal' ? 1 : 3));
  const engineY = Number((sizeY * eng.scaleFactor).toFixed(engine === 'unreal' ? 1 : 3));
  const engineZ = Number((sizeZ * eng.scaleFactor).toFixed(engine === 'unreal' ? 1 : 3));

  return {
    boundingBox: {
      min: [Number(minX.toFixed(4)), Number(minY.toFixed(4)), Number(minZ.toFixed(4))],
      max: [Number(maxX.toFixed(4)), Number(maxY.toFixed(4)), Number(maxZ.toFixed(4))],
      size: [Number(sizeX.toFixed(3)), Number(sizeY.toFixed(3)), Number(sizeZ.toFixed(3))],
    },
    engineSize: {
      x: engineX,
      y: engine === 'unreal' || engine === 'blender' ? engineZ : engineY,
      z: engine === 'unreal' || engine === 'blender' ? engineY : engineZ,
      unitLabel: eng.unitLabel,
      upAxis: eng.upAxis,
      handedness: eng.handedness,
    },
    estimatedVertices,
    estimatedTriangles,
    estimatedSurfaceAreaM2: Number(estimatedSurfaceAreaM2.toFixed(4)),
    estimatedVolumeM3: Number(estimatedVolumeM3.toFixed(5)),
    partCounts: {
      total: activeParts.length,
      primary,
      secondary,
      accent,
    },
  };
}

/**
 * Pure pixel-mask photogrammetry contour & bilateral symmetry solver.
 * mask: Uint8Array of 0 (background) or 1 (foreground) of length width * height.
 */
export function computeContourFromAlphaMask(
  mask: Uint8Array,
  width: number,
  height: number,
  sampleSlices = 16
): {
  foregroundCoverage: number;
  boundingBoxNorm: { x: number; y: number; w: number; h: number };
  symmetryScoreX: number;
  contourProfile: ContourSample[];
  centroidNorm: { x: number; y: number };
  estimatedVolumeRatio: number;
} {
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  let fgCount = 0;
  let sumX = 0;
  let sumY = 0;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      if (mask[rowOffset + x] > 0) {
        fgCount++;
        sumX += x;
        sumY += y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (fgCount === 0 || maxX < minX || maxY < minY) {
    return {
      foregroundCoverage: 0,
      boundingBoxNorm: { x: 0.15, y: 0.15, w: 0.7, h: 0.7 },
      symmetryScoreX: 0.5,
      contourProfile: [],
      centroidNorm: { x: 0.5, y: 0.5 },
      estimatedVolumeRatio: 0.5,
    };
  }

  const bboxW = maxX - minX + 1;
  const bboxH = maxY - minY + 1;

  // Bilateral horizontal symmetry inside bounding box
  let symMatches = 0;
  let symTotal = 0;
  for (let y = minY; y <= maxY; y++) {
    const rowOffset = y * width;
    for (let dx = 0; dx < Math.floor(bboxW / 2); dx++) {
      const left = mask[rowOffset + (minX + dx)] > 0 ? 1 : 0;
      const right = mask[rowOffset + (maxX - dx)] > 0 ? 1 : 0;
      if (left === 1 || right === 1) {
        symTotal++;
        if (left === right) symMatches++;
      }
    }
  }
  const symmetryScoreX = symTotal > 0 ? Number((symMatches / symTotal).toFixed(3)) : 0.5;

  // Extract normalized contour slices from bottom (yNorm=0) to top (yNorm=1)
  const contourProfile: ContourSample[] = [];
  let sumRadiusSq = 0;
  for (let i = 0; i < sampleSlices; i++) {
    const fracFromBottom = i / Math.max(1, sampleSlices - 1);
    const py = clamp(Math.round(maxY - fracFromBottom * (bboxH - 1)), 0, height - 1);
    const rowOffset = py * width;
    let rowLeft = maxX;
    let rowRight = minX;
    let found = false;
    for (let x = minX; x <= maxX; x++) {
      if (mask[rowOffset + x] > 0) {
        if (!found) rowLeft = x;
        rowRight = x;
        found = true;
      }
    }
    const leftNorm = found ? (rowLeft - minX) / bboxW : 0.5;
    const rightNorm = found ? (rowRight - minX) / bboxW : 0.5;
    const halfWidth = found ? (rightNorm - leftNorm) * 0.5 : 0;
    sumRadiusSq += halfWidth * halfWidth;
    contourProfile.push({
      yNorm: Number(fracFromBottom.toFixed(3)),
      leftX: Number(leftNorm.toFixed(3)),
      rightX: Number(rightNorm.toFixed(3)),
      halfWidth: Number(halfWidth.toFixed(3)),
    });
  }

  // Volume of revolution ratio relative to enclosing cylinder (0..1)
  const estimatedVolumeRatio = Number(
    clamp((sumRadiusSq / Math.max(1, sampleSlices)) * 4, 0.08, 1).toFixed(3)
  );

  return {
    foregroundCoverage: Number((fgCount / (width * height)).toFixed(3)),
    boundingBoxNorm: {
      x: Number((minX / width).toFixed(3)),
      y: Number((minY / height).toFixed(3)),
      w: Number((bboxW / width).toFixed(3)),
      h: Number((bboxH / height).toFixed(3)),
    },
    symmetryScoreX,
    contourProfile,
    centroidNorm: {
      x: Number((sumX / fgCount / width).toFixed(3)),
      y: Number((sumY / fgCount / height).toFixed(3)),
    },
    estimatedVolumeRatio,
  };
}

/**
 * Validates and clamps an AI-synthesized 3D blueprint so Three.js always builds clean geometry.
 */
export function sanitizeBlueprintFromAI(raw: unknown): ModelBlueprint {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const rawParts = Array.isArray(obj.parts) ? obj.parts : [];

  const parts: PartSpec[] = rawParts.slice(0, 18).map((item, idx) => {
    const p = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    const geomRaw = typeof p.geometry === 'string' ? p.geometry.toLowerCase() : 'box';
    const geometry: GeometryKind = VALID_GEOMETRIES.has(geomRaw as GeometryKind)
      ? (geomRaw as GeometryKind)
      : 'box';

    const posArr = Array.isArray(p.position) ? p.position : [0, 0.3, 0];
    const rotArr = Array.isArray(p.rotation) ? p.rotation : [0, 0, 0];
    const sclArr = Array.isArray(p.scale) ? p.scale : [1, 1, 1];
    const expArr = Array.isArray(p.explodeVector) ? p.explodeVector : [0, 0.15 * (idx % 3), 0];

    const rawDims = (typeof p.dimensions === 'object' && p.dimensions !== null ? p.dimensions : {}) as Record<
      string,
      unknown
    >;
    const rawMat = (typeof p.material === 'object' && p.material !== null ? p.material : {}) as Record<
      string,
      unknown
    >;

    const finishRaw = typeof rawMat.finish === 'string' ? rawMat.finish : 'matte_polymer';
    const finish: SurfaceFinish = VALID_FINISHES.has(finishRaw as SurfaceFinish)
      ? (finishRaw as SurfaceFinish)
      : 'matte_polymer';

    const lathePoints = Array.isArray(rawDims.lathePoints)
      ? rawDims.lathePoints
          .filter((pt): pt is [number, number] => Array.isArray(pt) && pt.length >= 2)
          .map(([r, y]) => [clamp(Number(r), 0.005, 4), clamp(Number(y), -4, 4)] as [number, number])
      : undefined;

    const extrudePoints = Array.isArray(rawDims.extrudePoints)
      ? rawDims.extrudePoints
          .filter((pt): pt is [number, number] => Array.isArray(pt) && pt.length >= 2)
          .map(([x, y]) => [clamp(Number(x), -4, 4), clamp(Number(y), -4, 4)] as [number, number])
      : undefined;

    const tubePoints = Array.isArray(rawDims.tubePoints)
      ? rawDims.tubePoints
          .filter((pt): pt is [number, number, number] => Array.isArray(pt) && pt.length >= 3)
          .map(
            ([x, y, z]) =>
              [clamp(Number(x), -4, 4), clamp(Number(y), -4, 4), clamp(Number(z), -4, 4)] as [
                number,
                number,
                number,
              ]
          )
      : undefined;

    const roleRaw = typeof p.role === 'string' ? p.role : idx === 0 ? 'primary' : idx < 4 ? 'secondary' : 'accent';
    const role = roleRaw === 'primary' || roleRaw === 'secondary' || roleRaw === 'accent' ? roleRaw : 'secondary';

    return {
      id: typeof p.id === 'string' && p.id.trim() ? p.id.trim() : `part-${idx + 1}`,
      name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : `Component ${idx + 1}`,
      role,
      geometry,
      position: [
        clamp(Number(posArr[0] ?? 0), -5, 5),
        clamp(Number(posArr[1] ?? 0.25), -5, 5),
        clamp(Number(posArr[2] ?? 0), -5, 5),
      ],
      rotation: [
        clamp(Number(rotArr[0] ?? 0), -Math.PI * 2, Math.PI * 2),
        clamp(Number(rotArr[1] ?? 0), -Math.PI * 2, Math.PI * 2),
        clamp(Number(rotArr[2] ?? 0), -Math.PI * 2, Math.PI * 2),
      ],
      scale: [
        clamp(Number(sclArr[0] ?? 1), 0.05, 5),
        clamp(Number(sclArr[1] ?? 1), 0.05, 5),
        clamp(Number(sclArr[2] ?? 1), 0.05, 5),
      ],
      dimensions: {
        width: rawDims.width !== undefined ? clamp(Number(rawDims.width), 0.01, 6) : undefined,
        height: rawDims.height !== undefined ? clamp(Number(rawDims.height), 0.01, 6) : undefined,
        depth: rawDims.depth !== undefined ? clamp(Number(rawDims.depth), 0.01, 6) : undefined,
        radiusTop: rawDims.radiusTop !== undefined ? clamp(Number(rawDims.radiusTop), 0.005, 3) : undefined,
        radiusBottom: rawDims.radiusBottom !== undefined ? clamp(Number(rawDims.radiusBottom), 0.005, 3) : undefined,
        radius: rawDims.radius !== undefined ? clamp(Number(rawDims.radius), 0.005, 3) : undefined,
        tube: rawDims.tube !== undefined ? clamp(Number(rawDims.tube), 0.004, 1) : undefined,
        length: rawDims.length !== undefined ? clamp(Number(rawDims.length), 0.01, 4) : undefined,
        radialSegments:
          rawDims.radialSegments !== undefined ? Math.round(clamp(Number(rawDims.radialSegments), 6, 48)) : 28,
        lathePoints: lathePoints && lathePoints.length >= 2 ? lathePoints : undefined,
        extrudePoints: extrudePoints && extrudePoints.length >= 3 ? extrudePoints : undefined,
        extrudeDepth: rawDims.extrudeDepth !== undefined ? clamp(Number(rawDims.extrudeDepth), 0.01, 3) : undefined,
        bevelThickness:
          rawDims.bevelThickness !== undefined ? clamp(Number(rawDims.bevelThickness), 0.002, 0.12) : 0.015,
        bevelSize: rawDims.bevelSize !== undefined ? clamp(Number(rawDims.bevelSize), 0.002, 0.12) : 0.015,
        tubePoints: tubePoints && tubePoints.length >= 2 ? tubePoints : undefined,
        tubeRadius: rawDims.tubeRadius !== undefined ? clamp(Number(rawDims.tubeRadius), 0.005, 0.4) : undefined,
        tubeClosed: Boolean(rawDims.tubeClosed),
      },
      material: {
        color: sanitizeHexColor(rawMat.color, '#94a3b8'),
        roughness: clamp(Number(rawMat.roughness ?? 0.45), 0.04, 1),
        metalness: clamp(Number(rawMat.metalness ?? 0.2), 0, 1),
        clearcoat: rawMat.clearcoat !== undefined ? clamp(Number(rawMat.clearcoat), 0, 1) : undefined,
        emissive: rawMat.emissive ? sanitizeHexColor(rawMat.emissive, '#000000') : undefined,
        emissiveIntensity:
          rawMat.emissiveIntensity !== undefined ? clamp(Number(rawMat.emissiveIntensity), 0, 4) : undefined,
        opacity: rawMat.opacity !== undefined ? clamp(Number(rawMat.opacity), 0.15, 1) : 1,
        finish,
      },
      explodeVector: [
        clamp(Number(expArr[0] ?? 0), -1.5, 1.5),
        clamp(Number(expArr[1] ?? 0.15), -1.5, 1.5),
        clamp(Number(expArr[2] ?? 0), -1.5, 1.5),
      ],
      visible: true,
    };
  });

  const symmetryRaw = typeof obj.symmetryAxis === 'string' ? obj.symmetryAxis : 'x';
  const symmetryAxis =
    symmetryRaw === 'x' || symmetryRaw === 'y' || symmetryRaw === 'z' || symmetryRaw === 'radial' || symmetryRaw === 'none'
      ? symmetryRaw
      : 'x';

  const blueprint: ModelBlueprint = {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `reconstructed-${Date.now()}`,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Reconstructed 3D Asset',
    category: typeof obj.category === 'string' && obj.category.trim() ? obj.category.trim() : 'Hero Prop',
    description:
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim()
        : 'Mathematically reconstructed multi-part PBR mesh.',
    units: 'meters',
    symmetryAxis,
    mathNotes: Array.isArray(obj.mathNotes)
      ? obj.mathNotes.filter((n): n is string => typeof n === 'string').slice(0, 6)
      : ['Grounded bottom-center pivot at Y = 0.000m'],
    targetDimensions: { width: 1, height: 1, depth: 1 },
    parts: parts.length > 0 ? parts : [],
  };

  return normalizeBlueprintToGround(blueprint);
}

/**
 * Generates an editable, structured multi-layer orthographic SVG technical blueprint
 * directly from the active 3D blueprint's exact mathematical bounding boxes.
 */
export function buildDefaultBlueprintSvg(blueprint: ModelBlueprint): string {
  const metrics = computeBlueprintMetrics(blueprint, 'godot');
  const [sizeX, sizeY, sizeZ] = metrics.boundingBox.size;
  const maxDim = Math.max(sizeX, sizeY, sizeZ, 0.25);
  const scale = 210 / maxDim;
  const cx = 220;
  const baseY = 315;

  const frontRects = blueprint.parts
    .filter((p) => p.visible !== false)
    .map((part) => {
      const b = getPartWorldBounds(part);
      const x = cx + b.min[0] * scale;
      const w = Math.max(4, (b.max[0] - b.min[0]) * scale);
      const h = Math.max(4, (b.max[1] - b.min[1]) * scale);
      const y = baseY - b.max[1] * scale;
      const stroke = part.role === 'accent' ? '#f59e0b' : part.role === 'primary' ? '#e2e8f0' : '#94a3b8';
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${part.material.color}" fill-opacity="0.28" stroke="${stroke}" stroke-width="1.4" />`;
    })
    .join('\n    ');

  const sideCx = 510;
  const sideRects = blueprint.parts
    .filter((p) => p.visible !== false)
    .map((part) => {
      const b = getPartWorldBounds(part);
      const x = sideCx + b.min[2] * scale;
      const w = Math.max(4, (b.max[2] - b.min[2]) * scale);
      const h = Math.max(4, (b.max[1] - b.min[1]) * scale);
      const y = baseY - b.max[1] * scale;
      const stroke = part.role === 'accent' ? '#38bdf8' : '#cbd5e1';
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${part.material.color}" fill-opacity="0.22" stroke="${stroke}" stroke-width="1.2" />`;
    })
    .join('\n    ');

  const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] ?? ch));

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 420" width="720" height="420">
  <g id="layer-backdrop" data-layer-name="Blueprint Canvas">
    <rect width="720" height="420" fill="#0d1219" />
    <rect x="16" y="16" width="688" height="388" fill="none" stroke="#1e293b" stroke-width="1.5" />
  </g>
  <g id="layer-grid" data-layer-name="Metric Reference Grid" stroke="#1e293b" stroke-width="0.75">
    <line x1="16" y1="315" x2="704" y2="315" stroke="#334155" stroke-width="1.2" />
    <line x1="220" y1="48" x2="220" y2="345" stroke-dasharray="4 4" />
    <line x1="510" y1="48" x2="510" y2="345" stroke-dasharray="4 4" />
    <line x1="365" y1="36" x2="365" y2="368" stroke="#1e293b" />
  </g>
  <g id="layer-front-elevation" data-layer-name="Front Elevation (XY)">
    ${frontRects}
  </g>
  <g id="layer-side-profile" data-layer-name="Side Profile (ZY)">
    ${sideRects}
  </g>
  <g id="layer-dimensions" data-layer-name="Dimension Callouts" stroke="#f59e0b" fill="#f59e0b" font-family="monospace" font-size="11">
    <line x1="${(cx - (sizeX * scale) / 2).toFixed(1)}" y1="336" x2="${(cx + (sizeX * scale) / 2).toFixed(1)}" y2="336" stroke-width="1.2" />
    <text x="${cx}" y="352" text-anchor="middle" stroke="none">W ${sizeX.toFixed(3)} m</text>
    <line x1="${(sideCx - (sizeZ * scale) / 2).toFixed(1)}" y1="336" x2="${(sideCx + (sizeZ * scale) / 2).toFixed(1)}" y2="336" stroke-width="1.2" stroke="#38bdf8" />
    <text x="${sideCx}" y="352" text-anchor="middle" stroke="none" fill="#38bdf8">D ${sizeZ.toFixed(3)} m</text>
    <text x="64" y="190" stroke="none" fill="#cbd5e1">H ${sizeY.toFixed(3)} m</text>
  </g>
  <g id="layer-title-block" data-layer-name="Title & Spec Annotations" font-family="sans-serif" fill="#e2e8f0">
    <text x="32" y="42" font-size="15" font-weight="600">${esc(blueprint.name)}</text>
    <text x="32" y="60" font-size="11" fill="#94a3b8">${esc(blueprint.category)} · ${metrics.partCounts.total} Parts · ${metrics.estimatedTriangles.toLocaleString()} Tris</text>
    <text x="220" y="388" text-anchor="middle" font-size="11" fill="#94a3b8">FRONT ELEVATION (X-Y)</text>
    <text x="510" y="388" text-anchor="middle" font-size="11" fill="#94a3b8">SIDE PROFILE (Z-Y)</text>
  </g>
</svg>`;
}
