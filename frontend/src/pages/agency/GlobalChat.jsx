import { useState, useEffect, useRef } from "react";
import { MessageCircle, X, Send, Filter, AtSign } from "lucide-react";

const FILTERS = ["All", "Vendor", "Client", "Script", "Character", "Storyboard", "Production", "Delivery"];

export default function GlobalChat({ projectId, user }) {
  const API = process.env.REACT_APP_BACKEND_URL;
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [filter, setFilter] = useState("All");
  const [showFilters, setShowFilters] = useState(false);
  const [unread, setUnread] = useState(0);
  const endRef = useRef(null);
  const prevCount = useRef(0);

  useEffect(() => {
    if (open) fetchMessages();
    const interval = setInterval(fetchMessages, 8000);
    return () => clearInterval(interval);
  }, [projectId, open]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, open]);

  const fetchMessages = async () => {
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/chat`, { credentials: "include" });
      const data = await res.json();
      const msgs = Array.isArray(data) ? data : [];
      if (!open && msgs.length > prevCount.current) setUnread(msgs.length - prevCount.current);
      if (open) { setUnread(0); prevCount.current = msgs.length; }
      setMessages(msgs);
    } catch (e) { console.error(e); }
  };

  const sendMessage = async () => {
    if (!text.trim()) return;
    setSubmitting(true);
    try {
      await fetch(`${API}/api/agency/projects/${projectId}/chat`, {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
        body: JSON.stringify({ text, mentions: text.match(/@\w+/g) || [] }),
      });
      setText("");
      fetchMessages();
    } catch (e) { console.error(e); }
    finally { setSubmitting(false); }
  };

  const filtered = messages.filter((m) => {
    if (filter === "All") return true;
    const lower = filter.toLowerCase();
    if (["vendor", "client"].includes(lower)) return m.text?.toLowerCase().includes(`@${lower}`);
    return m.text?.toLowerCase().includes(lower);
  });

  const timeStr = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  };

  const highlight = (t) => t.replace(/@\w+/g, (m) => `<span class="text-[#3B82F6] font-semibold">${m}</span>`);

  return (
    <>
      {/* Floating button */}
      {!open && (
        <button
          onClick={() => { setOpen(true); setUnread(0); }}
          className="fixed bottom-6 right-6 z-40 w-14 h-14 rounded-full bg-[#141414] text-white shadow-lg hover:bg-[#2d2d2d] transition-colors flex items-center justify-center"
          data-testid="global-chat-btn"
        >
          <MessageCircle className="w-6 h-6" />
          {unread > 0 && (
            <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#E63946] text-[10px] font-bold flex items-center justify-center">{unread}</span>
          )}
        </button>
      )}

      {/* Chat modal */}
      {open && (
        <div className="fixed bottom-6 right-6 z-50 w-[380px] h-[560px] bg-white rounded-2xl shadow-2xl border border-black/[0.06] flex flex-col overflow-hidden" data-testid="global-chat-modal">
          {/* Header */}
          <div className="px-4 py-3 border-b border-black/[0.06] flex items-center justify-between bg-[#141414] text-white">
            <div>
              <h3 className="text-sm font-bold">Project Chat</h3>
              <p className="text-[10px] text-white/50">{messages.length} messages</p>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => setShowFilters(!showFilters)} className={`p-1.5 rounded-lg transition-colors ${showFilters ? "bg-white/20" : "hover:bg-white/10"}`} data-testid="chat-filter-btn">
                <Filter className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => setOpen(false)} className="p-1.5 rounded-lg hover:bg-white/10" data-testid="close-global-chat">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Filters */}
          {showFilters && (
            <div className="px-3 py-2 border-b border-black/[0.06] flex gap-1.5 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
              {FILTERS.map((f) => (
                <button
                  key={f} onClick={() => setFilter(f)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-medium whitespace-nowrap transition-colors border ${
                    filter === f ? "bg-[#141414] text-white border-[#141414]" : "text-[#141414b2] border-black/[0.06] hover:bg-[#f2f1ee]"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {filtered.length === 0 ? (
              <p className="text-xs text-[#141414]/40 text-center py-12">
                {filter === "All" ? "Start a conversation" : `No messages matching "${filter}"`}
              </p>
            ) : (
              filtered.map((m) => {
                const isMe = m.sender_id === user?.user_id;
                return (
                  <div key={m.message_id} className={`flex ${isMe ? "justify-end" : "justify-start"}`}>
                    <div className="max-w-[75%]">
                      {!isMe && (
                        <div className="flex items-center gap-1.5 mb-0.5 ml-1">
                          {m.sender_picture ? (
                            <img src={m.sender_picture} alt="" className="w-4 h-4 rounded-full" />
                          ) : (
                            <div className="w-4 h-4 rounded-full bg-[#8B5CF6]/20 flex items-center justify-center">
                              <span className="text-[7px] font-bold text-[#8B5CF6]">{m.sender_name?.[0]?.toUpperCase()}</span>
                            </div>
                          )}
                          <span className="text-[10px] text-[#141414]/40 font-medium">{m.sender_name?.split(" ")[0]}</span>
                        </div>
                      )}
                      <div className={`px-3 py-2 text-sm leading-relaxed ${
                        isMe
                          ? "bg-[#141414] text-white rounded-2xl rounded-br-md"
                          : "bg-[#f2f1ee] text-[#141414] rounded-2xl rounded-bl-md"
                      }`}>
                        <span dangerouslySetInnerHTML={{ __html: highlight(m.text || "") }} />
                      </div>
                      <p className={`text-[9px] text-[#141414]/25 mt-0.5 ${isMe ? "text-right mr-1" : "ml-1"}`}>{timeStr(m.created_at)}</p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <div className="px-3 pb-3 pt-2 border-t border-black/[0.06]">
            <div className="flex gap-2">
              <input
                type="text" value={text} onChange={(e) => setText(e.target.value)}
                className="input-field flex-1 text-sm py-2"
                placeholder="Type a message... (@vendor @client)"
                onKeyDown={(e) => e.key === "Enter" && sendMessage()}
                data-testid="global-chat-input"
              />
              <button onClick={sendMessage} disabled={submitting || !text.trim()} className="btn-primary px-3 py-2 disabled:opacity-50" data-testid="global-chat-send">
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
