import { Eye, EyeOff, RotateCcw, Sliders, X } from 'lucide-react';
import type {
  BlueprintMetrics,
  GameEngineTarget,
  ModelBlueprint,
  PartSpec,
} from '../types/model3d';
import { getEngineSpec } from '../utils/geometryMath';

interface InspectorDrawerProps {
  blueprint: ModelBlueprint;
  allSpecimens: ModelBlueprint[];
  metrics: BlueprintMetrics;
  actualMeshStats: { triangles: number; vertices: number };
  targetEngine: GameEngineTarget;
  selectedPartId: string | null;
  onSelectSpecimen: (id: string) => void;
  onSelectPart: (partId: string | null) => void;
  onUpdatePart: (partId: string, updater: (part: PartSpec) => PartSpec) => void;
  onGroundModel: () => void;
  onClose: () => void;
}

export function InspectorDrawer({
  blueprint,
  allSpecimens,
  metrics,
  actualMeshStats,
  targetEngine,
  selectedPartId,
  onSelectSpecimen,
  onSelectPart,
  onUpdatePart,
  onGroundModel,
  onClose,
}: InspectorDrawerProps) {
  const engineSpec = getEngineSpec(targetEngine);
  const selectedPart = blueprint.parts.find((p) => p.id === selectedPartId) ?? null;

  return (
    <aside
      aria-label="Parts and Math Inspector"
      className="fixed top-14 right-0 bottom-0 z-30 w-full max-w-[430px] bg-[#141921] border-l border-slate-800 flex flex-col text-slate-100 shadow-2xl"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 shrink-0">
        <div>
          <h2 className="font-display text-base font-semibold text-white">Parts &amp; Math Inspector</h2>
          <p className="text-xs text-slate-400">
            {engineSpec.label} · {engineSpec.upAxis} · {engineSpec.handedness}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Parts and Math Inspector"
          className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
        {/* Specimen Switcher */}
        <section className="space-y-2">
          <label htmlFor="specimen-select" className="block text-xs font-medium text-slate-300">
            Active 3D Model
          </label>
          <select
            id="specimen-select"
            value={blueprint.id}
            onChange={(e) => onSelectSpecimen(e.target.value)}
            className="w-full rounded-md bg-[#0f1318] border border-slate-700 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
          >
            {allSpecimens.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.parts.length} parts)
              </option>
            ))}
          </select>
          <p className="text-xs text-slate-400 leading-relaxed">{blueprint.description}</p>
        </section>

        {/* Computed Geometry & Engine Metrics */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-200">Computed Spatial Math</h3>
            <button
              type="button"
              onClick={onGroundModel}
              className="flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300 font-medium"
            >
              <RotateCcw className="w-3 h-3" />
              Re-ground Y=0
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="bg-[#0f1318] border border-slate-800 rounded-md p-2.5">
              <div className="text-slate-400">Width ({metrics.engineSize.unitLabel})</div>
              <div className="font-mono-tabular text-sm font-semibold text-white mt-0.5">
                {metrics.engineSize.x}
              </div>
            </div>
            <div className="bg-[#0f1318] border border-slate-800 rounded-md p-2.5">
              <div className="text-slate-400">Height ({metrics.engineSize.unitLabel})</div>
              <div className="font-mono-tabular text-sm font-semibold text-white mt-0.5">
                {targetEngine === 'unreal' || targetEngine === 'blender'
                  ? metrics.engineSize.z
                  : metrics.engineSize.y}
              </div>
            </div>
            <div className="bg-[#0f1318] border border-slate-800 rounded-md p-2.5">
              <div className="text-slate-400">Depth ({metrics.engineSize.unitLabel})</div>
              <div className="font-mono-tabular text-sm font-semibold text-white mt-0.5">
                {targetEngine === 'unreal' || targetEngine === 'blender'
                  ? metrics.engineSize.y
                  : metrics.engineSize.z}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="bg-[#0f1318] border border-slate-800 rounded-md p-2.5 flex justify-between">
              <span className="text-slate-400">Triangles</span>
              <span className="font-mono-tabular text-slate-100">
                {(actualMeshStats.triangles || metrics.estimatedTriangles).toLocaleString()}
              </span>
            </div>
            <div className="bg-[#0f1318] border border-slate-800 rounded-md p-2.5 flex justify-between">
              <span className="text-slate-400">Vertices</span>
              <span className="font-mono-tabular text-slate-100">
                {(actualMeshStats.vertices || metrics.estimatedVertices).toLocaleString()}
              </span>
            </div>
            <div className="bg-[#0f1318] border border-slate-800 rounded-md p-2.5 flex justify-between">
              <span className="text-slate-400">Surface Area</span>
              <span className="font-mono-tabular text-slate-100">{metrics.estimatedSurfaceAreaM2} m²</span>
            </div>
            <div className="bg-[#0f1318] border border-slate-800 rounded-md p-2.5 flex justify-between">
              <span className="text-slate-400">Est. Volume</span>
              <span className="font-mono-tabular text-slate-100">{metrics.estimatedVolumeM3} m³</span>
            </div>
          </div>

          {blueprint.mathNotes.length > 0 && (
            <ul className="space-y-1.5 text-xs text-slate-300 pt-1">
              {blueprint.mathNotes.map((note, idx) => (
                <li key={idx} className="leading-relaxed text-slate-400">
                  • {note}
                </li>
              ))}
            </ul>
          )}
        </section>

        <hr className="border-slate-800" />

        {/* Selected Part Live Editor */}
        {selectedPart && (
          <section className="space-y-3 bg-[#0f1318] border border-amber-500/40 rounded-lg p-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5" />
                Editing: {selectedPart.name}
              </h3>
              <span className="text-xs font-mono-tabular text-slate-400">{selectedPart.geometry}</span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 block">
                <span className="text-slate-400">Albedo Color</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={selectedPart.material.color}
                    onChange={(e) =>
                      onUpdatePart(selectedPart.id, (p) => ({
                        ...p,
                        material: { ...p.material, color: e.target.value },
                      }))
                    }
                    className="h-7 w-10 rounded bg-transparent border border-slate-700 cursor-pointer"
                  />
                  <span className="font-mono-tabular text-slate-300">{selectedPart.material.color}</span>
                </div>
              </label>

              <label className="space-y-1 block">
                <span className="text-slate-400">Uniform Scale ({selectedPart.scale[0].toFixed(2)}×)</span>
                <input
                  type="range"
                  min={0.3}
                  max={2.2}
                  step={0.05}
                  value={selectedPart.scale[0]}
                  onChange={(e) => {
                    const s = Number(e.target.value);
                    onUpdatePart(selectedPart.id, (p) => ({ ...p, scale: [s, s, s] }));
                  }}
                  className="w-full accent-amber-500"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-slate-400">Roughness ({selectedPart.material.roughness.toFixed(2)})</span>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.02}
                  value={selectedPart.material.roughness}
                  onChange={(e) =>
                    onUpdatePart(selectedPart.id, (p) => ({
                      ...p,
                      material: { ...p.material, roughness: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-amber-500"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-slate-400">Metalness ({selectedPart.material.metalness.toFixed(2)})</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={selectedPart.material.metalness}
                  onChange={(e) =>
                    onUpdatePart(selectedPart.id, (p) => ({
                      ...p,
                      material: { ...p.material, metalness: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-amber-500"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs pt-1">
              {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                <label key={axis} className="space-y-1 block">
                  <span className="text-slate-400">
                    Pos {axis} ({selectedPart.position[idx].toFixed(2)}m)
                  </span>
                  <input
                    type="range"
                    min={-1.5}
                    max={1.8}
                    step={0.02}
                    value={selectedPart.position[idx]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onUpdatePart(selectedPart.id, (p) => {
                        const nextPos: [number, number, number] = [...p.position];
                        nextPos[idx] = val;
                        return { ...p, position: nextPos };
                      });
                    }}
                    className="w-full accent-sky-400"
                  />
                </label>
              ))}
            </div>
          </section>
        )}

        {/* Composite Part Hierarchy */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <h3 className="font-semibold text-slate-200">
              Component Hierarchy ({blueprint.parts.length})
            </h3>
            <span className="text-slate-400">Click a part to edit</span>
          </div>

          <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-lg overflow-hidden bg-[#0f1318]">
            {blueprint.parts.map((part) => {
              const isSelected = part.id === selectedPartId;
              const isVisible = part.visible !== false;
              return (
                <div
                  key={part.id}
                  className={`flex items-center justify-between px-3 py-2.5 text-xs transition-colors ${
                    isSelected ? 'bg-amber-500/15' : 'hover:bg-slate-800/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectPart(isSelected ? null : part.id)}
                    className="flex items-center gap-2.5 text-left flex-1 min-w-0"
                  >
                    <span
                      className="w-3 h-3 rounded-sm border border-slate-600 shrink-0"
                      style={{ backgroundColor: part.material.color }}
                    />
                    <div className="min-w-0">
                      <div className={`font-medium truncate ${isSelected ? 'text-amber-300' : 'text-slate-100'}`}>
                        {part.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {part.geometry} · {part.role} · R:{part.material.roughness.toFixed(2)} M:{part.material.metalness.toFixed(2)}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePart(part.id, (p) => ({ ...p, visible: p.visible === false ? true : false }))
                    }
                    aria-label={isVisible ? `Hide ${part.name}` : `Show ${part.name}`}
                    className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-700/60 ml-2 shrink-0"
                  >
                    {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-slate-600" />}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
}
