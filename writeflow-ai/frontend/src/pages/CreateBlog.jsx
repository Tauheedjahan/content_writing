import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  PenTool,
  Plus,
  X,
  Sliders,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Loader2,
  ShieldCheck
} from 'lucide-react';
import { useBlog } from '../context/BlogContext';
import { blogApi } from '../services/api';

const CreateBlog = () => {
  const navigate = useNavigate();
  const { setCurrentBlog, showToast } = useBlog();

  // Form State
  const [formData, setFormData] = useState({
    topic: '',
    primaryKeyword: '',
    secondaryKeywords: [],
    searchIntent: 'Informational',
    desiredWordCount: '1,000–1,500',
    customWordCount: '',
    targetAudience: '',
    targetCountry: 'Global / United States',
    writingTone: 'Professional',
    blogType: 'How-to guide',
    advancedGuidelines: {
      seo: true,
      aeo: true,
      eeat: true,
      geo: true,
      naturalKeywords: true,
      properHeadings: true,
      introConstraints: true,
      detailedConclusion: true,
      relevantFaqs: true,
      metaTags: true
    }
  });

  // Secondary Keyword Tag Input State
  const [tagInput, setTagInput] = useState('');
  const [errors, setErrors] = useState({});
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Generation Loading State & Multi-phase status
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStep, setGenerationStep] = useState(0);

  const generationSteps = [
    'Validating topic, primary keyword & search intent...',
    'Architecting SEO/AEO outline & heading hierarchy...',
    'Synthesizing practitioner EEAT evidence & GEO citation signals...',
    'Generating publication-ready article with FAQs & SERP metadata...'
  ];

  // Tag Handlers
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

  // Form Validation
  const validate = () => {
    const newErrors = {};
    if (!formData.topic.trim()) {
      newErrors.topic = 'Blog Heading / Topic is required.';
    }
    if (!formData.primaryKeyword.trim()) {
      newErrors.primaryKeyword = 'Primary Keyword is required.';
    }
    if (formData.desiredWordCount === 'Custom' && (!formData.customWordCount || isNaN(formData.customWordCount))) {
      newErrors.customWordCount = 'Please enter a valid numeric target word count.';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Generate Submission (Stateless)
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setIsGenerating(true);
    setGenerationStep(0);

    const stepInterval = setInterval(() => {
      setGenerationStep((prev) => (prev < generationSteps.length - 1 ? prev + 1 : prev));
    }, 1100);

    try {
      const payload = {
        ...formData,
        desiredWordCount: formData.desiredWordCount === 'Custom'
          ? `${formData.customWordCount} words`
          : formData.desiredWordCount
      };

      const res = await blogApi.generate(payload);
      clearInterval(stepInterval);

      if (res && res.data) {
        setCurrentBlog(res.data);
        showToast('Blog generated in session memory!');
        navigate('/editor');
      }
    } catch (err) {
      clearInterval(stepInterval);
      setIsGenerating(false);
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="page-content" style={{ maxWidth: '980px' }}>
      {/* Header Banner */}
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
            Create Your Blog
          </h2>
          <p style={{ color: '#475569', fontSize: '0.95rem', margin: 0 }}>
            Configure your content once and generate a structured, optimized blog. No drafts or backups are saved to any server.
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
          <span>Stateless & Private</span>
        </div>
      </div>

      <form onSubmit={handleSubmit}>
        {/* Core Configuration Card */}
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          <div className="card-header">
            <h3 className="card-title">1. Core Topic & Keyword Targeting</h3>
            <p className="card-subtitle">Establish your primary ranking signal and semantic context.</p>
          </div>

          {/* Blog Topic / Heading */}
          <div className="form-group">
            <label htmlFor="topic">
              Blog Heading / Topic <span className="required">*</span>
            </label>
            <input
              id="topic"
              type="text"
              className={`form-control ${errors.topic ? 'has-error' : ''}`}
              placeholder="e.g. How to Master Generative Engine Optimization (GEO) in 2026"
              value={formData.topic}
              onChange={(e) => setFormData({ ...formData, topic: e.target.value })}
            />
            {errors.topic && <div style={{ color: '#EF4444', fontSize: '0.75rem', marginTop: '4px' }}>{errors.topic}</div>}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
            {/* Primary Keyword */}
            <div className="form-group">
              <label htmlFor="primaryKeyword">
                Primary Keyword <span className="required">*</span>
              </label>
              <input
                id="primaryKeyword"
                type="text"
                className={`form-control ${errors.primaryKeyword ? 'has-error' : ''}`}
                placeholder="e.g. Generative Engine Optimization"
                value={formData.primaryKeyword}
                onChange={(e) => setFormData({ ...formData, primaryKeyword: e.target.value })}
              />
              {errors.primaryKeyword && (
                <div style={{ color: '#EF4444', fontSize: '0.75rem', marginTop: '4px' }}>{errors.primaryKeyword}</div>
              )}
              <div className="form-hint">Used in H1, opening paragraph, meta description and conclusion.</div>
            </div>

            {/* Search Intent */}
            <div className="form-group">
              <label htmlFor="searchIntent">Search Intent</label>
              <select
                id="searchIntent"
                className="form-control"
                value={formData.searchIntent}
                onChange={(e) => setFormData({ ...formData, searchIntent: e.target.value })}
              >
                <option value="Informational">Informational (How-to, explanation, research)</option>
                <option value="Commercial">Commercial (Comparison, evaluation, best tools)</option>
                <option value="Transactional">Transactional (Sign up, purchase, download)</option>
                <option value="Navigational">Navigational (Brand, platform specific)</option>
              </select>
              <div className="form-hint">Determines angle, heading questions, and direct answers.</div>
            </div>
          </div>

          {/* Secondary Keywords (Dynamic Tag Input) */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>
              Secondary Keywords <span style={{ color: '#64748B', fontWeight: 400 }}>(Optional - add as many as needed)</span>
            </label>
            <div className="tag-input-wrapper">
              {formData.secondaryKeywords.map((tag) => (
                <span key={tag} className="tag-chip">
                  <span>{tag}</span>
                  <button type="button" onClick={() => handleRemoveTag(tag)}>
                    <X size={12} />
                  </button>
                </span>
              ))}
              <input
                type="text"
                placeholder="Type keyword and press Enter or click Add..."
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleKeyDownTag}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleAddTag}
                style={{ padding: '2px 8px', fontSize: '0.75rem' }}
              >
                <Plus size={12} /> Add
              </button>
            </div>
            <div className="form-hint">
              Press Enter or comma to add. Secondary keywords are mapped across H2 and H3 body sections.
            </div>
          </div>
        </div>

        {/* Audience, Word Count & Tone Card */}
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          <div className="card-header">
            <h3 className="card-title">2. Style, Scope & Audience Alignment</h3>
            <p className="card-subtitle">Calibrate length, voice and reader demographics.</p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
            {/* Desired Word Count */}
            <div className="form-group">
              <label htmlFor="desiredWordCount">Desired Word Count</label>
              <select
                id="desiredWordCount"
                className="form-control"
                value={formData.desiredWordCount}
                onChange={(e) => setFormData({ ...formData, desiredWordCount: e.target.value })}
              >
                <option value="500–800">500–800 words (Concise brief)</option>
                <option value="1,000–1,500">1,000–1,500 words (Standard deep dive)</option>
                <option value="1,500–2,000">1,500–2,000 words (Comprehensive pillar)</option>
                <option value="2,000–2,500">2,000–2,500 words (Authoritative guide)</option>
                <option value="Custom">Custom word count</option>
              </select>

              {formData.desiredWordCount === 'Custom' && (
                <div style={{ marginTop: '0.5rem' }}>
                  <input
                    type="number"
                    className="form-control"
                    placeholder="Enter target word count (e.g. 1800)"
                    value={formData.customWordCount}
                    onChange={(e) => setFormData({ ...formData, customWordCount: e.target.value })}
                  />
                  {errors.customWordCount && (
                    <div style={{ color: '#EF4444', fontSize: '0.75rem', marginTop: '4px' }}>{errors.customWordCount}</div>
                  )}
                </div>
              )}
            </div>

            {/* Writing Tone */}
            <div className="form-group">
              <label htmlFor="writingTone">Writing Tone</label>
              <select
                id="writingTone"
                className="form-control"
                value={formData.writingTone}
                onChange={(e) => setFormData({ ...formData, writingTone: e.target.value })}
              >
                <option value="Professional">Professional (Authoritative & clean)</option>
                <option value="Conversational">Conversational (Engaging & relatable)</option>
                <option value="Friendly">Friendly (Approachable & warm)</option>
                <option value="Technical">Technical (Precise & architecture-focused)</option>
                <option value="Persuasive">Persuasive (Decision & value-driven)</option>
                <option value="Informative">Informative (Educational & objective)</option>
              </select>
            </div>

            {/* Blog Type */}
            <div className="form-group">
              <label htmlFor="blogType">Blog Type</label>
              <select
                id="blogType"
                className="form-control"
                value={formData.blogType}
                onChange={(e) => setFormData({ ...formData, blogType: e.target.value })}
              >
                <option value="How-to guide">How-to guide</option>
                <option value="Informational article">Informational article</option>
                <option value="Listicle">Listicle</option>
                <option value="Comparison article">Comparison article</option>
                <option value="Product review">Product review</option>
                <option value="Tutorial">Tutorial</option>
                <option value="Industry insights">Industry insights</option>
              </select>
            </div>

            {/* Target Audience */}
            <div className="form-group">
              <label htmlFor="targetAudience">Target Audience (Optional)</label>
              <input
                id="targetAudience"
                type="text"
                className="form-control"
                placeholder="e.g. Senior SEO strategists, B2B founders"
                value={formData.targetAudience}
                onChange={(e) => setFormData({ ...formData, targetAudience: e.target.value })}
              />
            </div>

            {/* Target Country / Location */}
            <div className="form-group">
              <label htmlFor="targetCountry">Target Country / Location (Optional)</label>
              <input
                id="targetCountry"
                type="text"
                className="form-control"
                placeholder="e.g. United States, United Kingdom, Global"
                value={formData.targetCountry}
                onChange={(e) => setFormData({ ...formData, targetCountry: e.target.value })}
              />
            </div>
          </div>
        </div>

        {/* Advanced Writing Guidelines Accordion */}
        <div className="card" style={{ marginBottom: '2rem' }}>
          <div
            onClick={() => setShowAdvanced(!showAdvanced)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
              <Sliders size={18} className="text-muted" />
              <div>
                <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#0F172A' }}>
                  Advanced Writing Guidelines & Compliance
                </h4>
                <div style={{ fontSize: '0.775rem', color: '#64748B' }}>
                  All high-EEAT, AEO, and GEO optimizations are automatically enabled by default.
                </div>
              </div>
            </div>
            {showAdvanced ? <ChevronUp size={18} className="text-muted" /> : <ChevronDown size={18} className="text-muted" />}
          </div>

          {showAdvanced && (
            <div style={{ marginTop: '1.25rem', paddingTop: '1.25rem', borderTop: '1px solid #F1F5F9' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.875rem' }}>
                {[
                  { key: 'seo', label: 'SEO optimization', desc: 'Keyword distribution and title tags' },
                  { key: 'aeo', label: 'AEO direct answers', desc: '40-60 word quotable answer boxes' },
                  { key: 'eeat', label: 'EEAT principles', desc: 'Experience signals & practitioner perspective' },
                  { key: 'geo', label: 'GEO-aware writing', desc: 'Entity clarity for Perplexity/SearchGPT' },
                  { key: 'naturalKeywords', label: 'Natural keyword placement', desc: 'Banish mechanical stuffing' },
                  { key: 'properHeadings', label: 'Proper heading hierarchy', desc: 'H1, H2, and H3 nested order' },
                  { key: 'introConstraints', label: 'Introduction (100–250 words)', desc: 'Problem hook and roadmap' },
                  { key: 'detailedConclusion', label: 'Detailed conclusion', desc: 'Strategic summary & takeaways' },
                  { key: 'relevantFaqs', label: 'Relevant FAQs', desc: '4-6 direct-answer user questions' },
                  { key: 'metaTags', label: 'Meta title & description', desc: 'Click-worthy SERP snippets' }
                ].map((item) => (
                  <label
                    key={item.key}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.5rem',
                      padding: '0.625rem',
                      borderRadius: '6px',
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                      cursor: 'pointer'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={formData.advancedGuidelines[item.key] !== false}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          advancedGuidelines: {
                            ...formData.advancedGuidelines,
                            [item.key]: e.target.checked
                          }
                        })
                      }
                      style={{ marginTop: '3px' }}
                    />
                    <div>
                      <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#0F172A' }}>{item.label}</div>
                      <div style={{ fontSize: '0.725rem', color: '#64748B' }}>{item.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Submit Action Bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '1rem' }}>
          <button
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={isGenerating}
            style={{ minWidth: '220px' }}
          >
            {isGenerating ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                <span>Generating Blog...</span>
              </>
            ) : (
              <>
                <Sparkles size={18} />
                <span>Generate My Blog</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Multi-Step Generation Modal */}
      {isGenerating && (
        <div className="modal-overlay">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="modal-body" style={{ textAlign: 'center', padding: '2.5rem 2rem' }}>
              <div
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '50%',
                  background: '#EEF2FF',
                  color: '#4F46E5',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 1.5rem auto'
                }}
              >
                <Sparkles size={28} className="animate-spin" />
              </div>

              <h3 style={{ fontFamily: 'Plus Jakarta Sans, sans-serif', fontSize: '1.25rem', fontWeight: 700, margin: '0 0 0.5rem 0' }}>
                Generating Your Blog Article
              </h3>
              <p style={{ color: '#64748B', fontSize: '0.875rem', marginBottom: '2rem' }}>
                WriteFlow AI is assembling your article with complete SEO, AEO, and EEAT coverage.
              </p>

              {/* Progress Steps */}
              <div style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {generationSteps.map((step, idx) => {
                  const isDone = idx < generationStep;
                  const isCurrent = idx === generationStep;
                  return (
                    <div
                      key={step}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                        padding: '0.625rem 0.75rem',
                        borderRadius: '6px',
                        background: isCurrent ? '#EEF2FF' : '#F8FAFC',
                        border: '1px solid',
                        borderColor: isCurrent ? '#C7D2FE' : '#E2E8F0',
                        fontSize: '0.8125rem'
                      }}
                    >
                      {isDone ? (
                        <CheckCircle2 size={16} color="#10B981" />
                      ) : isCurrent ? (
                        <Loader2 size={16} color="#4F46E5" className="animate-spin" />
                      ) : (
                        <div style={{ width: '16px', height: '16px', borderRadius: '50%', border: '2px solid #CBD5E1' }} />
                      )}
                      <span style={{ fontWeight: isCurrent ? 600 : 400, color: isCurrent ? '#1E1B4B' : '#475569' }}>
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

export default CreateBlog;
