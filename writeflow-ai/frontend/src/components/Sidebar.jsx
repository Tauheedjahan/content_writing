import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  PenTool,
  LayoutTemplate,
  Settings as SettingsIcon,
  ChevronRight
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import writoraLogo from '../assets/writora-logo.png';

const Sidebar = ({ mobileOpen, setMobileOpen }) => {
  const { user } = useAuth();

  const navItems = [
    { to: '/', label: 'Create Blog', icon: PenTool, exact: true },
    { to: '/templates', label: 'Templates', icon: LayoutTemplate },
    { to: '/settings', label: 'Settings', icon: SettingsIcon }
  ];

  return (
    <aside className={`app-sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
      {/* Brand Header with Writora Logo */}
      <div className="sidebar-header" style={{ padding: '0 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <NavLink
          to="/"
          className="brand-logo"
          onClick={() => setMobileOpen(false)}
          style={{ textDecoration: 'none', display: 'flex', alignItems: 'center' }}
        >
          <img
            src={writoraLogo}
            alt="Writora"
            style={{
              height: '42px',
              maxWidth: '185px',
              objectFit: 'contain',
              mixBlendMode: 'multiply',
              display: 'block'
            }}
          />
        </NavLink>
        <span className="badge-tag">AI</span>
      </div>

      {/* Navigation Links */}
      <nav className="sidebar-nav">
        <div className="nav-label">Navigation</div>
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
              <Icon size={18} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Sidebar Footer with Profile */}
      <div className="sidebar-footer">
        <NavLink to="/settings" className="user-profile-badge" onClick={() => setMobileOpen(false)}>
          <div className="user-avatar">{user?.avatar || 'W'}</div>
          <div className="user-info">
            <div className="user-name">{user?.name || 'Professional Writer'}</div>
            <div className="user-email">Pro Plan</div>
          </div>
          <ChevronRight size={14} className="text-muted" />
        </NavLink>
      </div>
    </aside>
  );
};

export default Sidebar;
