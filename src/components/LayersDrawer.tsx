import { useEffect, useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  RefreshCw,
  Wand2,
  X,
} from 'lucide-react';
import type { ModelBlueprint } from '../types/model3d';
import { buildDefaultBlueprintSvg } from '../utils/geometryMath';
import { triggerBrowserDownload } from '../utils/meshExporters';

interface LayersDrawerProps {
  blueprint: ModelBlueprint;
  uploadedImage: { base64: string; mimeType: string } | null;
  onClose: () => void;
}

interface ParsedLayer {
  id: string;
  name: string;
  visible: boolean;
  accentColor: string;
}

interface ParsedTextNode {
  index: number;
  text: string;
}

function sanitizeSvg(rawSvg: string): string {
  return DOMPurify.sanitize(rawSvg, {
    USE_PROFILES: { svg: true },
    ADD_ATTR: ['data-layer-name'],
  });
}

function parseSvgStructure(svgMarkup: string): {
  layers: ParsedLayer[];
  texts: ParsedTextNode[];
} {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgMarkup, 'image/svg+xml');
    const svg = doc.querySelector('svg');
    if (!svg) return { layers: [], texts: [] };

    const gNodes = Array.from(svg.children).filter((el) => el.tagName.toLowerCase() === 'g');
    const layers: ParsedLayer[] = gNodes.map((g, idx) => {
      const id = g.getAttribute('id') || `layer-${idx + 1}`;
      const name = g.getAttribute('data-layer-name') || id.replace(/^layer-/, '').replace(/-/g, ' ');
      const display = g.getAttribute('display');
      const stroke = g.getAttribute('stroke') || '#f59e0b';
      return {
        id,
        name,
        visible: display !== 'none',
        accentColor: /^#[0-9a-fA-F]{6}$/.test(stroke) ? stroke : '#f59e0b',
      };
    });

    const textNodes = Array.from(svg.querySelectorAll('text'));
    const texts: ParsedTextNode[] = textNodes.map((el, index) => ({
      index,
      text: el.textContent ?? '',
    }));

    return { layers, texts };
  } catch {
    return { layers: [], texts: [] };
  }
}

function mutateSvg(svgMarkup: string, mutator: (svg: SVGSVGElement) => void): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgMarkup, 'image/svg+xml');
  const svg = doc.querySelector('svg');
  if (!svg) return svgMarkup;
  mutator(svg);
  const serialized = new XMLSerializer().serializeToString(svg);
  return sanitizeSvg(serialized);
}

export function LayersDrawer({ blueprint, uploadedImage, onClose }: LayersDrawerProps) {
  const [svgMarkup, setSvgMarkup] = useState<string>(() =>
    sanitizeSvg(buildDefaultBlueprintSvg(blueprint))
  );
  const [stylePrompt, setStylePrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync default blueprint SVG when user switches models
  useEffect(() => {
    setSvgMarkup(sanitizeSvg(buildDefaultBlueprintSvg(blueprint)));
  }, [blueprint.id]);

  const sanitizedSvg = useMemo(() => sanitizeSvg(svgMarkup), [svgMarkup]);
  const { layers, texts } = useMemo(() => parseSvgStructure(sanitizedSvg), [sanitizedSvg]);

  const handleToggleLayer = (layerId: string) => {
    setSvgMarkup((prev) =>
      mutateSvg(prev, (svg) => {
        const g = Array.from(svg.children).find((el) => el.getAttribute('id') === layerId);
        if (!g) return;
        const currentlyHidden = g.getAttribute('display') === 'none';
        if (currentlyHidden) g.removeAttribute('display');
        else g.setAttribute('display', 'none');
      })
    );
  };

  const handleMoveLayer = (layerId: string, direction: 'up' | 'down') => {
    setSvgMarkup((prev) =>
      mutateSvg(prev, (svg) => {
        const gNodes = Array.from(svg.children).filter((el) => el.tagName.toLowerCase() === 'g');
        const idx = gNodes.findIndex((el) => el.getAttribute('id') === layerId);
        if (idx === -1) return;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= gNodes.length) return;
        const node = gNodes[idx];
        const target = gNodes[targetIdx];
        if (direction === 'up') {
          svg.insertBefore(node, target);
        } else {
          svg.insertBefore(node, target.nextSibling);
        }
      })
    );
  };

  const handleRecolorLayer = (layerId: string, hex: string) => {
    setSvgMarkup((prev) =>
      mutateSvg(prev, (svg) => {
        const g = Array.from(svg.children).find((el) => el.getAttribute('id') === layerId);
        if (!g) return;
        g.setAttribute('stroke', hex);
        const shapes = g.querySelectorAll('path, rect, circle, line, polygon, polyline');
        shapes.forEach((shape) => {
          if (shape.getAttribute('stroke') && shape.getAttribute('stroke') !== 'none') {
            shape.setAttribute('stroke', hex);
          }
        });
      })
    );
  };

  const handleEditText = (textIndex: number, nextValue: string) => {
    setSvgMarkup((prev) =>
      mutateSvg(prev, (svg) => {
        const nodes = svg.querySelectorAll('text');
        const node = nodes[textIndex];
        if (node) node.textContent = nextValue;
      })
    );
  };

  const handleGenerateAiLayers = async () => {
    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const res = await fetch('/api/layers/generate-svg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blueprint,
          promptStyle: stylePrompt,
          imageBase64: uploadedImage?.base64,
          mimeType: uploadedImage?.mimeType,
        }),
      });
      const data = (await res.json()) as { svg?: string; error?: string };
      if (!res.ok || !data.svg) {
        throw new Error(data.error || 'Failed to generate editable SVG layers.');
      }
      setSvgMarkup(sanitizeSvg(data.svg));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'SVG layer generation failed.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadSvg = () => {
    const safeName = blueprint.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'blueprint';
    const blob = new Blob([sanitizedSvg], { type: 'image/svg+xml;charset=utf-8' });
    triggerBrowserDownload(blob, `${safeName}-layers.svg`);
  };

  return (
    <aside
      aria-label="Editable Blueprint Layers"
      className="fixed top-14 right-0 bottom-0 z-30 w-full max-w-[460px] bg-[#141921] border-l border-slate-800 flex flex-col text-slate-100 shadow-2xl"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 shrink-0">
        <div>
          <h2 className="font-display text-base font-semibold text-white">Editable Blueprint Layers</h2>
          <p className="text-xs text-slate-400">Sanitized SVG layers · Toggle, reorder, recolor &amp; edit copy</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Editable Blueprint Layers"
          className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        {/* Live Sanitized SVG Preview */}
        <div
          data-testid="editable-svg-preview"
          className="rounded-lg border border-slate-700 bg-[#0d1219] overflow-hidden aspect-[12/7] flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
          dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
        />

        {/* Generate or Reset Actions */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <input
              type="text"
              aria-label="Blueprint style prompt"
              value={stylePrompt}
              onChange={(e) => setStylePrompt(e.target.value)}
              placeholder="Optional style: e.g. Isometric CAD cutaway with amber callouts..."
              className="flex-1 rounded-md bg-[#0f1318] border border-slate-700 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleGenerateAiLayers()}
              disabled={isGenerating}
              className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
              AI SVG
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSvgMarkup(sanitizeSvg(buildDefaultBlueprintSvg(blueprint)))}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Rebuild from 3D Math
            </button>
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-100 hover:bg-white text-slate-900 text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              Export .SVG
            </button>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs text-red-400 bg-red-950/50 border border-red-800/70 rounded-md px-3 py-2">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Layer Stack Controls */}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-amber-400" />
            SVG &lt;g&gt; Layers ({layers.length})
          </h3>
          <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-[#0f1318]">
            {layers.map((layer, idx) => (
              <div key={layer.id} className="flex items-center justify-between px-3 py-2 gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => handleToggleLayer(layer.id)}
                    aria-label={layer.visible ? `Hide layer ${layer.name}` : `Show layer ${layer.name}`}
                    className="p-1 rounded text-slate-300 hover:bg-slate-800"
                  >
                    {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-slate-600" />}
                  </button>
                  <span className={`truncate ${layer.visible ? 'text-slate-100' : 'text-slate-500 line-through'}`}>
                    {layer.name}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <input
                    type="color"
                    aria-label={`Color for layer ${layer.name}`}
                    value={layer.accentColor}
                    onChange={(e) => handleRecolorLayer(layer.id, e.target.value)}
                    className="w-6 h-6 rounded bg-transparent border border-slate-700 cursor-pointer"
                  />
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMoveLayer(layer.id, 'up')}
                    aria-label={`Move ${layer.name} up`}
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === layers.length - 1}
                    onClick={() => handleMoveLayer(layer.id, 'down')}
                    aria-label={`Move ${layer.name} down`}
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Live Text Callout Editing */}
        {texts.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-200">Live Text Callouts ({texts.length})</h3>
            <div className="space-y-2">
              {texts.map((item) => (
                <input
                  key={item.index}
                  type="text"
                  aria-label={`Edit SVG text label ${item.index + 1}`}
                  value={item.text}
                  onChange={(e) => handleEditText(item.index, e.target.value)}
                  className="w-full rounded-md bg-[#0f1318] border border-slate-800 px-2.5 py-1.5 text-xs font-mono-tabular text-slate-200 focus:border-amber-500 focus:outline-none"
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}
