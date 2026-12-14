import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Download, Menu, X } from 'lucide-react';
import type {
  CameraPreset,
  DecisionAuditResult,
  GameEngineTarget,
  ImagePhotogrammetryMetrics,
  ModelBlueprint,
  PartSpec,
  ShadingMode,
} from './types/model3d';
import { STARTER_SPECIMENS } from './data/starterSpecimens';
import { computeBlueprintMetrics, normalizeBlueprintToGround } from './utils/geometryMath';
import { generateExportBlob, triggerBrowserDownload, type ExportFormat } from './utils/meshExporters';
import { initDriveAuth } from './utils/driveAuth';
import { Viewport3D } from './components/Viewport3D';
import { BottomDock } from './components/BottomDock';
import { ReconstructDrawer } from './components/ReconstructDrawer';
import { InspectorDrawer } from './components/InspectorDrawer';
import { LayersDrawer } from './components/LayersDrawer';
import { DocsResearchDrawer } from './components/DocsResearchDrawer';
import { DriveMatchDrawer } from './components/DriveMatchDrawer';
import { ChatDrawer } from './components/ChatDrawer';

type DrawerId =
  | 'reconstruct'
  | 'inspector'
  | 'layers'
  | 'specs'
  | 'drive_match'
  | 'chat'
  | null;

export default function App() {
  const [specimens, setSpecimens] = useState<ModelBlueprint[]>(STARTER_SPECIMENS);
  const [activeId, setActiveId] = useState<string>(STARTER_SPECIMENS[0].id);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);

  const [activeDrawer, setActiveDrawer] = useState<DrawerId>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [driveInitialTab, setDriveInitialTab] = useState<'match' | 'drive'>('match');
  const [dockCollapsed, setDockCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  const [shadingMode, setShadingMode] = useState<ShadingMode>('pbr');
  const [explodeAmount, setExplodeAmount] = useState(0);
  const [targetEngine, setTargetEngine] = useState<GameEngineTarget>('unity');
  const [cameraPreset, setCameraPreset] = useState<{ preset: CameraPreset; seq: number }>({
    preset: 'perspective',
    seq: 0,
  });
  const [actualMeshStats, setActualMeshStats] = useState({ triangles: 0, vertices: 0 });
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  // Uploaded image + photogrammetry + Decisions API audit state
  const [uploadedImage, setUploadedImage] = useState<{
    dataUrl: string;
    base64: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [photogrammetry, setPhotogrammetry] = useState<ImagePhotogrammetryMetrics | null>(null);
  const [auditResult, setAuditResult] = useState<DecisionAuditResult | null>(null);

  // Google Drive Auth state (in-memory token only)
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (user, token) => {
        setDriveUser(user);
        setDriveToken(token);
        setIsCheckingAuth(false);
      },
      () => {
        setDriveUser(null);
        setDriveToken(null);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  // Keyboard shortcuts: H toggles bottom dock, Escape closes active drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'Escape') {
        setActiveDrawer(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeBlueprint = useMemo(
    () => specimens.find((s) => s.id === activeId) ?? specimens[0],
    [specimens, activeId]
  );

  const metrics = useMemo(
    () => computeBlueprintMetrics(activeBlueprint, targetEngine),
    [activeBlueprint, targetEngine]
  );

  const handleUpdatePart = (partId: string, updater: (part: PartSpec) => PartSpec) => {
    setSpecimens((prev) =>
      prev.map((spec) => {
        if (spec.id !== activeBlueprint.id) return spec;
        return {
          ...spec,
          parts: spec.parts.map((p) => (p.id === partId ? updater(p) : p)),
        };
      })
    );
  };

  const handleGroundModel = () => {
    setSpecimens((prev) =>
      prev.map((spec) => (spec.id === activeBlueprint.id ? normalizeBlueprintToGround(spec) : spec))
    );
  };

  const handleBlueprintReconstructed = (blueprint: ModelBlueprint) => {
    setSpecimens((prev) => [blueprint, ...prev]);
    setActiveId(blueprint.id);
    setSelectedPartId(null);
    setExplodeAmount(0);
    setAuditResult(null);
    setCameraPreset((prev) => ({ preset: 'perspective', seq: prev.seq + 1 }));
  };

  const handleApplyExtractedScale = (dims: { widthM?: number; heightM?: number; depthM?: number }) => {
    const [curW, curH, curD] = metrics.boundingBox.size;
    const ratios: number[] = [];
    if (dims.widthM && dims.widthM > 0 && curW > 0) ratios.push(dims.widthM / curW);
    if (dims.heightM && dims.heightM > 0 && curH > 0) ratios.push(dims.heightM / curH);
    if (dims.depthM && dims.depthM > 0 && curD > 0) ratios.push(dims.depthM / curD);
    if (ratios.length === 0) return;

    const factor = Math.max(0.15, Math.min(4, ratios.reduce((a, b) => a + b, 0) / ratios.length));
    setSpecimens((prev) =>
      prev.map((spec) => {
        if (spec.id !== activeBlueprint.id) return spec;
        const scaled: ModelBlueprint = {
          ...spec,
          parts: spec.parts.map((p) => ({
            ...p,
            position: [p.position[0] * factor, p.position[1] * factor, p.position[2] * factor],
            scale: [p.scale[0] * factor, p.scale[1] * factor, p.scale[2] * factor],
          })),
        };
        return normalizeBlueprintToGround(scaled);
      })
    );
  };

  const handleExport = async (format: ExportFormat) => {
    setIsExporting(true);
    setExportNotice(null);
    try {
      const { blob, filename } = await generateExportBlob(activeBlueprint, format, targetEngine);
      triggerBrowserDownload(blob, filename);
      setExportNotice(`Exported ${filename}`);
      window.setTimeout(() => setExportNotice(null), 3200);
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const toggleDrawer = (drawer: DrawerId) => {
    setActiveDrawer((prev) => (prev === drawer ? null : drawer));
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#11151b] text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="fixed top-0 left-0 right-0 z-40 h-14 px-4 md:px-5 bg-[#12171f]/95 border-b border-slate-800/90 flex items-center justify-between gap-4 md:gap-8">
        {/* Zone 1: Single-element Brand Wordmark */}
        <a
          href="#viewport"
          onClick={(e) => {
            e.preventDefault();
            setActiveDrawer(null);
            setMobileMenuOpen(false);
          }}
          className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          MeshForge Studio
        </a>

        {/* Zone 2: 5 concise single-line text nav links on desktop; compact menu toggle on mobile */}
        <nav aria-label="Studio tools" className="hidden md:flex items-center gap-6">
          {(
            [
              ['reconstruct', 'Image to 3D'],
              ['inspector', 'Parts & Math'],
              ['layers', 'Layers'],
              ['specs', 'Specs'],
              ['drive_match', 'Drive & Match'],
            ] as const
          ).map(([id, label]) => {
            const isOpen = activeDrawer === id;
            return (
              <button
                key={id}
                type="button"
                aria-expanded={isOpen}
                onClick={() => {
                  if (id === 'drive_match') setDriveInitialTab('match');
                  toggleDrawer(id);
                }}
                className={`text-xs font-medium py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  isOpen
                    ? 'text-amber-400 border-amber-400'
                    : 'text-slate-300 border-transparent hover:text-white hover:border-slate-600'
                }`}
              >
                {label}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-expanded={mobileMenuOpen}
          aria-label="Toggle studio tools menu"
          className="md:hidden px-2.5 py-1.5 rounded-md bg-slate-800/90 hover:bg-slate-700 text-xs font-medium text-slate-100 flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          {mobileMenuOpen ? <X className="w-3.5 h-3.5" /> : <Menu className="w-3.5 h-3.5" />}
          Tools
        </button>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleExport('glb')}
            className="px-3.5 md:px-4 py-2 rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {isExporting ? 'Exporting...' : 'Export .GLB'}
          </button>
        </div>
      </header>

      {/* Mobile Tool Picker Bar */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed top-14 left-0 right-0 z-35 bg-[#141921] border-b border-slate-800 px-3 py-2.5 flex flex-wrap gap-2 shadow-xl">
          {(
            [
              ['reconstruct', 'Image to 3D'],
              ['inspector', 'Parts & Math'],
              ['layers', 'Layers'],
              ['specs', 'Specs'],
              ['drive_match', 'Drive & Match'],
              ['chat', 'Assistant'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === 'drive_match') setDriveInitialTab('match');
                setActiveDrawer(id);
                setMobileMenuOpen(false);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                activeDrawer === id
                  ? 'bg-amber-600 text-white'
                  : 'bg-[#0f1318] border border-slate-800 text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Full-Bleed Three.js PBR Viewport */}
      <main id="viewport" className="w-full h-full pt-14">
        <Viewport3D
          blueprint={activeBlueprint}
          shadingMode={shadingMode}
          explodeAmount={explodeAmount}
          selectedPartId={selectedPartId}
          cameraPreset={cameraPreset}
          onSelectPart={setSelectedPartId}
          onMeshStats={setActualMeshStats}
        />
      </main>

      {/* Minimal Top-Left Unboxed Telemetry Readout (Zero Pills, Zero Pulsing Dots) */}
      <div className="fixed top-[70px] left-5 z-10 pointer-events-none max-w-[min(460px,80vw)]">
        <h1 className="font-display text-lg font-semibold text-white tracking-tight leading-snug">
          {activeBlueprint.name}
        </h1>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 font-mono-tabular mt-0.5">
          <span>{metrics.partCounts.total} parts</span>
          <span aria-hidden="true">·</span>
          <span>{(actualMeshStats.triangles || metrics.estimatedTriangles).toLocaleString()} tris</span>
          <span aria-hidden="true">·</span>
          <span>
            {metrics.engineSize.x}×{metrics.engineSize.y}×{metrics.engineSize.z} {metrics.engineSize.unitLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span className="text-slate-300">{metrics.engineSize.upAxis}</span>
        </div>
        {exportNotice && (
          <p role="status" className="mt-2 text-xs text-emerald-400 font-medium">
            {exportNotice}
          </p>
        )}
      </div>

      {/* Collapsible Bottom Control Dock */}
      <BottomDock
        collapsed={dockCollapsed}
        hasOpenDrawer={activeDrawer !== null}
        onToggleCollapse={() => setDockCollapsed((prev) => !prev)}
        explodeAmount={explodeAmount}
        onExplodeChange={setExplodeAmount}
        shadingMode={shadingMode}
        onShadingModeChange={setShadingMode}
        targetEngine={targetEngine}
        onTargetEngineChange={setTargetEngine}
        onCameraPreset={(preset) => setCameraPreset((prev) => ({ preset, seq: prev.seq + 1 }))}
        onExportFormat={(fmt) => void handleExport(fmt)}
        isExporting={isExporting}
        chatOpen={activeDrawer === 'chat'}
        onToggleChat={() => toggleDrawer('chat')}
      />

      {/* Active Slide-Over Tool Drawer */}
      {activeDrawer === 'reconstruct' && (
        <ReconstructDrawer
          activeBlueprint={activeBlueprint}
          targetEngine={targetEngine}
          uploadedImage={uploadedImage}
          photogrammetry={photogrammetry}
          auditResult={auditResult}
          onImageLoaded={(img, metricsData) => {
            setUploadedImage(img);
            setPhotogrammetry(metricsData);
          }}
          onBlueprintReconstructed={handleBlueprintReconstructed}
          onAuditCompleted={setAuditResult}
          onOpenDriveImages={() => {
            setDriveInitialTab('drive');
            setActiveDrawer('drive_match');
          }}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {activeDrawer === 'inspector' && (
        <InspectorDrawer
          blueprint={activeBlueprint}
          allSpecimens={specimens}
          metrics={metrics}
          actualMeshStats={actualMeshStats}
          targetEngine={targetEngine}
          selectedPartId={selectedPartId}
          onSelectSpecimen={(id) => {
            setActiveId(id);
            setSelectedPartId(null);
            setExplodeAmount(0);
            setAuditResult(null);
            setCameraPreset((prev) => ({ preset: 'perspective', seq: prev.seq + 1 }));
          }}
          onSelectPart={setSelectedPartId}
          onUpdatePart={handleUpdatePart}
          onGroundModel={handleGroundModel}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {activeDrawer === 'layers' && (
        <LayersDrawer
          blueprint={activeBlueprint}
          uploadedImage={uploadedImage}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {activeDrawer === 'specs' && (
        <DocsResearchDrawer
          activeBlueprint={activeBlueprint}
          onApplyExtractedScale={handleApplyExtractedScale}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {activeDrawer === 'drive_match' && (
        <DriveMatchDrawer
          initialTab={driveInitialTab}
          activeBlueprint={activeBlueprint}
          allSpecimens={specimens}
          targetEngine={targetEngine}
          uploadedImage={uploadedImage}
          driveUser={driveUser}
          driveToken={driveToken}
          isCheckingAuth={isCheckingAuth}
          onDriveAuthSuccess={(user, token) => {
            setDriveUser(user);
            setDriveToken(token);
          }}
          onDriveSignedOut={() => {
            setDriveUser(null);
            setDriveToken(null);
          }}
          onSelectSpecimen={(id) => {
            setActiveId(id);
            setSelectedPartId(null);
            setExplodeAmount(0);
            setCameraPreset((prev) => ({ preset: 'perspective', seq: prev.seq + 1 }));
          }}
          onDriveImageImported={(img, metricsData) => {
            setUploadedImage(img);
            setPhotogrammetry(metricsData);
            setActiveDrawer('reconstruct');
          }}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {activeDrawer === 'chat' && (
        <ChatDrawer
          activeBlueprint={activeBlueprint}
          metrics={metrics}
          targetEngine={targetEngine}
          onClose={() => setActiveDrawer(null)}
        />
      )}
    </div>
  );
}
