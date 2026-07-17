import React, { useState, useRef, useEffect } from 'react';
import { Send, Mic, Paperclip, Loader2, FileText, CheckCircle2 } from 'lucide-react';

export default function ChatInput({ onSend, onUpload, loading }) {
  const [text, setText] = useState("");
  const [fileStatus, setFileStatus] = useState(null); // { name: string, status: 'uploading' | 'success' | 'error' }
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  
  // Auto-grow textarea height
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
    }
  }, [text]);

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    if (!text.trim() || loading) return;
    onSend(text);
    setText("");
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFileChange = async (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setFileStatus({ name: file.name, status: 'uploading' });
      try {
        await onUpload(file);
        setFileStatus({ name: file.name, status: 'success' });
        setTimeout(() => setFileStatus(null), 3000);
      } catch (err) {
        setFileStatus({ name: file.name, status: 'error' });
        setTimeout(() => setFileStatus(null), 4000);
      }
    }
  };

  return (
    <div className="flex flex-col gap-2 w-full">
      {/* File indexing status display */}
      {fileStatus && (
        <div className={`flex items-center gap-2 self-start px-3.5 py-1.5 rounded-full text-xs font-medium border animate-fade-in ${
          fileStatus.status === 'uploading' 
            ? 'bg-blue-500/10 text-blue-400 border-blue-500/20' 
            : fileStatus.status === 'success' 
            ? 'bg-green-500/10 text-green-400 border-green-500/20' 
            : 'bg-red-500/10 text-red-400 border-red-500/20'
        }`}>
          {fileStatus.status === 'uploading' ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <CheckCircle2 size={13} />
          )}
          <span className="truncate max-w-[200px]">{fileStatus.name}</span>
          <span>
            {fileStatus.status === 'uploading' && "Indexation en cours..."}
            {fileStatus.status === 'success' && "Indexé avec succès !"}
            {fileStatus.status === 'error' && "Échec de l'indexation."}
          </span>
        </div>
      )}

      <form 
        onSubmit={handleSubmit} 
        className="relative flex items-end w-full bg-[#1e1f20] rounded-[28px] border border-[#33353a] hover:border-[#424449] focus-within:ring-2 focus-within:ring-orange-500/20 focus-within:border-orange-500/40 p-2 pl-4 pr-3 transition-all duration-200"
      >
        <button 
          type="button" 
          onClick={() => fileInputRef.current?.click()}
          disabled={loading}
          className="p-3 text-gray-400 hover:text-white transition-colors rounded-full hover:bg-[#2e2f32] mb-0.5 flex-shrink-0"
          title="Importer un fichier (TXT, MD, PDF)"
        >
          <Paperclip size={20} />
        </button>
        <input 
          type="file" 
          ref={fileInputRef} 
          onChange={handleFileChange} 
          className="hidden" 
          accept=".txt,.md,.pdf"
        />
        
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Demandez-moi n'importe quoi sur l'écosystème Mistral AI..."
          rows={1}
          disabled={loading}
          className="flex-1 bg-transparent border-none focus:outline-none focus:ring-0 resize-none max-h-48 min-h-[36px] py-2 px-3 text-gray-100 placeholder-gray-500 overflow-y-auto leading-relaxed text-[15px] outline-none"
        />
        
        <div className="flex items-center gap-1 mb-0.5 flex-shrink-0">
          <button 
            type="button" 
            disabled={loading}
            className="p-3 text-gray-400 hover:text-white transition-colors rounded-full hover:bg-[#2e2f32]"
            title="Recherche vocale (Bientôt disponible)"
          >
            <Mic size={20} />
          </button>
          
          <button 
            type="submit" 
            disabled={!text.trim() || loading}
            className={`p-3 rounded-full transition-all ${
              !text.trim() || loading 
                ? 'text-gray-600 bg-transparent cursor-not-allowed' 
                : 'text-[#1e1f20] bg-white hover:bg-gray-100 hover:scale-105 active:scale-95'
            }`}
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
          </button>
        </div>
      </form>
    </div>
  );
}
