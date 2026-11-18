import React from 'react';
import { Link } from 'react-router-dom';
import {
  PenTool,
  Sparkles,
  Layers,
  CheckCircle2,
  HelpCircle,
  ShieldCheck,
  FileCheck2,
  Table
} from 'lucide-react';
import BlogGeneratorForm from '../components/BlogGeneratorForm';

const CreateBlog = () => {
  return (
    <div className="page-content" style={{ maxWidth: '1080px' }}>
      {/* Page Header */}
      <div style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.4rem' }}>
          <span className="badge badge-primary">
            <Sparkles size={12} />
            <span>Studio Mode</span>
          </span>
          <span style={{ fontSize: '0.8rem', color: '#786B63' }}>•</span>
          <span style={{ fontSize: '0.8rem', color: '#786B63' }}>
            Production-Grade Long-Form Engine
          </span>
        </div>

        <h1
          style={{
            fontFamily: 'Plus Jakarta Sans, sans-serif',
            fontSize: '1.95rem',
            fontWeight: 800,
            color: '#231B17',
            letterSpacing: '-0.025em',
            margin: '0 0 0.4rem 0'
          }}
        >
          Create New Blog
        </h1>
        <p style={{ color: '#483D36', fontSize: '0.95rem', margin: 0, maxWidth: '720px', lineHeight: 1.5 }}>
          Configure your target SEO keyword, context, and editorial preferences below.
          The engine will generate a publication-ready article with genuine structure, comparison tables, and FAQs.
        </p>
      </div>

      {/* Main Grid: Generator Form + Guidance Sidebar */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: '2rem', alignItems: 'start' }}>
        {/* Form Container */}
        <div className="card" style={{ border: '1px solid #E8DFD5', boxShadow: '0 4px 16px rgba(40, 25, 15, 0.04)' }}>
          <BlogGeneratorForm />
        </div>

        {/* Helpful Writing Guidelines Sidebar */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Quick Templates Card */}
          <div className="card" style={{ padding: '1.25rem', background: '#FDFBF7' }}>
            <h4
              style={{
                fontFamily: 'Plus Jakarta Sans, sans-serif',
                fontSize: '0.925rem',
                fontWeight: 700,
                color: '#231B17',
                margin: '0 0 0.4rem 0',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Layers size={16} color="#9D4221" />
              <span>Need Inspiration?</span>
            </h4>
            <p style={{ fontSize: '0.8rem', color: '#786B63', margin: '0 0 0.85rem 0', lineHeight: 1.4 }}>
              Start with one of our pre-configured templates designed for tutorials, comparisons, or pillar guides.
            </p>
            <Link to="/templates" className="btn btn-secondary btn-sm w-full">
              <span>Explore 6 Templates</span>
            </Link>
          </div>

          {/* Quality Guarantees Card */}
          <div className="card" style={{ padding: '1.25rem' }}>
            <h4
              style={{
                fontFamily: 'Plus Jakarta Sans, sans-serif',
                fontSize: '0.925rem',
                fontWeight: 700,
                color: '#231B17',
                margin: '0 0 0.75rem 0',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <FileCheck2 size={16} color="#2E7D32" />
              <span>Output Guarantees</span>
            </h4>

            <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <li style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.8rem', color: '#483D36', lineHeight: 1.35 }}>
                <CheckCircle2 size={15} color="#2E7D32" style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>Single H1 with hierarchical H2 &amp; H3 progression.</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.8rem', color: '#483D36', lineHeight: 1.35 }}>
                <CheckCircle2 size={15} color="#2E7D32" style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>Direct-answer summaries after question headings.</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.8rem', color: '#483D36', lineHeight: 1.35 }}>
                <CheckCircle2 size={15} color="#2E7D32" style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>Structured Markdown comparison tables included.</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.8rem', color: '#483D36', lineHeight: 1.35 }}>
                <CheckCircle2 size={15} color="#2E7D32" style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>Numbered instructions and bulleted lists.</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.8rem', color: '#483D36', lineHeight: 1.35 }}>
                <CheckCircle2 size={15} color="#2E7D32" style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>4-5 relevant FAQs with concise, direct answers.</span>
              </li>
            </ul>
          </div>

          {/* Privacy Note */}
          <div
            style={{
              padding: '1rem',
              borderRadius: '8px',
              background: '#FDFBF7',
              border: '1px solid #E8DFD5',
              fontSize: '0.775rem',
              color: '#786B63',
              lineHeight: 1.45
            }}
          >
            <div style={{ fontWeight: 600, color: '#231B17', marginBottom: '3px', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <ShieldCheck size={14} color="#9D4221" />
              <span>Client-Side UI Mode</span>
            </div>
            This preview stage operates completely with client-side mock synthesis. No paid AI API key is needed.
          </div>
        </div>
      </div>
    </div>
  );
};

export default CreateBlog;
