/**
 * Markdown sanitizer and formatter for WriteFlow / Writora AI.
 * Enforces:
 * - Direct H1 title start (# [Title])
 * - Removal of XML/HTML reasoning or thinking tags (<thought>, <thinking>, etc.)
 * - Removal of accidental JSON code block wraps
 * - Strict Final Article Structure:
 *   1. Blog Title
 *   2. Introduction
 *   3. Main Content (H2/H3 sections with tables and examples)
 *   4. Conclusion (## Conclusion)
 *   5. Frequently Asked Questions (## Frequently Asked Questions, max 10)
 *   - Absolute ending: ZERO content after FAQs (no duplicate summaries, testing sections, or metadata)
 * - Complete deduplication of headings, paragraphs, and repeated statistics
 * - Factual claim sanitization
 */

import { ContentDeduplicator } from './contentDeduplicator.js';

export function sanitizeBlogMarkdown(content, fallbackTitle, faqs = []) {
  if (!content || typeof content !== 'string') {
    return ContentDeduplicator.buildFallbackArticle(fallbackTitle, faqs);
  }

  let cleaned = content.trim();

  // Handle case where raw JSON string was passed directly
  if (cleaned.startsWith('{') && (cleaned.includes('"content_markdown"') || cleaned.includes('"title"'))) {
    try {
      const parsed = JSON.parse(cleaned);
      if (parsed.content_markdown) {
        cleaned = parsed.content_markdown.trim();
      }
    } catch {
      const match = cleaned.match(/"content_markdown"\s*:\s*"([\s\S]*?)"(?:\s*,|\s*\})/);
      if (match) {
        cleaned = match[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trim();
      }
    }
  }

  // 1. Remove XML/HTML thinking tags (<thought>, <thinking>, <reasoning>, <scratchpad>)
  cleaned = cleaned.replace(/<(thought|thinking|reasoning|scratchpad)>[\s\S]*?<\/\1>/gi, '');

  // 2. Remove raw JSON fences if model mistakenly wrapped the article in JSON code block
  cleaned = cleaned.replace(/^```json\s*\{[\s\S]*?"content_markdown":\s*"([\s\S]*?)"[\s\S]*?\}\s*```$/i, '$1');

  // 3. Remove any accidental preamble before the first H1 (# Title)
  const firstH1Index = cleaned.search(/^#\s+[^\n]+/m);
  if (firstH1Index > 0) {
    cleaned = cleaned.substring(firstH1Index);
  }

  // 4. Enforce strict article structure, deduplication, and zero-content-after-FAQs
  return ContentDeduplicator.enforceArticleStructure(cleaned, fallbackTitle, faqs);
}

export function formatFaqsMarkdown(faqsList) {
  return ContentDeduplicator.formatFaqsFromArray(faqsList);
}

export function enforceFaqAfterConclusion(content, faqs = []) {
  return ContentDeduplicator.enforceArticleStructure(content, 'Blog Article', faqs);
}

export function capFaqBlockQuestions(faqBlock, maxCount = 10) {
  return ContentDeduplicator.formatFaqBlock(faqBlock, maxCount);
}

export { ContentDeduplicator };
