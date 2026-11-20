import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Plus,
  X,
  Check,
  AlertCircle,
  HelpCircle,
  Loader2,
  Search,
  Target,
  ArrowRight
} from 'lucide-react';
import { useBlog } from '../context/BlogContext';

const SEARCH_INTENT_OPTIONS = [
  { id: 'Informational', label: 'Informational', desc: 'Answers questions & teaches concepts' },
  { id: 'Commercial / Comparison', label: 'Commercial / Comparison', desc: 'Evaluates options, reviews & compares' },
  { id: 'Transactional', label: 'Transactional', desc: 'Guides purchasing or signup decisions' },
  { id: 'Navigational / How-To', label: 'Navigational / How-To', desc: 'Step-by-step practical implementation' }
];

const TONE_OPTIONS = [
  { id: 'Conversational', label: 'Conversational', desc: 'Natural, engaging, and relatable' },
  { id: 'Professional', label: 'Professional', desc: 'Authoritative, business-ready, polished' },
  { id: 'Informative', label: 'Informative', desc: 'Factual, structured, and clear' },
  { id: 'Friendly', label: 'Friendly', desc: 'Warm, encouraging, and welcoming' },
  { id: 'Educational', label: 'Educational', desc: 'Step-by-step, pedagogical, clear' },
  { id: 'Expert', label: 'Expert', desc: 'Deep-dive, analytical, industry-grade' }
];

const LANGUAGE_OPTIONS = [
  { code: 'English', label: 'English (Default)' },
  { code: 'Hindi', label: 'Hindi (हिन्दी)' },
  { code: 'Spanish', label: 'Spanish (Español)' },
  { code: 'French', label: 'French (Français)' },
  { code: 'German', label: 'German (Deutsch)' },
  { code: 'Italian', label: 'Italian (Italiano)' },
  { code: 'Portuguese', label: 'Portuguese (Português)' },
  { code: 'Japanese', label: 'Japanese (日本語)' }
];

const WORD_COUNT_OPTIONS = [
  '800 words',
  '1200 words',
  '1500 words',
  '2000 words',
  '2500 words',
  '3000 words',
  'Custom'
];

const AUDIENCE_SUGGESTIONS = [
  'Beginners',
  'Developers',
  'Business Owners',
  'Students',
  'Content Marketers',
  'Solopreneurs'
];

const BlogGeneratorForm = ({ initialValues = {}, onSuccess }) => {
  const navigate = useNavigate();
  const { generateBlog, generateOutline, activeTemplate, clearActiveTemplate, isGenerating } = useBlog();

  // Form State
  const [formData, setFormData] = useState({
    primaryKeyword: '',
    secondaryKeywords: [],
    topic: '',
    targetAudience: '',
    searchIntent: 'Informational',
    writingTone: 'Conversational',
    language: 'English',
    desiredWordCount: '1500 words',
    customWordCount: '',
    brandName: '',
    callToAction: '',
    additionalInstructions: '',
    seoSettings: {
      includeQuickAnswer: true,
      includeFaqs: true,
      tableStrategy: 'Smart Auto-Detect',
      includeLinks: true
    }
  });

  // Secondary keyword input state
  const [tagInput, setTagInput] = useState('');
  const [errors, setErrors] = useState({});



  // Loading modal state for full generation
  const [showProgressModal, setShowProgressModal] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [currentStepText, setCurrentStepText] = useState('');
  const [apiError, setApiError] = useState(null);

  const progressSteps = [
    'Analyzing search intent, target audience & tone...',
    'Architecting heading hierarchy and section budgets...',
    'Synthesizing practical insights, tables and lists...',
    'Polishing natural human flow and formatting FAQs...',
    'Validating word count targets and finalizing article!'
  ];

  // Pre-fill from activeTemplate if present
  useEffect(() => {
    if (activeTemplate) {
      setFormData((prev) => ({
        ...prev,
        topic: activeTemplate.sampleTopic || prev.topic,
        primaryKeyword: activeTemplate.sampleKeyword || prev.primaryKeyword,
        writingTone: activeTemplate.defaultTone || prev.writingTone,
        desiredWordCount: activeTemplate.defaultWordCount || prev.desiredWordCount
      }));
      clearActiveTemplate();
    }
  }, [activeTemplate, clearActiveTemplate]);

  // Handle Tag Input (Comma or Enter)
  const handleAddTag = () => {
    const trimmed = tagInput.trim();
    if (!trimmed) return;
    if (formData.secondaryKeywords.includes(trimmed)) {
      setTagInput('');
      return;
    }
    setFormData((prev) => ({
      ...prev,
      secondaryKeywords: [...prev.secondaryKeywords, trimmed]
    }));
    setTagInput('');
  };

  const handleKeyDownTag = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      handleAddTag();
    }
  };

  const handleRemoveTag = (tagToRemove) => {
    setFormData((prev) => ({
      ...prev,
      secondaryKeywords: prev.secondaryKeywords.filter((t) => t !== tagToRemove)
    }));
  };

  const handleClearAllTags = () => {
    setFormData((prev) => ({
      ...prev,
      secondaryKeywords: []
    }));
  };

  // Form Validation
  const validate = () => {
    const newErrors = {};
    if (!formData.primaryKeyword.trim()) {
      newErrors.primaryKeyword = 'Primary keyword is required. This is your main SEO target.';
    }
    if (!formData.topic.trim()) {
      newErrors.topic = 'Blog topic or description is required.';
    }
    if (formData.desiredWordCount === 'Custom') {
      const num = parseInt(formData.customWordCount, 10);
      if (!num || isNaN(num) || num < 200 || num > 10000) {
        newErrors.customWordCount = 'Please enter a realistic target word count between 200 and 10,000.';
      }
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Stage 2: Proceed with Full Generation (with optional approved outline)
  const triggerFullBlogGeneration = async () => {
    if (!validate()) return;
    setShowProgressModal(true);
    setApiError(null);

    try {
      const finalCount =
        formData.desiredWordCount === 'Custom'
          ? `${formData.customWordCount} words`
          : formData.desiredWordCount;

      const payload = {
        ...formData,
        desiredWordCount: finalCount
      };

      const generated = await generateBlog(payload, (stepIdx, text) => {
        setCurrentStepIndex(stepIdx);
        setCurrentStepText(text);
      });

      // Small delay for celebratory final check
      setTimeout(() => {
        setShowProgressModal(false);
        if (onSuccess) {
          onSuccess(generated);
        } else {
          navigate('/editor');
        }
      }, 400);
    } catch (err) {
      setShowProgressModal(false);
      setApiError(err.message || 'Failed to generate blog with Gemini. Please check your connection and try again.');
      console.error(err);
    }
  };

  // Form direct submission
  const handleSubmit = (e) => {
    e.preventDefault();
    triggerFullBlogGeneration(null);
  };

  return (
    <>
      <form onSubmit={handleSubmit} className="blog-generator-form">
        {apiError && (
          <div
            className="form-error-banner"
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.65rem',
              padding: '0.85rem 1rem',
              borderRadius: '10px',
              backgroundColor: '#FEF2F2',
              border: '1px solid #FCA5A5',
              color: '#991B1B',
              marginBottom: '1.25rem',
              fontSize: '0.88rem',
              lineHeight: 1.45
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div style={{ flex: 1 }}>
              <strong>Generation Error:</strong> {apiError}
            </div>
            <button
              type="button"
              onClick={() => setApiError(null)}
              style={{
                background: 'none',
                border: 'none',
                color: '#991B1B',
                cursor: 'pointer',
                padding: 0
              }}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* A. PRIMARY KEYWORD */}
        <div className="form-group">
          <label htmlFor="primaryKeyword">
            A. PRIMARY KEYWORD
            <span className="required-badge">Required • Main SEO Keyword</span>
          </label>
          <input
            id="primaryKeyword"
            type="text"
            className={`form-control ${errors.primaryKeyword ? 'has-error' : ''}`}
            placeholder="Enter your main SEO keyword (e.g. Best Web Hosting in India)"
            value={formData.primaryKeyword}
            onChange={(e) => {
              setFormData({ ...formData, primaryKeyword: e.target.value });
              if (errors.primaryKeyword) setErrors({ ...errors, primaryKeyword: null });
            }}
          />
          {errors.primaryKeyword ? (
            <div className="form-error">
              <AlertCircle size={14} />
              <span>{errors.primaryKeyword}</span>
            </div>
          ) : (
            <div className="form-hint">
              Serves as the central SEO focus, positioned naturally in the title, opening intro, and key H2 sections.
            </div>
          )}
        </div>

        {/* B. ADDITIONAL KEYWORDS */}
        <div className="form-group">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '0.45rem'
            }}
          >
            <label htmlFor="tagInput" style={{ margin: 0 }}>
              B. ADDITIONAL KEYWORDS
              <span className="optional-badge">(Optional • Secondary Keywords)</span>
            </label>
            {formData.secondaryKeywords.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllTags}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#9D4221',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: 0
                }}
              >
                Clear All ({formData.secondaryKeywords.length})
              </button>
            )}
          </div>

          <div className="tag-input-wrapper">
            {formData.secondaryKeywords.map((kw) => (
              <span key={kw} className="tag-chip">
                <span>{kw}</span>
                <button type="button" onClick={() => handleRemoveTag(kw)} title={`Remove ${kw}`}>
                  <X size={12} />
                </button>
              </span>
            ))}
            <input
              id="tagInput"
              type="text"
              placeholder={
                formData.secondaryKeywords.length === 0
                  ? 'Type secondary keyword and press Enter or comma...'
                  : 'Add another keyword...'
              }
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={handleKeyDownTag}
              onBlur={handleAddTag}
            />
          </div>
          <div className="form-hint">
            Secondary keywords are integrated semantically to build topic authority without keyword stuffing.
          </div>
        </div>

        {/* C. BLOG TOPIC */}
        <div className="form-group">
          <label htmlFor="topic">
            C. BLOG TOPIC
            <span className="required-badge">Required</span>
          </label>
          <textarea
            id="topic"
            className={`form-control ${errors.topic ? 'has-error' : ''}`}
            placeholder="What would you like to write about? Provide a detailed title or describe the angle, scope, and key points to cover."
            rows={3}
            value={formData.topic}
            onChange={(e) => {
              setFormData({ ...formData, topic: e.target.value });
              if (errors.topic) setErrors({ ...errors, topic: null });
            }}
          />
          {errors.topic ? (
            <div className="form-error">
              <AlertCircle size={14} />
              <span>{errors.topic}</span>
            </div>
          ) : (
            <div className="form-hint">
              Supports concise working titles as well as comprehensive editorial briefs with specific provider lists.
            </div>
          )}
        </div>

        {/* D. SEARCH INTENT */}
        <div className="form-group">
          <label>
            D. SEARCH INTENT
            <span className="required-badge">Influences Content Structure</span>
          </label>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '0.65rem'
            }}
          >
            {SEARCH_INTENT_OPTIONS.map((intent) => {
              const isSelected = formData.searchIntent === intent.id;
              return (
                <div
                  key={intent.id}
                  onClick={() => setFormData({ ...formData, searchIntent: intent.id })}
                  style={{
                    padding: '0.75rem 0.9rem',
                    borderRadius: '8px',
                    border: isSelected ? '1.5px solid #9D4221' : '1px solid #E8DFD5',
                    background: isSelected ? '#FAF2ED' : '#FFFFFF',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '0.85rem',
                      fontWeight: 700,
                      color: isSelected ? '#9D4221' : '#231B17',
                      marginBottom: '2px'
                    }}
                  >
                    <span>{intent.label}</span>
                    {isSelected && <Check size={14} color="#9D4221" />}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#786B63', lineHeight: 1.35 }}>
                    {intent.desc}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* E. TARGET AUDIENCE */}
        <div className="form-group">
          <label htmlFor="targetAudience">
            E. TARGET AUDIENCE
            <span className="optional-badge">(Optional)</span>
          </label>
          <input
            id="targetAudience"
            type="text"
            className="form-control"
            placeholder="e.g. Beginners, Developers, Small Business Owners, Marketers"
            value={formData.targetAudience}
            onChange={(e) => setFormData({ ...formData, targetAudience: e.target.value })}
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.5rem' }}>
            <span style={{ fontSize: '0.725rem', color: '#786B63', marginRight: '4px', alignSelf: 'center' }}>
              Quick Suggestions:
            </span>
            {AUDIENCE_SUGGESTIONS.map((aud) => (
              <button
                type="button"
                key={aud}
                onClick={() => setFormData({ ...formData, targetAudience: aud })}
                style={{
                  background: formData.targetAudience === aud ? '#FBF4F0' : '#FFFFFF',
                  border: formData.targetAudience === aud ? '1px solid #9D4221' : '1px solid #E8DFD5',
                  color: formData.targetAudience === aud ? '#9D4221' : '#483D36',
                  fontSize: '0.75rem',
                  fontWeight: 500,
                  padding: '2px 8px',
                  borderRadius: '999px',
                  cursor: 'pointer',
                  transition: 'all 0.12s ease'
                }}
              >
                {aud}
              </button>
            ))}
          </div>
        </div>

        {/* F. WRITING TONE */}
        <div className="form-group">
          <label>F. WRITING TONE</label>
          <div className="tone-grid">
            {TONE_OPTIONS.map((tone) => {
              const isSelected = formData.writingTone === tone.id;
              return (
                <div
                  key={tone.id}
                  className={`tone-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => setFormData({ ...formData, writingTone: tone.id })}
                >
                  <div className="tone-title">
                    <span>{tone.label}</span>
                    {isSelected && <Check size={14} color="#9D4221" />}
                  </div>
                  <div className="tone-desc">{tone.desc}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 2-Column Row for G (Language) & H (Word Count) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '1.25rem'
          }}
        >
          {/* G. BLOG LANGUAGE */}
          <div className="form-group">
            <label htmlFor="language">G. BLOG LANGUAGE</label>
            <select
              id="language"
              className="form-control"
              value={formData.language}
              onChange={(e) => setFormData({ ...formData, language: e.target.value })}
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
            <div className="form-hint">
              Content and FAQs will be formatted naturally in your chosen language.
            </div>
          </div>

          {/* H. WORD COUNT */}
          <div className="form-group">
            <label>
              H. ACCURATE WORD COUNT
              <span className="required-badge">±5–10% Target Control</span>
            </label>
            <div className="word-count-grid">
              {WORD_COUNT_OPTIONS.map((wc) => {
                const isSelected = formData.desiredWordCount === wc;
                return (
                  <button
                    key={wc}
                    type="button"
                    className={`word-count-pill ${isSelected ? 'selected' : ''}`}
                    onClick={() => setFormData({ ...formData, desiredWordCount: wc })}
                  >
                    {wc}
                  </button>
                );
              })}
            </div>

            {formData.desiredWordCount === 'Custom' && (
              <div style={{ marginTop: '0.65rem' }}>
                <input
                  type="number"
                  min="200"
                  max="10000"
                  step="50"
                  className={`form-control ${errors.customWordCount ? 'has-error' : ''}`}
                  placeholder="Enter custom word count (e.g. 2400)"
                  value={formData.customWordCount}
                  onChange={(e) => {
                    setFormData({ ...formData, customWordCount: e.target.value });
                    if (errors.customWordCount) setErrors({ ...errors, customWordCount: null });
                  }}
                />
                {errors.customWordCount && (
                  <div className="form-error">
                    <AlertCircle size={14} />
                    <span>{errors.customWordCount}</span>
                  </div>
                )}
              </div>
            )}
            <div className="form-hint">
              Full 1,500, 2,000, 2,500, and 3,000-word generation with automated multi-pass section deepening.
            </div>
          </div>
        </div>

        {/* 2-Column Row for Brand Name & Call To Action */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '1.25rem'
          }}
        >
          <div className="form-group">
            <label htmlFor="brandName">
              BRAND / PRODUCT NAME
              <span className="optional-badge">(Optional)</span>
            </label>
            <input
              id="brandName"
              type="text"
              className="form-control"
              placeholder="e.g. WriteFlow AI, Hostinger, MyStore"
              value={formData.brandName}
              onChange={(e) => setFormData({ ...formData, brandName: e.target.value })}
            />
            <div className="form-hint">Featured naturally in the narrative where contextually relevant.</div>
          </div>

          <div className="form-group">
            <label htmlFor="callToAction">
              CALL TO ACTION (CTA)
              <span className="optional-badge">(Optional)</span>
            </label>
            <input
              id="callToAction"
              type="text"
              className="form-control"
              placeholder="e.g. Start your free trial, Download the migration guide"
              value={formData.callToAction}
              onChange={(e) => setFormData({ ...formData, callToAction: e.target.value })}
            />
            <div className="form-hint">Naturally positioned in the conclusion and key transition sections.</div>
          </div>
        </div>

        {/* I. ADDITIONAL INSTRUCTIONS */}
        <div className="form-group">
          <label htmlFor="additionalInstructions">
            I. ADDITIONAL INSTRUCTIONS
            <span className="optional-badge">(Optional)</span>
          </label>
          <textarea
            id="additionalInstructions"
            className="form-control"
            placeholder="Include any specific instructions (e.g. emphasize LiteSpeed server benefits, include 5 hosting providers specifically, discuss introductory vs renewal pricing, avoid corporate cliches)..."
            rows={2}
            value={formData.additionalInstructions}
            onChange={(e) => setFormData({ ...formData, additionalInstructions: e.target.value })}
          />
          <div className="form-hint">
            Specific constraints and provider lists are prioritized as the ultimate source of truth.
          </div>
        </div>

        {/* PRIMARY GENERATION ACTION */}
        <div style={{ marginTop: '2rem' }}>
          <button
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={isGenerating || showProgressModal}
            style={{
              width: '100%',
              padding: '1rem 2rem',
              fontSize: '1.1rem',
              fontWeight: 700,
              boxShadow: '0 4px 14px rgba(157, 66, 33, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              cursor: isGenerating || showProgressModal ? 'not-allowed' : 'pointer',
              opacity: isGenerating || showProgressModal ? 0.75 : 1
            }}
          >
            {isGenerating || showProgressModal ? (
              <>
                <Loader2 size={20} className="spin" />
                <span>Generating Blog...</span>
              </>
            ) : (
              <>
                <Sparkles size={20} />
                <span>Generate My Blog</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* FULL BLOG GENERATION PROGRESS MODAL */}
      {showProgressModal && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={18} color="#9D4221" />
                <h3 style={{ margin: 0 }}>Crafting Your Article</h3>
              </div>
              <span className="badge badge-primary">Writora v5.0</span>
            </div>

            <div className="modal-body">
              <p style={{ margin: '0 0 1rem 0', fontSize: '0.875rem', color: '#483D36', lineHeight: 1.45 }}>
                Generating an authentic, publication-ready blog with verified facts, rich tables, accurate word count, and zero drafting notes.
              </p>

              <div className="generation-progress-container">
                <div className="progress-track">
                  <div
                    className="progress-bar-fill"
                    style={{
                      width: `${((currentStepIndex + 1) / progressSteps.length) * 100}%`
                    }}
                  />
                </div>

                <div className="generation-steps-list">
                  {progressSteps.map((step, idx) => {
                    const isCompleted = idx < currentStepIndex;
                    const isActive = idx === currentStepIndex;
                    return (
                      <div
                        key={step}
                        className={`generation-step-item ${
                          isCompleted ? 'completed' : isActive ? 'active' : ''
                        }`}
                      >
                        <div className="step-icon-wrap">
                          {isCompleted ? (
                            <Check size={14} strokeWidth={2.5} />
                          ) : isActive ? (
                            <Loader2 size={13} className="spin" color="#9D4221" />
                          ) : (
                            <span style={{ fontSize: '0.7rem' }}>{idx + 1}</span>
                          )}
                        </div>
                        <span>{step}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.775rem', color: '#786B63' }}>
                High-volume depth (~{formData.desiredWordCount})
              </span>
              <span style={{ fontSize: '0.775rem', fontWeight: 600, color: '#9D4221' }}>
                {Math.round(((currentStepIndex + 1) / progressSteps.length) * 100)}% Complete
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default BlogGeneratorForm;
