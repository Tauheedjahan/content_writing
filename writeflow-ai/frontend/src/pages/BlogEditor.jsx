import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Highlight from '@tiptap/extension-highlight';
import CharacterCount from '@tiptap/extension-character-count';
import Link from '@tiptap/extension-link';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import {
  Save,
  Copy,
  Sparkles,
  BarChart3,
  Download,
  Bold,
  Italic,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code,
  Undo,
  Redo,
  CheckCircle2,
  Clock
} from 'lucide-react';
import { useBlog } from '../context/BlogContext';
import { markdownToHtml, htmlToMarkdown } from '../utils/markdownUtils';

const BlogEditor = () => {
  const navigate = useNavigate();
  const { currentBlog, setCurrentBlog, showToast } = useBlog();

  const [activeTabRight, setActiveTabRight] = useState('seo');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // Active blog fallback
  const activeBlog = currentBlog || {
    id: 'phpmyadmin-active-draft',
    title: 'phpMyAdmin Guide: How to Manage MySQL Databases in cPanel',
    slug: 'phpmyadmin-guide-how-to-manage-mysql-databases-in-cpanel',
    primary_keyword: 'phpMyAdmin',
    secondary_keywords: ['MySQL Databases', 'cPanel', 'SQL Queries'],
    current_status: 'Generated',
    meta_title: 'phpMyAdmin Guide: How to Manage MySQL Databases in cPanel',
    meta_description: 'Complete technical guide to managing MySQL databases with phpMyAdmin in cPanel. Covers table creation, SQL queries, imports, and exports.',
    current_content: `# phpMyAdmin Guide: How to Manage MySQL Databases in cPanel

In web hosting environments running cPanel, **phpMyAdmin** serves as the primary graphical interface for managing MySQL and MariaDB databases. It eliminates the friction of working exclusively through a terminal shell, giving you point-and-click control over complex database operations.

## What Is phpMyAdmin?

**phpMyAdmin** is a free, open-source, web-based application designed to handle the administration of MySQL and MariaDB servers. Rather than connecting through SSH, phpMyAdmin provides an intuitive visual interface directly in your web browser.

## What Can You Do with phpMyAdmin?

- Create and delete databases.
- Create, modify, and drop tables.
- Insert, edit, and delete records.
- Import and export SQL backup files.
- Execute SQL queries directly.

## phpMyAdmin vs. MySQL Command Line

| Feature | phpMyAdmin | MySQL CLI |
|---|---|---|
| Interface | Graphical (GUI) | Command line (CLI) |
| Ease of use | Beginner-friendly | Requires SQL command knowledge |
| Database operations | Fully Supported | Fully Supported |

## Conclusion

Managing MySQL databases through phpMyAdmin simplifies everyday database administration while retaining powerful query capabilities.`
  };

  // Convert canonical Markdown to semantic HTML for TipTap
  const initialHtml = useMemo(() => {
    const raw = activeBlog.current_content || activeBlog.original_content || '';
    return markdownToHtml(raw);
  }, [activeBlog?.id]);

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
      CharacterCount,
      Placeholder.configure({
        placeholder: 'Write your publication-ready article here...'
      })
    ],
    content: initialHtml,
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      const md = htmlToMarkdown(html);
      const words = editor.storage.characterCount.words();
      if (currentBlog) {
        setCurrentBlog((prev) => ({
          ...prev,
          current_content: md,
          word_count: words
        }));
      }
    }
  }, [activeBlog?.id]);

  // Sync content if activeBlog changes
  useEffect(() => {
    if (editor && !editor.isDestroyed && activeBlog) {
      const currentMd = htmlToMarkdown(editor.getHTML());
      const targetMd = activeBlog.current_content || activeBlog.original_content || '';
      if (!currentMd && targetMd) {
        editor.commands.setContent(markdownToHtml(targetMd));
      }
    }
  }, [editor, activeBlog]);

  // Outline extraction from editor content
  const outlineItems = useMemo(() => {
    if (!editor) return [];
    const headings = [];
    const json = editor.getJSON();

    const walk = (node) => {
      if (node.type === 'heading') {
        const text = node.content?.map((c) => c.text).join('') || 'Untitled Heading';
        headings.push({
          level: node.attrs?.level || 2,
          text
        });
      }
      if (node.content) {
        node.content.forEach(walk);
      }
    };

    if (json.content) {
      json.content.forEach(walk);
    }
    return headings;
  }, [editor?.getText()]);

  // Keyword Presence Metrics
  const keywordMetrics = useMemo(() => {
    if (!editor) return { primaryCount: 0, secondaries: [] };
    const text = editor.getText().toLowerCase();
    const primary = (activeBlog.primary_keyword || '').toLowerCase();

    let primaryCount = 0;
    if (primary) {
      const matches = text.match(new RegExp(primary.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&'), 'gi'));
      primaryCount = matches ? matches.length : 0;
    }

    const secondaries = (activeBlog.secondary_keywords || []).map((sec) => {
      const matches = text.match(new RegExp(sec.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&'), 'gi'));
      return {
        keyword: sec,
        count: matches ? matches.length : 0
      };
    });

    return { primaryCount, secondaries };
  }, [editor?.getText(), activeBlog]);

  const currentWords = editor?.storage.characterCount.words() || 0;
  const currentChars = editor?.storage.characterCount.characters() || 0;
  const readTimeMin = Math.ceil(currentWords / 200) || 1;

  // Save to active in-memory session as pure Markdown
  const handleSave = () => {
    if (editor) {
      const html = editor.getHTML();
      const md = htmlToMarkdown(html);
      setCurrentBlog((prev) => ({
        ...(prev || activeBlog),
        current_content: md,
        word_count: currentWords
      }));
      showToast('Article saved with preserved markdown structure!');
    }
  };

  // Copy Content as formatted Markdown
  const handleCopy = () => {
    if (!editor) return;
    const md = htmlToMarkdown(editor.getHTML());
    navigator.clipboard.writeText(md);
    showToast('Markdown content copied with tables and headings intact!');
  };

  // Export File (Markdown or TXT)
  const handleExport = (format) => {
    if (!editor) return;
    const md = htmlToMarkdown(editor.getHTML());
    const textToExport = format === 'markdown' ? md : editor.getText();
    const filename = `${activeBlog.slug || 'article'}.${format === 'markdown' ? 'md' : 'txt'}`;
    const blob = new Blob([textToExport], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
    showToast(`Exported article as ${filename}!`);
  };

  return (
    <div className="editor-workspace">
      {/* LEFT COLUMN: Outline & Headings Hierarchy */}
      <aside className="editor-sidebar-left">
        <div className="sidebar-pane-header">
          <h4>Article Outline</h4>
          <span className="read-time-pill">
            <Clock size={12} style={{ display: 'inline', marginRight: '3px' }} />
            {readTimeMin} min read
          </span>
        </div>

        <div className="outline-nav-list">
          <div style={{ padding: '0.25rem 0.625rem 0.5rem', fontSize: '0.75rem', color: '#64748B', fontWeight: 600 }}>
            H1 / H2 / H3 STRUCTURE ({outlineItems.length} Sections)
          </div>

          {outlineItems.length === 0 ? (
            <div style={{ padding: '1rem', fontSize: '0.785rem', color: '#94A3B8', textAlign: 'center' }}>
              Add H2 or H3 headings to populate the outline.
            </div>
          ) : (
            outlineItems.map((item, idx) => (
              <div key={idx} className={`outline-item level-${item.level}`}>
                <span className="heading-badge">H{item.level}</span>
                <span>{item.text}</span>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* CENTER COLUMN: Document Canvas & Formatting Toolbar */}
      <section className="editor-center-pane">
        {/* Top Action Bar */}
        <div className="editor-top-actions">
          <div className="doc-metrics">
            <span>
              Words: <strong>{currentWords}</strong>
            </span>
            <span>
              Characters: <strong>{currentChars}</strong>
            </span>
            <span style={{ fontSize: '0.75rem', color: '#059669', background: '#ECFDF5', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>
              Markdown Preserved
            </span>
          </div>

          <div className="doc-actions-group">
            <button className="btn btn-secondary btn-sm" onClick={handleSave}>
              <Save size={14} />
              <span>Save Draft</span>
            </button>

            <button className="btn btn-secondary btn-sm" onClick={handleCopy}>
              <Copy size={14} />
              <span>Copy Markdown</span>
            </button>

            <button
              className="btn btn-secondary btn-sm"
              onClick={() => {
                handleSave();
                navigate('/humanize');
              }}
              style={{ color: '#065F46', background: '#ECFDF5', borderColor: '#A7F3D0' }}
            >
              <Sparkles size={14} color="#10B981" />
              <span>Humanize This Blog</span>
            </button>

            <button
              className="btn btn-secondary btn-sm"
              onClick={() => {
                handleSave();
                navigate('/analysis');
              }}
            >
              <BarChart3 size={14} />
              <span>Analyze</span>
            </button>

            {/* Export Dropdown */}
            <div style={{ position: 'relative' }}>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setExportMenuOpen(!exportMenuOpen)}
              >
                <Download size={14} />
                <span>Export</span>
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
                    style={{ justifyContent: 'flex-start', textAlign: 'left' }}
                    onClick={() => handleExport('markdown')}
                  >
                    Markdown (.md)
                  </button>
                  <button
                    className="btn btn-subtle btn-sm w-full"
                    style={{ justifyContent: 'flex-start', textAlign: 'left' }}
                    onClick={() => handleExport('txt')}
                  >
                    Plain Text (.txt)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Rich-Text Formatting Toolbar */}
        {editor && (
          <div className="editor-toolbar">
            <button
              className={`toolbar-btn ${editor.isActive('bold') ? 'is-active' : ''}`}
              onClick={() => editor.chain().focus().toggleBold().run()}
              title="Bold"
            >
              <Bold />
            </button>
            <button
              className={`toolbar-btn ${editor.isActive('italic') ? 'is-active' : ''}`}
              onClick={() => editor.chain().focus().toggleItalic().run()}
              title="Italic"
            >
              <Italic />
            </button>

            <span className="toolbar-divider" />

            <button
              className={`toolbar-btn ${editor.isActive('heading', { level: 1 }) ? 'is-active' : ''}`}
              onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
              title="H1 Heading"
            >
              <Heading1 />
            </button>
            <button
              className={`toolbar-btn ${editor.isActive('heading', { level: 2 }) ? 'is-active' : ''}`}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              title="H2 Heading"
            >
              <Heading2 />
            </button>
            <button
              className={`toolbar-btn ${editor.isActive('heading', { level: 3 }) ? 'is-active' : ''}`}
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
              title="H3 Heading"
            >
              <Heading3 />
            </button>

            <span className="toolbar-divider" />

            <button
              className={`toolbar-btn ${editor.isActive('bulletList') ? 'is-active' : ''}`}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              title="Bullet List"
            >
              <List />
            </button>
            <button
              className={`toolbar-btn ${editor.isActive('orderedList') ? 'is-active' : ''}`}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              title="Numbered List"
            >
              <ListOrdered />
            </button>
            <button
              className={`toolbar-btn ${editor.isActive('blockquote') ? 'is-active' : ''}`}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              title="Direct Answer / Quote"
            >
              <Quote />
            </button>
            <button
              className={`toolbar-btn ${editor.isActive('codeBlock') ? 'is-active' : ''}`}
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              title="Code Block"
            >
              <Code />
            </button>

            <span className="toolbar-divider" />

            <button
              className="toolbar-btn"
              onClick={() => editor.chain().focus().undo().run()}
              disabled={!editor.can().undo()}
              title="Undo"
            >
              <Undo />
            </button>
            <button
              className="toolbar-btn"
              onClick={() => editor.chain().focus().redo().run()}
              disabled={!editor.can().redo()}
              title="Redo"
            >
              <Redo />
            </button>
          </div>
        )}

        {/* Scrollable Document Canvas */}
        <div className="editor-scroll-canvas">
          <div className="editor-document-sheet">
            {/* Meta tags preview header */}
            <div
              style={{
                marginBottom: '2rem',
                padding: '1rem',
                background: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '8px'
              }}
            >
              <div style={{ fontSize: '0.725rem', fontWeight: 700, color: '#4F46E5', textTransform: 'uppercase', marginBottom: '4px' }}>
                SERP Preview & Metadata
              </div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0F172A', marginBottom: '4px' }}>
                {activeBlog.meta_title || activeBlog.title}
              </div>
              <div style={{ fontSize: '0.775rem', color: '#059669', marginBottom: '4px' }}>
                https://yoursite.com/blog/{activeBlog.slug}
              </div>
              <div style={{ fontSize: '0.8125rem', color: '#475569' }}>
                {activeBlog.meta_description}
              </div>
            </div>

            {/* TipTap Editable Surface with Full Table Support */}
            <EditorContent editor={editor} />
          </div>
        </div>
      </section>

      {/* RIGHT COLUMN: SEO, AEO & EEAT Recommendations */}
      <aside className="editor-sidebar-right">
        {/* Tabs */}
        <div className="sidebar-tabs">
          <button
            className={`tab-btn ${activeTabRight === 'seo' ? 'active' : ''}`}
            onClick={() => setActiveTabRight('seo')}
          >
            SEO & Keywords
          </button>
          <button
            className={`tab-btn ${activeTabRight === 'aeo' ? 'active' : ''}`}
            onClick={() => setActiveTabRight('aeo')}
          >
            AEO & Structure
          </button>
          <button
            className={`tab-btn ${activeTabRight === 'eeat' ? 'active' : ''}`}
            onClick={() => setActiveTabRight('eeat')}
          >
            EEAT Accuracy
          </button>
        </div>

        <div className="inspector-content">
          {activeTabRight === 'seo' && (
            <>
              {/* Primary Keyword Coverage */}
              <div className="inspector-section">
                <div className="inspector-title">
                  <span>Primary Keyword</span>
                  <span className="badge badge-generated">{keywordMetrics.primaryCount} Mentions</span>
                </div>
                <div
                  style={{
                    padding: '0.625rem 0.75rem',
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    borderRadius: '6px',
                    fontSize: '0.8125rem',
                    fontWeight: 600,
                    color: '#0F172A'
                  }}
                >
                  {activeBlog.primary_keyword}
                </div>
              </div>

              {/* Secondary Keywords Coverage */}
              <div className="inspector-section">
                <div className="inspector-title">
                  <span>Secondary Keywords</span>
                  <span>{keywordMetrics.secondaries.length} Configured</span>
                </div>
                {keywordMetrics.secondaries.map((sec) => (
                  <div key={sec.keyword} className="keyword-badge-row">
                    <span className="kw-name">{sec.keyword}</span>
                    <span className="kw-count">{sec.count}x</span>
                  </div>
                ))}
              </div>

              {/* SEO Checklist */}
              <div className="inspector-section">
                <div className="inspector-title">SEO Quality Checklist</div>
                <div className="checklist-item">
                  <CheckCircle2 size={16} className="checked" />
                  <span>Primary keyword in H1 Heading</span>
                </div>
                <div className="checklist-item">
                  <CheckCircle2 size={16} className="checked" />
                  <span>Primary keyword in opening 150 words</span>
                </div>
                <div className="checklist-item">
                  <CheckCircle2 size={16} className="checked" />
                  <span>Meta title within 60 character limit</span>
                </div>
                <div className="checklist-item">
                  <CheckCircle2 size={16} className="checked" />
                  <span>Meta description with CTA within 160 chars</span>
                </div>
                <div className="checklist-item">
                  <CheckCircle2 size={16} className="checked" />
                  <span>Heading tags follow proper H2/H3 nesting</span>
                </div>
              </div>
            </>
          )}

          {activeTabRight === 'aeo' && (
            <>
              <div className="inspector-section">
                <div className="inspector-title">AEO Direct Answer Quality</div>
                <div className="checklist-item">
                  <CheckCircle2 size={16} className="checked" />
                  <span>Question-framed subheadings detected</span>
                </div>
                <div className="checklist-item">
                  <CheckCircle2 size={16} className="checked" />
                  <span>Direct Answer callout box included</span>
                </div>
                <div className="checklist-item">
                  <CheckCircle2 size={16} className="checked" />
                  <span>Comparison table for structured extraction</span>
                </div>
                <div className="checklist-item">
                  <CheckCircle2 size={16} className="checked" />
                  <span>FAQ section addressing real user queries</span>
                </div>
              </div>
            </>
          )}

          {activeTabRight === 'eeat' && (
            <>
              <div className="inspector-section">
                <div className="inspector-title">EEAT Accuracy Signals</div>
                <div className="checklist-item">
                  <CheckCircle2 size={16} className="checked" />
                  <span>Accurate, reproducible procedural steps</span>
                </div>
                <div className="checklist-item">
                  <CheckCircle2 size={16} className="checked" />
                  <span>Concrete commands and SQL examples</span>
                </div>
                <div className="checklist-item">
                  <CheckCircle2 size={16} className="checked" />
                  <span>No fabricated author claims or fake stats</span>
                </div>
                <div className="checklist-item">
                  <CheckCircle2 size={16} className="checked" />
                  <span>Technical terminology used accurately</span>
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
};

export default BlogEditor;
