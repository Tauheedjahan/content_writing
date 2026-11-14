import React, { useState, useEffect } from 'react';
import {
  User,
  Settings as SettingsIcon,
  ShieldCheck,
  Save,
  Trash2,
  Cpu
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBlog } from '../context/BlogContext';
import { systemApi } from '../services/api';

const Settings = () => {
  const { user, setUser, updateUserPreferences } = useAuth();
  const { clearSession, showToast } = useBlog();

  const [systemHealth, setSystemHealth] = useState(null);
  const [profileForm, setProfileForm] = useState({
    name: user.name,
    email: user.email,
    role: user.role
  });

  const [prefForm, setPrefForm] = useState({
    defaultTone: user.preferences?.defaultTone || 'Professional',
    defaultLanguage: user.preferences?.defaultLanguage || 'English',
    defaultWordCount: user.preferences?.defaultWordCount || '1,000–1,500'
  });

  useEffect(() => {
    systemApi.getHealth().then((res) => {
      setSystemHealth(res);
    }).catch(() => {
      setSystemHealth({
        status: 'healthy (stateless)',
        mode: 'privacy-first (no database storage)'
      });
    });
  }, []);

  const handleSaveProfile = (e) => {
    e.preventDefault();
    setUser((prev) => ({ ...prev, ...profileForm }));
    showToast('Profile information updated for current session!');
  };

  const handleSavePreferences = (e) => {
    e.preventDefault();
    updateUserPreferences(prefForm);
    showToast('Editorial defaults saved for current session!');
  };

  return (
    <div className="page-content" style={{ maxWidth: '980px' }}>
      {/* Header */}
      <div style={{ marginBottom: '2rem' }}>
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
          Settings & Privacy
        </h2>
        <p style={{ color: '#475569', fontSize: '0.95rem', margin: 0 }}>
          Manage your session defaults and privacy configurations. Zero data is retained on the server.
        </p>
      </div>

      {/* Privacy Guarantee Card */}
      <div
        className="card"
        style={{
          marginBottom: '1.5rem',
          borderLeft: '4px solid #10B981',
          background: 'linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 100%)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.875rem' }}>
          <div style={{ padding: '8px', borderRadius: '8px', background: '#ECFDF5', color: '#10B981' }}>
            <ShieldCheck size={24} />
          </div>
          <div>
            <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem', fontWeight: 700, color: '#0F172A' }}>
              Zero-Retention Policy Active
            </h3>
            <p style={{ margin: 0, fontSize: '0.825rem', color: '#475569', lineHeight: 1.5 }}>
              WriteFlow AI runs in stateless mode: no articles, versions, outlines, or backups are saved to any database or server disk. Everything resides strictly in your browser tab's volatile memory.
            </p>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
        {/* User Profile Card */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title" style={{ fontSize: '1.05rem' }}>Session Profile</h3>
            <p className="card-subtitle">Display settings for your current browser session.</p>
          </div>

          <form onSubmit={handleSaveProfile}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.25rem' }}>
              <div
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '50%',
                  background: '#EEF2FF',
                  color: '#4F46E5',
                  fontSize: '1.25rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: '2px solid rgba(79, 70, 229, 0.25)'
                }}
              >
                {user.avatar}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#0F172A' }}>{user.name}</div>
                <div style={{ fontSize: '0.8rem', color: '#64748B' }}>{user.role}</div>
              </div>
            </div>

            <div className="form-group">
              <label>Name</label>
              <input
                type="text"
                className="form-control"
                value={profileForm.name}
                onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Role</label>
              <input
                type="text"
                className="form-control"
                value={profileForm.role}
                onChange={(e) => setProfileForm({ ...profileForm, role: e.target.value })}
              />
            </div>

            <button type="submit" className="btn btn-secondary btn-sm">
              <Save size={14} />
              <span>Update Profile</span>
            </button>
          </form>
        </div>

        {/* Global Editorial Defaults */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title" style={{ fontSize: '1.05rem' }}>Default Generator Values</h3>
            <p className="card-subtitle">Default values when loading the Blog Generator form.</p>
          </div>

          <form onSubmit={handleSavePreferences}>
            <div className="form-group">
              <label>Default Writing Tone</label>
              <select
                className="form-control"
                value={prefForm.defaultTone}
                onChange={(e) => setPrefForm({ ...prefForm, defaultTone: e.target.value })}
              >
                <option value="Professional">Professional (Authoritative & clean)</option>
                <option value="Conversational">Conversational (Engaging & relatable)</option>
                <option value="Friendly">Friendly (Approachable)</option>
                <option value="Technical">Technical (In-depth architecture)</option>
                <option value="Persuasive">Persuasive (Decision-oriented)</option>
              </select>
            </div>

            <div className="form-group">
              <label>Default Word Count Target</label>
              <select
                className="form-control"
                value={prefForm.defaultWordCount}
                onChange={(e) => setPrefForm({ ...prefForm, defaultWordCount: e.target.value })}
              >
                <option value="500–800">500–800 words</option>
                <option value="1,000–1,500">1,000–1,500 words</option>
                <option value="1,500–2,000">1,500–2,000 words</option>
                <option value="2,000–2,500">2,000–2,500 words</option>
              </select>
            </div>

            <div className="form-group">
              <label>Primary Output Language</label>
              <select
                className="form-control"
                value={prefForm.defaultLanguage}
                onChange={(e) => setPrefForm({ ...prefForm, defaultLanguage: e.target.value })}
              >
                <option value="English">English (US / UK / Global)</option>
                <option value="Spanish">Spanish</option>
                <option value="French">French</option>
                <option value="German">German</option>
              </select>
            </div>

            <button type="submit" className="btn btn-primary btn-sm">
              <Save size={14} />
              <span>Save Defaults</span>
            </button>
          </form>
        </div>
      </div>

      {/* Wipe Active Session Button */}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          className="btn btn-danger"
          onClick={() => {
            if (window.confirm('Wipe current in-memory draft and reset session?')) {
              clearSession();
            }
          }}
        >
          <Trash2 size={16} />
          <span>Wipe Active Session Memory</span>
        </button>
      </div>
    </div>
  );
};

export default Settings;
