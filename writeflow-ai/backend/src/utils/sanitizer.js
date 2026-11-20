/**
 * Markdown sanitizer and formatter for WriteFlow / Writora AI.
 * Enforces:
 * - Direct H1 title start (# [Title])
 * - Removal of XML/HTML reasoning or thinking tags (<thought>, <thinking>, etc.)
 * - Removal of accidental JSON code block wraps
 * - Strict Conclusion -> FAQ section ordering: FAQs always appear AFTER ## Conclusion
 * - Maximum 10 FAQs cap
 * - Structured FAQ formatting
 */

export function sanitizeBlogMarkdown(content, fallbackTitle, faqs = []) {
  if (!content || typeof content !== 'string') {
    let base = '# ' + (fallbackTitle || 'Blog Article') + '\n\n';
    base += '## Introduction\n\nWelcome to this comprehensive guide.\n\n';
    base += '## Conclusion\n\nTo summarize, choosing the right approach makes all the difference.\n\n';
    if (Array.isArray(faqs) && faqs.length > 0) {
      base += formatFaqsMarkdown(faqs.slice(0, 10));
    }
    return base;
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

  // 4. Ensure document starts with H1 title
  if (!cleaned.startsWith('# ')) {
    cleaned = '# ' + (fallbackTitle || 'Blog Article') + '\n\n' + cleaned;
  }

  // 5. ENFORCE FAQ AFTER CONCLUSION
  cleaned = enforceFaqAfterConclusion(cleaned, faqs);

  // 6. Clean up multiple blank lines
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n').trim();

  return cleaned;
}

export function formatFaqsMarkdown(faqsList) {
  if (!Array.isArray(faqsList) || faqsList.length === 0) return '';
  const validFaqs = faqsList.slice(0, 10).filter((f) => f && (f.question || f.q));
  if (validFaqs.length === 0) return '';

  let md = '\n\n## Frequently Asked Questions\n\n';
  validFaqs.forEach((faq) => {
    const q = (faq.question || faq.q || '').trim();
    const a = (faq.answer || faq.a || '').trim();
    if (q && a) {
      md += `### ${q.replace(/^###?\s*/, '')}\n\n${a}\n\n`;
    }
  });
  return md.trimEnd();
}

export function enforceFaqAfterConclusion(content, faqs = []) {
  // Regex to detect FAQ heading (H2 or H3: ## Frequently Asked Questions, ## FAQs, etc.)
  const faqHeadingRegex = /^#{2,3}\s+(?:Frequently\s+Asked\s+Questions|FAQs|Frequently\s+Asked|Common\s+Questions)\b.*$/im;
  // Regex to detect Conclusion heading (H2 or H3: ## Conclusion, ## Final Thoughts, ## Wrapping Up, etc.)
  const conclusionHeadingRegex = /^#{2,3}\s+(?:\d+[\.\)]\s+)?(?:Conclusion|Final\s+Thoughts|Wrapping\s+Up|Summary|Final\s+Verdict)\b.*$/im;

  const faqMatch = content.match(faqHeadingRegex);

  let bodyWithoutFaqs = content;
  let extractedFaqBlock = '';

  if (faqMatch) {
    const faqIndex = faqMatch.index;
    const beforeFaq = content.substring(0, faqIndex).trim();
    const faqAndAfter = content.substring(faqIndex);

    // Find if another H2 section starts after FAQs (e.g. if Conclusion was placed after FAQs)
    const nextH2Match = faqAndAfter.substring(faqMatch[0].length).match(/\n(#{2}\s+[^#\n]+)/);

    if (nextH2Match && !nextH2Match[1].match(/(?:Frequently\s+Asked|FAQ|Common\s+Questions)/i)) {
      // There is an H2 section AFTER FAQ (which might be Conclusion!)
      const nextH2Index = faqMatch[0].length + nextH2Match.index;
      extractedFaqBlock = faqAndAfter.substring(0, nextH2Index).trim();
      const remainingContent = faqAndAfter.substring(nextH2Index).trim();
      bodyWithoutFaqs = beforeFaq + '\n\n' + remainingContent;
    } else {
      // FAQ is at the end
      extractedFaqBlock = faqAndAfter.trim();
      bodyWithoutFaqs = beforeFaq;
    }
  }

  // Check if Conclusion is in bodyWithoutFaqs
  const concMatchInBody = bodyWithoutFaqs.match(conclusionHeadingRegex);

  // If we have an extracted FAQ block, cap its questions to max 10
  if (extractedFaqBlock) {
    extractedFaqBlock = capFaqBlockQuestions(extractedFaqBlock, 10);
  } else if (Array.isArray(faqs) && faqs.length > 0) {
    // Generate FAQ block from parsed.faqs
    extractedFaqBlock = formatFaqsMarkdown(faqs.slice(0, 10));
  }

  if (concMatchInBody) {
    // Conclusion is present in the main body.
    // Ensure the FAQ block appears strictly AFTER the conclusion section.
    if (extractedFaqBlock) {
      return bodyWithoutFaqs.trimEnd() + '\n\n' + extractedFaqBlock.trim();
    }
    return bodyWithoutFaqs;
  } else {
    // If no conclusion heading exists at all, ensure a conclusion heading is added before FAQs if FAQs exist
    if (extractedFaqBlock) {
      return bodyWithoutFaqs.trimEnd() + '\n\n## Conclusion\n\nIn summary, following the practical recommendations and insights outlined in this guide will help you achieve the best results for your specific requirements.\n\n' + extractedFaqBlock.trim();
    }
    return bodyWithoutFaqs;
  }
}

export function capFaqBlockQuestions(faqBlock, maxCount = 10) {
  let lines = faqBlock.split('\n');
  let headingLine = lines[0] || '## Frequently Asked Questions';
  if (!headingLine.startsWith('## ')) {
    headingLine = '## Frequently Asked Questions';
  }

  const questions = [];
  let currentQ = null;
  let currentA = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.match(/^#{3,4}\s+/)) {
      if (currentQ) {
        questions.push({ q: currentQ, a: currentA.join('\n').trim() });
      }
      currentQ = line.replace(/^#{3,4}\s+/, '').trim();
      currentA = [];
    } else if (currentQ) {
      currentA.push(line);
    }
  }
  if (currentQ) {
    questions.push({ q: currentQ, a: currentA.join('\n').trim() });
  }

  if (questions.length === 0) {
    return faqBlock;
  }

  const capped = questions.slice(0, maxCount);
  let res = '## Frequently Asked Questions\n\n';
  capped.forEach((item) => {
    res += `### ${item.q}\n\n${item.a}\n\n`;
  });
  return res.trimEnd();
}
