import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Check, Copy, RefreshCw } from 'lucide-react';

function CodeBlock({ children, className }) {
  const [copied, setCopied] = useState(false);
  const language = className ? className.replace('language-', '') : 'text';
  const codeText = String(children).replace(/\n$/, '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  return (
    <div className="my-5 rounded-xl border border-[#33353a] overflow-hidden shadow-xl">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#1a1b1c] border-b border-[#2d2e30]">
        <div className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-full bg-[#ff5f56]" />
          <span className="w-3 h-3 rounded-full bg-[#ffbd2e]" />
          <span className="w-3 h-3 rounded-full bg-[#27c93f]" />
          <span className="text-xs text-gray-400 font-mono ml-2 select-none uppercase tracking-wider">{language}</span>
        </div>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-white bg-[#2a2b2f] hover:bg-[#33353a] px-2.5 py-1 rounded-md transition-all border border-transparent hover:border-gray-700"
        >
          {copied ? (
            <><Check size={12} className="text-green-400" /><span className="text-green-400 font-medium">Copié !</span></>
          ) : (
            <><Copy size={12} /><span>Copier</span></>
          )}
        </button>
      </div>
      {/* Syntax-highlighted code */}
      <SyntaxHighlighter
        language={language}
        style={vscDarkPlus}
        customStyle={{
          margin: 0,
          borderRadius: 0,
          background: '#0f0f10',
          fontSize: '13px',
          lineHeight: '1.6',
          padding: '1rem',
        }}
        showLineNumbers={codeText.split('\n').length > 4}
        wrapLongLines={false}
      >
        {codeText}
      </SyntaxHighlighter>
    </div>
  );
}

function CopyMessageButton({ content }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {}
  };

  return (
    <button
      onClick={handleCopy}
      title="Copier le message"
      className="flex items-center gap-1 text-[11px] text-gray-600 hover:text-gray-300 transition-colors px-2 py-1 rounded-lg hover:bg-[#252629]"
    >
      {copied ? <Check size={12} className="text-green-400" /> : <Copy size={12} />}
      <span>{copied ? 'Copié' : 'Copier'}</span>
    </button>
  );
}

export default function MessageList({ messages, loading, onRegenerate }) {
  const lastAssistantIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant' && messages[i].content) return i;
    }
    return -1;
  })();

  return (
    <div className="flex flex-col gap-8 py-6">
      {messages.map((msg, idx) => {
        const isUser = msg.role === 'user';
        const isLastAssistant = !isUser && idx === lastAssistantIdx;

        return (
          <div
            key={idx}
            className={`flex gap-5 w-full animate-fade-in ${isUser ? 'justify-end' : 'justify-start'}`}
          >
            {/* Assistant Avatar */}
            {!isUser && (
              <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#f15a24] to-[#f7931e] flex-shrink-0 flex items-center justify-center shadow-md border border-orange-500/20 mt-1">
                <span className="text-white text-sm font-extrabold tracking-wider select-none">M</span>
              </div>
            )}

            <div className={`max-w-[85%] flex flex-col gap-1 ${isUser ? 'items-end' : 'items-start w-full'}`}>
              <div className={`rounded-3xl ${
                isUser
                  ? 'bg-[#2f3037] text-gray-100 px-6 py-3.5 rounded-tr-sm shadow-md border border-white/5'
                  : 'bg-transparent text-gray-200 w-full'
              }`}>
                {isUser ? (
                  <p className="whitespace-pre-wrap leading-relaxed text-[15px]">{msg.content}</p>
                ) : (
                  <div className="prose prose-invert max-w-none text-[15px] leading-relaxed text-gray-200">
                    {msg.content === "" ? (
                      <div className="flex items-center gap-1.5 py-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-orange-500 animate-bounce" style={{ animationDelay: '0ms' }} />
                        <span className="w-2.5 h-2.5 rounded-full bg-orange-500 animate-bounce" style={{ animationDelay: '150ms' }} />
                        <span className="w-2.5 h-2.5 rounded-full bg-orange-500 animate-bounce" style={{ animationDelay: '300ms' }} />
                      </div>
                    ) : (
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          code({ node, inline, className, children, ...props }) {
                            const hasNewlines = String(children).includes('\n');
                            if (hasNewlines || className) {
                              return <CodeBlock className={className}>{children}</CodeBlock>;
                            }
                            return (
                              <code className="bg-[#2a2b2f] text-orange-400 font-mono text-xs px-1.5 py-0.5 rounded border border-[#3c3d42]" {...props}>
                                {children}
                              </code>
                            );
                          },
                          table({ children }) {
                            return (
                              <div className="overflow-x-auto my-6 rounded-xl border border-[#33353a] shadow-lg">
                                <table className="min-w-full divide-y divide-[#33353a] bg-[#1a1b1c] text-left">{children}</table>
                              </div>
                            );
                          },
                          thead({ children }) {
                            return <thead className="bg-[#252629] text-gray-200 text-xs font-semibold uppercase tracking-wider">{children}</thead>;
                          },
                          th({ children }) {
                            return <th className="px-5 py-3 border-b border-[#33353a] font-medium">{children}</th>;
                          },
                          tr({ children }) {
                            return <tr className="hover:bg-[#252629]/50 transition-colors odd:bg-[#1f2022]/40">{children}</tr>;
                          },
                          td({ children }) {
                            return <td className="px-5 py-3 text-sm text-gray-300 border-b border-[#2d2e30]/30">{children}</td>;
                          },
                          a({ href, children }) {
                            return (
                              <a href={href} target="_blank" rel="noreferrer" className="text-orange-400 hover:text-orange-300 underline font-medium transition-colors">
                                {children}
                              </a>
                            );
                          },
                          ul({ children }) { return <ul className="list-disc pl-6 space-y-1.5 my-3">{children}</ul>; },
                          ol({ children }) { return <ol className="list-decimal pl-6 space-y-1.5 my-3">{children}</ol>; },
                          p({ children }) { return <p className="mb-4 last:mb-0">{children}</p>; },
                          h1({ children }) { return <h1 className="text-xl font-bold text-gray-100 mt-6 mb-3">{children}</h1>; },
                          h2({ children }) { return <h2 className="text-lg font-bold text-gray-100 mt-5 mb-2">{children}</h2>; },
                          h3({ children }) { return <h3 className="text-base font-semibold text-gray-200 mt-4 mb-2">{children}</h3>; },
                          blockquote({ children }) {
                            return (
                              <blockquote className="border-l-4 border-orange-500/40 pl-4 text-gray-400 italic my-4">
                                {children}
                              </blockquote>
                            );
                          },
                        }}
                      >
                        {msg.content}
                      </ReactMarkdown>
                    )}
                  </div>
                )}
              </div>

              {/* Action bar for assistant messages */}
              {!isUser && msg.content && (
                <div className="flex items-center gap-1 pl-1 mt-0.5">
                  <CopyMessageButton content={msg.content} />
                  {isLastAssistant && !loading && onRegenerate && (
                    <button
                      onClick={onRegenerate}
                      title="Régénérer la réponse"
                      className="flex items-center gap-1 text-[11px] text-gray-600 hover:text-gray-300 transition-colors px-2 py-1 rounded-lg hover:bg-[#252629]"
                    >
                      <RefreshCw size={12} />
                      <span>Régénérer</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* User Avatar */}
            {isUser && (
              <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#3b82f6] to-[#8b5cf6] flex-shrink-0 flex items-center justify-center shadow-md border border-blue-500/20 mt-1">
                <span className="text-white text-sm font-extrabold select-none">U</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
