import { useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  Loader2,
  Ruler,
  Search,
  X,
} from 'lucide-react';
import type { DocAnalysisResult, ModelBlueprint, ResearchResult } from '../types/model3d';

interface DocsResearchDrawerProps {
  activeBlueprint: ModelBlueprint;
  onApplyExtractedScale: (dims: { widthM?: number; heightM?: number; depthM?: number }) => void;
  onClose: () => void;
}

const ACCEPTED_DOC_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

export function DocsResearchDrawer({
  activeBlueprint,
  onApplyExtractedScale,
  onClose,
}: DocsResearchDrawerProps) {
  const [activeTab, setActiveTab] = useState<'docs' | 'research'>('docs');

  // Docs state
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    mimeType: string;
    base64: string;
    sizeKb: number;
  } | null>(null);
  const [docQuestion, setDocQuestion] = useState('');
  const [isAnalyzingDoc, setIsAnalyzingDoc] = useState(false);
  const [docResult, setDocResult] = useState<DocAnalysisResult | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [appliedScaleNotice, setAppliedScaleNotice] = useState(false);

  // Research state
  const [researchQuery, setResearchQuery] = useState(
    `Standard physical dimensions and PBR roughness/metalness values for ${activeBlueprint.name}`
  );
  const [isResearching, setIsResearching] = useState(false);
  const [researchResult, setResearchResult] = useState<ResearchResult | null>(null);
  const [researchError, setResearchError] = useState<string | null>(null);

  const handleSelectDoc = async (file: File) => {
    setDocError(null);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const mimeType = file.type || ACCEPTED_DOC_TYPES[ext];
    if (!ACCEPTED_DOC_TYPES[ext] && !Object.values(ACCEPTED_DOC_TYPES).includes(mimeType)) {
      setDocError('Supported formats: PDF (.pdf), Word (.docx), Excel (.xlsx), PowerPoint (.pptx).');
      return;
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.readAsDataURL(file);
    });

    setSelectedFile({
      name: file.name,
      mimeType: ACCEPTED_DOC_TYPES[ext] || mimeType,
      base64: dataUrl.split(',')[1] ?? '',
      sizeKb: Math.max(1, Math.round(file.size / 1024)),
    });
  };

  const handleAnalyzeDoc = async () => {
    if (!selectedFile) {
      setDocError('Upload a spec sheet (.pdf, .docx, .xlsx, .pptx) first.');
      return;
    }
    setDocError(null);
    setAppliedScaleNotice(false);
    setIsAnalyzingDoc(true);
    try {
      const res = await fetch('/api/docs/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileBase64: selectedFile.base64,
          mimeType: selectedFile.mimeType,
          fileName: selectedFile.name,
          question: docQuestion,
        }),
      });
      const data = (await res.json()) as { analysis?: DocAnalysisResult; error?: string };
      if (!res.ok || !data.analysis) {
        throw new Error(data.error || 'Document analysis failed.');
      }
      setDocResult(data.analysis);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Failed to analyze document.');
    } finally {
      setIsAnalyzingDoc(false);
    }
  };

  const handleRunResearch = async () => {
    if (!researchQuery.trim()) {
      setResearchError('Enter a technical reference or material query.');
      return;
    }
    setResearchError(null);
    setIsResearching(true);
    try {
      const res = await fetch('/api/research/specs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: researchQuery.trim(),
          assetName: activeBlueprint.name,
        }),
      });
      const data = (await res.json()) as { research?: ResearchResult; error?: string };
      if (!res.ok || !data.research) {
        throw new Error(data.error || 'Research request failed.');
      }
      setResearchResult(data.research);
    } catch (err) {
      setResearchError(err instanceof Error ? err.message : 'Failed to complete web research.');
    } finally {
      setIsResearching(false);
    }
  };

  return (
    <aside
      aria-label="Spec Documents and Web Research"
      className="fixed top-14 right-0 bottom-0 z-30 w-full max-w-[440px] bg-[#141921] border-l border-slate-800 flex flex-col text-slate-100 shadow-2xl"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 shrink-0">
        <div>
          <h2 className="font-display text-base font-semibold text-white">Specs &amp; Reference Research</h2>
          <p className="text-xs text-slate-400">Document extraction &amp; grounded web dimensions</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Specs and Research drawer"
          className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Segmented Mode Tabs */}
      <div className="px-5 pt-4 shrink-0">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0f1318] border border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('docs')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'docs'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Analyze Spec Docs
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('research')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'research'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Web Reference Search
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        {activeTab === 'docs' ? (
          <div className="space-y-4">
            <input
              ref={docInputRef}
              type="file"
              accept=".pdf,.docx,.xlsx,.pptx"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleSelectDoc(f);
              }}
            />

            <button
              type="button"
              onClick={() => docInputRef.current?.click()}
              className="w-full rounded-lg border border-dashed border-slate-700 hover:border-amber-500/70 bg-[#0f1318] p-4 flex items-center gap-3 text-left transition-colors"
            >
              <FileSpreadsheet className="w-6 h-6 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-100 truncate">
                  {selectedFile ? selectedFile.name : 'Upload Spec Sheet or GDD'}
                </div>
                <div className="text-xs text-slate-400">
                  {selectedFile
                    ? `${selectedFile.sizeKb} KB · Ready for extraction`
                    : 'Supports .pdf, .docx, .xlsx, and .pptx'}
                </div>
              </div>
            </button>

            <div className="space-y-1.5">
              <label htmlFor="doc-question" className="block text-xs font-medium text-slate-300">
                Grounded Question (Optional)
              </label>
              <input
                id="doc-question"
                type="text"
                value={docQuestion}
                onChange={(e) => setDocQuestion(e.target.value)}
                placeholder="e.g. What is the maximum triangle budget and outer diameter?"
                className="w-full rounded-md bg-[#0f1318] border border-slate-700 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            {docError && (
              <p role="alert" className="text-xs text-red-400 bg-red-950/50 border border-red-800/70 rounded-md px-3 py-2">
                {docError}
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleAnalyzeDoc()}
              disabled={isAnalyzingDoc || !selectedFile}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-amber-600 hover:bg-amber-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-sm font-semibold transition-colors"
            >
              {isAnalyzingDoc ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Extracting Document Specs...
                </>
              ) : (
                <>
                  <FileText className="w-4 h-4" />
                  Analyze Document
                </>
              )}
            </button>

            {docResult && (
              <div className="space-y-3 bg-[#0f1318] border border-slate-800 rounded-lg p-4 text-xs">
                <h3 className="font-semibold text-white">{docResult.fileName}</h3>
                <p className="text-slate-300 leading-relaxed">{docResult.summary}</p>

                {docResult.answer && (
                  <div className="pt-2 border-t border-slate-800">
                    <div className="text-slate-400 font-medium mb-1">Grounded Answer</div>
                    <p className="text-slate-200 leading-relaxed">{docResult.answer}</p>
                  </div>
                )}

                {docResult.extractedDimensions && (
                  <div className="pt-2 border-t border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 flex items-center gap-1">
                        <Ruler className="w-3.5 h-3.5 text-amber-400" />
                        Extracted Dimensions
                      </span>
                      {(docResult.extractedDimensions.widthM ||
                        docResult.extractedDimensions.heightM ||
                        docResult.extractedDimensions.depthM) && (
                        <button
                          type="button"
                          onClick={() => {
                            onApplyExtractedScale(docResult.extractedDimensions);
                            setAppliedScaleNotice(true);
                          }}
                          className="text-amber-400 hover:text-amber-300 font-medium"
                        >
                          Apply Scale to 3D Model
                        </button>
                      )}
                    </div>
                    <p className="text-slate-300 font-mono-tabular">
                      {docResult.extractedDimensions.notes}
                    </p>
                    {appliedScaleNotice && (
                      <p className="text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Applied target dimensions to active 3D mesh.
                      </p>
                    )}
                  </div>
                )}

                {docResult.polycountBudget && (
                  <div className="text-slate-300">
                    <span className="text-slate-400">Polycount budget: </span>
                    <span className="font-mono-tabular">{docResult.polycountBudget}</span>
                  </div>
                )}

                {docResult.keySpecs.length > 0 && (
                  <ul className="space-y-1 pt-2 border-t border-slate-800 text-slate-300">
                    {docResult.keySpecs.map((spec, idx) => (
                      <li key={idx}>• {spec}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="research-query" className="block text-xs font-medium text-slate-300">
                Reference Dimension &amp; PBR Material Query
              </label>
              <textarea
                id="research-query"
                rows={3}
                value={researchQuery}
                onChange={(e) => setResearchQuery(e.target.value)}
                placeholder="Search real-world measurements, tolerances, and PBR roughness/metalness values..."
                className="w-full rounded-md bg-[#0f1318] border border-slate-700 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            {researchError && (
              <p role="alert" className="text-xs text-red-400 bg-red-950/50 border border-red-800/70 rounded-md px-3 py-2">
                {researchError}
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleRunResearch()}
              disabled={isResearching}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-amber-600 hover:bg-amber-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-sm font-semibold transition-colors"
            >
              {isResearching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Searching Web References...
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  Run Grounded Web Research
                </>
              )}
            </button>

            {researchResult && (
              <div className="space-y-4 bg-[#0f1318] border border-slate-800 rounded-lg p-4 text-xs">
                <div className="space-y-1">
                  <div className="text-slate-400 font-medium flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-sky-400" />
                    Research Trace
                  </div>
                  <ul className="space-y-1 text-slate-400">
                    {researchResult.steps.map((s, idx) => (
                      <li key={idx}>✓ {s}</li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-slate-800 whitespace-pre-wrap text-slate-200 leading-relaxed">
                  {researchResult.summary}
                </div>

                {researchResult.sources.length > 0 && (
                  <div className="pt-3 border-t border-slate-800 space-y-1.5">
                    <div className="text-slate-400 font-medium">Cited Web Sources</div>
                    <ul className="space-y-1.5">
                      {researchResult.sources.map((src) => (
                        <li key={src.uri}>
                          <a
                            href={src.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-amber-400 hover:text-amber-300 underline underline-offset-2"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[330px]">{src.title}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
