import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import type { GameEngineTarget, ModelBlueprint } from '../types/model3d';
import { createPartGeometry } from './meshBuilder';

export type ExportFormat = 'glb' | 'obj' | 'stl' | 'json';

function buildExportSceneGroup(blueprint: ModelBlueprint, engine: GameEngineTarget): THREE.Group {
  const root = new THREE.Group();
  root.name = blueprint.name.replace(/[^a-zA-Z0-9_-]+/g, '_');

  const modelNode = new THREE.Group();
  modelNode.name = `${root.name}_Assembly`;

  for (const part of blueprint.parts) {
    if (part.visible === false) continue;
    const geo = createPartGeometry(part);
    const mat = new THREE.MeshStandardMaterial({
      name: `${part.id}_mat`,
      color: new THREE.Color(part.material.color),
      roughness: part.material.roughness,
      metalness: part.material.metalness,
      emissive: part.material.emissive ? new THREE.Color(part.material.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: part.material.emissiveIntensity ?? 0,
      transparent: (part.material.opacity ?? 1) < 0.99,
      opacity: part.material.opacity ?? 1,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = part.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
    mesh.position.set(part.position[0], part.position[1], part.position[2]);
    mesh.rotation.set(part.rotation[0], part.rotation[1], part.rotation[2]);
    mesh.scale.set(part.scale[0], part.scale[1], part.scale[2]);
    modelNode.add(mesh);
  }

  // Apply engine-specific axis & unit scaling on the export root
  if (engine === 'unreal') {
    // Unreal Engine uses centimeters (100x) and Z-Up
    modelNode.scale.set(100, 100, 100);
    modelNode.rotation.x = Math.PI / 2;
  } else if (engine === 'blender') {
    // Blender uses Z-Up meters
    modelNode.rotation.x = Math.PI / 2;
  }

  root.add(modelNode);
  root.updateMatrixWorld(true);
  return root;
}

function disposeGroup(group: THREE.Group) {
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.geometry.dispose();
      if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
      else m.material.dispose();
    }
  });
}

export async function generateExportBlob(
  blueprint: ModelBlueprint,
  format: ExportFormat,
  engine: GameEngineTarget
): Promise<{ blob: Blob; filename: string; mimeType: string }> {
  const safeBase = blueprint.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'meshforge-model';

  if (format === 'json') {
    const payload = JSON.stringify({ engineTarget: engine, blueprint }, null, 2);
    return {
      blob: new Blob([payload], { type: 'application/json' }),
      filename: `${safeBase}-${engine}.blueprint.json`,
      mimeType: 'application/json',
    };
  }

  const exportRoot = buildExportSceneGroup(blueprint, engine);
  try {
    if (format === 'glb') {
      const exporter = new GLTFExporter();
      const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
        exporter.parse(
          exportRoot,
          (res) => {
            if (res instanceof ArrayBuffer) resolve(res);
            else resolve(new TextEncoder().encode(JSON.stringify(res)).buffer);
          },
          (err) => reject(err),
          { binary: true }
        );
      });
      return {
        blob: new Blob([buffer], { type: 'model/gltf-binary' }),
        filename: `${safeBase}-${engine}.glb`,
        mimeType: 'model/gltf-binary',
      };
    }

    if (format === 'obj') {
      const exporter = new OBJExporter();
      const objText = exporter.parse(exportRoot);
      const header = `# Exported by MeshForge Studio\n# Target Engine: ${engine.toUpperCase()}\n# Asset: ${blueprint.name}\n\n`;
      return {
        blob: new Blob([header + objText], { type: 'text/plain' }),
        filename: `${safeBase}-${engine}.obj`,
        mimeType: 'text/plain',
      };
    }

    // STL binary export
    const exporter = new STLExporter();
    const stlResult = exporter.parse(exportRoot, { binary: true });
    const bytes =
      stlResult instanceof DataView
        ? new Uint8Array(stlResult.buffer, stlResult.byteOffset, stlResult.byteLength)
        : new TextEncoder().encode(String(stlResult));
    return {
      blob: new Blob([bytes], { type: 'model/stl' }),
      filename: `${safeBase}-${engine}.stl`,
      mimeType: 'model/stl',
    };
  } finally {
    disposeGroup(exportRoot);
  }
}

export function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
