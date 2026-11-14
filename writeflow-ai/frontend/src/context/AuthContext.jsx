import React, { createContext, useContext, useState } from 'react';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState({
    id: 'usr_writeflow_01',
    name: 'Alex Morgan',
    email: 'alex@writeflow.ai',
    role: 'Editorial Director & Content Strategist',
    avatar: 'AM',
    preferences: {
      defaultTone: 'Professional',
      defaultLanguage: 'English',
      defaultWordCount: '1,000–1,500',
      autoAnalyzeOnSave: true
    }
  });

  const updateUserPreferences = (newPrefs) => {
    setUser((prev) => ({
      ...prev,
      preferences: { ...prev.preferences, ...newPrefs }
    }));
  };

  return (
    <AuthContext.Provider value={{ user, setUser, updateUserPreferences }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

