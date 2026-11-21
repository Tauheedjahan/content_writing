import React, { useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Sparkles,
  ArrowRight,
  TrendingUp,
  Info,
  ExternalLink,
  Target,
  FileText,
  Sliders,
  Check,
  X,
  Loader2
} from 'lucide-react';

const BlogQualityAnalyzer = ({
  auditData,
  onReanalyze,
  isReanalyzing = false,
  onApplySectionFix,
  currentBlog
}) => {
  // Collapsible category accordions state (default open first 3)
  const [expandedCategories, setExpandedCategories] = useState({
    content_quality: true,
    eeat: true,
    aeo: true,
    onpage_seo: true,
    search_intent: false,
    factual_accuracy: false,
    readability_structure: false,
    publishing_stage: false
  });

  // Expanded individual check item details
  const [expandedChecks, setExpandedChecks] = useState({});

  // Priority improvements tab: 'high' | 'medium' | 'low'
  const [activePriorityTab, setActivePriorityTab] = useState('high');

  // AI-Assisted Section Fix Modal State
  const [fixModalData, setFixModalData] = useState(null);
  const [isFixingSection, setIsFixingSection] = useState(false);
  const [fixError, setFixError] = useState(null);

  if (!auditData) return null;

  const {
    overallScore = 80,
    status = 'Good',
    editorialDisclaimer,
    summary,
    counts = {},
    comparison = {},
    categories = [],
    priorityImprovements = {}
  } = auditData;

  const toggleCategory = (catId) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [catId]: !prev[catId]
    }));
  };

  const toggleCheck = (checkKey) => {
    setExpandedChecks((prev) => ({
      ...prev,
      [checkKey]: !prev[checkKey]
    }));
  };

  const expandAll = () => {
    const all = {};
    categories.forEach((c) => {
      all[c.id] = true;
    });
    setExpandedCategories(all);
  };

  const collapseAll = () => {
    const none = {};
    categories.forEach((c) => {
      none[c.id] = false;
    });
    setExpandedCategories(none);
  };

  // Status color styles
  const getStatusBadgeStyle = (itemStatus) => {
    switch (itemStatus) {
      case 'Present':
        return { bg: '#DCFCE7', color: '#166534', border: '#BBF7D0', label: 'Present' };
      case 'Partially Present':
        return { bg: '#FEF3C7', color: '#92400E', border: '#FDE68A', label: 'Partially Present' };
      case 'Missing':
        return { bg: '#FEE2E2', color: '#991B1B', border: '#FECACA', label: 'Missing' };
      case 'Requires Website Check':
        return { bg: '#F1F5F9', color: '#475569', border: '#CBD5E1', label: 'Requires Website Check' };
      case 'Not Provided':
        return { bg: '#F8FAFC', color: '#64748B', border: '#E2E8F0', label: 'Not Provided' };
      case 'Cannot Verify':
      case 'Needs Verification':
        return { bg: '#FFFBEB', color: '#B45309', border: '#FDE68A', label: 'Cannot Verify' };
      case 'Not Applicable':
      default:
        return { bg: '#F8FAFC', color: '#64748B', border: '#E2E8F0', label: 'Not Applicable' };
    }
  };

  // Overall Score styling
  const getOverallScoreTheme = (score) => {
    if (score >= 90) {
      return { color: '#166534', bg: '#DCFCE7', border: '#86EFAC', label: 'Excellent' };
    }
    if (score >= 75) {
      return { color: '#8A4B29', bg: '#FAF2ED', border: '#F3DDD3', label: 'Good' };
    }
    if (score >= 60) {
      return { color: '#B45309', bg: '#FEF3C7', border: '#FDE68A', label: 'Needs Improvement' };
    }
    return { color: '#991B1B', bg: '#FEE2E2', border: '#FCA5A5', label: 'Requires Major Improvements' };
  };

  const overallTheme = getOverallScoreTheme(overallScore);

  // Trigger AI-Assisted Section Fix
  const handleInitiateFix = async (item) => {
    setFixError(null);
    setFixModalData({
      item,
      sectionTitle: item.sectionHeading || item.title || item.name,
      issue: item.issue || item.reason,
      recommendation: item.recommendation,
      example: item.example,
      improvedText: null,
      explanation: null
    });

    setIsFixingSection(true);

    try {
      if (onApplySectionFix) {
        const result = await onApplySectionFix({
          sectionTitle: item.sectionHeading || item.title || item.name,
          issue: item.issue || item.reason,
          recommendation: item.recommendation,
          example: item.example,
          originalSection: '' // handled in context
        });

        setFixModalData((prev) => ({
          ...prev,
          improvedText: result.improvedSection,
          explanation: result.explanation
        }));
      }
    } catch (err) {
      setFixError(err.message || 'Failed to generate section improvement.');
    } finally {
      setIsFixingSection(false);
    }
  };

  const priorityList = priorityImprovements[activePriorityTab] || [];
  const highCount = (priorityImprovements.high || []).length;
  const medCount = (priorityImprovements.medium || []).length;
  const lowCount = (priorityImprovements.low || []).length;

  return (
    <div
      className="card blog-quality-analyzer"
      style={{
        marginTop: '2.5rem',
        padding: '2rem 2.25rem',
        background: '#FFFFFF',
        border: '1.5px solid #E8DFD5',
        borderRadius: '14px',
        boxShadow: '0 8px 30px rgba(35, 27, 23, 0.06)'
      }}
    >
      {/* 1. Header Banner & Actions */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          paddingBottom: '1.25rem',
          borderBottom: '1px solid #F0E8DE'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              background: '#FAF2ED',
              border: '1px solid #F3DDD3',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <ShieldCheck size={22} color="#9D4221" />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h3 style={{ margin: 0, fontSize: '1.3rem', color: '#231B17' }}>
                Blog Quality &amp; SEO Audit
              </h3>
              <span className="badge badge-primary">E-E-A-T &amp; AEO Engine</span>
            </div>
            <div style={{ fontSize: '0.8rem', color: '#786B63', marginTop: '2px' }}>
              Evaluates search intent, E-E-A-T depth, direct answers, and on-page optimization.
            </div>
          </div>
        </div>

        {/* Re-analyze Action Button */}
        <div>
          <button
            type="button"
            onClick={onReanalyze}
            disabled={isReanalyzing}
            className="btn btn-secondary btn-sm"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '0.55rem 1rem',
              fontWeight: 600,
              cursor: isReanalyzing ? 'not-allowed' : 'pointer'
            }}
          >
            {isReanalyzing ? (
              <>
                <Loader2 size={15} className="spin" color="#9D4221" />
                <span>Re-analyzing Article...</span>
              </>
            ) : (
              <>
                <RefreshCw size={15} color="#9D4221" />
                <span>Re-analyze Blog</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 2. Overall Score & Health Summary Card */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '1.5rem',
          padding: '1.5rem 0',
          alignItems: 'center'
        }}
      >
        {/* Score Ring Display */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '1.25rem',
            padding: '1.25rem',
            background: '#FAF7F2',
            borderRadius: '12px',
            border: '1px solid #E8DFD5'
          }}
        >
          <div
            style={{
              width: '84px',
              height: '84px',
              borderRadius: '50%',
              background: overallTheme.bg,
              border: `3px solid ${overallTheme.color}`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <span
              style={{
                fontSize: '1.85rem',
                fontWeight: 800,
                color: overallTheme.color,
                fontFamily: 'JetBrains Mono, monospace',
                lineHeight: 1
              }}
            >
              {overallScore}
            </span>
            <span style={{ fontSize: '0.65rem', fontWeight: 700, color: overallTheme.color, textTransform: 'uppercase' }}>
              / 100
            </span>
          </div>

          <div>
            <div style={{ fontSize: '0.725rem', fontWeight: 700, color: '#786B63', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Content Quality Score
            </div>
            <div style={{ marginTop: '4px' }}>
              <span
                style={{
                  display: 'inline-block',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  background: overallTheme.bg,
                  color: overallTheme.color,
                  border: `1px solid ${overallTheme.border}`
                }}
              >
                {overallTheme.label}
              </span>
            </div>
            <div style={{ fontSize: '0.75rem', color: '#786B63', marginTop: '6px' }}>
              Based on {counts.totalChecks || 27} individually audited checkpoints with verified evidence.
            </div>
          </div>
        </div>

        {/* Checkpoint Statistics Overview */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))',
            gap: '0.6rem'
          }}
        >
          <div
            style={{
              padding: '0.75rem 0.6rem',
              borderRadius: '10px',
              background: '#DCFCE7',
              border: '1px solid #BBF7D0',
              textAlign: 'center'
            }}
          >
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#166534', fontFamily: 'JetBrains Mono, monospace' }}>
              {counts.passedChecks ?? 0}
            </div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#166534', marginTop: '2px' }}>
              Passed
            </div>
          </div>

          <div
            style={{
              padding: '0.75rem 0.6rem',
              borderRadius: '10px',
              background: '#FEF3C7',
              border: '1px solid #FDE68A',
              textAlign: 'center'
            }}
          >
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#92400E', fontFamily: 'JetBrains Mono, monospace' }}>
              {counts.partiallyPassedChecks ?? 0}
            </div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#92400E', marginTop: '2px' }}>
              Partial
            </div>
          </div>

          <div
            style={{
              padding: '0.75rem 0.6rem',
              borderRadius: '10px',
              background: '#FEE2E2',
              border: '1px solid #FECACA',
              textAlign: 'center'
            }}
          >
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#991B1B', fontFamily: 'JetBrains Mono, monospace' }}>
              {counts.missingChecks ?? 0}
            </div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#991B1B', marginTop: '2px' }}>
              Missing
            </div>
          </div>

          <div
            style={{
              padding: '0.75rem 0.6rem',
              borderRadius: '10px',
              background: '#FFFBEB',
              border: '1px solid #FDE68A',
              textAlign: 'center'
            }}
          >
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#B45309', fontFamily: 'JetBrains Mono, monospace' }}>
              {counts.cannotVerifyChecks ?? 0}
            </div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#B45309', marginTop: '2px' }}>
              Cannot Verify
            </div>
          </div>

          <div
            style={{
              padding: '0.75rem 0.6rem',
              borderRadius: '10px',
              background: '#F8FAFC',
              border: '1px solid #CBD5E1',
              textAlign: 'center'
            }}
          >
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#334155', fontFamily: 'JetBrains Mono, monospace' }}>
              {counts.totalChecks ?? 27}
            </div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#475569', marginTop: '2px' }}>
              Total Audited
            </div>
          </div>
        </div>
      </div>

      {/* Editorial Disclaimer Notice */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '0.65rem 0.95rem',
          background: '#F8FAFC',
          border: '1px solid #E2E8F0',
          borderRadius: '8px',
          fontSize: '0.76rem',
          color: '#64748B',
          lineHeight: 1.4,
          marginBottom: '1.5rem'
        }}
      >
        <Info size={15} color="#64748B" style={{ flexShrink: 0 }} />
        <span>
          {editorialDisclaimer ||
            "This score is WriteFlow AI's editorial assessment, NOT an official Google score, Google ranking factor measurement or guarantee of ranking."}
        </span>
      </div>

      {/* Re-Analysis Comparison Progress Banner (if re-analyzed) */}
      {comparison?.isReanalysis && (
        <div
          style={{
            padding: '1rem 1.25rem',
            background: comparison.scoreDiff >= 0 ? '#F0FDF4' : '#FEF2F2',
            border: `1px solid ${comparison.scoreDiff >= 0 ? '#BBF7D0' : '#FCA5A5'}`,
            borderRadius: '10px',
            marginBottom: '1.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <TrendingUp size={18} color={comparison.scoreDiff >= 0 ? '#166534' : '#991B1B'} />
            <span style={{ fontSize: '0.9rem', fontWeight: 700, color: comparison.scoreDiff >= 0 ? '#166534' : '#991B1B' }}>
              Re-analysis Progress: Score {comparison.scoreDiff >= 0 ? `+${comparison.scoreDiff}` : comparison.scoreDiff} Points
              {comparison.previousScore !== null && ` (Previous: ${comparison.previousScore} → Current: ${overallScore})`}
            </span>
          </div>

          {Array.isArray(comparison.resolvedIssues) && comparison.resolvedIssues.length > 0 && (
            <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: '#14532D' }}>
              <strong>Resolved Improvements:</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                {comparison.resolvedIssues.map((res, idx) => (
                  <span
                    key={idx}
                    style={{
                      background: '#DCFCE7',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontSize: '0.74rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <Check size={12} color="#166534" />
                    <span>{res}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {Array.isArray(comparison.remainingIssues) && comparison.remainingIssues.length > 0 && (
            <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: '#92400E' }}>
              <strong>Remaining Focus Areas:</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                {comparison.remainingIssues.map((rem, idx) => (
                  <span
                    key={idx}
                    style={{
                      background: '#FEF3C7',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontSize: '0.74rem'
                    }}
                  >
                    • {rem}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Priority-Based Actionable Improvements Tabs */}
      <div
        style={{
          marginBottom: '2rem',
          padding: '1.25rem',
          background: '#FAF7F2',
          borderRadius: '12px',
          border: '1px solid #E8DFD5'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h4 style={{ margin: 0, fontSize: '1.05rem', color: '#231B17', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Sparkles size={16} color="#9D4221" />
              <span>Smart Actionable Recommendations</span>
            </h4>
            <div style={{ fontSize: '0.78rem', color: '#786B63', marginTop: '2px' }}>
              Specific, evidence-based recommendations to elevate article credibility and search readiness.
            </div>
          </div>

          {/* Priority Tabs */}
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              onClick={() => setActivePriorityTab('high')}
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                fontSize: '0.75rem',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                background: activePriorityTab === 'high' ? '#991B1B' : '#FFFFFF',
                color: activePriorityTab === 'high' ? '#FFFFFF' : '#991B1B',
                boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
              }}
            >
              High Priority ({highCount})
            </button>
            <button
              type="button"
              onClick={() => setActivePriorityTab('medium')}
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                fontSize: '0.75rem',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                background: activePriorityTab === 'medium' ? '#B45309' : '#FFFFFF',
                color: activePriorityTab === 'medium' ? '#FFFFFF' : '#B45309',
                boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
              }}
            >
              Medium Priority ({medCount})
            </button>
            <button
              type="button"
              onClick={() => setActivePriorityTab('low')}
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                fontSize: '0.75rem',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                background: activePriorityTab === 'low' ? '#475569' : '#FFFFFF',
                color: activePriorityTab === 'low' ? '#FFFFFF' : '#475569',
                boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
              }}
            >
              Low Priority ({lowCount})
            </button>
          </div>
        </div>

        {/* Priority Improvement Cards List */}
        {priorityList.length === 0 ? (
          <div style={{ padding: '1.25rem', textAlign: 'center', background: '#FFFFFF', borderRadius: '8px', border: '1px solid #E8DFD5' }}>
            <CheckCircle2 size={24} color="#166534" style={{ margin: '0 auto 6px auto' }} />
            <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#166534' }}>
              No {activePriorityTab} priority issues detected!
            </div>
            <div style={{ fontSize: '0.75rem', color: '#786B63', marginTop: '2px' }}>
              This section meets our high editorial quality criteria.
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {priorityList.map((rec, idx) => (
              <div
                key={rec.id || idx}
                style={{
                  padding: '1rem 1.15rem',
                  background: '#FFFFFF',
                  borderRadius: '10px',
                  border: '1px solid #E8DFD5',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background:
                            activePriorityTab === 'high'
                              ? '#FEE2E2'
                              : activePriorityTab === 'medium'
                              ? '#FEF3C7'
                              : '#F1F5F9',
                          color:
                            activePriorityTab === 'high'
                              ? '#991B1B'
                              : activePriorityTab === 'medium'
                              ? '#92400E'
                              : '#475569'
                        }}
                      >
                        {rec.category || 'Quality'}
                      </span>
                      {rec.sectionHeading && (
                        <span style={{ fontSize: '0.72rem', color: '#8A4B29', fontWeight: 600 }}>
                          Section: {rec.sectionHeading}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#231B17' }}>
                      {rec.title}
                    </div>
                  </div>

                  {/* AI Fix Action Button */}
                  {onApplySectionFix && (
                    <button
                      type="button"
                      onClick={() => handleInitiateFix(rec)}
                      className="btn btn-primary btn-sm"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                        fontSize: '0.75rem',
                        padding: '4px 10px',
                        fontWeight: 600
                      }}
                    >
                      <Sparkles size={13} />
                      <span>Improve This Section</span>
                    </button>
                  )}
                </div>

                <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: '#483D36', lineHeight: 1.45 }}>
                  <strong>Diagnostic Reason:</strong> {rec.issue}
                </div>

                {rec.whyItMatters && (
                  <div style={{ marginTop: '0.35rem', fontSize: '0.8rem', color: '#8A4B29', lineHeight: 1.45 }}>
                    <strong>Why It Matters:</strong> {rec.whyItMatters}
                  </div>
                )}

                <div style={{ marginTop: '0.35rem', fontSize: '0.8rem', color: '#166534', lineHeight: 1.45 }}>
                  <strong>Actionable Fix:</strong> {rec.recommendation}
                </div>

                {rec.example && (
                  <div
                    style={{
                      marginTop: '0.5rem',
                      padding: '0.55rem 0.75rem',
                      background: '#FAF7F2',
                      borderRadius: '6px',
                      borderLeft: '3px solid #9D4221',
                      fontSize: '0.76rem',
                      color: '#231B17',
                      lineHeight: 1.4
                    }}
                  >
                    <strong>Practical Example:</strong> "{rec.example}"
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Comprehensive Audit Category Accordions */}
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h4 style={{ margin: 0, fontSize: '1.05rem', color: '#231B17' }}>
              Detailed Checkpoint Breakdown
            </h4>
            <div style={{ fontSize: '0.78rem', color: '#786B63', marginTop: '2px' }}>
              Inspect individual checklist items, evidence extracted from the text, and recommendations.
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={expandAll}
              style={{ background: 'none', border: 'none', color: '#9D4221', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
            >
              Expand All
            </button>
            <span style={{ color: '#E8DFD5' }}>•</span>
            <button
              type="button"
              onClick={collapseAll}
              style={{ background: 'none', border: 'none', color: '#786B63', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
            >
              Collapse All
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {categories.map((cat) => {
            const isExpanded = expandedCategories[cat.id];
            const checks = cat.checks || [];
            const catPassed = checks.filter((c) => c.status === 'Present').length;
            const catTotal = checks.length;

            return (
              <div
                key={cat.id}
                style={{
                  border: '1px solid #E8DFD5',
                  borderRadius: '10px',
                  background: '#FFFFFF',
                  overflow: 'hidden',
                  transition: 'border-color 0.15s ease'
                }}
              >
                {/* Category Header */}
                <div
                  onClick={() => toggleCategory(cat.id)}
                  style={{
                    padding: '0.95rem 1.25rem',
                    background: isExpanded ? '#FAF7F2' : '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    userSelect: 'none',
                    borderBottom: isExpanded ? '1px solid #E8DFD5' : 'none'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div
                      style={{
                        fontSize: '0.92rem',
                        fontWeight: 700,
                        color: '#231B17'
                      }}
                    >
                      {cat.name}
                    </div>
                    {cat.score !== null && (
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '1px 8px',
                          borderRadius: '999px',
                          background: cat.score >= 85 ? '#DCFCE7' : cat.score >= 70 ? '#FAF2ED' : '#FEE2E2',
                          color: cat.score >= 85 ? '#166534' : cat.score >= 70 ? '#8A4B29' : '#991B1B'
                        }}
                      >
                        {cat.score}/100
                      </span>
                    )}
                    {(cat.status === 'Requires Website Check' || cat.id === 'publishing_stage') && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          padding: '1px 6px',
                          borderRadius: '4px',
                          background: '#F1F5F9',
                          color: '#475569'
                        }}
                      >
                        Publishing Stage (Optional)
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontSize: '0.75rem', color: '#786B63', fontWeight: 600 }}>
                      {catPassed}/{catTotal} Passed
                    </span>
                    {isExpanded ? <ChevronUp size={16} color="#786B63" /> : <ChevronDown size={16} color="#786B63" />}
                  </div>
                </div>

                {/* Category Body */}
                {isExpanded && (
                  <div style={{ padding: '1rem 1.25rem' }}>
                    {cat.description && (
                      <div style={{ fontSize: '0.78rem', color: '#786B63', marginBottom: '0.75rem' }}>
                        {cat.description}
                      </div>
                    )}

                    {/* Subdimensions for E-E-A-T */}
                    {cat.subdimensions && (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                          gap: '0.6rem',
                          padding: '0.75rem',
                          background: '#FAF7F2',
                          borderRadius: '8px',
                          marginBottom: '1rem',
                          fontSize: '0.74rem'
                        }}
                      >
                        {Object.entries(cat.subdimensions).map(([dim, desc]) => (
                          <div key={dim}>
                            <strong style={{ textTransform: 'capitalize', color: '#9D4221' }}>{dim}:</strong>{' '}
                            <span style={{ color: '#483D36' }}>{desc}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Checklist Items */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                      {checks.map((chk, cIdx) => {
                        const checkKey = `${cat.id}_${cIdx}`;
                        const isCheckExpanded = expandedChecks[checkKey];
                        const badgeStyle = getStatusBadgeStyle(chk.status);

                        return (
                          <div
                            key={checkKey}
                            style={{
                              padding: '0.75rem 0.95rem',
                              borderRadius: '8px',
                              background: '#FDFBF7',
                              border: '1px solid #E8DFD5'
                            }}
                          >
                            <div
                              onClick={() => toggleCheck(checkKey)}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                cursor: 'pointer',
                                userSelect: 'none'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#231B17' }}>
                                  {chk.name}
                                </span>
                                {chk.dimension && (
                                  <span style={{ fontSize: '0.7rem', color: '#8A4B29', fontWeight: 600 }}>
                                    ({chk.dimension})
                                  </span>
                                )}
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span
                                  style={{
                                    fontSize: '0.72rem',
                                    fontWeight: 700,
                                    padding: '2px 8px',
                                    borderRadius: '999px',
                                    background: badgeStyle.bg,
                                    color: badgeStyle.color,
                                    border: `1px solid ${badgeStyle.border}`
                                  }}
                                >
                                  {badgeStyle.label}
                                </span>
                                {isCheckExpanded ? <ChevronUp size={14} color="#786B63" /> : <ChevronDown size={14} color="#786B63" />}
                              </div>
                            </div>

                            {/* Expanded Check Detail */}
                            {isCheckExpanded && (
                              <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid #EFE8DF', fontSize: '0.78rem' }}>
                                {chk.reason && (
                                  <div style={{ marginBottom: '0.35rem', color: '#483D36', lineHeight: 1.4 }}>
                                    <strong>Observation / Reason:</strong> {chk.reason}
                                  </div>
                                )}

                                {chk.evidence && (
                                  <div style={{ marginBottom: '0.35rem', color: '#64748B', lineHeight: 1.4 }}>
                                    <strong>Evidence from Article:</strong> "{chk.evidence}"
                                  </div>
                                )}

                                {chk.recommendation && (
                                  <div style={{ marginBottom: '0.35rem', color: '#166534', lineHeight: 1.4 }}>
                                    <strong>Actionable Recommendation:</strong> {chk.recommendation}
                                  </div>
                                )}

                                {chk.example && (
                                  <div
                                    style={{
                                      marginTop: '0.45rem',
                                      padding: '0.45rem 0.65rem',
                                      background: '#FAF7F2',
                                      borderRadius: '4px',
                                      borderLeft: '2px solid #9D4221',
                                      color: '#231B17',
                                      lineHeight: 1.35
                                    }}
                                  >
                                    <strong>Example:</strong> "{chk.example}"
                                  </div>
                                )}

                                {onApplySectionFix && chk.status !== 'Present' && chk.status !== 'Requires Website Check' && (
                                  <div style={{ marginTop: '0.65rem', display: 'flex', justifyContent: 'flex-end' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleInitiateFix(chk)}
                                      className="btn btn-secondary btn-sm"
                                      style={{
                                        fontSize: '0.72rem',
                                        padding: '3px 8px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '4px'
                                      }}
                                    >
                                      <Sparkles size={12} color="#9D4221" />
                                      <span>Fix This Check</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. AI-Assisted Section Improvement Modal */}
      {fixModalData && (
        <div className="modal-overlay" style={{ zIndex: 1200 }}>
          <div
            className="modal-card"
            style={{
              maxWidth: '720px',
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Sparkles size={18} color="#9D4221" />
                <h3 style={{ margin: 0, fontSize: '1.15rem' }}>AI-Assisted Section Improvement</h3>
              </div>
              <button
                type="button"
                onClick={() => setFixModalData(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#786B63' }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ overflowY: 'auto', flex: 1, padding: '1.25rem 1.5rem' }}>
              <div style={{ marginBottom: '1rem' }}>
                <div style={{ fontSize: '0.725rem', fontWeight: 700, color: '#8A4B29', textTransform: 'uppercase' }}>
                  Target Section / Check
                </div>
                <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#231B17', marginTop: '2px' }}>
                  {fixModalData.sectionTitle}
                </div>
              </div>

              <div
                style={{
                  padding: '0.75rem 1rem',
                  background: '#FEF3C7',
                  border: '1px solid #FDE68A',
                  borderRadius: '8px',
                  marginBottom: '1rem',
                  fontSize: '0.8rem',
                  color: '#92400E'
                }}
              >
                <strong>Audit Recommendation:</strong> {fixModalData.recommendation}
              </div>

              {isFixingSection ? (
                <div style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
                  <Loader2 size={32} className="spin" color="#9D4221" style={{ margin: '0 auto 0.75rem auto' }} />
                  <h4 style={{ margin: '0 0 0.25rem 0', color: '#231B17' }}>Synthesizing Improved Section...</h4>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: '#786B63' }}>
                    Gemini is rewriting the section to integrate verified evidence without modifying your tone.
                  </p>
                </div>
              ) : fixError ? (
                <div
                  style={{
                    padding: '0.85rem',
                    background: '#FEE2E2',
                    border: '1px solid #FCA5A5',
                    borderRadius: '8px',
                    color: '#991B1B',
                    fontSize: '0.82rem'
                  }}
                >
                  <strong>Error:</strong> {fixError}
                </div>
              ) : fixModalData.improvedText ? (
                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#166534', marginBottom: '0.35rem' }}>
                    Proposed Enhanced Markdown:
                  </div>
                  <textarea
                    readOnly
                    rows={8}
                    value={fixModalData.improvedText}
                    style={{
                      width: '100%',
                      fontFamily: 'JetBrains Mono, monospace',
                      fontSize: '0.82rem',
                      lineHeight: 1.5,
                      padding: '0.75rem',
                      borderRadius: '6px',
                      border: '1px solid #E8DFD5',
                      background: '#FAF7F2',
                      color: '#231B17'
                    }}
                  />

                  {fixModalData.explanation && (
                    <div style={{ marginTop: '0.65rem', fontSize: '0.78rem', color: '#483D36', lineHeight: 1.4 }}>
                      <strong>Summary of Changes:</strong> {fixModalData.explanation}
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setFixModalData(null)}
              >
                Cancel
              </button>

              {fixModalData.improvedText && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    if (onApplySectionFix && fixModalData.improvedText) {
                      // Call callback or inject text
                      onApplySectionFix({
                        applyImmediate: true,
                        improvedText: fixModalData.improvedText,
                        sectionTitle: fixModalData.sectionTitle
                      });
                    }
                    setFixModalData(null);
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <CheckCircle2 size={16} />
                  <span>Accept &amp; Insert into Article</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BlogQualityAnalyzer;
