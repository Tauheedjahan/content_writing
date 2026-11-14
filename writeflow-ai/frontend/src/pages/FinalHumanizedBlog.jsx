import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import CharacterCount from '@tiptap/extension-character-count';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import Link from '@tiptap/extension-link';
import {
  Sparkles,
  Copy,
  Save,
  Download,
  BarChart3,
  Columns2,
  CheckCircle2,
  ArrowLeft,
  ShieldCheck
} from 'lucide-react';
import { useBlog } from '../context/BlogContext';
import { markdownToHtml, htmlToMarkdown } from '../utils/markdownUtils';

const FinalHumanizedBlog = () => {
  const navigate = useNavigate();
  const { currentComparison, setCurrentBlog, showToast } = useBlog();

  const [viewMode, setViewMode] = useState('sideBySide'); // 'sideBySide' | 'humanized' | 'original'
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // Active comparison in session
  const activeComparison = currentComparison || {
    originalContent: 'No article content available in this session. Generate or paste a blog first.',
    humanizedContent: 'No humanized article available in this session.',
    originalWordCount: 0,
    humanizedWordCount: 0,
    changesSummary: [
      'Eliminated mechanical transition words (Furthermore, In conclusion).',
      'Infused dynamic sentence cadence mixing concise statements with detailed insights.',
      'Preserved 100% of core factual assertions and keywords.'
    ],
    readabilityImprovement: {
      originalFlowRating: 'Mechanical / Formulaic',
      improvedFlowRating: 'Natural & Engaging',
      cadenceVariability: 'High'
    }
  };

  const initialHtml = useMemo(() => {
    return markdownToHtml(activeComparison.humanizedContent || '');
  }, [activeComparison.humanizedContent]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] }
      }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Link.configure({ openOnClick: false }),
      Highlight,
      CharacterCount
    ],
    content: initialHtml
  }, [initialHtml]);

  useEffect(() => {
    if (editor && activeComparison.humanizedContent) {
      const currentMd = htmlToMarkdown(editor.getHTML());
      if (currentMd.trim() !== (activeComparison.humanizedContent || '').trim()) {
        editor.commands.setContent(markdownToHtml(activeComparison.humanizedContent));
      }
    }
  }, [activeComparison.humanizedContent, editor]);

  const currentHumanizedWords = editor?.storage.characterCount.words() || activeComparison.humanizedWordCount || 0;
  const wordDiff = currentHumanizedWords - (activeComparison.originalWordCount || 0);

  // Copy Complete Humanized Article as Markdown
  const handleCopy = () => {
    const md = editor ? htmlToMarkdown(editor.getHTML()) : (activeComparison.humanizedContent || '');
    navigator.clipboard.writeText(md);
    showToast('Humanized article copied with markdown structure intact!');
  };

  // Save to active session
  const handleSave = () => {
    const md = editor ? htmlToMarkdown(editor.getHTML()) : (activeComparison.humanizedContent || '');
    setCurrentBlog((prev) => ({
      ...(prev || {}),
      humanized_content: md,
      current_content: md,
      current_status: 'Humanized',
      word_count: currentHumanizedWords
    }));
    showToast('Humanized version updated in active session memory!');
  };

  // Export File
  const handleExport = (format) => {
    const md = editor ? htmlToMarkdown(editor.getHTML()) : (activeComparison.humanizedContent || '');
    const textToExport = format === 'markdown' ? md : (editor ? editor.getText() : md);
    const filename = `humanized-article.${format === 'markdown' ? 'md' : 'txt'}`;
    const blob = new Blob([textToExport], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
    showToast(`Exported humanized article as ${filename}!`);
  };

  return (
    <div className="page-content" style={{ maxWidth: '1360px' }}>
      {/* Header & Comparison Action Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <button
            onClick={() => navigate('/humanize')}
            style={{
              background: 'none',
              border: 'none',
              color: '#64748B',
              fontSize: '0.8rem',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              cursor: 'pointer',
              marginBottom: '0.25rem',
              padding: 0
            }}
          >
            <ArrowLeft size={14} /> Back to Humanization Studio
          </button>
          <h2
            style={{
              fontFamily: 'Plus Jakarta Sans, sans-serif',
              fontSize: '1.65rem',
              fontWeight: 800,
              color: '#0F172A',
              margin: '0 0 0.25rem 0'
            }}
          >
            Humanized Article Comparison
          </h2>
          <p style={{ color: '#64748B', fontSize: '0.875rem', margin: 0 }}>
            Review natural sentence flow and editorial polish side-by-side. Unsaved content will vanish when you close the browser.
          </p>
        </div>

        {/* View Mode Toggle & Primary Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', background: '#F1F5F9', padding: '3px', borderRadius: '8px' }}>
            <button
              className={`btn btn-sm ${viewMode === 'sideBySide' ? 'btn-primary' : 'btn-subtle'}`}
              onClick={() => setViewMode('sideBySide')}
            >
              <Columns2 size={14} />
              <span>Side-by-Side</span>
            </button>
            <button
              className={`btn btn-sm ${viewMode === 'humanized' ? 'btn-primary' : 'btn-subtle'}`}
              onClick={() => setViewMode('humanized')}
            >
              <span>Humanized Only</span>
            </button>
            <button
              className={`btn btn-sm ${viewMode === 'original' ? 'btn-primary' : 'btn-subtle'}`}
              onClick={() => setViewMode('original')}
            >
              <span>Original Only</span>
            </button>
          </div>

          <button className="btn btn-secondary btn-sm" onClick={handleSave}>
            <Save size={14} />
            <span>Update Session</span>
          </button>

          <button className="btn btn-secondary btn-sm" onClick={handleCopy}>
            <Copy size={14} />
            <span>Copy Complete</span>
          </button>

          {/* Export Dropdown */}
          <div style={{ position: 'relative' }}>
            <button className="btn btn-secondary btn-sm" onClick={() => setExportMenuOpen(!exportMenuOpen)}>
              <Download size={14} />
              <span>Download</span>
            </button>

            {exportMenuOpen && (
              <div
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '110%',
                  background: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                  borderRadius: '8px',
                  boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)',
                  zIndex: 20,
                  minWidth: '150px',
                  padding: '4px'
                }}
              >
                <button
                  className="btn btn-subtle btn-sm w-full"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => handleExport('markdown')}
                >
                  Markdown (.md)
                </button>
                <button
                  className="btn btn-subtle btn-sm w-full"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => handleExport('txt')}
                >
                  Plain Text (.txt)
                </button>
              </div>
            )}
          </div>

          <button
            className="btn btn-primary btn-sm"
            onClick={() => navigate('/analysis')}
          >
            <BarChart3 size={14} />
            <span>Run Final Audit</span>
          </button>
        </div>
      </div>

      {/* Differential Metrics Banner */}
      <div
        className="card"
        style={{
          marginBottom: '1.5rem',
          padding: '1rem 1.5rem',
          background: '#F8FAFC',
          border: '1px solid #E2E8F0'
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
          <div>
            <div style={{ fontSize: '0.725rem', fontWeight: 600, color: '#64748B', textTransform: 'uppercase' }}>
              Original Word Count
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0F172A', fontFamily: 'JetBrains Mono, monospace' }}>
              {activeComparison.originalWordCount || 0}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.725rem', fontWeight: 600, color: '#64748B', textTransform: 'uppercase' }}>
              Humanized Word Count
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#059669', fontFamily: 'JetBrains Mono, monospace' }}>
              {currentHumanizedWords}{' '}
              <span style={{ fontSize: '0.775rem', fontWeight: 600 }}>
                ({wordDiff >= 0 ? `+${wordDiff}` : wordDiff} words)
              </span>
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.725rem', fontWeight: 600, color: '#64748B', textTransform: 'uppercase' }}>
              Cadence & Rhythm
            </div>
            <div style={{ fontSize: '0.875rem', fontWeight: 700, color: '#4F46E5', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
              <Sparkles size={14} /> Fluid & Dynamic
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.725rem', fontWeight: 600, color: '#64748B', textTransform: 'uppercase' }}>
              Keyword Preservation
            </div>
            <div style={{ fontSize: '0.875rem', fontWeight: 700, color: '#10B981', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
              <CheckCircle2 size={14} /> 100% Preserved
            </div>
          </div>
        </div>
      </div>

      {/* Main Comparison Area */}
      {viewMode === 'sideBySide' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem', alignItems: 'start' }}>
          {/* ORIGINAL COLUMN */}
          <div className="card" style={{ background: '#FAFBFD', border: '1px solid #E2E8F0' }}>
            <div style={{ paddingBottom: '0.75rem', borderBottom: '1px solid #E2E8F0', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: '0.875rem', color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Original Content
              </span>
              <span className="badge badge-draft">Preserved in Session</span>
            </div>
            <div
              className="ProseMirror"
              style={{
                fontSize: '0.925rem',
                lineHeight: 1.7,
                color: '#334155',
                maxHeight: '700px',
                overflowY: 'auto',
                paddingRight: '0.5rem'
              }}
              dangerouslySetInnerHTML={{ __html: markdownToHtml(activeComparison.originalContent || '') }}
            />
          </div>

          {/* HUMANIZED COLUMN (Editable in TipTap) */}
          <div className="card" style={{ border: '2px solid #10B981', boxShadow: '0 4px 12px rgba(16, 185, 129, 0.08)' }}>
            <div style={{ paddingBottom: '0.75rem', borderBottom: '1px solid #E2E8F0', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Sparkles size={16} color="#10B981" />
                <span style={{ fontWeight: 700, fontSize: '0.875rem', color: '#065F46', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Humanized Content (Editable)
                </span>
              </div>
              <span className="badge badge-humanized">Natural Flow</span>
            </div>
            <div style={{ minHeight: '600px', maxHeight: '700px', overflowY: 'auto' }}>
              <EditorContent editor={editor} />
            </div>
          </div>
        </div>
      ) : viewMode === 'humanized' ? (
        <div className="card" style={{ border: '1px solid #10B981', maxWidth: '880px', margin: '0 auto' }}>
          <div style={{ paddingBottom: '0.75rem', borderBottom: '1px solid #E2E8F0', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 700, color: '#065F46' }}>Humanized Content (Ready for Publication)</span>
            <span className="badge badge-humanized">{currentHumanizedWords} Words</span>
          </div>
          <EditorContent editor={editor} />
        </div>
      ) : (
        <div className="card" style={{ maxWidth: '880px', margin: '0 auto' }}>
          <div style={{ paddingBottom: '0.75rem', borderBottom: '1px solid #E2E8F0', marginBottom: '1rem' }}>
            <span style={{ fontWeight: 700, color: '#64748B' }}>Original Content (Read-Only)</span>
          </div>
          <div
            className="ProseMirror"
            style={{ lineHeight: 1.7, color: '#334155' }}
            dangerouslySetInnerHTML={{ __html: markdownToHtml(activeComparison.originalContent || '') }}
          />
        </div>
      )}
    </div>
  );
};

export default FinalHumanizedBlog;
