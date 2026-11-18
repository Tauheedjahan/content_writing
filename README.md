# Writora — AI-Powered Blog Writing Platform

Writora is a modern SaaS platform designed to generate SEO-optimized, highly structured, natural long-form blog articles with intelligent heading hierarchies, comparison tables, step-by-step instructions, and FAQs.

## 📁 Repository Structure

```text
content_writing/
├── writeflow-ai/
│   ├── frontend/         # React.js + Vite (Clean Light Theme, Terracotta Palette)
│   └── backend/          # Node.js + Express REST API (Modular Architecture)
├── package.json          # Monorepo root scripts
├── .gitignore
└── README.md
```

## 🚀 Quick Start

### 1. Install Dependencies
```bash
# Frontend dependencies
cd writeflow-ai/frontend
npm install

# Backend dependencies
cd ../backend
npm install
```

### 2. Run the Development Servers
From the root directory:
```bash
# Terminal 1: Frontend App (port 5173)
npm run dev:frontend

# Terminal 2: Backend API (port 5000)
npm run dev:backend
```

## ✨ Core Features
- **Blog Generator Studio (`/`):** Primary keyword targeting, dynamic secondary keyword chips, topic briefs, tone and audience selection, and word count controls.
- **Blog Editor (`/editor`):** Clean reading & editing workspace with copy to clipboard, TXT and Markdown export, word counters, and SERP snippet preview.
- **Curated Templates (`/templates`):** 6 ready-to-use outline frameworks (How-To Guides, Product Comparisons, Pillar Content, Listicles, Thought Leadership, and Beginner Explainers).
- **Settings (`/settings`):** Author profile customization, default editorial preferences, and modular AI engine selector (Claude 3.5 Sonnet, Gemini 2.0 Flash, Qwen 2.5, OpenAI).
