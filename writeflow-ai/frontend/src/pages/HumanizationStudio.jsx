import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  ClipboardPaste,
  FileEdit,
  Trash2,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Check
} from 'lucide-react';
import { useBlog } from '../context/BlogContext';
import { humanizeApi } from '../services/api';

const HumanizationStudio = () => {
  const navigate = useNavigate();
  const { currentBlog, setCurrentComparison, showToast } = useBlog();

  // Mode: 'external' (Option 1) or 'currentDraft' (Option 2)
  const [sourceMode, setSourceMode] = useState(currentBlog ? 'currentDraft' : 'external');

  // Option 1: External pasted content
  const [externalContent, setExternalContent] = useState('');
  const [externalTone, setExternalTone] = useState('Conversational');
  const [externalPrimaryKeyword, setExternalPrimaryKeyword] = useState('');

  // Humanization Preferences (all enabled by default)
  const [preferences, setPreferences] = useState({
    preserveMeaning: true,
    preserveKeywords: true,
    preserveHeadings: true,
    preserveLinks: true,
    preserveFactualClaims: true,
    improveSentenceFlow: true,
    improveReadability: true,
    removeRepetition: true,
    maintainTone: true
  });

  const [humanizationIntensity, setHumanizationIntensity] = useState('Balanced');

  // Processing state
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStep, setProcessingStep] = useState(0);

  const processingSteps = [
    'Analyzing semantic structure & repetitive AI phrase patterns...',
    'Injecting burstiness, varying sentence length & cadence...',
    'Preserving keywords, empirical facts & heading hierarchy...',
    'Performing final readability polish & quality verification...'
  ];

  // Derived counts for External
  const externalWords = useMemo(() => {
    return externalContent.split(/\s+/).filter(Boolean).length;
  }, [externalContent]);

  const externalChars = externalContent.length;

  // Active Draft Content (Option 2)
  const currentDraftText = currentBlog?.current_content || currentBlog?.original_content || '';
  const currentDraftWords = currentDraftText.split(/\s+/).filter(Boolean).length;

  // Primary Action: HUMANIZE ENTIRE BLOG
  const handleHumanizeEntireBlog = async () => {
    let contentToProcess = '';
    let toneToUse = 'Conversational';
    let primaryKeyword = '';
    let secondaryKeywords = [];

    if (sourceMode === 'external') {
      if (!externalContent.trim()) {
        showToast('Please paste your complete blog content first.', 'error');
        return;
      }
      contentToProcess = externalContent;
      toneToUse = externalTone;
      primaryKeyword = externalPrimaryKeyword;
    } else {
      if (!currentDraftText.trim()) {
        showToast('No active draft found in memory. Please paste text or generate a blog first.', 'error');
        return;
      }
      contentToProcess = currentDraftText;
      toneToUse = currentBlog?.writing_tone || 'Conversational';
      primaryKeyword = currentBlog?.primary_keyword || '';
      secondaryKeywords = currentBlog?.secondary_keywords || [];
    }

    setIsProcessing(true);
    setProcessingStep(0);

    const stepInterval = setInterval(() => {
      setProcessingStep((prev) => (prev < processingSteps.length - 1 ? prev + 1 : prev));
    }, 1100);

    try {
      const payload = {
        content: contentToProcess,
        tone: toneToUse,
        primaryKeyword,
        secondaryKeywords,
        preferences: { ...preferences, intensity: humanizationIntensity }
      };

      const res = await humanizeApi.humanize(payload);
      clearInterval(stepInterval);

      if (res && res.data) {
        setCurrentComparison(res.data);
        showToast('Article humanized in session memory!');
        navigate('/comparison');
      }
    } catch (err) {
      clearInterval(stepInterval);
      setIsProcessing(false);
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="page-content" style={{ maxWidth: '1100px' }}>
      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '2rem' }}>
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
            Humanization Studio
          </h2>
          <p style={{ color: '#475569', fontSize: '0.95rem', margin: 0 }}>
            Transform rigid AI drafts into authentic, fluid, human-cadence prose in a single click. Zero data is stored on any server.
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '0.785rem',
            color: '#059669',
            background: '#ECFDF5',
            padding: '6px 12px',
            borderRadius: '8px',
            border: '1px solid #A7F3D0'
          }}
        >
          <ShieldCheck size={16} />
          <span>Stateless Execution</span>
        </div>
      </div>

      {/* Two Source Options Tab Selector */}
      <div
        style={{
          display: 'flex',
          background: '#F1F5F9',
          padding: '4px',
          borderRadius: '10px',
          marginBottom: '1.5rem',
          maxWidth: '520px'
        }}
      >
        <button
          className="btn"
          style={{
            flex: 1,
            background: sourceMode === 'external' ? '#FFFFFF' : 'transparent',
            color: sourceMode === 'external' ? '#0F172A' : '#64748B',
            fontWeight: sourceMode === 'external' ? 600 : 500,
            boxShadow: sourceMode === 'external' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
            borderRadius: '8px'
          }}
          onClick={() => setSourceMode('external')}
        >
          <ClipboardPaste size={16} />
          <span>Option 1: External Blog</span>
        </button>

        <button
          className="btn"
          style={{
            flex: 1,
            background: sourceMode === 'currentDraft' ? '#FFFFFF' : 'transparent',
            color: sourceMode === 'currentDraft' ? '#0F172A' : '#64748B',
            fontWeight: sourceMode === 'currentDraft' ? 600 : 500,
            boxShadow: sourceMode === 'currentDraft' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
            borderRadius: '8px'
          }}
          onClick={() => setSourceMode('currentDraft')}
        >
          <FileEdit size={16} />
          <span>Option 2: Current Generated Draft</span>
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: '1.5rem' }}>
        {/* Main Content Area */}
        <div>
          {sourceMode === 'external' ? (
            /* OPTION 1: EXTERNAL BLOG (Paste Only - NO file upload) */
            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                <div>
                  <h3 className="card-title" style={{ fontSize: '1rem' }}>Paste External Content</h3>
                  <p className="card-subtitle">Paste drafts generated in ChatGPT, Claude, or other tools.</p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <button
                    className="btn btn-subtle btn-sm"
                    onClick={() => setExternalContent('')}
                    disabled={!externalContent}
                  >
                    <Trash2 size={14} />
                    <span>Clear</span>
                  </button>
                </div>
              </div>

              {/* Paste Textarea */}
              <div className="form-group">
                <textarea
                  className="form-control"
                  style={{
                    minHeight: '400px',
                    fontFamily: 'Inter, sans-serif',
                    lineHeight: '1.7',
                    resize: 'vertical'
                  }}
                  placeholder="Paste your complete blog content here..."
                  value={externalContent}
                  onChange={(e) => setExternalContent(e.target.value)}
                />
              </div>

              {/* Real-time Counters */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.75rem 1rem',
                  background: '#F8FAFC',
                  borderRadius: '6px',
                  border: '1px solid #E2E8F0',
                  fontSize: '0.8rem',
                  color: '#64748B'
                }}
              >
                <div>
                  Words: <strong style={{ color: '#0F172A' }}>{externalWords}</strong> | Characters: <strong style={{ color: '#0F172A' }}>{externalChars}</strong>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span style={{ fontSize: '0.75rem' }}>Writing Tone:</span>
                  <select
                    className="form-control"
                    style={{ width: 'auto', padding: '2px 8px', fontSize: '0.75rem' }}
                    value={externalTone}
                    onChange={(e) => setExternalTone(e.target.value)}
                  >
                    <option value="Conversational">Conversational</option>
                    <option value="Professional">Professional</option>
                    <option value="Friendly">Friendly</option>
                    <option value="Technical">Technical</option>
                  </select>
                </div>
              </div>
            </div>
          ) : (
            /* OPTION 2: CURRENT GENERATED DRAFT (From active session memory) */
            <div className="card">
              <div style={{ marginBottom: '1.25rem' }}>
                <h3 className="card-title" style={{ fontSize: '1rem' }}>Current Session Draft</h3>
                <p className="card-subtitle">Loaded directly from your active session without re-pasting.</p>
              </div>

              {currentBlog ? (
                <div style={{ padding: '1.25rem', background: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                    <div>
                      <h4 style={{ margin: '0 0 4px 0', fontSize: '1.05rem', fontWeight: 700, color: '#0F172A' }}>
                        {currentBlog.title}
                      </h4>
                      <div style={{ fontSize: '0.75rem', color: '#64748B' }}>
                        Primary Keyword: <strong>{currentBlog.primary_keyword}</strong> • {currentDraftWords} words • Tone: {currentBlog.writing_tone || 'Professional'}
                      </div>
                    </div>
                    <span className="badge badge-humanized">Active in Memory</span>
                  </div>

                  <div
                    style={{
                      maxHeight: '340px',
                      overflowY: 'auto',
                      padding: '1rem',
                      background: '#FFFFFF',
                      borderRadius: '6px',
                      border: '1px solid #E2E8F0',
                      fontSize: '0.85rem',
                      lineHeight: 1.6,
                      color: '#475569',
                      whiteSpace: 'pre-wrap'
                    }}
                  >
                    {currentDraftText}
                  </div>
                </div>
              ) : (
                <div className="empty-state" style={{ padding: '3rem 1.5rem' }}>
                  <h4>No active draft in memory</h4>
                  <p>You have not generated an article yet in this session. Either generate one or use Option 1 to paste external content.</p>
                  <button className="btn btn-primary btn-sm" onClick={() => navigate('/')}>
                    Generate a Blog First
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* SIDEBAR: Preferences & Action */}
        <div>
          <div className="card" style={{ position: 'sticky', top: '80px' }}>
            <div className="card-header">
              <h3 className="card-title" style={{ fontSize: '0.95rem' }}>Humanization Preferences</h3>
              <p className="card-subtitle">Editorial preservation rules applied automatically.</p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem', marginBottom: '1.5rem' }}>
              {[
                { key: 'preserveMeaning', label: 'Preserve original meaning' },
                { key: 'preserveKeywords', label: 'Preserve primary & secondary keywords' },
                { key: 'preserveHeadings', label: 'Preserve headings & hierarchy' },
                { key: 'preserveLinks', label: 'Preserve links & citations' },
                { key: 'preserveFactualClaims', label: 'Preserve empirical claims' },
                { key: 'improveSentenceFlow', label: 'Improve sentence cadence (burstiness)' },
                { key: 'improveReadability', label: 'Improve conversational readability' },
                { key: 'removeRepetition', label: 'Remove AI transition formulas' },
                { key: 'maintainTone', label: 'Maintain selected writing voice' }
              ].map((pref) => (
                <label
                  key={pref.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    fontSize: '0.785rem',
                    color: '#334155',
                    cursor: 'pointer'
                  }}
                >
                  <input
                    type="checkbox"
                    checked={preferences[pref.key]}
                    onChange={(e) => setPreferences({ ...preferences, [pref.key]: e.target.checked })}
                  />
                  <span>{pref.label}</span>
                </label>
              ))}
            </div>

            {/* Intensity */}
            <div className="form-group" style={{ marginBottom: '1.5rem' }}>
              <label style={{ fontSize: '0.785rem' }}>Cadence Intensity</label>
              <div style={{ display: 'flex', gap: '4px' }}>
                {['Subtle', 'Balanced', 'Max Cadence'].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    className={`btn btn-sm ${humanizationIntensity === lvl ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ flex: 1, fontSize: '0.725rem', padding: '4px 6px' }}
                    onClick={() => setHumanizationIntensity(lvl)}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            {/* Primary Action Button */}
            <button
              className="btn btn-primary btn-lg w-full"
              disabled={isProcessing || (sourceMode === 'external' ? !externalContent.trim() : !currentDraftText.trim())}
              onClick={handleHumanizeEntireBlog}
              style={{
                background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
                boxShadow: '0 4px 6px -1px rgba(16, 185, 129, 0.3)'
              }}
            >
              {isProcessing ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>Humanizing...</span>
                </>
              ) : (
                <>
                  <Sparkles size={18} />
                  <span>HUMANIZE ENTIRE BLOG</span>
                </>
              )}
            </button>
            <div style={{ fontSize: '0.72rem', color: '#64748B', textAlign: 'center', marginTop: '0.625rem' }}>
              One-click transformation. Zero data stored or backed up.
            </div>
          </div>
        </div>
      </div>

      {/* Processing Modal */}
      {isProcessing && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-body" style={{ textAlign: 'center', padding: '2.5rem 2rem' }}>
              <div
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '50%',
                  background: '#ECFDF5',
                  color: '#10B981',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 1.5rem auto'
                }}
              >
                <Sparkles size={28} className="animate-spin" />
              </div>

              <h3 style={{ fontFamily: 'Plus Jakarta Sans, sans-serif', fontSize: '1.25rem', fontWeight: 700, margin: '0 0 0.5rem 0' }}>
                Humanizing Entire Article
              </h3>
              <p style={{ color: '#64748B', fontSize: '0.875rem', marginBottom: '2rem' }}>
                WriteFlow AI is rewriting with natural burstiness, preserving all keywords and core facts.
              </p>

              <div style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {processingSteps.map((step, idx) => {
                  const isDone = idx < processingStep;
                  const isCurrent = idx === processingStep;
                  return (
                    <div
                      key={step}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                        padding: '0.625rem 0.75rem',
                        borderRadius: '6px',
                        background: isCurrent ? '#ECFDF5' : '#F8FAFC',
                        border: '1px solid',
                        borderColor: isCurrent ? '#A7F3D0' : '#E2E8F0',
                        fontSize: '0.8125rem'
                      }}
                    >
                      {isDone ? (
                        <CheckCircle2 size={16} color="#10B981" />
                      ) : isCurrent ? (
                        <Loader2 size={16} color="#059669" className="animate-spin" />
                      ) : (
                        <div style={{ width: '16px', height: '16px', borderRadius: '50%', border: '2px solid #CBD5E1' }} />
                      )}
                      <span style={{ fontWeight: isCurrent ? 600 : 400, color: isCurrent ? '#064E3B' : '#475569' }}>
                        {step}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HumanizationStudio;
