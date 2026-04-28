import { useState, useEffect, useRef } from "react";
import { MessageSquare, Activity, Send, X, ChevronRight, Trash2, AtSign, MessageCircle } from "lucide-react";

const TABS = [
  { id: "comments", label: "Comments", icon: MessageSquare },
  { id: "activity", label: "Activity", icon: Activity },
  { id: "chat", label: "Chat", icon: MessageCircle },
];

const TAG_OPTIONS = ["@vendor", "@agency", "@client"];

export default function CommunicationPanel({ projectId, stage, user, collapsed, onToggle }) {
  const API = process.env.REACT_APP_BACKEND_URL;
  const [tab, setTab] = useState("comments");
  const [comments, setComments] = useState([]);
  const [activities, setActivities] = useState([]);
  const [chatMsgs, setChatMsgs] = useState([]);
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showTags, setShowTags] = useState(false);
  const chatEndRef = useRef(null);

  useEffect(() => { if (tab === "comments") fetchComments(); }, [projectId, stage, tab]);
  useEffect(() => { if (tab === "activity") fetchActivity(); }, [projectId, tab]);
  useEffect(() => { if (tab === "chat") fetchChat(); }, [projectId, tab]);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chatMsgs]);

  const fetchComments = async () => {
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/comments?stage=${stage}`, { credentials: "include" });
      setComments(await res.json());
    } catch (e) { console.error(e); }
  };

  const fetchActivity = async () => {
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/activity`, { credentials: "include" });
      setActivities(await res.json());
    } catch (e) { console.error(e); }
  };

  const fetchChat = async () => {
    try {
      const res = await fetch(`${API}/api/agency/projects/${projectId}/chat`, { credentials: "include" });
      setChatMsgs(await res.json());
    } catch (e) { console.error(e); }
  };

  const addComment = async () => {
    if (!text.trim()) return;
    setSubmitting(true);
    const mentions = text.match(/@\w+/g) || [];
    try {
      await fetch(`${API}/api/agency/projects/${projectId}/comments`, {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
        body: JSON.stringify({ stage, text, mentions }),
      });
      setText("");
      fetchComments();
    } catch (e) { console.error(e); }
    finally { setSubmitting(false); }
  };

  const deleteComment = async (id) => {
    await fetch(`${API}/api/agency/projects/${projectId}/comments/${id}`, { method: "DELETE", credentials: "include" });
    fetchComments();
  };

  const sendChat = async () => {
    if (!text.trim()) return;
    setSubmitting(true);
    const mentions = text.match(/@\w+/g) || [];
    try {
      await fetch(`${API}/api/agency/projects/${projectId}/chat`, {
        method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
        body: JSON.stringify({ text, mentions }),
      });
      setText("");
      fetchChat();
    } catch (e) { console.error(e); }
    finally { setSubmitting(false); }
  };

  const insertTag = (tag) => {
    setText((t) => t + (t.endsWith(" ") || !t ? tag + " " : " " + tag + " "));
    setShowTags(false);
  };

  const timeAgo = (iso) => {
    if (!iso) return "";
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "now";
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h`;
    return `${Math.floor(hrs / 24)}d`;
  };

  const highlightMentions = (t) => {
    return t.replace(/@\w+/g, (m) => `<span class="text-[#3B82F6] font-semibold">${m}</span>`);
  };

  if (collapsed) {
    return (
      <button
        onClick={onToggle}
        className="fixed right-0 top-1/2 -translate-y-1/2 z-30 bg-white border border-black/[0.06] border-r-0 rounded-l-xl px-2 py-4 shadow-lg hover:bg-[#f2f1ee] transition-colors"
        data-testid="open-comm-panel"
      >
        <MessageSquare className="w-4 h-4 text-[#141414]/60" />
      </button>
    );
  }

  return (
    <div className="card flex flex-col h-full" data-testid="comm-panel">
      {/* Header */}
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <div className="flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                tab === t.id ? "bg-[#141414] text-white" : "text-[#141414b2] hover:bg-[#f2f1ee]"
              }`}
              data-testid={`comm-tab-${t.id}`}
            >
              <t.icon className="w-3 h-3" />
              {t.label}
            </button>
          ))}
        </div>
        <button onClick={onToggle} className="p-1 rounded hover:bg-black/[0.04]" data-testid="close-comm-panel">
          <X className="w-4 h-4 text-[#141414]/40" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 py-2 min-h-0" style={{ maxHeight: "400px" }}>
        {tab === "comments" && (
          <div className="space-y-3">
            {comments.length === 0 ? (
              <p className="text-xs text-[#141414]/40 text-center py-8">No comments on this stage yet</p>
            ) : (
              comments.map((c) => (
                <div key={c.comment_id} className="flex gap-2.5 group/c" data-testid={`comm-comment-${c.comment_id}`}>
                  {c.author_picture ? (
                    <img src={c.author_picture} alt="" className="w-7 h-7 rounded-full flex-shrink-0 mt-0.5" />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-[#E63946]/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <span className="text-[#E63946] text-[10px] font-bold">{c.author_name?.[0]?.toUpperCase()}</span>
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold">{c.author_name}</span>
                      <span className="text-[10px] text-[#141414]/30">{timeAgo(c.created_at)}</span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-black/[0.04] text-[#141414]/40">{c.stage}</span>
                      {user?.user_id === c.author_id && (
                        <button onClick={() => deleteComment(c.comment_id)} className="opacity-0 group-hover/c:opacity-100 text-[#141414]/30 hover:text-[#E63946] transition-all">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <p className="text-sm text-[#141414]/70 mt-0.5 leading-relaxed" dangerouslySetInnerHTML={{ __html: highlightMentions(c.text) }} />
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "activity" && (
          <div className="space-y-2">
            {activities.length === 0 ? (
              <p className="text-xs text-[#141414]/40 text-center py-8">No activity yet</p>
            ) : (
              activities.map((a, i) => (
                <div key={i} className="flex items-start gap-2.5 py-1.5">
                  <div className={`w-2 h-2 rounded-full mt-1.5 flex-shrink-0 ${
                    a.type === "approval" ? "bg-[#10B981]" : a.type === "rejection" ? "bg-[#E63946]" : a.type === "assignment" ? "bg-[#8B5CF6]" : "bg-[#3B82F6]"
                  }`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-[#141414]/70">
                      <span className="font-semibold">{a.user?.split("@")[0] || "System"}</span>
                      {" "}{a.text}
                    </p>
                    <p className="text-[10px] text-[#141414]/30 mt-0.5">{timeAgo(a.timestamp)}{a.stage ? ` · ${a.stage}` : ""}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "chat" && (
          <div className="space-y-3">
            {chatMsgs.length === 0 ? (
              <p className="text-xs text-[#141414]/40 text-center py-8">Start a conversation</p>
            ) : (
              chatMsgs.map((m) => {
                const isMe = m.sender_id === user?.user_id;
                return (
                  <div key={m.message_id} className={`flex ${isMe ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[80%] ${isMe ? "order-2" : ""}`}>
                      {!isMe && (
                        <p className="text-[10px] text-[#141414]/40 mb-0.5 ml-1">{m.sender_name?.split(" ")[0]}</p>
                      )}
                      <div className={`px-3 py-2 rounded-2xl text-sm leading-relaxed ${
                        isMe
                          ? "bg-[#141414] text-white rounded-br-md"
                          : "bg-[#f2f1ee] text-[#141414] rounded-bl-md"
                      }`}>
                        <span dangerouslySetInnerHTML={{ __html: highlightMentions(m.text) }} />
                      </div>
                      <p className={`text-[9px] text-[#141414]/25 mt-0.5 ${isMe ? "text-right mr-1" : "ml-1"}`}>{timeAgo(m.created_at)}</p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>
        )}
      </div>

      {/* Input */}
      {(tab === "comments" || tab === "chat") && (
        <div className="px-4 pb-4 pt-2 border-t border-black/[0.06]">
          <div className="relative">
            {showTags && (
              <div className="absolute bottom-full left-0 mb-1 bg-white border border-black/[0.06] rounded-lg shadow-lg py-1 z-10">
                {TAG_OPTIONS.map((tag) => (
                  <button key={tag} onClick={() => insertTag(tag)} className="block w-full text-left px-3 py-1.5 text-xs hover:bg-[#f2f1ee] transition-colors font-medium text-[#3B82F6]">
                    {tag}
                  </button>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => setShowTags(!showTags)}
                className="p-2 rounded-lg hover:bg-[#f2f1ee] transition-colors flex-shrink-0"
                data-testid="tag-btn"
              >
                <AtSign className="w-4 h-4 text-[#141414]/30" />
              </button>
              <input
                type="text" value={text} onChange={(e) => setText(e.target.value)}
                className="input-field flex-1 text-sm py-2"
                placeholder={tab === "chat" ? "Type a message..." : "Add a comment..."}
                onKeyDown={(e) => e.key === "Enter" && (tab === "chat" ? sendChat() : addComment())}
                data-testid="comm-input"
              />
              <button
                onClick={tab === "chat" ? sendChat : addComment}
                disabled={submitting || !text.trim()}
                className="btn-primary px-3 py-2 disabled:opacity-50"
                data-testid="comm-send-btn"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
