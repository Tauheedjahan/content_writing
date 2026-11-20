import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { INITIAL_MOCK_BLOGS, generateMockBlogArticle } from '../utils/mockBlogGenerator';
import { sanitizeBlogMarkdown } from '../utils/markdownUtils';

const BlogContext = createContext(null);

const STORAGE_KEY = 'writeflow_blogs_v2';
const AUDITS_STORAGE_KEY = 'writeflow_blog_audits_v1';
const BACKEND_API_BASE = 'https://backend-roan-phi-70.vercel.app';

export const BlogProvider = ({ children }) => {
  // Load blogs from localStorage or initialize with high-fidelity realistic mock blogs
  const [blogs, setBlogs] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Failed to parse saved blogs from localStorage', e);
    }
    return INITIAL_MOCK_BLOGS;
  });

  // Stored Blog Audits mapped by blogId
  const [blogAudits, setBlogAudits] = useState(() => {
    try {
      const saved = localStorage.getItem(AUDITS_STORAGE_KEY);
      if (saved) {
        return JSON.parse(saved) || {};
      }
    } catch (e) {
      console.warn('Failed to parse saved audits from localStorage', e);
    }
    return {};
  });

  // Currently active blog (viewed in Editor)
  const [currentBlog, setCurrentBlog] = useState(() => {
    return blogs[0] || null;
  });

  // Active template selected from Templates page to pre-fill generator
  const [activeTemplate, setActiveTemplate] = useState(null);

  // Loading & Generation states
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStep, setGenerationStep] = useState(0);

  // Global Toast Alerts
  const [toasts, setToasts] = useState([]);

  // Sync blogs to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(blogs));
    } catch (e) {
      console.warn('Failed to save blogs to localStorage', e);
    }
  }, [blogs]);

  // Sync audits to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(AUDITS_STORAGE_KEY, JSON.stringify(blogAudits));
    } catch (e) {
      console.warn('Failed to save blog audits to localStorage', e);
    }
  }, [blogAudits]);

  // Toast dispatcher
  const showToast = useCallback((message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  // Generate Blog (Calls Google Gemini via /api/generate-blog)
  const generateBlog = useCallback(async (formData, onStepChange) => {
    setIsGenerating(true);
    setGenerationStep(0);

    const steps = [
      'Connecting to Gemini API & analyzing search intent...',
      'Architecting SEO outline and heading hierarchy...',
      'Synthesizing practical insights, tables and lists...',
      'Polishing natural sentence flow and formatting FAQs...',
      'Finalizing publication-ready article!'
    ];

    if (onStepChange) onStepChange(0, steps[0]);

    // Animate progress steps while waiting for Gemini API response
    let currentStep = 0;
    const progressTimer = setInterval(() => {
      if (currentStep < steps.length - 2) {
        currentStep += 1;
        setGenerationStep(currentStep);
        if (onStepChange) onStepChange(currentStep, steps[currentStep]);
      }
    }, 2400);

    try {
      const payload = {
        primaryKeyword: formData.primaryKeyword,
        secondaryKeywords: formData.secondaryKeywords || formData.additionalKeywords || [],
        topic: formData.topic,
        targetAudience: formData.targetAudience || 'General Readers',
        searchIntent: formData.searchIntent || 'Informational',
        writingTone: formData.writingTone || 'Conversational',
        language: formData.language || 'English',
        desiredWordCount: formData.desiredWordCount || '1200 words',
        brandName: formData.brandName || '',
        callToAction: formData.callToAction || '',
        seoSettings: formData.seoSettings || {},
        additionalInstructions: formData.additionalInstructions || '',
        approvedOutline: formData.approvedOutline || null,
        mode: formData.mode || 'full'
      };

      // Candidate endpoints to handle direct backend calls, legacy routes, and reverse proxy
      const isLocal =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

      const candidateEndpoints = isLocal
        ? ['/api/generate-blog', '/api/blog/generate']
        : [
            `${BACKEND_API_BASE}/api/generate-blog`,
            `${BACKEND_API_BASE}/api/blog/generate`,
            '/api/generate-blog',
            '/api/blog/generate'
          ];

      let response = null;
      let lastErrorMessage = null;

      for (const endpoint of candidateEndpoints) {
        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
          });

          if (res.ok) {
            response = res;
            break;
          }

          // If route not found (404), try next endpoint candidate
          if (res.status === 404) {
            continue;
          }

          const errBody = await res.json().catch(() => ({}));
          lastErrorMessage = errBody.message || errBody.error || `Server responded with HTTP ${res.status}`;
          break;
        } catch (fetchErr) {
          // If network / CORS error on direct call, fall through to same-origin proxy
          lastErrorMessage = fetchErr.message;
        }
      }

      clearInterval(progressTimer);

      if (!response) {
        throw new Error(
          lastErrorMessage ||
            'Unable to communicate with the Backend API. Please ensure the Backend Vercel project is redeployed and running.'
        );
      }

      const result = await response.json();
      const newBlog = result.data || result;

      // Sanitize markdown content before storing
      if (newBlog && newBlog.content_markdown) {
        newBlog.content_markdown = sanitizeBlogMarkdown(newBlog.content_markdown, newBlog.title || formInputs.topic);
      }

      // Final step progress indicator
      setGenerationStep(steps.length - 1);
      if (onStepChange) onStepChange(steps.length - 1, steps[steps.length - 1]);

      setBlogs((prev) => [newBlog, ...prev]);
      setCurrentBlog(newBlog);
      setIsGenerating(false);
      showToast('Your blog has been generated successfully by Gemini AI!', 'success');
      return newBlog;
    } catch (err) {
      clearInterval(progressTimer);
      setIsGenerating(false);
      showToast(err.message || 'Failed to generate blog', 'error');
      throw err;
    }
  }, [showToast]);

  // Stage 1: Generate Strategic Topic Outline
  const generateOutline = useCallback(async (formData) => {
    const payload = {
      primaryKeyword: formData.primaryKeyword,
      secondaryKeywords: formData.secondaryKeywords || formData.additionalKeywords || [],
      topic: formData.topic,
      targetAudience: formData.targetAudience || 'General Readers',
      searchIntent: formData.searchIntent || 'Informational',
      writingTone: formData.writingTone || 'Conversational',
      language: formData.language || 'English',
      desiredWordCount: formData.desiredWordCount || '1200 words',
      brandName: formData.brandName || '',
      callToAction: formData.callToAction || '',
      seoSettings: formData.seoSettings || {},
      additionalInstructions: formData.additionalInstructions || '',
      mode: 'outline'
    };

    const isLocal =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    const candidateEndpoints = isLocal
      ? ['/api/generate-blog', '/api/generate-outline', '/api/blog/generate']
      : [
          `${BACKEND_API_BASE}/api/generate-blog`,
          `${BACKEND_API_BASE}/api/generate-outline`,
          '/api/generate-blog',
          '/api/generate-outline'
        ];

    let lastErrorMessage = null;
    for (const endpoint of candidateEndpoints) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if (res.ok) {
          const result = await res.json();
          return result.data || result;
        }

        if (res.status === 404) continue;
        const errBody = await res.json().catch(() => ({}));
        lastErrorMessage = errBody.message || errBody.error || `HTTP ${res.status}`;
        break;
      } catch (err) {
        lastErrorMessage = err.message;
      }
    }

    throw new Error(lastErrorMessage || 'Failed to generate strategic outline.');
  }, []);

  // Analyze Blog Quality, SEO, E-E-A-T & AEO
  const analyzeBlog = useCallback(async (blogData, previousAudit = null) => {
    const payload = {
      content: blogData.content_markdown || blogData.content || '',
      topic: blogData.topic || blogData.title || '',
      primaryKeyword: blogData.primary_keyword || blogData.primaryKeyword || '',
      secondaryKeywords: blogData.secondary_keywords || blogData.secondaryKeywords || [],
      searchIntent: blogData.search_intent || blogData.searchIntent || 'Informational',
      targetAudience: blogData.target_audience || blogData.targetAudience || 'General Readers',
      writingTone: blogData.writing_tone || blogData.writingTone || 'Conversational',
      language: blogData.language || 'English',
      metaTitle: blogData.meta_title || blogData.metaTitle || '',
      metaDescription: blogData.meta_description || blogData.metaDescription || '',
      slug: blogData.slug || '',
      previousAudit
    };

    const isLocal =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    const candidateEndpoints = isLocal
      ? ['/api/analyze-blog', '/api/blog/analyze', '/api/generate-blog']
      : [
          `${BACKEND_API_BASE}/api/analyze-blog`,
          `${BACKEND_API_BASE}/api/blog/analyze`,
          '/api/analyze-blog',
          '/api/blog/analyze',
          '/api/generate-blog'
        ];

    let lastErrorMessage = null;
    for (const endpoint of candidateEndpoints) {
      try {
        const bodyToSend = endpoint.includes('generate-blog') ? { ...payload, mode: 'analyze' } : payload;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyToSend)
        });

        if (res.ok) {
          const result = await res.json();
          const audit = result.data || result;
          if (blogData.id) {
            setBlogAudits((prev) => ({ ...prev, [blogData.id]: audit }));
          }
          return audit;
        }

        if (res.status === 404) continue;
        const errBody = await res.json().catch(() => ({}));
        lastErrorMessage = errBody.message || errBody.error || `HTTP ${res.status}`;
        break;
      } catch (err) {
        lastErrorMessage = err.message;
      }
    }

    throw new Error(lastErrorMessage || 'Failed to analyze blog with Gemini.');
  }, []);

  // AI-Assisted Section Fix Feature
  const improveSection = useCallback(async (improvePayload) => {
    const isLocal =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    const candidateEndpoints = isLocal
      ? ['/api/improve-section', '/api/blog/improve-section', '/api/generate-blog']
      : [
          `${BACKEND_API_BASE}/api/improve-section`,
          `${BACKEND_API_BASE}/api/blog/improve-section`,
          '/api/improve-section',
          '/api/blog/improve-section',
          '/api/generate-blog'
        ];

    let lastErrorMessage = null;
    for (const endpoint of candidateEndpoints) {
      try {
        const bodyToSend = endpoint.includes('generate-blog')
          ? { ...improvePayload, mode: 'improve-section' }
          : improvePayload;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyToSend)
        });

        if (res.ok) {
          const result = await res.json();
          return result.data || result;
        }

        if (res.status === 404) continue;
        const errBody = await res.json().catch(() => ({}));
        lastErrorMessage = errBody.message || errBody.error || `HTTP ${res.status}`;
        break;
      } catch (err) {
        lastErrorMessage = err.message;
      }
    }

    throw new Error(lastErrorMessage || 'Failed to improve section.');
  }, []);

  const getBlogAudit = useCallback(
    (blogId) => {
      return blogAudits[blogId] || null;
    },
    [blogAudits]
  );

  const saveBlogAudit = useCallback((blogId, audit) => {
    setBlogAudits((prev) => ({ ...prev, [blogId]: audit }));
  }, []);

  // Update existing blog
  const updateBlog = useCallback((id, updatedFields) => {
    setBlogs((prev) =>
      prev.map((blog) => {
        if (blog.id === id) {
          const updated = { ...blog, ...updatedFields, updated_at: new Date().toISOString() };
          if (currentBlog?.id === id) {
            setCurrentBlog(updated);
          }
          return updated;
        }
        return blog;
      })
    );
    showToast('Blog changes saved!', 'success');
  }, [currentBlog, showToast]);

  // Delete blog
  const deleteBlog = useCallback((id) => {
    setBlogs((prev) => prev.filter((b) => b.id !== id));
    if (currentBlog?.id === id) {
      setCurrentBlog((prev) => (prev?.id === id ? null : prev));
    }
    showToast('Blog deleted from your history.', 'neutral');
  }, [currentBlog, showToast]);

  // Retrieve blog by ID
  const getBlogById = useCallback((id) => {
    return blogs.find((b) => b.id === id) || null;
  }, [blogs]);

  // Select a template to pre-fill generator
  const selectTemplate = useCallback((template) => {
    setActiveTemplate(template);
    showToast(`Loaded "${template.name}" template parameters!`, 'success');
  }, [showToast]);

  const clearActiveTemplate = useCallback(() => {
    setActiveTemplate(null);
  }, []);

  return (
    <BlogContext.Provider
      value={{
        blogs,
        currentBlog,
        setCurrentBlog,
        activeTemplate,
        selectTemplate,
        clearActiveTemplate,
        generateBlog,
        generateOutline,
        analyzeBlog,
        improveSection,
        blogAudits,
        getBlogAudit,
        saveBlogAudit,
        updateBlog,
        deleteBlog,
        getBlogById,
        isGenerating,
        generationStep,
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
