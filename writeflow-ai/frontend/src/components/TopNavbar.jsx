import React from 'react';
import { useLocation, Link, useNavigate } from 'react-router-dom';
import { Menu, X, PlusCircle, Trash2, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBlog } from '../context/BlogContext';

const TopNavbar = ({ mobileOpen, setMobileOpen }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { currentBlog, clearSession } = useBlog();

  // Determine current page title
  const getPageDetails = () => {
    const path = location.pathname;
    if (path === '/') return { title: 'Blog Generator', pill: 'AI Generation' };
    if (path.startsWith('/editor')) return { title: 'Blog Editor', pill: currentBlog ? 'Active Draft' : 'Workspace' };
    if (path === '/humanize') return { title: 'Humanization Studio', pill: 'One-Click Engine' };
    if (path.startsWith('/comparison')) return { title: 'Humanized Review', pill: 'Comparison' };
    if (path === '/analysis') return { title: 'Content Analysis', pill: 'SEO • AEO • EEAT • GEO' };
    if (path === '/settings') return { title: 'Settings', pill: 'Workspace' };
    return { title: 'WriteFlow AI', pill: 'Stateless' };
  };

  const { title, pill } = getPageDetails();

  return (
    <header className="app-topbar">
      <div className="topbar-left">
        <button
          className="icon-button mobile-only"
          style={{ display: window.innerWidth < 768 ? 'flex' : 'none' }}
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle Navigation"
        >
          {mobileOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
        <h1 className="page-title">{title}</h1>
        <span className="status-pill">
          <span className="dot" />
          {pill}
        </span>
      </div>

      <div className="topbar-right">
        {/* Zero Retention Indicator */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '5px',
            fontSize: '0.75rem',
            fontWeight: 600,
            color: '#059669',
            background: '#ECFDF5',
            padding: '4px 10px',
            borderRadius: '999px',
            border: '1px solid #A7F3D0'
          }}
        >
          <ShieldCheck size={14} />
          <span>Zero-Retention Mode</span>
        </div>

        {/* Clear Session Button (Wipe memory) */}
        {currentBlog && (
          <button
            className="btn btn-subtle btn-sm"
            onClick={() => {
              if (window.confirm('Wipe current draft from session memory?')) {
                clearSession();
                navigate('/');
              }
            }}
            title="Clear draft from session memory"
          >
            <Trash2 size={14} />
            <span>Clear Session</span>
          </button>
        )}

        {/* New Blog Button */}
        {location.pathname !== '/' && (
          <Link to="/" className="btn btn-primary btn-sm">
            <PlusCircle size={14} />
            <span>New Blog</span>
          </Link>
        )}

        {/* User Avatar */}
        <Link to="/settings" style={{ textDecoration: 'none' }}>
          <div
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '50%',
              background: '#EEF2FF',
              color: '#4F46E5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 600,
              fontSize: '0.8125rem',
              border: '1px solid rgba(79, 70, 229, 0.25)',
              cursor: 'pointer'
            }}
          >
            {user.avatar}
          </div>
        </Link>
      </div>
    </header>
  );
};

export default TopNavbar;
