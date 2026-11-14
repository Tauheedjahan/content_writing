# WriteFlow AI — Content Writing SaaS

WriteFlow AI is a modern SaaS platform designed to generate SEO-optimized, AEO-friendly, EEAT-informed, and GEO-aware blog articles and transform them into natural, authentic, human-cadence content through a one-click humanization engine.

## 📁 Repository Structure

```text
content_writing/
├── writeflow-ai/
│   ├── frontend/         # React.js + Vite + TipTap Rich Text Editor
│   ├── backend/          # Node.js + Express REST API (Stateless Architecture)
│   ├── README.md         # Detailed WriteFlow AI platform documentation
│   └── package.json
├── package.json          # Monorepo root scripts
├── .gitignore
└── README.md
```

## 🚀 Quick Start

### 1. Install Dependencies
```bash
# Backend dependencies
cd writeflow-ai/backend
npm install

# Frontend dependencies
cd ../frontend
npm install
```

### 2. Configure Environment
Copy `.env.example` in `writeflow-ai/backend` to `.env`:
```bash
cd writeflow-ai/backend
cp .env.example .env
```
*(Optional: Add your `OPENAI_API_KEY`. If omitted, WriteFlow AI seamlessly operates using its built-in editorial simulation engine.)*

### 3. Run the Development Servers
From the root directory:
```bash
# Terminal 1: Backend API (port 5000)
npm run dev:backend

# Terminal 2: Frontend App (port 5173)
npm run dev:frontend
```

## ✨ Core Features
- **Blog Generator:** Topic-strict blog generation with question-based headings, direct answers, and comparison tables.
- **TipTap Blog Editor:** Full WYSIWYG editor with live SEO, EEAT, and AEO quality checklists.
- **AST-Powered Humanization Studio:** Deconstructs Markdown into abstract syntax tree nodes to humanize prose with dynamic sentence cadence while preserving 100% of headings, tables, links, and code blocks.
- **Side-by-Side Comparison:** Interactive visual diff and editorial review studio.
- **Quality Audit:** Real-time multi-dimensional scoring across SEO, AEO, EEAT, GEO, and Readability.
