import {
  Box,
  ChevronDown,
  ChevronUp,
  Download,
  MessageSquare,
} from 'lucide-react';
import type {
  CameraPreset,
  GameEngineTarget,
  ShadingMode,
} from '../types/model3d';
import type { ExportFormat } from '../utils/meshExporters';

interface BottomDockProps {
  collapsed: boolean;
  hasOpenDrawer: boolean;
  onToggleCollapse: () => void;
  explodeAmount: number;
  onExplodeChange: (val: number) => void;
  shadingMode: ShadingMode;
  onShadingModeChange: (mode: ShadingMode) => void;
  targetEngine: GameEngineTarget;
  onTargetEngineChange: (engine: GameEngineTarget) => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onExportFormat: (format: ExportFormat) => void;
  isExporting: boolean;
  chatOpen: boolean;
  onToggleChat: () => void;
}

export function BottomDock({
  collapsed,
  hasOpenDrawer,
  onToggleCollapse,
  explodeAmount,
  onExplodeChange,
  shadingMode,
  onShadingModeChange,
  targetEngine,
  onTargetEngineChange,
  onCameraPreset,
  onExportFormat,
  isExporting,
  chatOpen,
  onToggleChat,
}: BottomDockProps) {
  return (
    <div
      className={`fixed bottom-4 left-0 z-20 flex flex-col items-center px-3 pointer-events-none transition-all duration-200 ${
        hasOpenDrawer ? 'right-0 md:right-[440px]' : 'right-0'
      }`}
    >
      {/* Collapse / Expand Handle */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Show viewport controls' : 'Hide viewport controls'}
        className="pointer-events-auto mb-1.5 px-3 py-1 rounded-md bg-[#141921]/95 hover:bg-[#1c232e] border border-slate-700/90 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-lg"
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5 text-amber-400" />
            Show Controls
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            Hide Controls
          </>
        )}
      </button>

      {/* Main Unified Control Dock (solid/rgba surface, zero backdrop-blur over WebGL) */}
      <div
        className={`pointer-events-auto max-w-full rounded-xl bg-[#141921]/95 border border-slate-800 shadow-2xl px-3.5 py-2 transition-transform duration-200 ease-out ${
          collapsed
            ? 'translate-y-[140%] opacity-0 pointer-events-none h-0 py-0 overflow-hidden border-0'
            : 'translate-y-0 opacity-100'
        }`}
      >
        <div
          className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs ${
            hasOpenDrawer ? '2xl:flex-nowrap' : 'xl:flex-nowrap'
          }`}
        >
          {/* Exploded View Slider */}
          <label className="flex items-center gap-2 text-slate-300 shrink-0">
            <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">Explode</span>
            <input
              type="range"
              aria-label="Exploded view separation"
              min={0}
              max={1}
              step={0.02}
              value={explodeAmount}
              onChange={(e) => onExplodeChange(Number(e.target.value))}
              className="w-20 accent-amber-500 cursor-pointer"
            />
            <span className="font-mono-tabular text-[11px] text-slate-300 w-7 text-right">
              {Math.round(explodeAmount * 100)}%
            </span>
          </label>

          <span aria-hidden="true" className="hidden sm:inline-block h-4 w-px bg-slate-800 shrink-0" />

          {/* Shading Modes */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0d1117] border border-slate-800 shrink-0">
            {(
              [
                ['pbr', 'PBR'],
                ['wireframe', 'Wire'],
                ['normals', 'Normals'],
                ['clay', 'Clay'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onShadingModeChange(mode)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  shadingMode === mode
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <span aria-hidden="true" className="hidden sm:inline-block h-4 w-px bg-slate-800 shrink-0" />

          {/* Camera Presets */}
          <div className="flex items-center gap-1 shrink-0">
            {(
              [
                ['perspective', '3/4'],
                ['front', 'Front'],
                ['side', 'Side'],
                ['top', 'Top'],
              ] as const
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => onCameraPreset(preset)}
                className="px-2 py-1 rounded-md bg-[#0d1117] hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                {label}
              </button>
            ))}
          </div>

          <span aria-hidden="true" className="hidden md:inline-block h-4 w-px bg-slate-800 shrink-0" />

          {/* Target Game Engine Selector */}
          <div className="flex items-center gap-1.5 shrink-0">
            <Box className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
            <select
              aria-label="Target game engine"
              value={targetEngine}
              onChange={(e) => onTargetEngineChange(e.target.value as GameEngineTarget)}
              className="rounded-md bg-[#0d1117] border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-100 focus:border-amber-500 focus:outline-none"
            >
              <option value="unity">Unity (m, Y-Up)</option>
              <option value="unreal">Unreal 5 (cm, Z-Up)</option>
              <option value="godot">Godot 4 (m, Y-Up)</option>
              <option value="blender">Blender (m, Z-Up)</option>
            </select>
          </div>

          {/* Secondary Export Formats + Chat Assistant */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => onExportFormat('obj')}
              className="px-2 py-1 rounded-md bg-[#0d1117] hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Download className="w-3 h-3" />
              .OBJ
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => onExportFormat('stl')}
              className="px-2 py-1 rounded-md bg-[#0d1117] hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Download className="w-3 h-3" />
              .STL
            </button>
            <button
              type="button"
              onClick={onToggleChat}
              aria-pressed={chatOpen}
              className={`px-2.5 py-1 rounded-md border text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                chatOpen
                  ? 'bg-amber-600/20 border-amber-500 text-amber-300'
                  : 'bg-[#0d1117] hover:bg-slate-800 border-slate-700 text-slate-200'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Assistant
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
