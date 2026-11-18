import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LayoutTemplate,
  Sparkles,
  ArrowRight,
  ListOrdered,
  Columns2,
  BookOpen,
  Lightbulb,
  GraduationCap,
  CheckCircle2,
  FileCheck2
} from 'lucide-react';
import { useBlog } from '../context/BlogContext';
import { MOCK_TEMPLATES } from '../utils/mockBlogGenerator';

const ICON_MAP = {
  ListOrdered,
  Columns2,
  BookOpen,
  Sparkles,
  Lightbulb,
  GraduationCap
};

const Templates = () => {
  const navigate = useNavigate();
  const { selectTemplate } = useBlog();

  const handleUseTemplate = (template) => {
    selectTemplate(template);
    navigate('/');
  };

  return (
    <div className="page-content" style={{ maxWidth: '1240px' }}>
      {/* Header */}
      <div style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.4rem' }}>
          <span className="badge badge-primary">
            <LayoutTemplate size={12} />
            <span>Curated Architectures</span>
          </span>
          <span style={{ fontSize: '0.8rem', color: '#786B63' }}>•</span>
          <span style={{ fontSize: '0.8rem', color: '#786B63' }}>
            6 Proven Outlines
          </span>
        </div>

        <h1
          style={{
            fontFamily: 'Plus Jakarta Sans, sans-serif',
            fontSize: '1.95rem',
            fontWeight: 800,
            color: '#231B17',
            letterSpacing: '-0.025em',
            margin: '0 0 0.35rem 0'
          }}
        >
          Blog Templates
        </h1>
        <p style={{ color: '#483D36', fontSize: '0.95rem', margin: 0, maxWidth: '720px', lineHeight: 1.5 }}>
          Select a high-converting outline structure engineered for clear headings, comparison tables, and SEO readability.
          Clicking "Use Template" loads these parameters directly into the Blog Generator.
        </p>
      </div>

      {/* Templates Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
          gap: '1.5rem',
          marginBottom: '2.5rem'
        }}
      >
        {MOCK_TEMPLATES.map((tmpl) => {
          const IconComponent = ICON_MAP[tmpl.icon] || Sparkles;
          return (
            <div
              key={tmpl.id}
              className="card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                transition: 'all 0.18s ease',
                border: '1px solid #E8DFD5'
              }}
            >
              <div>
                {/* Top Badge & Icon */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '8px',
                      background: '#FBF4F0',
                      color: '#9D4221',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      border: '1px solid #F3DDD3'
                    }}
                  >
                    <IconComponent size={20} />
                  </div>
                  <span className="badge badge-primary">{tmpl.badge}</span>
                </div>

                {/* Name & Description */}
                <h3
                  style={{
                    fontFamily: 'Plus Jakarta Sans, sans-serif',
                    fontSize: '1.15rem',
                    fontWeight: 700,
                    color: '#231B17',
                    margin: '0 0 0.45rem 0'
                  }}
                >
                  {tmpl.name}
                </h3>
                <p style={{ fontSize: '0.85rem', color: '#483D36', margin: '0 0 1.25rem 0', lineHeight: 1.45 }}>
                  {tmpl.description}
                </p>

                {/* Metadata Pills */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1.25rem' }}>
                  <span
                    style={{
                      fontSize: '0.725rem',
                      background: '#F4EFEB',
                      color: '#483D36',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontWeight: 600
                    }}
                  >
                    Target: {tmpl.defaultWordCount}
                  </span>
                  <span
                    style={{
                      fontSize: '0.725rem',
                      background: '#F4EFEB',
                      color: '#483D36',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontWeight: 600
                    }}
                  >
                    Tone: {tmpl.defaultTone}
                  </span>
                </div>

                {/* Sample Overview */}
                <div
                  style={{
                    padding: '0.75rem',
                    background: '#FAF7F2',
                    borderRadius: '6px',
                    border: '1px solid #E8DFD5',
                    fontSize: '0.775rem',
                    color: '#786B63',
                    marginBottom: '1.5rem',
                    lineHeight: 1.4
                  }}
                >
                  <strong style={{ color: '#231B17' }}>Example Topic:</strong> {tmpl.sampleTopic}
                </div>
              </div>

              {/* Action Button */}
              <button
                type="button"
                className="btn btn-primary w-full"
                onClick={() => handleUseTemplate(tmpl)}
              >
                <span>Use Template</span>
                <ArrowRight size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default Templates;
