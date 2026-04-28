import { useState, useRef, useEffect } from "react";
import { Sparkles, Send, X, Loader, Bot } from "lucide-react";

export default function PMAssistant({ projectId }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);
  const API = process.env.REACT_APP_BACKEND_URL;

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  const send = async () => {
    if (!input.trim() || loading) return;
    const userMsg = { role: "user", text: input.trim() };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setLoading(true);
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/pm/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ message: userMsg.text, history: messages.slice(-6) })
      });
      const data = await res.json();
      setMessages(prev => [...prev, { role: "assistant", text: data.reply }]);
    } catch {
      setMessages(prev => [...prev, { role: "assistant", text: "Connection error. Please try again." }]);
    } finally { setLoading(false); }
  };

  return (
    <>
      {/* Floating trigger */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-6 right-6 w-12 h-12 rounded-full bg-[#8B5CF6] text-white shadow-lg shadow-[#8B5CF6]/30 flex items-center justify-center hover:scale-110 transition-transform z-40"
          data-testid="pm-assistant-trigger"
        >
          <Bot className="w-5 h-5" />
        </button>
      )}

      {/* Chat panel */}
      {open && (
        <div className="fixed bottom-6 right-6 w-96 h-[520px] bg-[#0A0A14] border border-black/[0.06] rounded-2xl shadow-2xl flex flex-col z-50 overflow-hidden" data-testid="pm-assistant-panel">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-black/[0.06] bg-[#8B5CF6]/10">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-full bg-[#8B5CF6] flex items-center justify-center">
                <Bot className="w-4 h-4 text-white" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">AI Project Manager</p>
                <p className="text-[10px] text-[#141414b2]">Knows your project context</p>
              </div>
            </div>
            <button onClick={() => setOpen(false)} className="text-[#141414b2] hover:text-[#141414]" data-testid="pm-close">
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {messages.length === 0 && (
              <div className="text-center py-8">
                <Sparkles className="w-8 h-8 text-[#8B5CF6] mx-auto mb-3 opacity-50" />
                <p className="text-sm text-[#141414b2]">Ask me about project status, next steps, creative direction, or bottlenecks.</p>
                <div className="mt-4 space-y-2">
                  {["What's the project status?", "What should we focus on next?", "Any bottlenecks?"].map(q => (
                    <button
                      key={q}
                      onClick={() => { setInput(q); }}
                      className="block w-full text-xs text-left px-3 py-2 rounded-lg bg-black/[0.04] text-[#ccc] hover:bg-black/[0.06] transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-xl px-3 py-2 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-[#8B5CF6] text-white rounded-br-sm"
                    : "bg-black/[0.04] text-[#ccc] rounded-bl-sm border border-black/[0.06]"
                }`}>
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-black/[0.04] rounded-xl px-3 py-2 border border-black/[0.06]">
                  <Loader className="w-4 h-4 text-[#8B5CF6] animate-spin" />
                </div>
              </div>
            )}
          </div>

          {/* Input */}
          <div className="px-3 py-3 border-t border-black/[0.06]">
            <div className="flex gap-2">
              <input
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => e.key === "Enter" && send()}
                className="flex-1 bg-black/[0.04] border border-black/[0.06] rounded-lg px-3 py-2 text-sm text-white placeholder-[#555] focus:outline-none focus:border-[#8B5CF6]/50"
                placeholder="Ask your PM..."
                data-testid="pm-input"
              />
              <button
                onClick={send}
                disabled={!input.trim() || loading}
                className="w-9 h-9 rounded-lg bg-[#8B5CF6] text-white flex items-center justify-center hover:bg-[#8B5CF6]/80 disabled:opacity-30 transition-colors"
                data-testid="pm-send"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
