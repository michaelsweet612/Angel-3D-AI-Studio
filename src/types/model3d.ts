export type GeometryKind =
  | 'box'
  | 'cylinder'
  | 'cone'
  | 'sphere'
  | 'torus'
  | 'capsule'
  | 'lathe'
  | 'extrude'
  | 'tube';

export type SurfaceFinish =
  | 'anodized_metal'
  | 'brushed_steel'
  | 'matte_polymer'
  | 'ceramic_glaze'
  | 'optical_glass'
  | 'rubber_grip'
  | 'wood_grain'
  | 'painted_alloy';

export type PartRole = 'primary' | 'secondary' | 'accent';

export type GameEngineTarget = 'unity' | 'unreal' | 'godot' | 'blender';

export type ShadingMode = 'pbr' | 'wireframe' | 'normals' | 'clay';

export type CameraPreset = 'perspective' | 'front' | 'side' | 'top';

export interface PartDimensions {
  width?: number;
  height?: number;
  depth?: number;
  radiusTop?: number;
  radiusBottom?: number;
  radius?: number;
  tube?: number;
  length?: number;
  radialSegments?: number;
  /** Lathe profile: [radius, y] pairs in local meters */
  lathePoints?: [number, number][];
  /** 2D polygon outline for ExtrudeGeometry: [x, y] pairs */
  extrudePoints?: [number, number][];
  extrudeDepth?: number;
  bevelThickness?: number;
  bevelSize?: number;
  /** 3D path control points for TubeGeometry: [x, y, z] */
  tubePoints?: [number, number, number][];
  tubeRadius?: number;
  tubeClosed?: boolean;
}

export interface PartMaterialSpec {
  color: string;
  roughness: number;
  metalness: number;
  clearcoat?: number;
  emissive?: string;
  emissiveIntensity?: number;
  opacity?: number;
  finish: SurfaceFinish;
}

export interface PartSpec {
  id: string;
  name: string;
  role: PartRole;
  geometry: GeometryKind;
  position: [number, number, number];
  /** Euler angles in radians [x, y, z] */
  rotation: [number, number, number];
  scale: [number, number, number];
  dimensions: PartDimensions;
  material: PartMaterialSpec;
  explodeVector: [number, number, number];
  visible?: boolean;
}

export interface ModelBlueprint {
  id: string;
  name: string;
  category: string;
  description: string;
  units: 'meters';
  symmetryAxis: 'x' | 'y' | 'z' | 'radial' | 'none';
  mathNotes: string[];
  targetDimensions: {
    width: number;
    height: number;
    depth: number;
  };
  parts: PartSpec[];
  sourceAspectRatio?: number;
  blueprintSvg?: string;
}

export interface ContourSample {
  yNorm: number;
  leftX: number;
  rightX: number;
  halfWidth: number;
}

export interface ImagePhotogrammetryMetrics {
  widthPx: number;
  heightPx: number;
  aspectRatio: number;
  foregroundCoverage: number;
  boundingBoxNorm: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
  symmetryScoreX: number;
  dominantColors: string[];
  contourProfile: ContourSample[];
  centroidNorm: { x: number; y: number };
  estimatedVolumeRatio: number;
}

export interface BlueprintMetrics {
  boundingBox: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
  engineSize: {
    x: number;
    y: number;
    z: number;
    unitLabel: string;
    upAxis: string;
    handedness: string;
  };
  estimatedVertices: number;
  estimatedTriangles: number;
  estimatedSurfaceAreaM2: number;
  estimatedVolumeM3: number;
  partCounts: {
    total: number;
    primary: number;
    secondary: number;
    accent: number;
  };
}

export interface DecisionAuditResult {
  isGameReady: {
    probability: number;
    confidence: number;
    passed: boolean;
  };
  needsLodDecimation: {
    probability: number;
    confidence: number;
    recommended: boolean;
  };
  assetCategory: {
    choice: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  pipelineFit: {
    choice: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  silhouetteAccuracy: {
    score: number;
    maxScore: number;
    normalizedPct: number;
    topLabel: string;
    confidence: number;
    probabilities: Record<string, number>;
    legend: Record<string, string>;
  };
}

export interface ResearchSource {
  title: string;
  uri: string;
}

export interface ResearchResult {
  query: string;
  summary: string;
  dimensionsFound: string[];
  materialRecommendations: Array<{
    material: string;
    roughness: string;
    metalness: string;
    notes: string;
  }>;
  sources: ResearchSource[];
  steps: string[];
}

export interface DocAnalysisResult {
  fileName: string;
  summary: string;
  extractedDimensions: {
    widthM?: number;
    heightM?: number;
    depthM?: number;
    notes: string;
  };
  polycountBudget?: string;
  materials: string[];
  keySpecs: string[];
  answer?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  modelUsed?: string;
  timestamp: string;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}
