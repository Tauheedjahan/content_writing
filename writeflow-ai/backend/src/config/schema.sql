-- ==============================================================================
-- WriteFlow AI - Supabase PostgreSQL Database Schema
-- Includes Row Level Security (RLS) policies and triggers
-- ==============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. PROFILES TABLE (Linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT,
    avatar_url TEXT,
    default_tone TEXT DEFAULT 'Professional',
    default_language TEXT DEFAULT 'English',
    default_word_count TEXT DEFAULT '1,000–1,500',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. BLOGS TABLE (Primary blog entities)
CREATE TABLE IF NOT EXISTS public.blogs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    slug TEXT,
    primary_keyword TEXT NOT NULL,
    search_intent TEXT DEFAULT 'Informational',
    desired_word_count TEXT DEFAULT '1,000–1,500',
    target_audience TEXT,
    target_country TEXT,
    writing_tone TEXT DEFAULT 'Professional',
    blog_type TEXT DEFAULT 'Informational article',
    current_status TEXT DEFAULT 'Draft', -- Draft, Generated, Humanized, Edited, Completed
    meta_title TEXT,
    meta_description TEXT,
    original_content TEXT,
    current_content TEXT,
    humanized_content TEXT,
    word_count INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. BLOG_VERSIONS TABLE (Preserves original, edited, and humanized versions separately)
CREATE TABLE IF NOT EXISTS public.blog_versions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    blog_id UUID NOT NULL REFERENCES public.blogs(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    version_type TEXT NOT NULL, -- 'original', 'edited', 'humanized'
    version_number INT DEFAULT 1,
    content TEXT NOT NULL,
    word_count INT DEFAULT 0,
    change_summary TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. BLOG_KEYWORDS TABLE
CREATE TABLE IF NOT EXISTS public.blog_keywords (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    blog_id UUID NOT NULL REFERENCES public.blogs(id) ON DELETE CASCADE,
    keyword TEXT NOT NULL,
    keyword_type TEXT NOT NULL DEFAULT 'secondary', -- 'primary', 'secondary', 'semantic'
    target_count INT DEFAULT 3,
    actual_count INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. BLOG_SECTIONS TABLE (Heading hierarchy and structured outline)
CREATE TABLE IF NOT EXISTS public.blog_sections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    blog_id UUID NOT NULL REFERENCES public.blogs(id) ON DELETE CASCADE,
    section_index INT NOT NULL,
    heading_level INT NOT NULL DEFAULT 2, -- 1=H1, 2=H2, 3=H3
    heading_text TEXT NOT NULL,
    content TEXT,
    section_type TEXT DEFAULT 'body', -- 'introduction', 'body', 'conclusion', 'faq'
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. TEMPLATES TABLE (Reusable blog configurations)
CREATE TABLE IF NOT EXISTS public.templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    default_tone TEXT DEFAULT 'Professional',
    default_word_count TEXT DEFAULT '1,000–1,500',
    blog_type TEXT DEFAULT 'How-to guide',
    search_intent TEXT DEFAULT 'Informational',
    default_audience TEXT,
    target_country TEXT,
    writing_guidelines JSONB DEFAULT '{"seo": true, "aeo": true, "eeat": true, "geo": true}'::jsonb,
    is_public BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. CONTENT_AUDITS TABLE (SEO, AEO, EEAT, GEO & Readability analyses)
CREATE TABLE IF NOT EXISTS public.content_audits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    blog_id UUID REFERENCES public.blogs(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    seo_analysis JSONB,
    aeo_analysis JSONB,
    eeat_analysis JSONB,
    geo_analysis JSONB,
    readability_analysis JSONB,
    actionable_recommendations JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. HUMANIZATION_JOBS TABLE (Tracks humanization pipeline and comparisons)
CREATE TABLE IF NOT EXISTS public.humanization_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    blog_id UUID REFERENCES public.blogs(id) ON DELETE SET NULL,
    source_type TEXT NOT NULL, -- 'internal', 'external'
    status TEXT DEFAULT 'completed', -- 'queued', 'processing', 'completed', 'failed'
    original_text TEXT NOT NULL,
    humanized_text TEXT,
    original_word_count INT DEFAULT 0,
    humanized_word_count INT DEFAULT 0,
    preferences JSONB DEFAULT '{"preserve_keywords": true, "preserve_facts": true, "flow_enhancement": true}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ==============================================================================
-- AUTOMATIC TIMESTAMPS TRIGGER FUNCTION
-- ==============================================================================
CREATE OR REPLACE FUNCTION update_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_profiles_timestamp
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE PROCEDURE update_timestamp();

CREATE TRIGGER update_blogs_timestamp
    BEFORE UPDATE ON public.blogs
    FOR EACH ROW EXECUTE PROCEDURE update_timestamp();

CREATE TRIGGER update_templates_timestamp
    BEFORE UPDATE ON public.templates
    FOR EACH ROW EXECUTE PROCEDURE update_timestamp();

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blogs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_keywords ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.humanization_jobs ENABLE ROW LEVEL SECURITY;

-- PROFILES Policies
CREATE POLICY "Users can view own profile" ON public.profiles
    FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON public.profiles
    FOR UPDATE USING (auth.uid() = id);

-- BLOGS Policies
CREATE POLICY "Users can select own blogs" ON public.blogs
    FOR SELECT USING (auth.uid() = user_id OR user_id IS NULL);
CREATE POLICY "Users can insert own blogs" ON public.blogs
    FOR INSERT WITH CHECK (auth.uid() = user_id OR user_id IS NULL);
CREATE POLICY "Users can update own blogs" ON public.blogs
    FOR UPDATE USING (auth.uid() = user_id OR user_id IS NULL);
CREATE POLICY "Users can delete own blogs" ON public.blogs
    FOR DELETE USING (auth.uid() = user_id OR user_id IS NULL);

-- BLOG_VERSIONS Policies
CREATE POLICY "Users can access own blog versions" ON public.blog_versions
    FOR ALL USING (auth.uid() = user_id OR user_id IS NULL);

-- BLOG_KEYWORDS Policies
CREATE POLICY "Users can access own blog keywords" ON public.blog_keywords
    FOR ALL USING (
        EXISTS (SELECT 1 FROM public.blogs WHERE blogs.id = blog_keywords.blog_id AND (blogs.user_id = auth.uid() OR blogs.user_id IS NULL))
    );

-- BLOG_SECTIONS Policies
CREATE POLICY "Users can access own blog sections" ON public.blog_sections
    FOR ALL USING (
        EXISTS (SELECT 1 FROM public.blogs WHERE blogs.id = blog_sections.blog_id AND (blogs.user_id = auth.uid() OR blogs.user_id IS NULL))
    );

-- TEMPLATES Policies
CREATE POLICY "Users can access own templates and public templates" ON public.templates
    FOR SELECT USING (auth.uid() = user_id OR is_public = TRUE OR user_id IS NULL);
CREATE POLICY "Users can manage own templates" ON public.templates
    FOR ALL USING (auth.uid() = user_id OR user_id IS NULL);

-- CONTENT_AUDITS Policies
CREATE POLICY "Users can manage own content audits" ON public.content_audits
    FOR ALL USING (auth.uid() = user_id OR user_id IS NULL);

-- HUMANIZATION_JOBS Policies
CREATE POLICY "Users can manage own humanization jobs" ON public.humanization_jobs
    FOR ALL USING (auth.uid() = user_id OR user_id IS NULL);

