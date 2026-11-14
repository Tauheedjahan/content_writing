import React, { createContext, useContext, useState, useCallback } from 'react';

const BlogContext = createContext(null);

export const BlogProvider = ({ children }) => {
  // Session-only active states (zero server or local disk persistence)
  const [currentBlog, setCurrentBlog] = useState(null);
  const [currentComparison, setCurrentComparison] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [toasts, setToasts] = useState([]);

  // Toast notification dispatcher
  const showToast = useCallback((message, type = 'success') => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  // Clear session to start completely fresh
  const clearSession = useCallback(() => {
    setCurrentBlog(null);
    setCurrentComparison(null);
    showToast('Session cleared. No history or draft retained.');
  }, [showToast]);

  return (
    <BlogContext.Provider
      value={{
        currentBlog,
        setCurrentBlog,
        currentComparison,
        setCurrentComparison,
        clearSession,
        loading,
        setLoading,
        error,
        setError,
        showToast,
        toasts
      }}
    >
      {children}
      {/* Global Toast Alerts */}
      <div className="toast-container">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.type}`}>
            <span>{toast.message}</span>
          </div>
        ))}
      </div>
    </BlogContext.Provider>
  );
};

export const useBlog = () => {
  const context = useContext(BlogContext);
  if (!context) {
    throw new Error('useBlog must be used within a BlogProvider');
  }
  return context;
};
