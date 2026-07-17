import React, { useState, useEffect, useRef } from 'react';
import ChatInput from './components/ChatInput';
import MessageList from './components/MessageList';
import {
  Menu, Plus, MessageSquare, Trash2, Compass, Code, Sparkles, BookOpen,
  GitBranch, AlertTriangle, X, Database, Trash, ChevronDown, Zap, Brain, Cpu
} from 'lucide-react';

const MODELS = [
  { id: 'mistral-large-latest', label: 'Mistral Large', desc: 'Plus puissant', color: 'text-orange-400' },
  { id: 'mistral-small-latest', label: 'Mistral Small', desc: 'Plus rapide', color: 'text-blue-400' },
  { id: 'codestral-latest', label: 'Codestral', desc: 'Expert code', color: 'text-green-400' },
  { id: 'open-mixtral-8x7b', label: 'Mixtral 8x7B', desc: 'Open source MoE', color: 'text-purple-400' },
];

function App() {
  const [conversations, setConversations] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorNotice, setErrorNotice] = useState(null);
  const [ragStatus, setRagStatus] = useState({ indexed_chunks: 0 });
  const [model, setModel] = useState('mistral-large-latest');
  const [showModelMenu, setShowModelMenu] = useState(false);
  const scrollContainerRef = useRef(null);
  const modelMenuRef = useRef(null);

  const activeChat = conversations.find(c => c.id === activeChatId) || null;
  const activeMessages = activeChat ? activeChat.messages : [];
  const selectedModel = MODELS.find(m => m.id === model) || MODELS[0];

  // Load conversations from local storage
  useEffect(() => {
    const saved = localStorage.getItem('mistral_expert_chats');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setConversations(parsed);
        if (parsed.length > 0) setActiveChatId(parsed[0].id);
      } catch (e) { console.error(e); }
    }
    fetchRagStatus();
  }, []);

  // Auto-scroll to bottom when messages update
  useEffect(() => {
    if (scrollContainerRef.current && activeMessages.length > 0) {
      scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }
  }, [activeMessages]);

  // Close model menu on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target)) {
        setShowModelMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const fetchRagStatus = async () => {
    try {
      const res = await fetch('http://localhost:8000/status');
      if (res.ok) setRagStatus(await res.json());
    } catch (e) { /* backend not yet running */ }
  };

  const handleClearIndex = async () => {
    try {
      const res = await fetch('http://localhost:8000/clear', { method: 'POST' });
      if (res.ok) setRagStatus({ indexed_chunks: 0 });
    } catch (e) {
      setErrorNotice("Impossible de vider l'index RAG.");
    }
  };

  const saveChats = (chats) => {
    setConversations(chats);
    localStorage.setItem('mistral_expert_chats', JSON.stringify(chats));
  };

  const startNewChat = () => {
    const newId = Date.now().toString();
    const newChat = {
      id: newId,
      title: "Nouvelle discussion",
      messages: [],
      timestamp: new Date().toLocaleString('fr-FR')
    };
    saveChats([newChat, ...conversations]);
    setActiveChatId(newId);
    setErrorNotice(null);
  };

  const deleteChat = (id, e) => {
    e.stopPropagation();
    const updated = conversations.filter(c => c.id !== id);
    saveChats(updated);
    if (activeChatId === id) {
      setActiveChatId(updated.length > 0 ? updated[0].id : null);
    }
  };

  const handleUpload = async (file) => {
    setUploading(true);
    setErrorNotice(null);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch("http://localhost:8000/upload", { method: "POST", body: formData });
      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.detail || "Échec de l'indexation.");
      }
      const data = await res.json();
      await fetchRagStatus();
      return data;
    } catch (err) {
      setErrorNotice(err.message || "Erreur de connexion avec le serveur RAG.");
      throw err;
    } finally {
      setUploading(false);
    }
  };

  const sendMessage = async (text, chatId, currentConversations, isRegenerate = false) => {
    setLoading(true);
    setErrorNotice(null);

    const convsRef = currentConversations ?? conversations;
    const chatIdRef = chatId ?? activeChatId;

    const activeC = convsRef.find(c => c.id === chatIdRef);
    const history = isRegenerate
      ? activeC.messages.slice(0, -1) // exclude last assistant message being replaced
      : activeC.messages.slice(0, -1); // exclude current user message

    // Add empty assistant placeholder
    let updatedConversations = convsRef.map(c => {
      if (c.id === chatIdRef) {
        return { ...c, messages: [...c.messages, { role: "assistant", content: "" }] };
      }
      return c;
    });
    setConversations(updatedConversations);

    try {
      const response = await fetch("http://localhost:8000/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, history, model }),
      });

      if (!response.ok) {
        const errObj = await response.json();
        throw new Error(errObj.detail || "Erreur de communication avec le serveur.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunkText = decoder.decode(value, { stream: true });
        const lines = chunkText.split("\n\n");
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const dataStr = line.slice(6);
            if (dataStr === "[DONE]") break;
            try {
              const data = JSON.parse(dataStr);
              if (data.error) {
                setErrorNotice(data.error);
                setConversations(prev => prev.map(c => {
                  if (c.id === chatIdRef) return { ...c, messages: c.messages.slice(0, -1) };
                  return c;
                }));
                break;
              }
              if (data.content) {
                setConversations(prev => {
                  const newChats = prev.map(c => {
                    if (c.id === chatIdRef) {
                      const msgs = [...c.messages];
                      msgs[msgs.length - 1] = { ...msgs[msgs.length - 1], content: msgs[msgs.length - 1].content + data.content };
                      return { ...c, messages: msgs };
                    }
                    return c;
                  });
                  localStorage.setItem('mistral_expert_chats', JSON.stringify(newChats));
                  return newChats;
                });
              }
            } catch (e) { /* parse error in chunk, ignore */ }
          }
        }
      }
    } catch (error) {
      console.error(error);
      setErrorNotice(error.message || "Impossible de joindre le service de chat.");
      setConversations(prev => prev.map(c => {
        if (c.id === chatIdRef) return { ...c, messages: c.messages.slice(0, -1) };
        return c;
      }));
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (text) => {
    if (!text.trim()) return;
    setErrorNotice(null);

    let currentChatId = activeChatId;
    let currentConversations = [...conversations];

    if (!currentChatId) {
      currentChatId = Date.now().toString();
      const newChat = {
        id: currentChatId,
        title: text.length > 30 ? text.substring(0, 30) + "..." : text,
        messages: [],
        timestamp: new Date().toLocaleString('fr-FR')
      };
      currentConversations = [newChat, ...currentConversations];
      setActiveChatId(currentChatId);
    }

    // Add user message
    let updatedConversations = currentConversations.map(c => {
      if (c.id === currentChatId) {
        const isFirstMessage = c.messages.length === 0;
        return {
          ...c,
          title: isFirstMessage ? (text.length > 30 ? text.substring(0, 30) + "..." : text) : c.title,
          messages: [...c.messages, { role: "user", content: text }]
        };
      }
      return c;
    });
    saveChats(updatedConversations);

    await sendMessage(text, currentChatId, updatedConversations);
  };

  const handleRegenerate = async () => {
    if (!activeChatId || loading) return;
    const chat = conversations.find(c => c.id === activeChatId);
    if (!chat || chat.messages.length < 2) return;

    // Find last user message
    const msgs = chat.messages;
    let lastUserIdx = -1;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'user') { lastUserIdx = i; break; }
    }
    if (lastUserIdx === -1) return;

    const lastUserMsg = msgs[lastUserIdx].content;

    // Remove the last assistant message (if any) after the last user message
    let updatedConversations = conversations.map(c => {
      if (c.id === activeChatId) {
        const newMsgs = c.messages.slice(0, lastUserIdx + 1);
        return { ...c, messages: newMsgs };
      }
      return c;
    });
    saveChats(updatedConversations);

    // history = all messages before the last user message
    await sendMessage(lastUserMsg, activeChatId, updatedConversations);
  };

  const suggestions = [
    {
      title: "Benchmark Mistral Large",
      desc: "Comparer Mistral Large et GPT-4o sur le raisonnement",
      icon: <Compass className="text-orange-400" size={20} />,
      prompt: "Faites un benchmark comparatif complet entre Mistral Large (mistral-large-latest) et d'autres modèles clés du marché (comme GPT-4o ou Claude 3.5 Sonnet) sous forme de tableau."
    },
    {
      title: "Architecture MoE",
      desc: "Comprendre le Mixture of Experts chez Mixtral 8x7B",
      icon: <Sparkles className="text-purple-400" size={20} />,
      prompt: "Expliquez en détail l'architecture Mixture of Experts (MoE) utilisée dans le modèle Mixtral 8x7B. Comment fonctionne le routage des tokens ?"
    },
    {
      title: "Script API Mistral",
      desc: "Générer un script d'appel d'API en Python (SDK Mistral)",
      icon: <Code className="text-blue-400" size={20} />,
      prompt: "Pouvez-vous me donner un script Python propre utilisant le SDK officiel `mistralai` pour passer un appel de complétion de chat avec streaming ?"
    },
    {
      title: "Modèles & Cas d'usage",
      desc: "Quel modèle Mistral choisir pour quel scénario ?",
      icon: <BookOpen className="text-green-400" size={20} />,
      prompt: "Présentez la liste des modèles officiels Mistral (7B, Mixtral, Codestral, Large, Pixtral) et recommandez le meilleur choix pour différents types de tâches."
    }
  ];

  return (
    <div className="flex h-screen bg-[#131314] text-gray-100 overflow-hidden font-sans">

      {/* Sidebar */}
      <div
        className={`transition-all duration-300 ease-in-out flex-shrink-0 bg-[#1e1f20] border-r border-[#2d2e30] flex flex-col ${
          sidebarOpen ? 'w-72' : 'w-0'
        } overflow-hidden`}
      >
        <div className="p-4 flex flex-col h-full gap-4 min-w-[18rem]">
          {/* New Chat Button */}
          <button
            onClick={startNewChat}
            className="flex items-center justify-center gap-2 bg-[#2a2b2f] hover:bg-[#35373c] border border-[#33353a] hover:border-gray-600 px-4 py-3.5 rounded-full text-sm font-semibold transition-all duration-200 shadow-md group active:scale-95"
          >
            <Plus size={18} className="text-orange-400 group-hover:rotate-90 transition-transform duration-200" />
            <span>Nouvelle discussion</span>
          </button>

          {/* RAG Status Card */}
          <div className="bg-[#252629] border border-[#2d2e30] rounded-xl px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Database size={15} className={ragStatus.indexed_chunks > 0 ? "text-green-400" : "text-gray-500"} />
              <div>
                <p className="text-[11px] font-semibold text-gray-300">Base RAG</p>
                <p className={`text-xs font-bold ${ragStatus.indexed_chunks > 0 ? 'text-green-400' : 'text-gray-500'}`}>
                  {ragStatus.indexed_chunks > 0 ? `${ragStatus.indexed_chunks} fragments` : 'Aucun document'}
                </p>
              </div>
            </div>
            {ragStatus.indexed_chunks > 0 && (
              <button
                onClick={handleClearIndex}
                title="Vider l'index RAG"
                className="p-1.5 text-gray-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all"
              >
                <Trash size={14} />
              </button>
            )}
          </div>

          {/* Conversations History */}
          <div className="flex-1 overflow-y-auto mt-2 pr-1 scrollbar-thin">
            <div className="flex items-center justify-between mb-3 px-2">
              <p className="text-xs text-gray-400 font-semibold uppercase tracking-wider">Historique</p>
            </div>
            {conversations.length === 0 ? (
              <p className="text-xs text-gray-500 italic px-2">Aucune conversation récente.</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {conversations.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => { setActiveChatId(c.id); setErrorNotice(null); }}
                    className={`flex items-center justify-between group px-3.5 py-2.5 rounded-xl text-sm transition-all duration-150 cursor-pointer ${
                      activeChatId === c.id
                        ? 'bg-[#2a2b2f] text-orange-400 border border-orange-500/20'
                        : 'text-gray-300 hover:bg-[#252629] border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-3 truncate">
                      <MessageSquare size={16} className={activeChatId === c.id ? "text-orange-400 flex-shrink-0" : "text-gray-400 flex-shrink-0"} />
                      <span className="truncate font-medium">{c.title}</span>
                    </div>
                    <button
                      onClick={(e) => deleteChat(c.id, e)}
                      className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-red-400 rounded-md hover:bg-[#1e1f20] transition-all"
                      title="Supprimer la discussion"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Resources footer */}
          <div className="mt-auto pt-4 border-t border-[#2d2e30] flex flex-col gap-1">
            <p className="text-[11px] text-gray-400 font-semibold mb-2 px-2 uppercase tracking-wider">Ressources Mistral</p>
            <a href="https://docs.mistral.ai/" target="_blank" rel="noreferrer" className="flex items-center gap-3 px-3 py-2 text-sm text-gray-300 hover:bg-[#2a2b2f] rounded-lg hover:text-white transition-all font-medium">
              <BookOpen size={16} className="text-gray-400" />
              <span>Documentation</span>
            </a>
            <a href="https://github.com/mistralai" target="_blank" rel="noreferrer" className="flex items-center gap-3 px-3 py-2 text-sm text-gray-300 hover:bg-[#2a2b2f] rounded-lg hover:text-white transition-all font-medium">
              <GitBranch size={16} className="text-gray-400" />
              <span>GitHub Officiel</span>
            </a>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full relative bg-[#131314]">

        {/* Header */}
        <header className="flex items-center justify-between px-6 py-4 flex-shrink-0 border-b border-[#1e1f20] z-10 backdrop-blur-md bg-[#131314]/80">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 hover:bg-[#2a2b2f] rounded-xl transition-all text-gray-300"
              title={sidebarOpen ? "Masquer le menu" : "Afficher le menu"}
            >
              <Menu size={22} />
            </button>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-rose-400 to-amber-500">
                Mistral-Expert
              </span>
              <span className="text-[10px] bg-orange-500/10 text-orange-400 border border-orange-500/20 px-2 py-0.5 rounded-full font-bold select-none uppercase tracking-wide">
                RAG v2.0
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Model Selector */}
            <div className="relative" ref={modelMenuRef}>
              <button
                onClick={() => setShowModelMenu(v => !v)}
                className="flex items-center gap-2 bg-[#1e1f20] hover:bg-[#252629] border border-[#33353a] hover:border-[#424449] px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-200"
              >
                <Cpu size={14} className={selectedModel.color} />
                <span className="text-gray-200">{selectedModel.label}</span>
                <ChevronDown size={13} className={`text-gray-400 transition-transform duration-200 ${showModelMenu ? 'rotate-180' : ''}`} />
              </button>

              {showModelMenu && (
                <div className="absolute right-0 top-full mt-2 w-56 bg-[#1e1f20] border border-[#33353a] rounded-2xl shadow-2xl z-50 overflow-hidden animate-fade-in">
                  <div className="p-2 flex flex-col gap-0.5">
                    {MODELS.map(m => (
                      <button
                        key={m.id}
                        onClick={() => { setModel(m.id); setShowModelMenu(false); }}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all ${
                          model === m.id ? 'bg-[#2a2b2f] border border-orange-500/20' : 'hover:bg-[#252629] border border-transparent'
                        }`}
                      >
                        <div className="text-left">
                          <p className={`font-semibold ${model === m.id ? 'text-orange-400' : 'text-gray-200'}`}>{m.label}</p>
                          <p className="text-[11px] text-gray-500">{m.desc}</p>
                        </div>
                        {model === m.id && <div className="w-2 h-2 rounded-full bg-orange-400 flex-shrink-0" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <a
              href="https://mistral.ai" target="_blank" rel="noreferrer"
              className="hidden md:flex items-center gap-2 bg-gradient-to-r from-orange-500/10 to-rose-500/10 hover:from-orange-500/20 hover:to-rose-500/20 text-orange-400 border border-orange-500/20 hover:border-orange-500/40 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-200"
            >
              Mistral.ai
            </a>
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-orange-500 to-rose-600 flex items-center justify-center text-white font-extrabold text-sm shadow-md shadow-orange-500/10">
              ME
            </div>
          </div>
        </header>

        {/* Floating Error Notice */}
        {errorNotice && (
          <div className="absolute top-20 left-1/2 -translate-x-1/2 z-50 w-full max-w-xl px-4 animate-fade-in">
            <div className="bg-red-950/80 border border-red-500/35 text-red-200 px-4 py-3 rounded-2xl flex items-start justify-between shadow-2xl backdrop-blur-md">
              <div className="flex gap-3">
                <AlertTriangle className="text-red-400 flex-shrink-0 mt-0.5" size={18} />
                <div>
                  <p className="text-sm font-semibold text-red-300">Alerte système</p>
                  <p className="text-xs text-red-200/90 mt-0.5">{errorNotice}</p>
                </div>
              </div>
              <button onClick={() => setErrorNotice(null)} className="text-red-400 hover:text-red-200 p-0.5 rounded-lg transition-colors hover:bg-white/5">
                <X size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Messaging Area */}
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto w-full max-w-4xl mx-auto px-6 pb-36 pt-4 scrollbar-thin">
          {activeMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center gap-10 mt-10 md:mt-20">
              <div className="flex flex-col items-center gap-4 text-center">
                <h1 className="text-4xl md:text-5xl font-bold tracking-tight leading-tight">
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-rose-400 to-amber-500">
                    Bonjour.
                  </span>
                  <br />
                  <span className="text-[#c4c7c5]">
                    Comment puis-je vous guider sur Mistral AI ?
                  </span>
                </h1>
                <p className="text-sm text-gray-400 max-w-lg mt-2">
                  Posez vos questions ou téléversez un PDF/Markdown pour activer le moteur RAG.
                </p>
              </div>

              {/* Suggestions Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full max-w-3xl mt-4">
                {suggestions.map((s, idx) => (
                  <div
                    key={idx}
                    onClick={() => handleSend(s.prompt)}
                    className="p-5 bg-[#1e1f20] hover:bg-[#252629] border border-[#2d2e30] hover:border-[#3c3d42] rounded-2xl cursor-pointer transition-all duration-200 flex flex-col gap-3 group hover:scale-[1.01]"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-gray-200 group-hover:text-orange-400 transition-colors">{s.title}</h3>
                      <div className="p-1.5 bg-[#131314] rounded-lg group-hover:bg-[#1e1f20] transition-colors">
                        {s.icon}
                      </div>
                    </div>
                    <p className="text-xs text-gray-400 leading-relaxed">{s.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <MessageList
              messages={activeMessages}
              loading={loading}
              onRegenerate={handleRegenerate}
            />
          )}
        </div>

        {/* Input Bar Overlay */}
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-[#131314] via-[#131314] to-transparent pt-12 pb-6 px-6">
          <div className="max-w-3xl mx-auto">
            <ChatInput
              onSend={handleSend}
              onUpload={handleUpload}
              loading={loading || uploading}
            />
            <p className="text-center text-[10px] text-gray-500 mt-3 select-none">
              Mistral-Expert · RAG activé · Modèle : <span className="text-gray-400">{selectedModel.label}</span> · Validez toujours les sorties critiques.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
