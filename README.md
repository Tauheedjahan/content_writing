# Writora — AI-Powered Blog Writing Platform

**Writora** is a modern AI-powered SaaS platform designed to generate SEO-optimized, well-structured, natural-sounding long-form blog articles. It helps content creators and marketers streamline their writing workflow with intelligent heading hierarchies, comparison tables, step-by-step instructions, and FAQs.

## 📖 Project Story

Writora started with a simple problem: creating quality blog content repeatedly using AI tools required too much manual prompting, editing, restructuring, and SEO optimization.

Instead of continuing with the same repetitive workflow, I decided to build my own AI-powered blogging platform.

From planning the product and designing its UI/UX in Figma to implementing the frontend and integrating AI capabilities using Cursor and AI assistants, Writora evolved from a personal solution into a SaaS product.

**Read the complete journey:**

[Why I Built Writora AI: From Struggling to Create Blogs to Building My Own AI Blogging Platform](https://tauheedjahan.medium.com/why-i-built-writora-ai-from-struggling-to-create-blogs-to-building-my-own-ai-blogging-platform-bc382c3f1823)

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
# Install frontend dependencies
cd writeflow-ai/frontend
npm install

# Install backend dependencies
cd ../backend
npm install
```

### 2. Run Development Servers

From the root directory:

```bash
# Terminal 1: Start frontend (port 5173)
npm run dev:frontend

# Terminal 2: Start backend (port 5000)
npm run dev:backend
```

## ✨ Core Features

### 1. Blog Generator Studio (`/`)
- Primary keyword targeting.
- Dynamic secondary keyword chips.
- Topic briefs and content instructions.
- Tone and target audience selection.
- Custom word count controls.

### 2. Blog Editor (`/editor`)
- Clean reading and editing workspace.
- Copy content to clipboard.
- TXT and Markdown export.
- Live word counter.
- SERP snippet preview.

### 3. Curated Templates (`/templates`)

Six ready-to-use content frameworks:
- How-To Guides
- Product Comparisons
- Pillar Content
- Listicles
- Thought Leadership
- Beginner Explainers

### 4. Settings (`/settings`)
- Author profile customization.
- Default editorial preferences.
- Modular AI engine selector:
  - Claude 3.5 Sonnet
  - Gemini 2.0 Flash
  - Qwen 2.5
  - OpenAI

## 🛠️ Tech Stack

- **Frontend:** React.js, Vite
- **Backend:** Node.js, Express.js
- **AI Integration:** Multiple AI engine options
- **Design:** Figma
- **Development Tools:** Cursor, AI-assisted development

## 🎯 Project Vision

The goal of Writora is to make AI-assisted content creation more structured, efficient, and practical by bringing blog generation, SEO-focused writing, and editing into one streamlined workspace.

