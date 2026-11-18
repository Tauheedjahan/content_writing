import React, { useState } from 'react';
import {
  User,
  Settings as SettingsIcon,
  ShieldCheck,
  Save,
  Cpu,
  Key,
  CheckCircle2,
  Sparkles,
  Layers,
  Sliders
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBlog } from '../context/BlogContext';

const AI_PROVIDERS = [
  {
    id: 'claude',
    name: 'Anthropic Claude 3.5 Sonnet',
    badge: 'Recommended for Long-Form',
    desc: 'Exceptional nuanced prose, high burstiness, and natural human cadence.',
    status: 'Ready to connect'
  },
  {
    id: 'gemini',
    name: 'Google Gemini 2.0 Flash',
    badge: 'Ultra Fast',
    desc: 'Rapid semantic reasoning, live web grounding, and multi-lingual mastery.',
    status: 'Ready to connect'
  },
  {
    id: 'qwen',
    name: 'Qwen 2.5 72B',
    badge: 'Open Weight Standard',
    desc: 'High-performing multilingual generation with strong technical and factual depth.',
    status: 'Ready to connect'
  },
  {
    id: 'openai',
    name: 'OpenAI GPT-4o',
    badge: 'Versatile',
    desc: 'Standard commercial model with strong analytical breakdown and SERP intent alignment.',
    status: 'Ready to connect'
  }
];

const Settings = () => {
  const { user, setUser, updateUserPreferences } = useAuth();
  const { showToast } = useBlog();

  const [selectedProvider, setSelectedProvider] = useState('claude');
  const [profileForm, setProfileForm] = useState({
    name: user?.name || 'Professional Writer',
    email: user?.email || 'writer@writeflow.ai',
    role: user?.role || 'Lead Content Strategist'
  });

  const [prefForm, setPrefForm] = useState({
    defaultTone: user?.preferences?.defaultTone || 'Conversational',
    defaultLanguage: user?.preferences?.defaultLanguage || 'English',
    defaultWordCount: user?.preferences?.defaultWordCount || '1500 words'
  });

  const handleSaveProfile = (e) => {
    e.preventDefault();
    setUser((prev) => ({ ...prev, ...profileForm }));
    showToast('Profile information updated successfully!', 'success');
  };

  const handleSavePreferences = (e) => {
    e.preventDefault();
    if (updateUserPreferences) updateUserPreferences(prefForm);
    showToast('Editorial defaults updated for future blogs!', 'success');
  };

  return (
    <div className="page-content" style={{ maxWidth: '1060px' }}>
      {/* Header */}
      <div style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.4rem' }}>
          <span className="badge badge-primary">
            <SettingsIcon size={12} />
            <span>Workspace</span>
          </span>
          <span style={{ fontSize: '0.8rem', color: '#786B63' }}>•</span>
          <span style={{ fontSize: '0.8rem', color: '#786B63' }}>
            Preferences &amp; Engine Configurations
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
          Settings
        </h1>
        <p style={{ color: '#483D36', fontSize: '0.95rem', margin: 0, maxWidth: '720px' }}>
          Manage your author profile, editorial writing preferences, and future modular AI engine connections.
        </p>
      </div>

      {/* Main Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
        {/* User Profile Card */}
        <div className="card" style={{ border: '1px solid #E8DFD5' }}>
          <div className="card-header">
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <User size={18} color="#9D4221" />
              <span>Author Profile</span>
            </h3>
            <p className="card-subtitle">Personalize your writing persona and workspace avatar.</p>
          </div>

          <form onSubmit={handleSaveProfile}>
            <div className="form-group">
              <label>Full Name</label>
              <input
                type="text"
                className="form-control"
                value={profileForm.name}
                onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Work Email</label>
              <input
                type="email"
                className="form-control"
                value={profileForm.email}
                onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Role / Bio Title</label>
              <input
                type="text"
                className="form-control"
                value={profileForm.role}
                onChange={(e) => setProfileForm({ ...profileForm, role: e.target.value })}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-sm">
              <Save size={14} />
              <span>Save Profile</span>
            </button>
          </form>
        </div>

        {/* Editorial Defaults Card */}
        <div className="card" style={{ border: '1px solid #E8DFD5' }}>
          <div className="card-header">
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Sliders size={18} color="#9D4221" />
              <span>Editorial Defaults</span>
            </h3>
            <p className="card-subtitle">Set your preferred baseline tone and length for fast generation.</p>
          </div>

          <form onSubmit={handleSavePreferences}>
            <div className="form-group">
              <label>Default Writing Tone</label>
              <select
                className="form-control"
                value={prefForm.defaultTone}
                onChange={(e) => setPrefForm({ ...prefForm, defaultTone: e.target.value })}
              >
                <option value="Conversational">Conversational (Natural &amp; Engaging)</option>
                <option value="Professional">Professional (Polished &amp; Authoritative)</option>
                <option value="Informative">Informative (Factual &amp; Structured)</option>
                <option value="Educational">Educational (Step-by-Step Tutorial)</option>
                <option value="Expert">Expert (Deep Technical Analysis)</option>
                <option value="Friendly">Friendly (Warm &amp; Accessible)</option>
              </select>
            </div>

            <div className="form-group">
              <label>Default Language</label>
              <select
                className="form-control"
                value={prefForm.defaultLanguage}
                onChange={(e) => setPrefForm({ ...prefForm, defaultLanguage: e.target.value })}
              >
                <option value="English">English</option>
                <option value="Hindi">Hindi (हिन्दी)</option>
                <option value="Spanish">Spanish (Español)</option>
                <option value="French">French (Français)</option>
                <option value="German">German (Deutsch)</option>
              </select>
            </div>

            <div className="form-group">
              <label>Target Article Length</label>
              <select
                className="form-control"
                value={prefForm.defaultWordCount}
                onChange={(e) => setPrefForm({ ...prefForm, defaultWordCount: e.target.value })}
              >
                <option value="800 words">800 words (Quick read)</option>
                <option value="1200 words">1200 words (Standard blog)</option>
                <option value="1500 words">1500 words (In-depth guide)</option>
                <option value="2000 words">2000 words (Cornerstone pillar)</option>
              </select>
            </div>

            <button type="submit" className="btn btn-primary btn-sm">
              <Save size={14} />
              <span>Save Defaults</span>
            </button>
          </form>
        </div>
      </div>

      {/* Modular AI Providers Architecture Card */}
      <div className="card" style={{ border: '1px solid #E8DFD5' }}>
        <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Cpu size={18} color="#9D4221" />
              <span>AI Engine Architecture (Modular)</span>
            </h3>
            <p className="card-subtitle">
              Engineered for seamless integration with Claude, Gemini, Qwen, or OpenAI APIs in upcoming phases.
            </p>
          </div>
          <span className="badge badge-primary">
            Frontend Stage Active
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '1rem',
            marginTop: '1rem'
          }}
        >
          {AI_PROVIDERS.map((provider) => {
            const isSelected = selectedProvider === provider.id;
            return (
              <div
                key={provider.id}
                onClick={() => {
                  setSelectedProvider(provider.id);
                  showToast(`Selected ${provider.name} as preferred engine.`, 'neutral');
                }}
                style={{
                  border: isSelected ? '2px solid #9D4221' : '1px solid #E8DFD5',
                  background: isSelected ? '#FDFBF7' : '#FFFFFF',
                  borderRadius: '10px',
                  padding: '1.25rem',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: isSelected ? '0 2px 8px rgba(157, 66, 33, 0.1)' : 'none'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                  <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#231B17' }}>
                    {provider.name}
                  </h4>
                  {isSelected && <CheckCircle2 size={16} color="#9D4221" />}
                </div>

                <span
                  style={{
                    display: 'inline-block',
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    color: '#8A4B29',
                    background: '#F7EFE9',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    marginBottom: '0.65rem'
                  }}
                >
                  {provider.badge}
                </span>

                <p style={{ margin: 0, fontSize: '0.8rem', color: '#786B63', lineHeight: 1.4 }}>
                  {provider.desc}
                </p>

                <div style={{ marginTop: '0.85rem', paddingTop: '0.65rem', borderTop: '1px solid #F2ECE4', fontSize: '0.725rem', color: '#483D36', display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <Key size={12} color="#786B63" />
                  <span>{provider.status}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default Settings;
