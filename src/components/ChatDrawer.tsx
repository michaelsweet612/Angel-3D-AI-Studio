import { useEffect, useRef, useState } from 'react';
import { Loader2, MessageSquare, Send, Trash2, X } from 'lucide-react';
import type {
  BlueprintMetrics,
  ChatMessage,
  GameEngineTarget,
  ModelBlueprint,
} from '../types/model3d';

interface ChatDrawerProps {
  activeBlueprint: ModelBlueprint;
  metrics: BlueprintMetrics;
  targetEngine: GameEngineTarget;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  'Check import axis & scale settings for my target game engine',
  'Suggest PBR roughness & metalness tweaks for more realism',
  'How should I create LOD1 and collision hulls for this model?',
];

export function ChatDrawer({
  activeBlueprint,
  metrics,
  targetEngine,
  onClose,
}: ChatDrawerProps) {
  const [modelChoice, setModelChoice] = useState<'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'>(
    'gemini-4-hydrogen'
  );
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: `Ready to assist with "${activeBlueprint.name}" (${metrics.partCounts.total} parts, ${metrics.engineSize.x}×${metrics.engineSize.y}×${metrics.engineSize.z} ${metrics.engineSize.unitLabel} for ${targetEngine.toUpperCase()}). Ask about topology, PBR shaders, or engine import settings.`,
      modelUsed: 'gemini-4-hydrogen',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || isSending) return;

    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setIsSending(true);

    try {
      const summary = `Asset: ${activeBlueprint.name} (${activeBlueprint.category})
Target Game Engine: ${targetEngine} (${metrics.engineSize.upAxis}, ${metrics.engineSize.handedness}, unit: ${metrics.engineSize.unitLabel})
Dimensions: ${metrics.engineSize.x} x ${metrics.engineSize.y} x ${metrics.engineSize.z} ${metrics.engineSize.unitLabel}
Parts (${activeBlueprint.parts.length}): ${activeBlueprint.parts
        .map((p) => `${p.name} [${p.geometry}, rough=${p.material.roughness}, metal=${p.material.metalness}]`)
        .join('; ')}`;

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory
            .filter((m) => m.id !== 'welcome')
            .map((m) => ({ role: m.role, text: m.text })),
          modelChoice,
          activeBlueprintSummary: summary,
        }),
      });

      const data = (await res.json()) as { reply?: string; modelUsed?: string; error?: string };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'Assistant request failed.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: data.reply!,
          modelUsed: data.modelUsed ?? modelChoice,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send chat message.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <aside
      aria-label="3D Technical Assistant Chat"
      className="fixed top-14 right-0 bottom-0 z-30 w-full max-w-[430px] bg-[#141921] border-l border-slate-800 flex flex-col text-slate-100 shadow-2xl"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 shrink-0">
        <div>
          <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-amber-400" />
            3D Pipeline Assistant
          </h2>
          <p className="text-xs text-slate-400">Multi-turn engineering chat · Free tier</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setMessages([
                {
                  id: 'welcome',
                  role: 'model',
                  text: `Started a fresh thread for "${activeBlueprint.name}". How can I help optimize this 3D asset?`,
                  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                },
              ])
            }
            aria-label="Clear chat history"
            className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Assistant Chat"
            className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Model Speed Selector */}
      <div className="px-5 py-2.5 border-b border-slate-800/80 bg-[#10141b] flex items-center justify-between gap-2 shrink-0">
        <span className="text-xs text-slate-400">Model</span>
        <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#171d26] border border-slate-800">
          <button
            type="button"
            onClick={() => setModelChoice('gemini-4-hydrogen')}
            className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
              modelChoice === 'gemini-4-hydrogen'
                ? 'bg-slate-700 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Gemini 4 Flash
          </button>
          <button
            type="button"
            onClick={() => setModelChoice('gemini-3.5-flash-lite')}
            className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
              modelChoice === 'gemini-3.5-flash-lite'
                ? 'bg-slate-700 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Flash Lite (Fast)
          </button>
        </div>
      </div>

      {/* Scrollable Thread */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-amber-600 text-white'
                  : 'bg-[#0f1318] border border-slate-800 text-slate-200'
              }`}
            >
              {msg.text}
            </div>
            <span className="text-[11px] text-slate-500 mt-1 px-1">
              {msg.role === 'user' ? 'You' : msg.modelUsed === 'gemini-3.5-flash-lite' ? 'Flash Lite' : 'Gemini 4 Flash'} · {msg.timestamp}
            </span>
          </div>
        ))}

        {isSending && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
            Thinking...
          </div>
        )}

        {errorMsg && (
          <p role="alert" className="text-xs text-red-400 bg-red-950/50 border border-red-800/70 rounded-md px-3 py-2">
            {errorMsg}
          </p>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Quick Suggestions & Composer */}
      <div className="p-4 border-t border-slate-800 bg-[#10141b] space-y-3 shrink-0">
        {messages.length <= 2 && (
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendMessage(q)}
                className="text-left text-[11px] text-slate-300 hover:text-amber-300 bg-[#171d26] hover:bg-slate-800 border border-slate-800 rounded px-2.5 py-1.5 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            aria-label="Message 3D Pipeline Assistant"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about mesh math, shaders, or engine export..."
            className="flex-1 rounded-md bg-[#0f1318] border border-slate-700 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isSending || !input.trim()}
            aria-label="Send message"
            className="p-2 rounded-md bg-amber-600 hover:bg-amber-500 disabled:bg-slate-800 disabled:text-slate-500 text-white transition-colors shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </aside>
  );
}
