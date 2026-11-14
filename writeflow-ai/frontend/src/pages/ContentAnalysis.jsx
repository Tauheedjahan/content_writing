import React, { useState, useEffect } from 'react';
import {
  Search,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ShieldCheck,
  Cpu,
  BookOpen,
  RefreshCw,
  Loader2,
  FileEdit,
  ClipboardPaste
} from 'lucide-react';
import { useBlog } from '../context/BlogContext';
import { auditApi } from '../services/api';

const ContentAnalysis = () => {
  const { currentBlog, showToast } = useBlog();

  const [inputMode, setInputMode] = useState(currentBlog ? 'current' : 'custom');
  const [customText, setCustomText] = useState('');
  const [customKeyword, setCustomKeyword] = useState('');
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditData, setAuditData] = useState(null);
  const [activeCategory, setActiveCategory] = useState('all');

  const contentToAudit = inputMode === 'current'
    ? (currentBlog?.humanized_content || currentBlog?.current_content || currentBlog?.original_content || '')
    : customText;

  const keywordToAudit = inputMode === 'current'
    ? (currentBlog?.primary_keyword || 'Content Strategy')
    : customKeyword;

  const runAudit = async () => {
    if (!contentToAudit.trim()) {
      showToast('Please provide article content to audit.', 'error');
      return;
    }

    setIsAuditing(true);
    try {
      const res = await auditApi.analyze({
        content: contentToAudit,
        primaryKeyword: keywordToAudit,
        secondaryKeywords: currentBlog?.secondary_keywords || []
      });
      if (res && res.data) {
        setAuditData(res.data);
        showToast('Quality analysis complete!');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setIsAuditing(false);
    }
  };

  useEffect(() => {
    if (contentToAudit.trim() && !auditData) {
      runAudit();
    }
  }, [inputMode]);

  return (
    <div className="page-content" style={{ maxWidth: '1200px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2
            style={{
              fontFamily: 'Plus Jakarta Sans, sans-serif',
              fontSize: '1.65rem',
              fontWeight: 800,
              color: '#0F172A',
              letterSpacing: '-0.025em',
              margin: '0 0 0.35rem 0'
            }}
          >
            Content Quality Analysis
          </h2>
          <p style={{ color: '#475569', fontSize: '0.95rem', margin: 0 }}>
            Real-time multi-dimensional evaluation across SEO, AEO, EEAT, GEO, and Readability.
          </p>
        </div>

        {/* Source Mode Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ display: 'flex', background: '#F1F5F9', padding: '3px', borderRadius: '8px' }}>
            {currentBlog && (
              <button
                className={`btn btn-sm ${inputMode === 'current' ? 'btn-primary' : 'btn-subtle'}`}
                onClick={() => setInputMode('current')}
              >
                <FileEdit size={14} />
                <span>Active Draft</span>
              </button>
            )}
            <button
              className={`btn btn-sm ${inputMode === 'custom' ? 'btn-primary' : 'btn-subtle'}`}
              onClick={() => setInputMode('custom')}
            >
              <ClipboardPaste size={14} />
              <span>Paste Custom Text</span>
            </button>
          </div>

          <button
            className="btn btn-secondary btn-sm"
            onClick={runAudit}
            disabled={isAuditing || !contentToAudit.trim()}
          >
            <RefreshCw size={14} className={isAuditing ? 'animate-spin' : ''} />
            <span>Run Audit</span>
          </button>
        </div>
      </div>

      {/* Custom Textarea if in custom paste mode */}
      {inputMode === 'custom' && (
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 240px', gap: '1rem', marginBottom: '1rem' }}>
            <div>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '4px' }}>
                Paste Content to Analyze
              </label>
              <textarea
                className="form-control"
                rows={5}
                placeholder="Paste article content to analyze..."
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: '4px' }}>
                Target Primary Keyword
              </label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. Content Strategy"
                value={customKeyword}
                onChange={(e) => setCustomKeyword(e.target.value)}
                style={{ marginBottom: '1rem' }}
              />
              <button
                className="btn btn-primary w-full"
                onClick={runAudit}
                disabled={isAuditing || !customText.trim()}
              >
                {isAuditing ? <Loader2 size={16} className="animate-spin" /> : 'Audit Pasted Text'}
              </button>
            </div>
          </div>
        </div>
      )}

      {isAuditing && !auditData && (
        <div className="card" style={{ textAlign: 'center', padding: '4rem 1rem' }}>
          <Loader2 size={32} className="animate-spin text-muted" style={{ margin: '0 auto 1rem auto' }} />
          <h4 style={{ margin: '0 0 0.5rem 0' }}>Analyzing Article Architecture</h4>
          <p className="text-muted" style={{ fontSize: '0.875rem' }}>
            Evaluating entity clarity, snippet answerability, EEAT evidence, and readability metrics...
          </p>
        </div>
      )}

      {auditData && (
        <>
          {/* Category Tabs */}
          <div
            style={{
              display: 'flex',
              gap: '0.5rem',
              borderBottom: '1px solid #E2E8F0',
              paddingBottom: '0.5rem',
              marginBottom: '1.5rem',
              overflowX: 'auto'
            }}
          >
            {[
              { id: 'all', label: 'All Dimensions' },
              { id: 'seo', label: 'SEO Analysis' },
              { id: 'aeo', label: 'AEO Direct Answers' },
              { id: 'eeat', label: 'EEAT Authority' },
              { id: 'geo', label: 'GEO Citations' },
              { id: 'readability', label: 'Readability & Flow' }
            ].map((tab) => (
              <button
                key={tab.id}
                className={`btn btn-sm ${activeCategory === tab.id ? 'btn-primary' : 'btn-subtle'}`}
                onClick={() => setActiveCategory(tab.id)}
              >
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          {/* Actionable Suggestions Banner */}
          {auditData.actionableSuggestions && auditData.actionableSuggestions.length > 0 && (
            <div className="card" style={{ marginBottom: '1.5rem', borderLeft: '4px solid #4F46E5' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                <AlertCircle size={18} color="#4F46E5" />
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#0F172A' }}>
                  Actionable Editorial Recommendations ({auditData.actionableSuggestions.length})
                </h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
                {auditData.actionableSuggestions.map((sug, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '0.75rem 1rem',
                      background: '#F8FAFC',
                      borderRadius: '6px',
                      border: '1px solid #E2E8F0',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '0.5rem'
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                        <span className="badge badge-draft" style={{ fontWeight: 700 }}>{sug.category}</span>
                        <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#0F172A' }}>{sug.issue}</span>
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#475569' }}>{sug.action}</div>
                    </div>
                    <span className="badge badge-edited" style={{ fontSize: '0.7rem' }}>
                      {sug.severity || 'Notice'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Detailed Audit Dimensions Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.5rem' }}>
            {/* 1. SEO SECTION */}
            {(activeCategory === 'all' || activeCategory === 'seo') && (
              <div className="card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Search size={18} color="#4F46E5" />
                    <h3 className="card-title" style={{ fontSize: '1.05rem', margin: 0 }}>SEO Evaluation</h3>
                  </div>
                  <span className="badge badge-generated">{auditData.seo?.status || 'Active'}</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.825rem' }}>
                  <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>Primary Keyword Coverage</div>
                    <div style={{ color: '#475569' }}>{auditData.seo?.primaryKeywordCoverage}</div>
                  </div>

                  <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>Secondary Keyword Distribution</div>
                    <div style={{ color: '#475569' }}>
                      {(auditData.seo?.secondaryKeywords || []).join(' • ')}
                    </div>
                  </div>

                  <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>Heading Hierarchy & Meta Check</div>
                    <div style={{ color: '#475569' }}>{auditData.seo?.headingHierarchyCheck}</div>
                    <div style={{ color: '#64748B', fontSize: '0.75rem', marginTop: '2px' }}>{auditData.seo?.metaAssessment}</div>
                  </div>
                </div>
              </div>
            )}

            {/* 2. AEO SECTION */}
            {(activeCategory === 'all' || activeCategory === 'aeo') && (
              <div className="card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <HelpCircle size={18} color="#059669" />
                    <h3 className="card-title" style={{ fontSize: '1.05rem', margin: 0 }}>AEO Direct Answers</h3>
                  </div>
                  <span className="badge badge-humanized">{auditData.aeo?.status || 'Strong'}</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.825rem' }}>
                  <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>Question-Framed Headings</div>
                    <div style={{ color: '#475569' }}>
                      {auditData.aeo?.questionHeadingCount || 3} direct question subheadings detected.
                    </div>
                  </div>

                  <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>Zero-Click Snippet Readiness</div>
                    <div style={{ color: '#475569' }}>{auditData.aeo?.snippetReadinessNotes}</div>
                  </div>

                  <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>FAQ Section Depth</div>
                    <div style={{ color: '#475569' }}>{auditData.aeo?.faqAssessment}</div>
                  </div>
                </div>
              </div>
            )}

            {/* 3. EEAT SECTION */}
            {(activeCategory === 'all' || activeCategory === 'eeat') && (
              <div className="card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <ShieldCheck size={18} color="#7C3AED" />
                    <h3 className="card-title" style={{ fontSize: '1.05rem', margin: 0 }}>EEAT Credibility Signals</h3>
                  </div>
                  <span className="badge badge-completed">{auditData.eeat?.status || 'Optimal'}</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.825rem' }}>
                  <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>First-Hand Practitioner Signals</div>
                    <div style={{ color: '#475569' }}>
                      {(auditData.eeat?.experienceSignals || []).join(' • ')}
                    </div>
                  </div>

                  <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>Domain Expertise Depth</div>
                    <div style={{ color: '#475569' }}>{auditData.eeat?.expertiseDepth}</div>
                  </div>

                  <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>Trustworthiness & Factual Grounding</div>
                    <div style={{ color: '#475569' }}>{auditData.eeat?.trustworthinessNotes}</div>
                  </div>
                </div>
              </div>
            )}

            {/* 4. GEO SECTION */}
            {(activeCategory === 'all' || activeCategory === 'geo') && (
              <div className="card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Cpu size={18} color="#D97706" />
                    <h3 className="card-title" style={{ fontSize: '1.05rem', margin: 0 }}>GEO Citations</h3>
                  </div>
                  <span className="badge badge-edited">{auditData.geo?.status || 'Strong'}</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.825rem' }}>
                  <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>Entity Definition Clarity</div>
                    <div style={{ color: '#475569' }}>{auditData.geo?.entityClarity}</div>
                  </div>

                  <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>Citation Extractability</div>
                    <div style={{ color: '#475569' }}>{auditData.geo?.extractability}</div>
                  </div>
                </div>
              </div>
            )}

            {/* 5. READABILITY SECTION */}
            {(activeCategory === 'all' || activeCategory === 'readability') && (
              <div className="card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <BookOpen size={18} color="#2563EB" />
                    <h3 className="card-title" style={{ fontSize: '1.05rem', margin: 0 }}>Readability & Cadence</h3>
                  </div>
                  <span className="badge badge-draft">Optimal</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.825rem' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                    <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                      <div style={{ fontSize: '0.725rem', color: '#64748B' }}>Avg Sentence Length</div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0F172A' }}>
                        {auditData.readability?.avgSentenceLengthWords || 16.2} words
                      </div>
                    </div>
                    <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                      <div style={{ fontSize: '0.725rem', color: '#64748B' }}>Avg Paragraph Length</div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0F172A' }}>
                        {auditData.readability?.avgParagraphLengthSentences || 3.1} sentences
                      </div>
                    </div>
                  </div>

                  <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>Transitions & Flow</div>
                    <div style={{ color: '#475569' }}>{auditData.readability?.transitionFlow}</div>
                  </div>

                  <div style={{ padding: '0.625rem', background: '#F8FAFC', borderRadius: '6px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A', marginBottom: '2px' }}>Repetition Diagnostics</div>
                    <div style={{ color: '#475569' }}>{auditData.readability?.repetitionWarning}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default ContentAnalysis;
