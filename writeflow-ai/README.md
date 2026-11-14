# WriteFlow AI — AI Blog Generator & One-Click Humanization SaaS (Stateless Edition)

WriteFlow AI is a modern, privacy-first SaaS platform engineered for content creators, SEO leads, and editorial teams to generate SEO-optimized, AEO-friendly, EEAT-informed, and GEO-aware blog articles, and transform them into natural, authentic, human-cadence content through a one-click humanization engine.

> **🔒 Zero Data Retention Guarantee:**
> WriteFlow AI operates completely statelessly. No articles, drafts, outlines, or backups are saved to any database or server disk. Content resides strictly in the browser tab's volatile memory during your session.

---

## 🌟 Streamlined Core Studio

1. **Blog Generator (`/` - Primary Landing Tool):**
   - Configure topic, primary keyword, dynamic secondary keywords tag chips, search intent, word count, tone, and blog type.
   - Built-in compliance toggles: SEO optimization, AEO direct answers, EEAT guidelines, GEO citations, proper H1–H3 hierarchy, and FAQs.
   - Multi-phase animated generation workflow with real-time progress indicators.

2. **Blog Editor (`/editor`):**
   - **Three-Column Workspace:**
     - **Left:** Interactive outline navigator with H1/H2/H3 hierarchy and estimated read time.
     - **Center:** TipTap rich-text formatting toolbar (Bold, Italic, Headings, Lists, Blockquotes, Code blocks, Undo/Redo), word and character counters, and SERP metadata preview.
     - **Right:** Live SEO checklist, keyword density metrics, AEO direct-answer quality checks, EEAT credibility signals, and GEO citation readiness.
   - Action suite: Update Session, Copy Content, Humanize This Blog, Run Audit, Export Markdown/TXT.

3. **Humanization Studio (`/humanize`):**
   - **Option 1: External Blog:** Paste drafts from external AI tools (ChatGPT, Claude, etc.) with real-time counters and clear button. *(Strictly copy-paste, zero file upload clutter).*
   - **Option 2: Current Session Draft:** Direct 1-click loading of the article generated in your active session.
   - **Single-Click Execution:** Click once to humanize the entire article seamlessly.

4. **Final Humanized Comparison (`/comparison`):**
   - Side-by-side split view or tabbed comparison (Original vs. Humanized).
   - Word count delta and 100% keyword preservation verification.
   - In-place TipTap editing for humanized text.
   - Download as `.md` or `.txt`.

5. **Content Analysis (`/analysis`):**
   - Multi-dimensional quality audit: SEO, AEO (direct answers), EEAT (experience and authority), GEO (generative engine clarity), and Readability.
   - Audits either your active session draft or custom pasted text.

---

## 🚀 Running the Application

### 1. Run the Backend API Server
```bash
cd writeflow-ai/backend
npm run dev
# Server will start on http://localhost:5000 (Health Check: http://localhost:5000/api/health)
```

### 2. Run the Frontend Development Server
```bash
cd writeflow-ai/frontend
npm run dev
# Frontend will be live at http://localhost:5173
```
