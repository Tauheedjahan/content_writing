import React from 'react';
import { useLocation, Link } from 'react-router-dom';
import { Menu, X, PlusCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const TopNavbar = ({ mobileOpen, setMobileOpen }) => {
  const location = useLocation();
  const { user } = useAuth();

  const getPageDetails = () => {
    const path = location.pathname;
    if (path === '/') return { title: 'Create Blog', pill: 'AI Generator' };
    if (path.startsWith('/editor')) return { title: 'Blog Editor', pill: 'Workspace' };
    if (path === '/templates') return { title: 'Blog Templates', pill: 'Curated Outlines' };
    if (path === '/settings') return { title: 'Settings', pill: 'Preferences' };
    return { title: 'Writora', pill: 'Platform' };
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
        {/* Quick CTA to Create Blog if not already on the home create page */}
        {location.pathname !== '/' && (
          <Link to="/" className="btn btn-primary btn-sm">
            <PlusCircle size={15} />
            <span>Create Blog</span>
          </Link>
        )}

        {/* User Avatar */}
        <Link to="/settings" style={{ textDecoration: 'none' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              background: '#FBF4F0',
              color: '#9D4221',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: '0.85rem',
              border: '1px solid #F3DDD3',
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
            title="User Profile & Settings"
          >
            {user?.avatar || 'W'}
          </div>
        </Link>
      </div>
    </header>
  );
};

export default TopNavbar;
