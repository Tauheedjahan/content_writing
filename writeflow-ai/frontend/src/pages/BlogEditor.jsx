import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Copy,
  Download,
  Edit3,
  Check,
  Save,
  FileText,
  Clock,
  Sparkles,
  Search,
  Globe,
  Share2,
  Trash2,
  Eye,
  CheckCircle2
} from 'lucide-react';
import { useBlog } from '../context/BlogContext';
import { markdownToHtml } from '../utils/markdownUtils';

const BlogEditor = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { blogs, currentBlog, setCurrentBlog, updateBlog, deleteBlog, showToast } = useBlog();

  // Find active blog by id from URL or fallback to currentBlog or first blog
  const activeBlog = (id ? blogs.find((b) => b.id === id) : currentBlog) || blogs[0] || null;

  // Local editing states
  const [isEditing, setIsEditing] = useState(false);
  const [editableTitle, setEditableTitle] = useState('');
  const [editableContent, setEditableContent] = useState('');
  const [copied, setCopied] = useState(false);
  const [showSerpPreview, setShowSerpPreview] = useState(true);

  // Sync state when activeBlog changes
  useEffect(() => {
    if (activeBlog) {
      setEditableTitle(activeBlog.title || '');
      setEditableContent(activeBlog.content_markdown || '');
      if (currentBlog?.id !== activeBlog.id) {
        setCurrentBlog(activeBlog);
      }
    }
  }, [activeBlog, currentBlog, setCurrentBlog]);

  if (!activeBlog) {
    return (
      <div className="page-content" style={{ maxWidth: '900px' }}>
        <div className="card empty-state">
          <div className="empty-icon">
            <FileText size={26} />
          </div>
          <h4>No blog selected</h4>
          <p>Please select an existing blog from history or generate a new one.</p>
          <Link to="/" className="btn btn-primary">
            <span>Go to Blog Generator</span>
          </Link>
        </div>
      </div>
    );
  }

  // Derive counts
  const currentWordCount = (isEditing ? editableContent : activeBlog.content_markdown || '')
    .split(/\s+/)
    .filter(Boolean).length;
  const readTimeMin = Math.ceil(currentWordCount / 200) || 1;

  // 1. Copy Blog Function
  const handleCopyBlog = () => {
    const textToCopy = isEditing ? editableContent : activeBlog.content_markdown;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    showToast('Full formatted blog copied to clipboard!', 'success');
    setTimeout(() => setCopied(false), 2200);
  };

  // 2. Download as TXT Function
  const handleDownloadTxt = () => {
    const textContent = `${editableTitle || activeBlog.title}\n\nPrimary Keyword: ${activeBlog.primary_keyword}\nWord Count: ${currentWordCount}\n\n${editableContent || activeBlog.content_markdown}`;
    const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeBlog.slug || 'writeflow-blog'}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Blog downloaded as TXT file!', 'success');
  };

  // 3. Download as Markdown Function
  const handleDownloadMd = () => {
    const mdContent = editableContent || activeBlog.content_markdown;
    const blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeBlog.slug || 'writeflow-blog'}.md`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Blog downloaded as Markdown (.md) with tables intact!', 'success');
  };

  // 4. Save Edited Content
  const handleSaveEdit = () => {
    updateBlog(activeBlog.id, {
      title: editableTitle,
      content_markdown: editableContent,
      word_count: currentWordCount,
      current_status: 'Ready'
    });
    setIsEditing(false);
  };

  // 5. Delete Blog
  const handleDeleteThisBlog = () => {
    if (window.confirm(`Are you sure you want to delete "${activeBlog.title}"?`)) {
      deleteBlog(activeBlog.id);
      navigate('/');
    }
  };

  return (
    <div className="page-content" style={{ maxWidth: '1060px' }}>
      {/* Top Navigation & Action Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem'
        }}
      >
        {/* Back to Generator Button */}
        <button
          type="button"
          onClick={() => navigate('/')}
          className="btn btn-subtle btn-sm"
          style={{ display: 'flex', alignItems: 'center', gap: '5px' }}
        >
          <ArrowLeft size={14} />
          <span>Back to Generator</span>
        </button>

        {/* Action Buttons Group */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          {/* Copy Blog */}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleCopyBlog}
            title="Copy formatted blog content"
          >
            {copied ? <Check size={14} color="#2E7D32" /> : <Copy size={14} />}
            <span>{copied ? 'Copied!' : 'Copy Blog'}</span>
          </button>

          {/* Download as TXT */}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleDownloadTxt}
            title="Download plain text file"
          >
            <Download size={14} />
            <span>Download as TXT</span>
          </button>

          {/* Download as Markdown (.md) */}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleDownloadMd}
            title="Download formatted Markdown file"
          >
            <Download size={14} />
            <span>Download MD</span>
          </button>

          {/* Edit Content Toggle */}
          {isEditing ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleSaveEdit}
            >
              <Save size={14} />
              <span>Save Changes</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setIsEditing(true)}
            >
              <Edit3 size={14} />
              <span>Edit Content</span>
            </button>
          )}

          {/* Delete Action */}
          <button
            type="button"
            className="btn btn-subtle btn-sm"
            style={{ color: '#C53030' }}
            onClick={handleDeleteThisBlog}
            title="Delete this blog"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* Metrics Banner */}
      <div
        className="card"
        style={{
          marginBottom: '1.75rem',
          padding: '1rem 1.5rem',
          background: '#FDFBF7',
          border: '1px solid #E8DFD5'
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '1.25rem',
            alignItems: 'center'
          }}
        >
          <div>
            <div style={{ fontSize: '0.725rem', fontWeight: 600, color: '#786B63', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Word Count
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#231B17', fontFamily: 'JetBrains Mono, monospace' }}>
              {currentWordCount.toLocaleString()} words
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.725rem', fontWeight: 600, color: '#786B63', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Estimated Read Time
            </div>
            <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#8A4B29', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <Clock size={16} />
              <span>~{readTimeMin} min read</span>
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.725rem', fontWeight: 600, color: '#786B63', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Primary Keyword
            </div>
            <div style={{ marginTop: '3px' }}>
              <span className="badge badge-primary">
                {activeBlog.primary_keyword}
              </span>
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.725rem', fontWeight: 600, color: '#786B63', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Tone &amp; Audience
            </div>
            <div style={{ fontSize: '0.825rem', fontWeight: 600, color: '#483D36', marginTop: '3px' }}>
              {activeBlog.writing_tone || 'Conversational'} • {activeBlog.target_audience || 'General'}
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible SERP Google Search Snippet Preview */}
      <div
        className="card"
        style={{
          marginBottom: '1.75rem',
          padding: '1.25rem',
          background: '#FFFFFF',
          border: '1px solid #E8DFD5'
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '0.75rem',
            cursor: 'pointer'
          }}
          onClick={() => setShowSerpPreview(!showSerpPreview)}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', fontWeight: 700, color: '#231B17' }}>
            <Search size={15} color="#9D4221" />
            <span>SERP Meta Snippet Preview</span>
          </div>
          <span style={{ fontSize: '0.75rem', color: '#9D4221', fontWeight: 600 }}>
            {showSerpPreview ? 'Hide Snippet' : 'Show Snippet'}
          </span>
        </div>

        {showSerpPreview && (
          <div
            style={{
              background: '#FAF7F2',
              padding: '1rem',
              borderRadius: '8px',
              border: '1px solid #E8DFD5'
            }}
          >
            <div style={{ fontSize: '0.8rem', color: '#483D36', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
              <Globe size={13} color="#786B63" />
              <span>https://writeflow.ai/blog/{activeBlog.slug || 'article'}</span>
            </div>
            <div style={{ fontSize: '1.1rem', fontWeight: 600, color: '#1A0DAB', marginBottom: '4px', lineHeight: 1.3 }}>
              {activeBlog.meta_title || activeBlog.title}
            </div>
            <div style={{ fontSize: '0.825rem', color: '#4D5156', lineHeight: 1.45 }}>
              {activeBlog.meta_description ||
                `Complete guide explaining ${activeBlog.primary_keyword}. Includes comparative analysis, step-by-step instructions, and key FAQs.`}
            </div>
          </div>
        )}
      </div>

      {/* Main Document Content Card */}
      <div
        className="card"
        style={{
          padding: '2.5rem 3rem',
          background: '#FFFFFF',
          border: '1px solid #E8DFD5',
          boxShadow: '0 4px 20px rgba(40, 25, 15, 0.05)',
          minHeight: '800px'
        }}
      >
        {isEditing ? (
          /* Editable Mode */
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #F2ECE4' }}>
              <span className="badge badge-warning">
                Editing Mode Active
              </span>
              <button
                type="button"
                className="btn btn-subtle btn-sm"
                onClick={() => setIsEditing(false)}
              >
                Cancel
              </button>
            </div>

            <div className="form-group">
              <label>Blog Title</label>
              <input
                type="text"
                className="form-control"
                value={editableTitle}
                onChange={(e) => setEditableTitle(e.target.value)}
                style={{ fontSize: '1.25rem', fontWeight: 700 }}
              />
            </div>

            <div className="form-group">
              <label>Markdown Content (Includes headings, lists, tables, and FAQs)</label>
              <textarea
                className="form-control"
                rows={28}
                value={editableContent}
                onChange={(e) => setEditableContent(e.target.value)}
                style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.9rem', lineHeight: 1.6 }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsEditing(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSaveEdit}
              >
                <Save size={16} />
                <span>Save Changes</span>
              </button>
            </div>
          </div>
        ) : (
          /* Rendered Rich Reader Mode */
          <div
            className="ProseMirror"
            dangerouslySetInnerHTML={{
              __html: markdownToHtml(activeBlog.content_markdown || '')
            }}
          />
        )}
      </div>
    </div>
  );
};

export default BlogEditor;
