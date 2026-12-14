import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  ImagePlus,
  Loader2,
  Scale,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type {
  DecisionAuditResult,
  GameEngineTarget,
  ImagePhotogrammetryMetrics,
  ModelBlueprint,
} from '../types/model3d';
import { analyzeImagePhotogrammetry, prepareImageForUpload } from '../utils/imageAnalyzer';

interface ReconstructDrawerProps {
  activeBlueprint: ModelBlueprint;
  targetEngine: GameEngineTarget;
  uploadedImage: { dataUrl: string; base64: string; mimeType: string; name: string } | null;
  photogrammetry: ImagePhotogrammetryMetrics | null;
  auditResult: DecisionAuditResult | null;
  onImageLoaded: (
    img: { dataUrl: string; base64: string; mimeType: string; name: string },
    metrics: ImagePhotogrammetryMetrics
  ) => void;
  onBlueprintReconstructed: (blueprint: ModelBlueprint) => void;
  onAuditCompleted: (audit: DecisionAuditResult) => void;
  onOpenDriveImages: () => void;
  onClose: () => void;
}

export function ReconstructDrawer({
  activeBlueprint,
  targetEngine,
  uploadedImage,
  photogrammetry,
  auditResult,
  onImageLoaded,
  onBlueprintReconstructed,
  onAuditCompleted,
  onOpenDriveImages,
  onClose,
}: ReconstructDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [guidance, setGuidance] = useState('');
  const [isReconstructing, setIsReconstructing] = useState(false);
  const [isAuditing, setIsAuditing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a PNG, JPG, or WebP image file.');
      return;
    }
    try {
      const prepared = await prepareImageForUpload(file);
      const metrics = await analyzeImagePhotogrammetry(prepared.dataUrl);
      onImageLoaded({ ...prepared, name: file.name }, metrics);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to analyze image.');
    }
  };

  const handleReconstruct = async () => {
    if (!uploadedImage) {
      setErrorMsg('Upload a reference image first so the solver can extract contour proportions.');
      return;
    }
    setErrorMsg(null);
    setIsReconstructing(true);
    try {
      const res = await fetch('/api/reconstruct-3d', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: uploadedImage.base64,
          mimeType: uploadedImage.mimeType,
          metrics: photogrammetry,
          userGuidance: guidance,
          targetEngine,
        }),
      });
      const data = (await res.json()) as { blueprint?: ModelBlueprint; error?: string };
      if (!res.ok || !data.blueprint) {
        throw new Error(data.error || '3D reconstruction failed.');
      }
      onBlueprintReconstructed(data.blueprint);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reconstruct 3D model.');
    } finally {
      setIsReconstructing(false);
    }
  };

  const handleRunAudit = async () => {
    setAuditError(null);
    setIsAuditing(true);
    try {
      const res = await fetch('/api/decisions/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blueprint: activeBlueprint,
          imageBase64: uploadedImage?.base64,
          mimeType: uploadedImage?.mimeType,
          engine: targetEngine,
        }),
      });
      const data = (await res.json()) as { audit?: DecisionAuditResult; error?: string };
      if (!res.ok || !data.audit) {
        throw new Error(data.error || 'Decision audit failed.');
      }
      onAuditCompleted(data.audit);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Failed to run accuracy audit.');
    } finally {
      setIsAuditing(false);
    }
  };

  return (
    <aside
      aria-label="Image to 3D Reconstruction"
      className="fixed top-14 right-0 bottom-0 z-30 w-full max-w-[430px] bg-[#141921] border-l border-slate-800 flex flex-col text-slate-100 shadow-2xl"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 shrink-0">
        <div>
          <h2 className="font-display text-base font-semibold text-white">Image-to-3D Math Solver</h2>
          <p className="text-xs text-slate-400">Photogrammetry contour extraction · Free-tier Gemini</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Image to 3D drawer"
          className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
        {/* Upload Zone */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="ref-image-upload" className="text-sm font-medium text-slate-200">
              Reference Image
            </label>
            <button
              type="button"
              onClick={onOpenDriveImages}
              className="text-xs font-medium text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap"
            >
              Pick from Google Drive
            </button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleFile(file);
            }}
            className={`rounded-lg border border-dashed p-4 transition-colors ${
              dragActive
                ? 'border-amber-500 bg-amber-500/10'
                : 'border-slate-700 bg-[#0f1318] hover:border-slate-600'
            }`}
          >
            <input
              ref={fileInputRef}
              id="ref-image-upload"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
              }}
            />

            {uploadedImage ? (
              <div className="space-y-3">
                <div className="relative rounded-md overflow-hidden bg-[#0a0d12] border border-slate-800 aspect-[4/3] flex items-center justify-center">
                  <img
                    src={uploadedImage.dataUrl}
                    alt={uploadedImage.name}
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain"
                  />
                  {/* Contour & symmetry mathematical overlay */}
                  {photogrammetry && (
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <rect
                        x={photogrammetry.boundingBoxNorm.x * 100}
                        y={photogrammetry.boundingBoxNorm.y * 100}
                        width={photogrammetry.boundingBoxNorm.w * 100}
                        height={photogrammetry.boundingBoxNorm.h * 100}
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth="0.7"
                        strokeDasharray="2 1.5"
                      />
                      <line
                        x1={photogrammetry.centroidNorm.x * 100}
                        y1={photogrammetry.boundingBoxNorm.y * 100}
                        x2={photogrammetry.centroidNorm.x * 100}
                        y2={(photogrammetry.boundingBoxNorm.y + photogrammetry.boundingBoxNorm.h) * 100}
                        stroke="#38bdf8"
                        strokeWidth="0.6"
                      />
                    </svg>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="truncate max-w-[210px]">{uploadedImage.name}</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-slate-200 hover:text-amber-400 font-medium whitespace-nowrap"
                  >
                    Replace image
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-6 flex flex-col items-center justify-center gap-2 text-center"
              >
                <ImagePlus className="w-7 h-7 text-amber-400" />
                <span className="text-sm font-medium text-slate-200">Upload any object image</span>
                <span className="text-xs text-slate-400">
                  PNG, JPG, or WebP · Extracts contour slices &amp; symmetry automatically
                </span>
              </button>
            )}
          </div>

          {/* Photogrammetry Telemetry Readout */}
          {photogrammetry && (
            <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1.5 text-slate-300 font-medium">
                  <Scale className="w-3.5 h-3.5 text-amber-400" />
                  Extracted Photogrammetry Math
                </span>
                <span className="font-mono-tabular">
                  {photogrammetry.widthPx}×{photogrammetry.heightPx}px
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="bg-[#0f1318] border border-slate-800 rounded-md p-2.5">
                  <div className="text-slate-400">Aspect</div>
                  <div className="font-mono-tabular text-sm font-medium text-white mt-0.5">
                    {photogrammetry.aspectRatio}:1
                  </div>
                </div>
                <div className="bg-[#0f1318] border border-slate-800 rounded-md p-2.5">
                  <div className="text-slate-400">Symmetry X</div>
                  <div className="font-mono-tabular text-sm font-medium text-white mt-0.5">
                    {Math.round(photogrammetry.symmetryScoreX * 100)}%
                  </div>
                </div>
                <div className="bg-[#0f1318] border border-slate-800 rounded-md p-2.5">
                  <div className="text-slate-400">Vol Ratio</div>
                  <div className="font-mono-tabular text-sm font-medium text-white mt-0.5">
                    {photogrammetry.estimatedVolumeRatio}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>Sampled albedo</span>
                <div className="flex items-center gap-1.5">
                  {photogrammetry.dominantColors.map((hex) => (
                    <span
                      key={hex}
                      title={hex}
                      className="w-4 h-4 rounded-sm border border-slate-700"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Optional engineering guidance */}
          <div className="space-y-1.5">
            <label htmlFor="recon-guidance" className="block text-xs font-medium text-slate-300">
              Geometry &amp; Material Notes (Optional)
            </label>
            <textarea
              id="recon-guidance"
              rows={2}
              value={guidance}
              onChange={(e) => setGuidance(e.target.value)}
              placeholder="e.g. Emphasize hollow interior, brushed titanium barrel, and beveled cooling fins..."
              className="w-full rounded-md bg-[#0f1318] border border-slate-700 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs text-red-400 bg-red-950/50 border border-red-800/70 rounded-md px-3 py-2">
              {errorMsg}
            </p>
          )}

          <button
            type="button"
            onClick={() => void handleReconstruct()}
            disabled={isReconstructing || !uploadedImage}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-amber-600 hover:bg-amber-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-sm font-semibold transition-colors"
          >
            {isReconstructing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Solving 3D Mesh Math...
              </>
            ) : (
              <>
                <Cpu className="w-4 h-4" />
                Reconstruct 3D Model
              </>
            )}
          </button>
        </section>

        {/* Divider */}
        <hr className="border-slate-800" />

        {/* Calibrated Decisions API Audit (gemini-decision-1) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-sky-400" />
                Game-Engine Quality Audit
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Calibrated readiness, category &amp; silhouette rubric
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRunAudit()}
              disabled={isAuditing}
              className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-medium text-slate-100 border border-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              {isAuditing ? 'Auditing...' : 'Run Audit'}
            </button>
          </div>

          {auditError && (
            <p role="alert" className="text-xs text-red-400 bg-red-950/50 border border-red-800/70 rounded-md px-3 py-2">
              {auditError}
            </p>
          )}

          {auditResult ? (
            <div className="space-y-3 bg-[#0f1318] border border-slate-800 rounded-lg p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Silhouette Accuracy Rubric</span>
                <span className="font-mono-tabular text-sm font-semibold text-amber-400">
                  {auditResult.silhouetteAccuracy.score} / {auditResult.silhouetteAccuracy.maxScore} ({auditResult.silhouetteAccuracy.normalizedPct}%)
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all"
                  style={{ width: `${auditResult.silhouetteAccuracy.normalizedPct}%` }}
                />
              </div>
              {auditResult.silhouetteAccuracy.topLabel && (
                <p className="text-slate-300 leading-relaxed">
                  {auditResult.silhouetteAccuracy.topLabel}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-800">
                <div>
                  <div className="text-slate-400">Game Engine Ready</div>
                  <div className="font-mono-tabular font-medium text-slate-100 mt-0.5 flex items-center gap-1">
                    <CheckCircle2 className={`w-3.5 h-3.5 ${auditResult.isGameReady.passed ? 'text-emerald-400' : 'text-amber-400'}`} />
                    {auditResult.isGameReady.passed ? 'Pass' : 'Review'} · {Math.round(auditResult.isGameReady.probability * 100)}%
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">LOD1 Decimation</div>
                  <div className="font-mono-tabular font-medium text-slate-100 mt-0.5">
                    {auditResult.needsLodDecimation.recommended ? 'Recommended' : 'Optional'} · {Math.round(auditResult.needsLodDecimation.probability * 100)}%
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Classified Category</div>
                  <div className="font-medium text-slate-100 mt-0.5 capitalize">
                    {auditResult.assetCategory.choice.replace(/_/g, ' ')}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Shader Pipeline</div>
                  <div className="font-medium text-slate-100 mt-0.5 capitalize">
                    {auditResult.pipelineFit.choice.replace(/_/g, ' ')}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400 bg-[#0f1318] border border-slate-800/80 rounded-md px-3.5 py-3">
              Run an audit on <span className="text-slate-200 font-medium">{activeBlueprint.name}</span> to score silhouette fidelity, game-engine readiness, and shader pipeline fit.
            </p>
          )}
        </section>

        {/* Quick tip */}
        <div className="text-xs text-slate-400 flex items-start gap-2 pt-1">
          <Upload className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
          <span>
            Tip: Front-facing or 3/4 product photos with clear silhouettes yield the tightest mathematical contour matches.
          </span>
        </div>
      </div>
    </aside>
  );
}
