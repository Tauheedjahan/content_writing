import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  PenTool,
  FileEdit,
  Sparkles,
  BarChart3,
  Settings,
  ShieldCheck,
  ChevronRight
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBlog } from '../context/BlogContext';

const Sidebar = ({ mobileOpen, setMobileOpen }) => {
  const { user } = useAuth();
  const { currentBlog } = useBlog();

  const navItems = [
    { to: '/', label: 'Blog Generator', icon: PenTool, exact: true },
    { to: '/editor', label: 'Blog Editor', icon: FileEdit, hasDraft: Boolean(currentBlog) },
    { to: '/humanize', label: 'Humanization Studio', icon: Sparkles },
    { to: '/analysis', label: 'Content Analysis', icon: BarChart3 },
    { to: '/settings', label: 'Settings', icon: Settings }
  ];

  return (
    <aside className={`app-sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
      {/* Brand Header */}
      <div className="sidebar-header">
        <NavLink to="/" className="brand-logo" onClick={() => setMobileOpen(false)}>
          <div className="brand-icon">
            <Sparkles size={18} />
          </div>
          <div className="brand-text">
            WriteFlow <span>AI</span>
          </div>
        </NavLink>
        <span className="badge-tag">Stateless</span>
      </div>

      {/* Navigation Links */}
      <nav className="sidebar-nav">
        <div className="nav-label">Core Studio</div>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.exact}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              onClick={() => setMobileOpen(false)}
            >
              <Icon />
              <span>{item.label}</span>
              {item.hasDraft && (
                <span
                  style={{
                    marginLeft: 'auto',
                    width: '7px',
                    height: '7px',
                    borderRadius: '50%',
                    background: '#10B981'
                  }}
                  title="Active draft in memory"
                />
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Privacy Guarantee Banner */}
      <div style={{ padding: '0.875rem', margin: '0 0.75rem', background: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0', marginBottom: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', fontWeight: 700, color: '#0F172A', marginBottom: '3px' }}>
          <ShieldCheck size={14} color="#10B981" />
          <span>Zero Data Retention</span>
        </div>
        <p style={{ margin: 0, fontSize: '0.7rem', color: '#64748B', lineHeight: 1.35 }}>
          No work is backed up or saved to any database. Everything stays strictly in your browser.
        </p>
      </div>

      {/* Sidebar Footer with Profile */}
      <div className="sidebar-footer">
        <NavLink to="/settings" className="user-profile-badge" onClick={() => setMobileOpen(false)}>
          <div className="user-avatar">{user.avatar}</div>
          <div className="user-info">
            <div className="user-name">{user.name}</div>
            <div className="user-email">Session Active</div>
          </div>
          <ChevronRight size={14} className="text-muted" />
        </NavLink>
      </div>
    </aside>
  );
};

export default Sidebar;
