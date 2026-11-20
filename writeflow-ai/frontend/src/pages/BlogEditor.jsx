import React, { useState, useEffect, useRef } from 'react';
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
  CheckCircle2,
  Table,
  Link2,
  ExternalLink,
  HelpCircle,
  Target,
  ShieldCheck,
  Loader2,
  RefreshCw,
  Sliders
} from 'lucide-react';
import { useBlog } from '../context/BlogContext';
import { markdownToHtml } from '../utils/markdownUtils';
import { exportTableToPng } from '../utils/tableExportUtils';
import BlogQualityAnalyzer from '../components/BlogQualityAnalyzer';

const BlogEditor = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    blogs,
    currentBlog,
    setCurrentBlog,
    updateBlog,
    deleteBlog,
    showToast,
    analyzeBlog,
    improveSection,
    getBlogAudit,
    saveBlogAudit
  } = useBlog();

  const articleRef = useRef(null);

  // Find active blog by id from URL or fallback to currentBlog or first blog
  const activeBlog = (id ? blogs.find((b) => b.id === id) : currentBlog) || blogs[0] || null;

  // Local editing states
  const [isEditing, setIsEditing] = useState(false);
  const [editableTitle, setEditableTitle] = useState('');
  const [editableContent, setEditableContent] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [showSerpPreview, setShowSerpPreview] = useState(true);

  // Quality & SEO Analysis State
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStepText, setAnalysisStepText] = useState('');
  const [auditError, setAuditError] = useState(null);
  const [activeAudit, setActiveAudit] = useState(null);

  // Sync state when activeBlog changes
  useEffect(() => {
    if (activeBlog) {
      setEditableTitle(activeBlog.title || '');
      setEditableContent(activeBlog.content_markdown || '');
      if (currentBlog?.id !== activeBlog.id) {
        setCurrentBlog(activeBlog);
      }
      if (getBlogAudit && activeBlog.id) {
        setActiveAudit(getBlogAudit(activeBlog.id));
      }
    }
  }, [activeBlog, currentBlog, setCurrentBlog, getBlogAudit]);

  // Attach interactive "Export Table as PNG" button to rendered tables in DOM
  useEffect(() => {
    if (articleRef.current && !isEditing) {
      const wrappers = articleRef.current.querySelectorAll('.table-responsive-wrapper');
      wrappers.forEach((wrapper, idx) => {
        if (!wrapper.querySelector('.table-png-export-btn')) {
          const btn = document.createElement('button');
          btn.className = 'table-png-export-btn';
          btn.type = 'button';
          btn.innerHTML = '📸 Export Table as PNG';
          btn.style.cssText =
            'display: inline-flex; align-items: center; gap: 5px; font-size: 0.74rem; font-weight: 600; padding: 4px 10px; margin-bottom: 8px; background: #231B17; color: #FFFFFF; border: none; border-radius: 4px; cursor: pointer; transition: opacity 0.15s; box-shadow: 0 1px 3px rgba(0,0,0,0.12);';
          btn.onmouseover = () => {
            btn.style.opacity = '0.85';
          };
          btn.onmouseout = () => {
            btn.style.opacity = '1';
          };
          btn.onclick = (e) => {
            e.preventDefault();
            const tbl = wrapper.querySelector('table');
            if (tbl) {
              exportTableToPng(tbl, `${activeBlog?.slug || 'table'}-comparison-${idx + 1}`);
              if (showToast) showToast('Table exported as high-resolution PNG image!', 'success');
            }
          };
          wrapper.insertBefore(btn, wrapper.firstChild);
        }
      });
    }
  }, [activeBlog?.content_markdown, isEditing, showToast]);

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

  // Derive counts & word count target analysis
  const currentWordCount = (isEditing ? editableContent : activeBlog.content_markdown || '')
    .split(/\s+/)
    .filter(Boolean).length;
  const readTimeMin = Math.ceil(currentWordCount / 200) || 1;

  // Calculate target comparison
  const desiredWordsMatch = String(activeBlog.desired_word_count || '').match(/\d+/);
  const targetWords = desiredWordsMatch ? parseInt(desiredWordsMatch[0], 10) : 1200;
  const ratio = Math.round((currentWordCount / targetWords) * 100);
  const isWithinTolerance = ratio >= 85 && ratio <= 125;

  const hasTables = (activeBlog.content_markdown || '').includes('|---');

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
    const textContent = `${editableTitle || activeBlog.title}\n\nPrimary Keyword: ${activeBlog.primary_keyword}\nTarget: ${activeBlog.desired_word_count || '1200 words'}\nActual Words: ${currentWordCount}\n\n${editableContent || activeBlog.content_markdown}`;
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

  // 4. Export Table as PNG (from toolbar button)
  const handleExportFirstTable = () => {
    if (articleRef.current) {
      const table = articleRef.current.querySelector('table');
      if (table) {
        exportTableToPng(table, `${activeBlog.slug || 'table'}-comparison`);
        showToast('Table exported as high-resolution PNG image!', 'success');
      } else {
        showToast('No table found in this article to export.', 'info');
      }
    }
  };

  // 5. Save Edited Content
  const handleSaveEdit = () => {
    updateBlog(activeBlog.id, {
      title: editableTitle,
      content_markdown: editableContent,
      word_count: currentWordCount,
      current_status: 'Ready'
    });
    setIsEditing(false);
    showToast('Changes saved successfully!', 'success');
  };

  // 6. Delete Blog
  const handleDeleteThisBlog = () => {
    if (window.confirm(`Are you sure you want to delete "${activeBlog.title}"?`)) {
      deleteBlog(activeBlog.id);
      navigate('/');
    }
  };

  // 7. Copy Quick Answer Snippet
  const handleCopyQuickAnswer = () => {
    if (activeBlog.quick_answer) {
      navigator.clipboard.writeText(activeBlog.quick_answer);
      setCopiedSnippet(true);
      showToast('Quick Answer snippet copied to clipboard!', 'success');
      setTimeout(() => setCopiedSnippet(false), 2000);
    }
  };

  // 8. Run Blog Quality & SEO Analysis
  const handleRunAnalysis = async (previousAudit = null) => {
    setIsAnalyzing(true);
    setAuditError(null);

    const steps = [
      'Evaluating Google E-E-A-T signals & factual transparency...',
      'Auditing Answer Engine Optimization (AEO) & snippet readiness...',
      'Checking On-Page SEO hierarchy, search intent & keywords...',
      'Assessing Helpful Content standards, depth & structure...',
      'Calculating readability cadence & prioritizing action items...'
    ];

    setAnalysisStepText(steps[0]);
    let stepIdx = 0;
    const interval = setInterval(() => {
      stepIdx = (stepIdx + 1) % steps.length;
      setAnalysisStepText(steps[stepIdx]);
    }, 2200);

    try {
      const auditResult = await analyzeBlog(
        {
          id: activeBlog.id,
          content: isEditing ? editableContent : activeBlog.content_markdown,
          title: editableTitle || activeBlog.title,
          topic: activeBlog.topic || activeBlog.title,
          primaryKeyword: activeBlog.primary_keyword,
          secondaryKeywords: activeBlog.secondary_keywords || [],
          searchIntent: activeBlog.search_intent || 'Informational',
          targetAudience: activeBlog.target_audience || 'General Readers',
          writingTone: activeBlog.writing_tone || 'Conversational',
          language: activeBlog.language || 'English',
          metaTitle: activeBlog.meta_title,
          metaDescription: activeBlog.meta_description,
          slug: activeBlog.slug
        },
        previousAudit
      );

      clearInterval(interval);
      setActiveAudit(auditResult);
      if (saveBlogAudit && activeBlog.id) {
        saveBlogAudit(activeBlog.id, auditResult);
      }
      showToast('Blog quality audit completed successfully!', 'success');
    } catch (err) {
      clearInterval(interval);
      setAuditError(err.message || 'Failed to analyze blog. Please check your connection and try again.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  // 9. Handle Section Fix
  const handleApplySectionFix = async (fixRequest) => {
    // If requesting text generation
    if (!fixRequest.applyImmediate) {
      const fullText = isEditing ? editableContent : (activeBlog?.content_markdown || '');
      let focusedSection = '';

      if (fixRequest.sectionTitle && fullText) {
        const cleanTitle = fixRequest.sectionTitle.replace(/^\d+[\.\)]\s*/, '').trim();
        const escapedTitle = cleanTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const escapedFull = fixRequest.sectionTitle.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const sectionMatch = fullText.match(
          new RegExp(`(#{2,4}\\s+(?:\\d+[\\.\\)]\\s+)?(?:${escapedTitle}|${escapedFull})[^\\n]*\\n)([\\s\\S]*?)(?=\\n#{2,3}\\s+|$)`, 'i')
        );
        if (sectionMatch) {
          focusedSection = sectionMatch[0].trim();
        }
      }

      return improveSection({
        sectionTitle: fixRequest.sectionTitle,
        issue: fixRequest.issue,
        recommendation: fixRequest.recommendation,
        example: fixRequest.example,
        originalSection: focusedSection || fullText,
        topic: activeBlog?.topic || activeBlog?.title,
        primaryKeyword: activeBlog?.primary_keyword,
        writingTone: activeBlog?.writing_tone || 'Conversational',
        language: activeBlog?.language || 'English'
      });
    }

    // If applying accepted fix to article
    if (fixRequest.applyImmediate && fixRequest.improvedText) {
      const currentText = isEditing ? editableContent : (activeBlog?.content_markdown || '');
      const sectionHeading = fixRequest.sectionTitle ? fixRequest.sectionTitle.trim() : '';

      let updatedText = currentText;

      // Match with or without number prefixes (e.g. "5. SiteGround" vs "SiteGround")
      const cleanTitle = sectionHeading.replace(/^\d+[\.\)]\s*/, '').trim();
      const escapedTitle = cleanTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const escapedFull = sectionHeading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const headingRegex = new RegExp(`(#{2,4}\\s+(?:\\d+[\\.\\)]\\s+)?(?:${escapedTitle}|${escapedFull})[^\\n]*\\n)([\\s\\S]*?)(?=\\n#{2,3}\\s+|$)`, 'i');

      if (headingRegex.test(currentText)) {
        updatedText = currentText.replace(headingRegex, `${fixRequest.improvedText.trim()}\n\n`);
      } else {
        // Place before Conclusion or at the end
        const concMatch = updatedText.match(/\n(#{2}\s+(?:Conclusion|Wrapping\s+Up|Summary))/i);
        if (concMatch && concMatch.index) {
          updatedText = updatedText.substring(0, concMatch.index) + `\n\n${fixRequest.improvedText.trim()}\n\n` + updatedText.substring(concMatch.index);
        } else {
          updatedText = `${currentText}\n\n${fixRequest.improvedText.trim()}`;
        }
      }

      if (isEditing) {
        setEditableContent(updatedText);
      }

      updateBlog(activeBlog.id, {
        content_markdown: updatedText,
        word_count: updatedText.split(/\s+/).filter(Boolean).length
      });

      showToast('Section successfully updated in article! Click "Re-analyze Blog" to see your new score.', 'success');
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
            <span>Download TXT</span>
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

          {/* Optional Table PNG Export Toolbar Button */}
          {hasTables && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleExportFirstTable}
              title="Export primary comparison table as high-resolution PNG image"
              style={{ display: 'flex', alignItems: 'center', gap: '5px' }}
            >
              <Table size={14} color="#9D4221" />
              <span>Export Table PNG</span>
            </button>
          )}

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

      {/* Enhanced Metrics & Word Count Control Banner */}
      <div
        className="card"
        style={{
          marginBottom: '1.75rem',
          padding: '1.25rem 1.5rem',
          background: '#FDFBF7',
          border: '1px solid #E8DFD5'
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: '1.25rem',
            alignItems: 'center'
          }}
        >
          {/* Actual vs Target Word Count */}
          <div>
            <div
              style={{
                fontSize: '0.725rem',
                fontWeight: 600,
                color: '#786B63',
                textTransform: 'uppercase',
                letterSpacing: '0.04em'
              }}
            >
              Generated Word Count
            </div>
            <div
              style={{
                fontSize: '1.35rem',
                fontWeight: 700,
                color: '#231B17',
                fontFamily: 'JetBrains Mono, monospace',
                marginTop: '2px'
              }}
            >
              {currentWordCount.toLocaleString()} words
            </div>
            <div style={{ fontSize: '0.725rem', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ color: '#786B63' }}>Target: {activeBlog.desired_word_count || '1200 words'}</span>
              <span
                style={{
                  fontSize: '0.675rem',
                  fontWeight: 600,
                  padding: '1px 5px',
                  borderRadius: '3px',
                  background: isWithinTolerance ? '#DCFCE7' : '#FEF3C7',
                  color: isWithinTolerance ? '#166534' : '#92400E'
                }}
              >
                {ratio}% of target
              </span>
            </div>
          </div>

          {/* Estimated Read Time */}
          <div>
            <div
              style={{
                fontSize: '0.725rem',
                fontWeight: 600,
                color: '#786B63',
                textTransform: 'uppercase',
                letterSpacing: '0.04em'
              }}
            >
              Estimated Read Time
            </div>
            <div
              style={{
                fontSize: '1.15rem',
                fontWeight: 700,
                color: '#8A4B29',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                marginTop: '4px'
              }}
            >
              <Clock size={16} />
              <span>~{readTimeMin} min read</span>
            </div>
            <div style={{ fontSize: '0.725rem', color: '#786B63', marginTop: '3px' }}>
              Standard 200 wpm reading pace
            </div>
          </div>

          {/* Primary Keyword & Search Intent */}
          <div>
            <div
              style={{
                fontSize: '0.725rem',
                fontWeight: 600,
                color: '#786B63',
                textTransform: 'uppercase',
                letterSpacing: '0.04em'
              }}
            >
              SEO Target &amp; Intent
            </div>
            <div style={{ marginTop: '4px', display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
              <span className="badge badge-primary">{activeBlog.primary_keyword}</span>
              {activeBlog.search_intent && (
                <span className="badge badge-secondary">{activeBlog.search_intent}</span>
              )}
            </div>
          </div>

          {/* Tone & Brand */}
          <div>
            <div
              style={{
                fontSize: '0.725rem',
                fontWeight: 600,
                color: '#786B63',
                textTransform: 'uppercase',
                letterSpacing: '0.04em'
              }}
            >
              Tone &amp; Audience
            </div>
            <div style={{ fontSize: '0.825rem', fontWeight: 600, color: '#483D36', marginTop: '4px' }}>
              {activeBlog.writing_tone || 'Conversational'} • {activeBlog.target_audience || 'General'}
            </div>
            {activeBlog.brand_name && (
              <div style={{ fontSize: '0.725rem', color: '#9D4221', marginTop: '2px', fontWeight: 500 }}>
                Brand: {activeBlog.brand_name}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Enhanced SERP Google Search Snippet & Advanced Strategy Preview */}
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
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.85rem',
              fontWeight: 700,
              color: '#231B17'
            }}
          >
            <Search size={15} color="#9D4221" />
            <span>SERP Meta &amp; Content Architecture Preview</span>
          </div>
          <span style={{ fontSize: '0.75rem', color: '#9D4221', fontWeight: 600 }}>
            {showSerpPreview ? 'Hide Details' : 'Show Details'}
          </span>
        </div>

        {showSerpPreview && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* SERP Search Preview Box */}
            <div
              style={{
                background: '#FAF7F2',
                padding: '1rem',
                borderRadius: '8px',
                border: '1px solid #E8DFD5'
              }}
            >
              <div
                style={{
                  fontSize: '0.8rem',
                  color: '#483D36',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  marginBottom: '2px'
                }}
              >
                <Globe size={13} color="#786B63" />
                <span>https://writeflow.ai/blog/{activeBlog.slug || 'article'}</span>
              </div>
              <div
                style={{
                  fontSize: '1.1rem',
                  fontWeight: 600,
                  color: '#1A0DAB',
                  marginBottom: '4px',
                  lineHeight: 1.3
                }}
              >
                {activeBlog.meta_title || activeBlog.title}
              </div>
              <div style={{ fontSize: '0.825rem', color: '#4D5156', lineHeight: 1.45 }}>
                {activeBlog.meta_description ||
                  `Complete guide explaining ${activeBlog.primary_keyword}. Includes comparative analysis, step-by-step instructions, and key FAQs.`}
              </div>
            </div>

            {/* Quick Answer / Featured Snippet Box (if available) */}
            {activeBlog.quick_answer && (
              <div
                style={{
                  background: '#F0FDF4',
                  border: '1px solid #BBF7D0',
                  borderRadius: '8px',
                  padding: '0.9rem 1.1rem'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '4px'
                  }}
                >
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#166534', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <Sparkles size={14} color="#166534" />
                    <span>Featured Snippet / Quick Answer Box (Google Position Zero)</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyQuickAnswer}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#166534',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    {copiedSnippet ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedSnippet ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <div style={{ fontSize: '0.84rem', color: '#14532D', lineHeight: 1.45 }}>
                  {activeBlog.quick_answer}
                </div>
              </div>
            )}

            {/* Internal & External Link Suggestions (if available) */}
            {((Array.isArray(activeBlog.internal_link_suggestions) && activeBlog.internal_link_suggestions.length > 0) ||
              (Array.isArray(activeBlog.external_source_suggestions) && activeBlog.external_source_suggestions.length > 0)) && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                  gap: '0.85rem'
                }}
              >
                {/* Internal Links */}
                {Array.isArray(activeBlog.internal_link_suggestions) && activeBlog.internal_link_suggestions.length > 0 && (
                  <div
                    style={{
                      padding: '0.85rem',
                      background: '#FAF7F2',
                      borderRadius: '8px',
                      border: '1px solid #E8DFD5'
                    }}
                  >
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#231B17', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '6px' }}>
                      <Link2 size={13} color="#9D4221" />
                      <span>Internal Link Opportunities</span>
                    </div>
                    <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.78rem', color: '#483D36', lineHeight: 1.45 }}>
                      {activeBlog.internal_link_suggestions.map((link, idx) => (
                        <li key={idx}>
                          <strong>"{link.anchor_text}":</strong> {link.suggested_topic}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* External Sources */}
                {Array.isArray(activeBlog.external_source_suggestions) && activeBlog.external_source_suggestions.length > 0 && (
                  <div
                    style={{
                      padding: '0.85rem',
                      background: '#FAF7F2',
                      borderRadius: '8px',
                      border: '1px solid #E8DFD5'
                    }}
                  >
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#231B17', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '6px' }}>
                      <ExternalLink size={13} color="#9D4221" />
                      <span>Authoritative Reference Sources</span>
                    </div>
                    <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.78rem', color: '#483D36', lineHeight: 1.45 }}>
                      {activeBlog.external_source_suggestions.map((src, idx) => (
                        <li key={idx}>
                          <strong>{src.source_name}:</strong> {src.reference_purpose}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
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
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '1.25rem',
                paddingBottom: '0.75rem',
                borderBottom: '1px solid #F2ECE4'
              }}
            >
              <span className="badge badge-warning">Editing Mode Active</span>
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
                style={{
                  fontFamily: 'JetBrains Mono, monospace',
                  fontSize: '0.9rem',
                  lineHeight: 1.6
                }}
              />
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '0.75rem',
                marginTop: '1rem'
              }}
            >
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
            ref={articleRef}
            className="ProseMirror"
            dangerouslySetInnerHTML={{
              __html: markdownToHtml(activeBlog.content_markdown || '')
            }}
          />
        )}
      </div>

      {/* 5. NEW: Blog Quality & SEO Analyzer Entry Point */}
      {auditError && (
        <div
          style={{
            marginTop: '1.5rem',
            padding: '1rem 1.25rem',
            background: '#FEF2F2',
            border: '1px solid #FCA5A5',
            borderRadius: '10px',
            color: '#991B1B',
            fontSize: '0.88rem'
          }}
        >
          <strong>Analysis Error:</strong> {auditError}
          <div style={{ marginTop: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => handleRunAnalysis(activeAudit)}
            >
              Try Again
            </button>
          </div>
        </div>
      )}

      {isAnalyzing ? (
        /* Loading State */
        <div
          className="card"
          style={{
            marginTop: '2rem',
            padding: '3rem 2rem',
            textAlign: 'center',
            background: '#FFFFFF',
            border: '1.5px solid #E8DFD5',
            borderRadius: '14px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.03)'
          }}
        >
          <Loader2 size={38} className="spin" color="#9D4221" style={{ margin: '0 auto 1rem auto' }} />
          <h3 style={{ margin: '0 0 0.4rem 0', color: '#231B17', fontSize: '1.3rem' }}>
            Auditing Blog Quality &amp; SEO...
          </h3>
          <p style={{ margin: '0 0 1.25rem 0', fontSize: '0.88rem', color: '#786B63' }}>
            Evaluating your article against Google's E-E-A-T principles, AEO standards, and on-page optimization.
          </p>
          <div
            style={{
              display: 'inline-block',
              padding: '6px 14px',
              borderRadius: '999px',
              background: '#FAF2ED',
              border: '1px solid #F3DDD3',
              fontSize: '0.8rem',
              color: '#8A4B29',
              fontWeight: 600
            }}
          >
            {analysisStepText}
          </div>
        </div>
      ) : activeAudit ? (
        /* Rendered Detailed Audit Dashboard */
        <BlogQualityAnalyzer
          auditData={activeAudit}
          onReanalyze={() => handleRunAnalysis(activeAudit)}
          isReanalyzing={isAnalyzing}
          onApplySectionFix={handleApplySectionFix}
          currentBlog={activeBlog}
        />
      ) : (
        /* "Analyze My Blog" Prominent Button Below Generated Article */
        <div
          className="card"
          style={{
            marginTop: '2.5rem',
            padding: '2.5rem 2rem',
            textAlign: 'center',
            background: '#FAF7F2',
            border: '1.5px dashed #D4A373',
            borderRadius: '14px'
          }}
        >
          <div style={{ maxWidth: '580px', margin: '0 auto' }}>
            <div
              style={{
                width: '52px',
                height: '52px',
                borderRadius: '50%',
                background: '#FBF4F0',
                border: '1px solid #F3DDD3',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 0.85rem auto'
              }}
            >
              <ShieldCheck size={26} color="#9D4221" />
            </div>
            <h3 style={{ margin: '0 0 0.35rem 0', color: '#231B17', fontSize: '1.35rem' }}>
              Analyze My Blog
            </h3>
            <p style={{ margin: '0 0 1.5rem 0', fontSize: '0.9rem', color: '#786B63', lineHeight: 1.45 }}>
              Check SEO, E-E-A-T, AEO and content quality.
            </p>
            <button
              type="button"
              onClick={() => handleRunAnalysis(null)}
              className="btn btn-primary btn-lg"
              style={{
                padding: '0.95rem 2.2rem',
                fontSize: '1.05rem',
                fontWeight: 700,
                boxShadow: '0 4px 16px rgba(157, 66, 33, 0.3)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                cursor: 'pointer'
              }}
            >
              <Sparkles size={18} />
              <span>Analyze My Blog</span>
            </button>
            <div style={{ fontSize: '0.76rem', color: '#8A4B29', marginTop: '0.85rem', fontWeight: 500 }}>
              Evaluates 25+ criteria: Experience, Technical Accuracy, Direct Answers, Keyword Intent, and Structure.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BlogEditor;
