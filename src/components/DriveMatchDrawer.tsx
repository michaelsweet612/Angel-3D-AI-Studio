import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  CloudUpload,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DriveFileItem,
  GameEngineTarget,
  ImagePhotogrammetryMetrics,
  ModelBlueprint,
} from '../types/model3d';
import {
  deleteDriveFile,
  downloadDriveFileAsDataUrl,
  listDriveFiles,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  uploadBlobToDrive,
} from '../utils/driveAuth';
import { analyzeImagePhotogrammetry } from '../utils/imageAnalyzer';
import { generateExportBlob, type ExportFormat } from '../utils/meshExporters';

interface DriveMatchDrawerProps {
  initialTab?: 'match' | 'drive';
  activeBlueprint: ModelBlueprint;
  allSpecimens: ModelBlueprint[];
  targetEngine: GameEngineTarget;
  uploadedImage: { dataUrl: string; base64: string; mimeType: string; name: string } | null;
  driveUser: User | null;
  driveToken: string | null;
  isCheckingAuth: boolean;
  onDriveAuthSuccess: (user: User, token: string) => void;
  onDriveSignedOut: () => void;
  onSelectSpecimen: (id: string) => void;
  onDriveImageImported: (
    img: { dataUrl: string; base64: string; mimeType: string; name: string },
    metrics: ImagePhotogrammetryMetrics
  ) => void;
  onClose: () => void;
}

interface MatchItem {
  id: string;
  name: string;
  category: string;
  similarity: number;
  matchPercent: number;
}

export function DriveMatchDrawer({
  initialTab = 'match',
  activeBlueprint,
  allSpecimens,
  targetEngine,
  uploadedImage,
  driveUser,
  driveToken,
  isCheckingAuth,
  onDriveAuthSuccess,
  onDriveSignedOut,
  onSelectSpecimen,
  onDriveImageImported,
  onClose,
}: DriveMatchDrawerProps) {
  const [activeTab, setActiveTab] = useState<'match' | 'drive'>(initialTab);

  // Smart Match (gemini-embedding-2) state
  const [matchQuery, setMatchQuery] = useState('');
  const [includeUploadedImage, setIncludeUploadedImage] = useState(Boolean(uploadedImage));
  const [isMatching, setIsMatching] = useState(false);
  const [matches, setMatches] = useState<MatchItem[] | null>(null);
  const [matchError, setMatchError] = useState<string | null>(null);

  // Google Drive state
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [driveFilter, setDriveFilter] = useState<'all' | 'images' | 'models'>('all');
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('glb');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [importingFileId, setImportingFileId] = useState<string | null>(null);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<DriveFileItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const fetchFiles = async (token: string, filter: 'all' | 'images' | 'models') => {
    setDriveError(null);
    setIsLoadingFiles(true);
    try {
      const files = await listDriveFiles(token, filter);
      setDriveFiles(files);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
        onDriveSignedOut();
        setAuthNotice('Your Google Drive session expired. Please sign in again.');
      } else {
        setDriveError(err instanceof Error ? err.message : 'Failed to list Google Drive files.');
      }
    } finally {
      setIsLoadingFiles(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'drive' && driveToken) {
      void fetchFiles(driveToken, driveFilter);
    }
  }, [activeTab, driveToken, driveFilter]);

  const handleRunSmartMatch = async () => {
    if (!matchQuery.trim() && !(includeUploadedImage && uploadedImage)) {
      setMatchError('Enter a visual or material description, or attach a reference image.');
      return;
    }
    setMatchError(null);
    setIsMatching(true);
    try {
      const res = await fetch('/api/search/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          queryText: matchQuery.trim(),
          imageBase64: includeUploadedImage && uploadedImage ? uploadedImage.base64 : undefined,
          mimeType: includeUploadedImage && uploadedImage ? uploadedImage.mimeType : undefined,
          catalog: allSpecimens.map((s) => ({
            id: s.id,
            name: s.name,
            category: s.category,
            description: `${s.description} Parts: ${s.parts.map((p) => p.name).join(', ')}`,
          })),
        }),
      });
      const data = (await res.json()) as { matches?: MatchItem[]; error?: string };
      if (!res.ok || !data.matches) {
        throw new Error(data.error || 'Semantic search failed.');
      }
      setMatches(data.matches);
    } catch (err) {
      setMatchError(err instanceof Error ? err.message : 'Embedding search failed.');
    } finally {
      setIsMatching(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const result = await signInWithGoogleDrive();
      onDriveAuthSuccess(result.user, result.accessToken);
    } catch {
      setAuthNotice('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutGoogleDrive();
    setDriveFiles([]);
    onDriveSignedOut();
  };

  const handleSaveModelToDrive = async () => {
    if (!driveToken) return;
    setDriveError(null);
    setUploadSuccess(null);
    setIsUploading(true);
    try {
      const { blob, filename, mimeType } = await generateExportBlob(
        activeBlueprint,
        exportFormat,
        targetEngine
      );
      const uploaded = await uploadBlobToDrive(driveToken, blob, filename, mimeType);
      setUploadSuccess(`Saved ${uploaded.name} to Google Drive.`);
      await fetchFiles(driveToken, driveFilter);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
        onDriveSignedOut();
        setAuthNotice('Your Google Drive session expired. Please sign in again.');
      } else {
        setDriveError(err instanceof Error ? err.message : 'Failed to save asset to Drive.');
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleImportDriveImage = async (file: DriveFileItem) => {
    if (!driveToken) return;
    setDriveError(null);
    setImportingFileId(file.id);
    try {
      const { dataUrl, base64 } = await downloadDriveFileAsDataUrl(
        driveToken,
        file.id,
        file.mimeType
      );
      const metrics = await analyzeImagePhotogrammetry(dataUrl);
      onDriveImageImported(
        { dataUrl, base64, mimeType: file.mimeType, name: file.name },
        metrics
      );
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Could not import image from Drive.');
    } finally {
      setImportingFileId(null);
    }
  };

  const handleConfirmedDelete = async () => {
    if (!driveToken || !confirmDeleteFile) return;
    setIsDeleting(true);
    setDriveError(null);
    try {
      await deleteDriveFile(driveToken, confirmDeleteFile.id);
      setDriveFiles((prev) => prev.filter((f) => f.id !== confirmDeleteFile.id));
      setConfirmDeleteFile(null);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Failed to delete file from Drive.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <aside
      aria-label="Smart Match and Google Drive"
      className="fixed top-14 right-0 bottom-0 z-30 w-full max-w-[440px] bg-[#141921] border-l border-slate-800 flex flex-col text-slate-100 shadow-2xl"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 shrink-0">
        <div>
          <h2 className="font-display text-base font-semibold text-white">Library Match &amp; Drive</h2>
          <p className="text-xs text-slate-400">Multimodal embeddings · Google Drive cloud storage</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Library Match and Drive drawer"
          className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="px-5 pt-4 shrink-0">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0f1318] border border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('match')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'match'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Smart Search &amp; Match
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('drive')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'drive'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Google Drive
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        {activeTab === 'match' ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="embedding-query" className="block text-xs font-medium text-slate-300">
                Describe shape, function, or material
              </label>
              <input
                id="embedding-query"
                type="text"
                value={matchQuery}
                onChange={(e) => setMatchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleRunSmartMatch();
                }}
                placeholder="e.g. cylindrical brass glass light fixture or flying quadcopter..."
                className="w-full rounded-md bg-[#0f1318] border border-slate-700 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            {uploadedImage && (
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeUploadedImage}
                  onChange={(e) => setIncludeUploadedImage(e.target.checked)}
                  className="rounded border-slate-600 accent-amber-500"
                />
                Include uploaded image ({uploadedImage.name}) in multimodal match
              </label>
            )}

            {matchError && (
              <p role="alert" className="text-xs text-red-400 bg-red-950/50 border border-red-800/70 rounded-md px-3 py-2">
                {matchError}
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleRunSmartMatch()}
              disabled={isMatching}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-amber-600 hover:bg-amber-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-sm font-semibold transition-colors"
            >
              {isMatching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Computing Cosine Similarity...
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  Rank Similar 3D Models
                </>
              )}
            </button>

            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-medium text-slate-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  {matches ? 'Cosine Similarity Ranking' : 'Available 3D Models'}
                </span>
                <span>{allSpecimens.length} models</span>
              </div>

              <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-[#0f1318]">
                {(matches ??
                  allSpecimens.map((s) => ({
                    id: s.id,
                    name: s.name,
                    category: s.category,
                    similarity: 0,
                    matchPercent: 0,
                  }))
                ).map((item) => {
                  const isActive = item.id === activeBlueprint.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectSpecimen(item.id)}
                      className={`w-full px-3.5 py-3 flex items-center justify-between text-left transition-colors ${
                        isActive ? 'bg-amber-500/15' : 'hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className={`text-xs font-semibold truncate ${isActive ? 'text-amber-300' : 'text-slate-100'}`}>
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{item.category}</div>
                      </div>
                      {matches ? (
                        <span className="font-mono-tabular text-xs font-semibold text-sky-400 ml-3 shrink-0">
                          {item.matchPercent}%
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400 ml-3 shrink-0">
                          {isActive ? 'Active' : 'Load'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : isCheckingAuth ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
            Checking Google Drive connection...
          </div>
        ) : !driveToken || !driveUser ? (
          /* Clean Signed-Out Google Drive Connect Screen (Zero Fake Data) */
          <div className="rounded-lg border border-slate-800 bg-[#0f1318] p-5 space-y-4">
            <div className="flex items-start gap-3">
              <FolderOpen className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h3 className="font-display text-base font-semibold text-white">
                  Connect Google Drive
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Sign in with Google to browse your reference images directly from Google Drive and save exported <span className="font-mono-tabular">.glb</span>, <span className="font-mono-tabular">.obj</span>, <span className="font-mono-tabular">.stl</span>, and parametric blueprint files straight to your Drive.
                </p>
              </div>
            </div>

            {authNotice && (
              <p role="alert" className="text-xs text-amber-300 bg-amber-950/40 border border-amber-800/60 rounded-md px-3 py-2">
                {authNotice}
              </p>
            )}

            <div className="pt-1">
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={isSigningIn}
                className="gsi-material-button w-full"
              >
                <span className="gsi-material-button-icon" aria-hidden="true">
                  <svg viewBox="0 0 48 48" className="w-full h-full block">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                </span>
                <span>{isSigningIn ? 'Connecting...' : 'Sign in with Google'}</span>
              </button>
            </div>
          </div>
        ) : (
          /* Authenticated Google Drive Workspace */
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs bg-[#0f1318] border border-slate-800 rounded-lg px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="font-medium text-slate-100 truncate">
                  {driveUser.displayName || driveUser.email}
                </div>
                <div className="text-[11px] text-slate-400 truncate">{driveUser.email}</div>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="flex items-center gap-1 text-slate-400 hover:text-white px-2 py-1 rounded hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>

            {/* Save Current Model to Drive */}
            <div className="bg-[#0f1318] border border-slate-800 rounded-lg p-3.5 space-y-2.5">
              <div className="text-xs font-medium text-slate-200">
                Save &ldquo;{activeBlueprint.name}&rdquo; to Google Drive
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Drive export format"
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
                  className="rounded-md bg-[#141921] border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100"
                >
                  <option value="glb">.GLB (glTF 2.0)</option>
                  <option value="obj">.OBJ (Wavefront)</option>
                  <option value="stl">.STL (Binary Mesh)</option>
                  <option value="json">.JSON (Blueprint)</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleSaveModelToDrive()}
                  disabled={isUploading}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-semibold text-white whitespace-nowrap"
                >
                  {isUploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5" />
                  )}
                  Upload to Drive
                </button>
              </div>
              {uploadSuccess && (
                <p className="text-xs text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {uploadSuccess}
                </p>
              )}
            </div>

            {/* Drive File Browser */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0f1318] border border-slate-800 text-xs">
                  {(['all', 'images', 'models'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setDriveFilter(f)}
                      className={`px-2.5 py-1 rounded text-xs capitalize transition-colors ${
                        driveFilter === f
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void fetchFiles(driveToken, driveFilter)}
                  aria-label="Refresh Google Drive files"
                  className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingFiles ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {driveError && (
                <p role="alert" className="text-xs text-red-400 bg-red-950/50 border border-red-800/70 rounded-md px-3 py-2">
                  {driveError}
                </p>
              )}

              {isLoadingFiles ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((k) => (
                    <div key={k} className="h-12 rounded-md bg-slate-800/50 animate-pulse" />
                  ))}
                </div>
              ) : driveFiles.length === 0 ? (
                <p className="text-xs text-slate-400 bg-[#0f1318] border border-slate-800 rounded-md px-3.5 py-5 text-center">
                  No matching files found in your Google Drive.
                </p>
              ) : (
                <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-[#0f1318]">
                  {driveFiles.map((file) => {
                    const isImage = file.mimeType.startsWith('image/');
                    return (
                      <div key={file.id} className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-slate-100 truncate">{file.name}</div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {file.size ? `${Math.max(1, Math.round(Number(file.size) / 1024))} KB` : file.mimeType}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {isImage && (
                            <button
                              type="button"
                              onClick={() => void handleImportDriveImage(file)}
                              disabled={importingFileId === file.id}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-400 text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                            >
                              {importingFileId === file.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <ImageIcon className="w-3 h-3" />
                              )}
                              Use Image
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFile(file)}
                            aria-label={`Delete ${file.name} from Google Drive`}
                            className="p-1.5 rounded text-slate-400 hover:text-red-400 hover:bg-slate-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Explicit Destructive Action Confirmation Dialog (Mandatory per Workspace Skill) */}
      {confirmDeleteFile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-drive-delete-title"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-lg bg-[#171d26] border border-slate-700 p-5 space-y-4 shadow-2xl">
            <h3 id="confirm-drive-delete-title" className="font-display text-base font-semibold text-white">
              Delete file from Google Drive?
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              This will permanently remove <span className="font-semibold text-white">{confirmDeleteFile.name}</span> from your Google Drive. This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteFile(null)}
                disabled={isDeleting}
                className="px-3.5 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmedDelete()}
                disabled={isDeleting}
                className="px-3.5 py-2 rounded-md bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
              >
                {isDeleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
