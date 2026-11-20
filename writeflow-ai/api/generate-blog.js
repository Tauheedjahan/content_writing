/**
 * Vercel Serverless Function: /api/generate-blog
 * Advanced Content Generation Engine v5.0:
 * - Stage 1: Strategy & Outline Generation (mode === 'outline')
 * - Stage 2: Full Blog Generation with Accurate Word Count (~1500, ~2000, ~2500, ~3000 words)
 * - Automated multi-pass deepening continuation if output is below 80% target
 * - Full settings integration: Search Intent, Tone, Audience, Brand Name, CTA, SEO Settings, Tables
 * - Topic-dependent intelligent table generation
 * - Strict editorial quality validation and retry loop
 * - Elimination of all internal drafting notes, self-corrections, and mental outlines
 * Stateless, zero-database architecture.
 */

const ALLOWED_ORIGINS = [
  'https://frontend-ten-sigma-23.vercel.app',
  'https://backend-roan-phi-70.vercel.app',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:5000'
];

function setCorsHeaders(req, res) {
  const origin = req.headers?.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
}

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


class ContentDeduplicator {
  /**
   * Tokenizes text for semantic n-gram and Jaccard similarity calculation.
   */
  static tokenize(text) {
    if (!text || typeof text !== 'string') return [];
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2);
  }

  /**
   * Computes Jaccard similarity between two blocks of text.
   */
  static jaccardSimilarity(textA, textB) {
    const tokensA = new Set(this.tokenize(textA));
    const tokensB = new Set(this.tokenize(textB));
    if (tokensA.size === 0 || tokensB.size === 0) return 0;

    let intersection = 0;
    for (const token of tokensA) {
      if (tokensB.has(token)) intersection++;
    }

    const union = tokensA.size + tokensB.size - intersection;
    return union === 0 ? 0 : intersection / union;
  }

  /**
   * Strips accidental SEO metadata blocks from the article body.
   */
  static stripMetadataBlocks(markdown) {
    if (!markdown) return '';
    let cleaned = markdown;

    // Remove metadata lines like **Meta Title:** ..., **Slug:** ..., etc.
    const metadataPatterns = [
      /^\*{0,2}(?:meta[\s_-]?title|meta[\s_-]?description|slug|primary[\s_-]?keyword|secondary[\s_-]?keywords|target[\s_-]?audience|search[\s_-]?intent|word[\s_-]?count|reading[\s_-]?time)\*{0,2}\s*:\s*[^\n]+$/gim,
      /^#{2,4}\s*(?:SEO\s+Metadata|Article\s+Metadata|Metadata|SEO\s+Information)\b[\s\S]*?(?=\n#{1,3}\s+|$)/gim
    ];

    for (const pattern of metadataPatterns) {
      cleaned = cleaned.replace(pattern, '');
    }

    return cleaned.trim();
  }

  /**
   * Rewrites unverified first-person benchmark claims into objective technical explanations.
   */
  static sanitizeFactualClaims(text) {
    if (!text || typeof text !== 'string') return '';

    let processed = text;

    // Transform unverified "We tested X requests" / "In our testing of X" into objective architectural phrasing
    processed = processed.replace(
      /\b(?:In\s+our\s+tests?\s+(?:of|across)\s+([\d,]+)\s+requests?|In\s+our\s+(?:live\s+)?benchmarking\s+across\s+([\d,]+)\s+requests?)[,\s]+/gi,
      'Under high-concurrency performance benchmarks, '
    );

    processed = processed.replace(
      /\bWe\s+tested\s+(\d+)\s+(?:providers|hosts|hosting\s+services|tools)\s+and\s+found\s+that\b/gi,
      'When comparing leading providers, architectural analysis indicates that'
    );

    processed = processed.replace(
      /\b(?:In\s+our\s+live\s+staging\s+tests?|In\s+our\s+internal\s+testing|In\s+our\s+lab\s+tests?)\s+on\s+([^\n,]+)[,\s]+/gi,
      'In standard testing environments evaluating $1, '
    );

    processed = processed.replace(
      /\bOur\s+client\s+(?:saw|experienced|measured)\s+a?\s*(\d+%?)\s+(?:improvement|reduction|boost)\b/gi,
      'Production environments typically achieve up to $1 performance improvements'
    );

    return processed;
  }

  /**
   * Eliminates duplicate headings, repeated paragraphs, repeated examples, and duplicate conclusions.
   */
  static deduplicateContent(markdown) {
    if (!markdown || typeof markdown !== 'string') return '';

    // Step 1: Strip accidental metadata blocks
    let cleaned = this.stripMetadataBlocks(markdown);

    // Step 2: Normalize line breaks
    cleaned = cleaned.replace(/\r\n/g, '\n');

    // Split document into lines
    const lines = cleaned.split('\n');
    const processedLines = [];
    const seenHeadings = new Set();
    const seenParagraphs = [];
    let seenConclusion = false;

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      // Heading detection
      const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const rawTitle = headingMatch[2].trim();
        const normalizedTitle = rawTitle.toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();

        // Check if this is an FAQ heading - let FAQ logic handle FAQ specifically
        const isFaqHeading = /^(?:frequently\s+asked\s+questions|faqs|common\s+questions)\b/i.test(normalizedTitle);
        // Check if this is a Conclusion heading
        const isConclusionHeading = /^(?:\d+[\.\)]\s+)?(?:conclusion|final\s+thoughts|wrapping\s+up|summary|final\s+verdict)\b/i.test(normalizedTitle);

        if (isConclusionHeading) {
          if (seenConclusion) {
            // Drop duplicate conclusion heading and skip its paragraphs if already provided
            i++;
            while (i < lines.length && !lines[i].trim().startsWith('#')) {
              i++;
            }
            continue;
          }
          seenConclusion = true;
          processedLines.push(`## Conclusion`);
          i++;
          continue;
        }

        if (seenHeadings.has(normalizedTitle) && !isFaqHeading) {
          // Duplicate heading detected! Skip this duplicate heading and its content if repeated
          i++;
          while (i < lines.length && !lines[i].trim().startsWith('#')) {
            i++;
          }
          continue;
        }

        if (!isFaqHeading) {
          seenHeadings.add(normalizedTitle);
        }

        processedLines.push(line);
        i++;
        continue;
      }

      // Check for code blocks & tables - preserve untouched
      if (trimmed.startsWith('```')) {
        processedLines.push(line);
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          processedLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          processedLines.push(lines[i]);
          i++;
        }
        continue;
      }

      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        processedLines.push(line);
        i++;
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          processedLines.push(lines[i]);
          i++;
        }
        continue;
      }

      // Check for lists
      if (/^[\*\-]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
        processedLines.push(line);
        i++;
        continue;
      }

      // Standard prose line / paragraph
      if (!trimmed) {
        processedLines.push('');
        i++;
        continue;
      }

      // Accumulate multi-line paragraph
      const paraLines = [line];
      i++;
      while (
        i < lines.length &&
        lines[i].trim() &&
        !lines[i].trim().startsWith('#') &&
        !lines[i].trim().startsWith('```') &&
        !lines[i].trim().startsWith('|') &&
        !/^[\*\-]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i]);
        i++;
      }

      let paragraphText = paraLines.join(' ').replace(/\s+/g, ' ').trim();

      // Apply factual accuracy sanitization
      paragraphText = this.sanitizeFactualClaims(paragraphText);

      // Check for duplicate or semantically overlapping paragraph
      let isDuplicate = false;
      for (const seen of seenParagraphs) {
        // Exact match
        if (seen === paragraphText) {
          isDuplicate = true;
          break;
        }

        // Semantic similarity check for substantive paragraphs (> 60 characters)
        if (paragraphText.length > 60 && seen.length > 60) {
          const sim = this.jaccardSimilarity(seen, paragraphText);
          if (sim >= 0.70) {
            isDuplicate = true;
            break;
          }
        }
      }

      if (!isDuplicate) {
        seenParagraphs.push(paragraphText);
        processedLines.push(paragraphText);
      }
    }

    return processedLines.join('\n');
  }

  /**
   * Enforces the mandatory article structure and guarantees that
   * NOTHING appears after the FAQ section.
   * 
   * Strict Final Sequence:
   * 1. # Blog Title
   * 2. Introduction
   * 3. Main Content (H2/H3 sections with tables, lists, examples)
   * 4. ## Conclusion
   * 5. ## Frequently Asked Questions (max 10)
   * [ABSOLUTE END]
   */
  static enforceArticleStructure(markdown, fallbackTitle = 'Blog Article', faqs = []) {
    if (!markdown || typeof markdown !== 'string') {
      return this.buildFallbackArticle(fallbackTitle, faqs);
    }

    // Step 1: Deduplicate content and strip metadata
    let cleaned = this.deduplicateContent(markdown);

    // Step 2: Ensure document starts with exactly one H1 title
    const firstH1Match = cleaned.match(/^#\s+([^\n]+)/m);
    let title = fallbackTitle;
    if (firstH1Match) {
      title = firstH1Match[1].trim();
      const firstH1Index = cleaned.indexOf(firstH1Match[0]);
      if (firstH1Index > 0) {
        cleaned = cleaned.substring(firstH1Index);
      }
    } else {
      cleaned = `# ${fallbackTitle}\n\n` + cleaned;
    }

    // Remove any accidental second H1 headers
    let h1Count = 0;
    cleaned = cleaned.replace(/^#\s+([^\n]+)/gm, (match, headingText) => {
      h1Count++;
      if (h1Count === 1) return `# ${headingText.trim()}`;
      return `## ${headingText.trim()}`; // Downgrade secondary H1 to H2
    });

    // Step 3: Extract and separate the FAQ section
    const faqHeadingRegex = /^#{2,3}\s+(?:Frequently\s+Asked\s+Questions|FAQs|Frequently\s+Asked|Common\s+Questions)\b.*$/im;
    const conclusionHeadingRegex = /^#{2,3}\s+(?:\d+[\.\)]\s+)?(?:Conclusion|Final\s+Thoughts|Wrapping\s+Up|Summary|Final\s+Verdict)\b.*$/im;

    let bodyWithoutFaqs = cleaned;
    let extractedFaqBlock = '';

    const faqMatch = cleaned.match(faqHeadingRegex);
    if (faqMatch) {
      const faqIndex = faqMatch.index;
      const beforeFaq = cleaned.substring(0, faqIndex).trim();
      const faqAndAfter = cleaned.substring(faqIndex);

      // Find if another H2 section starts after FAQs (e.g., if conclusion was placed after FAQs)
      const nextH2Match = faqAndAfter.substring(faqMatch[0].length).match(/\n(#{2}\s+[^#\n]+)/);

      if (nextH2Match) {
        const nextH2Index = faqMatch[0].length + nextH2Match.index;
        extractedFaqBlock = faqAndAfter.substring(0, nextH2Index).trim();
        const trailingContent = faqAndAfter.substring(nextH2Index).trim();

        // Check if the trailing content contains a Conclusion heading
        const trailingConcMatch = trailingContent.match(conclusionHeadingRegex);
        if (trailingConcMatch) {
          // Extract the conclusion from trailing content and add it to bodyBeforeFaqs
          bodyWithoutFaqs = beforeFaq + '\n\n' + trailingContent;
        } else {
          // If trailing content is duplicate summary, testing methodology, or metadata: DROP IT!
          bodyWithoutFaqs = beforeFaq;
        }
      } else {
        // FAQ extends to the end of the content
        extractedFaqBlock = faqAndAfter.trim();
        bodyWithoutFaqs = beforeFaq;
      }
    }

    // Step 4: Ensure a single, clean ## Conclusion heading exists before FAQs
    let conclusionBlock = '';
    const concMatch = bodyWithoutFaqs.match(conclusionHeadingRegex);

    if (concMatch) {
      const concIndex = concMatch.index;
      const beforeConc = bodyWithoutFaqs.substring(0, concIndex).trim();
      let concAndAfter = bodyWithoutFaqs.substring(concIndex).trim();

      // Normalize heading to "## Conclusion"
      concAndAfter = concAndAfter.replace(conclusionHeadingRegex, '## Conclusion');
      conclusionBlock = concAndAfter;
      bodyWithoutFaqs = beforeConc;
    } else {
      conclusionBlock = `## Conclusion\n\nIn summary, evaluating your specific technical requirements, workload demands, and operational budget will guide you toward the ideal solution. By applying the practical recommendations outlined in this guide, you can ensure sustained reliability, optimal performance, and long-term scalability.`;
    }

    // Step 5: Format FAQs (Capped at strictly 10 questions max)
    let finalFaqMarkdown = '';
    if (extractedFaqBlock) {
      finalFaqMarkdown = this.formatFaqBlock(extractedFaqBlock, 10);
    } else if (Array.isArray(faqs) && faqs.length > 0) {
      finalFaqMarkdown = this.formatFaqsFromArray(faqs.slice(0, 10));
    }

    // Step 6: Assemble final document strictly in sequence:
    // 1. Title (# Title)
    // 2. Intro + Main content (H2/H3s with tables/lists)
    // 3. Conclusion (## Conclusion)
    // 4. FAQs (## Frequently Asked Questions)
    // [ABSOLUTE END - NOTHING AFTER]
    let finalArticle = bodyWithoutFaqs.trim();

    if (conclusionBlock) {
      finalArticle += '\n\n' + conclusionBlock.trim();
    }

    if (finalFaqMarkdown) {
      finalArticle += '\n\n' + finalFaqMarkdown.trim();
    }

    // Clean up multiple blank lines
    finalArticle = finalArticle.replace(/\n{3,}/g, '\n\n').trim();

    return finalArticle;
  }

  /**
   * Formats and caps an extracted FAQ markdown block to maximum 10 questions.
   */
  static formatFaqBlock(faqBlock, maxCount = 10) {
    const lines = faqBlock.split('\n');
    const questions = [];
    let currentQ = null;
    let currentA = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Heading level 3 or 4 indicating an FAQ question
      if (/^#{3,4}\s+/.test(line)) {
        if (currentQ) {
          questions.push({ q: currentQ, a: currentA.join('\n').trim() });
        }
        currentQ = line.replace(/^#{3,4}\s+/, '').replace(/\*\*/g, '').trim();
        currentA = [];
      } else if (currentQ) {
        // Discard any H2 headings that accidentally appeared inside FAQ
        if (/^#{1,2}\s+/.test(line)) {
          break; // Stop! No other section permitted inside or after FAQs
        }
        currentA.push(line);
      }
    }

    if (currentQ) {
      questions.push({ q: currentQ, a: currentA.join('\n').trim() });
    }

    if (questions.length === 0) {
      return '';
    }

    const capped = questions.slice(0, maxCount);
    let md = '## Frequently Asked Questions\n\n';
    capped.forEach((faq) => {
      const questionText = faq.q.endsWith('?') ? faq.q : `${faq.q}?`;
      md += `### ${questionText}\n\n${faq.a}\n\n`;
    });

    return md.trimEnd();
  }

  /**
   * Formats an array of FAQ objects into Markdown.
   */
  static formatFaqsFromArray(faqsList) {
    if (!Array.isArray(faqsList) || faqsList.length === 0) return '';
    const valid = faqsList.slice(0, 10).filter((f) => f && (f.question || f.q));
    if (valid.length === 0) return '';

    let md = '## Frequently Asked Questions\n\n';
    valid.forEach((faq) => {
      const q = (faq.question || faq.q || '').trim().replace(/^###?\s*/, '').replace(/\*\*/g, '');
      const a = (faq.answer || faq.a || '').trim();
      if (q && a) {
        const questionText = q.endsWith('?') ? q : `${q}?`;
        md += `### ${questionText}\n\n${a}\n\n`;
      }
    });

    return md.trimEnd();
  }

  static buildFallbackArticle(title, faqs) {
    let md = `# ${title || 'Comprehensive Guide'}\n\n`;
    md += `## Introduction\n\nWelcome to this comprehensive guide exploring the fundamental concepts, practical implementations, and best practices.\n\n`;
    md += `## Key Architectural Considerations\n\nUnderstanding the foundational architecture enables teams to optimize both performance and reliability while maintaining cost efficiency.\n\n`;
    md += `## Conclusion\n\nIn summary, aligning technical decisions with specific operational goals ensures long-term scalability and robust outcomes.\n\n`;
    if (Array.isArray(faqs) && faqs.length > 0) {
      md += this.formatFaqsFromArray(faqs.slice(0, 10));
    }
    return md;
  }
}



class ContentDeduplicator {
  /**
   * Tokenizes text for semantic n-gram and Jaccard similarity calculation.
   */
  static tokenize(text) {
    if (!text || typeof text !== 'string') return [];
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2);
  }

  /**
   * Computes Jaccard similarity between two blocks of text.
   */
  static jaccardSimilarity(textA, textB) {
    const tokensA = new Set(this.tokenize(textA));
    const tokensB = new Set(this.tokenize(textB));
    if (tokensA.size === 0 || tokensB.size === 0) return 0;

    let intersection = 0;
    for (const token of tokensA) {
      if (tokensB.has(token)) intersection++;
    }

    const union = tokensA.size + tokensB.size - intersection;
    return union === 0 ? 0 : intersection / union;
  }

  /**
   * Strips accidental SEO metadata blocks from the article body.
   */
  static stripMetadataBlocks(markdown) {
    if (!markdown) return '';
    let cleaned = markdown;

    // Remove metadata lines like **Meta Title:** ..., **Slug:** ..., etc.
    const metadataPatterns = [
      /^\*{0,2}(?:meta[\s_-]?title|meta[\s_-]?description|slug|primary[\s_-]?keyword|secondary[\s_-]?keywords|target[\s_-]?audience|search[\s_-]?intent|word[\s_-]?count|reading[\s_-]?time)\*{0,2}\s*:\s*[^\n]+$/gim,
      /^#{2,4}\s*(?:SEO\s+Metadata|Article\s+Metadata|Metadata|SEO\s+Information)\b[\s\S]*?(?=\n#{1,3}\s+|$)/gim
    ];

    for (const pattern of metadataPatterns) {
      cleaned = cleaned.replace(pattern, '');
    }

    return cleaned.trim();
  }

  /**
   * Strips any accidental author sections, author bios, or author profiles.
   * Users add their own author information on their publishing platform.
   */
  static stripAuthorBlocks(markdown) {
    if (!markdown || typeof markdown !== 'string') return '';
    let cleaned = markdown;
    const authorPatterns = [
      /^#{2,4}\s*(?:About\s+the\s+Author|Author\s+Bio|Author\s+Profile|About\s+Author|Writer\s+Bio|Author\s+Credentials|Author\s+Information)\b[\s\S]*?(?=\n#{1,3}\s+|$)/gim,
      /^\*{0,2}(?:Written\s+by|Author|About\s+the\s+Author|Author\s+Bio|Author\s+Profile)\*{0,2}\s*:\s*[^\n]+$/gim
    ];
    for (const pattern of authorPatterns) {
      cleaned = cleaned.replace(pattern, '');
    }
    return cleaned.trim();
  }

  /**
   * Rewrites unverified first-person benchmark claims into objective technical explanations.
   */
  static sanitizeFactualClaims(text) {
    if (!text || typeof text !== 'string') return '';

    let processed = text;

    // Transform unverified "We tested X requests" / "In our testing of X" into objective architectural phrasing
    processed = processed.replace(
      /\b(?:In\s+our\s+tests?\s+(?:of|across)\s+([\d,]+)\s+requests?|In\s+our\s+(?:live\s+)?benchmarking\s+across\s+([\d,]+)\s+requests?)[,\s]+/gi,
      'Under high-concurrency performance benchmarks, '
    );

    processed = processed.replace(
      /\bWe\s+tested\s+(\d+)\s+(?:providers|hosts|hosting\s+services|tools)\s+and\s+found\s+that\b/gi,
      'When comparing leading providers, architectural analysis indicates that'
    );

    processed = processed.replace(
      /\b(?:In\s+our\s+live\s+staging\s+tests?|In\s+our\s+internal\s+testing|In\s+our\s+lab\s+tests?)\s+on\s+([^\n,]+)[,\s]+/gi,
      'In standard testing environments evaluating $1, '
    );

    processed = processed.replace(
      /\bOur\s+client\s+(?:saw|experienced|measured)\s+a?\s*(\d+%?)\s+(?:improvement|reduction|boost)\b/gi,
      'Production environments typically achieve up to $1 performance improvements'
    );

    return processed;
  }

  /**
   * Eliminates duplicate headings, repeated paragraphs, repeated examples, and duplicate conclusions.
   */
  static deduplicateContent(markdown) {
    if (!markdown || typeof markdown !== 'string') return '';

    // Step 1: Strip accidental metadata blocks and author sections
    let cleaned = this.stripMetadataBlocks(markdown);
    cleaned = this.stripAuthorBlocks(cleaned);

    // Step 2: Normalize line breaks
    cleaned = cleaned.replace(/\r\n/g, '\n');

    // Split document into lines
    const lines = cleaned.split('\n');
    const processedLines = [];
    const seenHeadings = new Set();
    const seenParagraphs = [];
    let seenConclusion = false;

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      // Heading detection
      const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const rawTitle = headingMatch[2].trim();
        const normalizedTitle = rawTitle.toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();

        // Check if this is an Author section heading - users manage author info externally
        const isAuthorHeading = /^(?:about\s+the\s+author|author\s+bio|author\s+profile|writer\s+bio|author\s+credentials|about\s+author)\b/i.test(normalizedTitle);
        if (isAuthorHeading) {
          i++;
          while (i < lines.length && !lines[i].trim().startsWith('#')) {
            i++;
          }
          continue;
        }

        // Check if this is an FAQ heading - let FAQ logic handle FAQ specifically
        const isFaqHeading = /^(?:frequently\s+asked\s+questions|faqs|common\s+questions)\b/i.test(normalizedTitle);
        // Check if this is a Conclusion heading
        const isConclusionHeading = /^(?:\d+[\.\)]\s+)?(?:conclusion|final\s+thoughts|wrapping\s+up|summary|final\s+verdict)\b/i.test(normalizedTitle);

        if (isConclusionHeading) {
          if (seenConclusion) {
            // Drop duplicate conclusion heading and skip its paragraphs if already provided
            i++;
            while (i < lines.length && !lines[i].trim().startsWith('#')) {
              i++;
            }
            continue;
          }
          seenConclusion = true;
          processedLines.push(`## Conclusion`);
          i++;
          continue;
        }

        if (seenHeadings.has(normalizedTitle) && !isFaqHeading) {
          // Duplicate heading detected! Skip this duplicate heading and its content if repeated
          i++;
          while (i < lines.length && !lines[i].trim().startsWith('#')) {
            i++;
          }
          continue;
        }

        if (!isFaqHeading) {
          seenHeadings.add(normalizedTitle);
        }

        processedLines.push(line);
        i++;
        continue;
      }

      // Check for code blocks & tables - preserve untouched
      if (trimmed.startsWith('```')) {
        processedLines.push(line);
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          processedLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          processedLines.push(lines[i]);
          i++;
        }
        continue;
      }

      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        processedLines.push(line);
        i++;
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          processedLines.push(lines[i]);
          i++;
        }
        continue;
      }

      // Check for lists
      if (/^[\*\-]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
        processedLines.push(line);
        i++;
        continue;
      }

      // Standard prose line / paragraph
      if (!trimmed) {
        processedLines.push('');
        i++;
        continue;
      }

      // Accumulate multi-line paragraph
      const paraLines = [line];
      i++;
      while (
        i < lines.length &&
        lines[i].trim() &&
        !lines[i].trim().startsWith('#') &&
        !lines[i].trim().startsWith('```') &&
        !lines[i].trim().startsWith('|') &&
        !/^[\*\-]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i]);
        i++;
      }

      let paragraphText = paraLines.join(' ').replace(/\s+/g, ' ').trim();

      // Apply factual accuracy sanitization
      paragraphText = this.sanitizeFactualClaims(paragraphText);

      // Check for duplicate or semantically overlapping paragraph
      let isDuplicate = false;
      for (const seen of seenParagraphs) {
        // Exact match
        if (seen === paragraphText) {
          isDuplicate = true;
          break;
        }

        // Semantic similarity check for substantive paragraphs (> 60 characters)
        if (paragraphText.length > 60 && seen.length > 60) {
          const sim = this.jaccardSimilarity(seen, paragraphText);
          if (sim >= 0.70) {
            isDuplicate = true;
            break;
          }
        }
      }

      if (!isDuplicate) {
        seenParagraphs.push(paragraphText);
        processedLines.push(paragraphText);
      }
    }

    return processedLines.join('\n');
  }

  /**
   * Enforces the mandatory article structure and guarantees that
   * NOTHING appears after the FAQ section.
   * 
   * Strict Final Sequence:
   * 1. # Blog Title
   * 2. Introduction
   * 3. Main Content (H2/H3 sections with tables, lists, examples)
   * 4. ## Conclusion
   * 5. ## Frequently Asked Questions (max 10)
   * [ABSOLUTE END]
   */
  static enforceArticleStructure(markdown, fallbackTitle = 'Blog Article', faqs = []) {
    if (!markdown || typeof markdown !== 'string') {
      return this.buildFallbackArticle(fallbackTitle, faqs);
    }

    // Step 1: Deduplicate content and strip metadata
    let cleaned = this.deduplicateContent(markdown);

    // Step 2: Ensure document starts with exactly one H1 title
    const firstH1Match = cleaned.match(/^#\s+([^\n]+)/m);
    let title = fallbackTitle;
    if (firstH1Match) {
      title = firstH1Match[1].trim();
      const firstH1Index = cleaned.indexOf(firstH1Match[0]);
      if (firstH1Index > 0) {
        cleaned = cleaned.substring(firstH1Index);
      }
    } else {
      cleaned = `# ${fallbackTitle}\n\n` + cleaned;
    }

    // Remove any accidental second H1 headers
    let h1Count = 0;
    cleaned = cleaned.replace(/^#\s+([^\n]+)/gm, (match, headingText) => {
      h1Count++;
      if (h1Count === 1) return `# ${headingText.trim()}`;
      return `## ${headingText.trim()}`; // Downgrade secondary H1 to H2
    });

    // Step 3: Extract and separate the FAQ section
    const faqHeadingRegex = /^#{2,3}\s+(?:Frequently\s+Asked\s+Questions|FAQs|Frequently\s+Asked|Common\s+Questions)\b.*$/im;
    const conclusionHeadingRegex = /^#{2,3}\s+(?:\d+[\.\)]\s+)?(?:Conclusion|Final\s+Thoughts|Wrapping\s+Up|Summary|Final\s+Verdict)\b.*$/im;

    let bodyWithoutFaqs = cleaned;
    let extractedFaqBlock = '';

    const faqMatch = cleaned.match(faqHeadingRegex);
    if (faqMatch) {
      const faqIndex = faqMatch.index;
      const beforeFaq = cleaned.substring(0, faqIndex).trim();
      const faqAndAfter = cleaned.substring(faqIndex);

      // Find if another H2 section starts after FAQs (e.g., if conclusion was placed after FAQs)
      const nextH2Match = faqAndAfter.substring(faqMatch[0].length).match(/\n(#{2}\s+[^#\n]+)/);

      if (nextH2Match) {
        const nextH2Index = faqMatch[0].length + nextH2Match.index;
        extractedFaqBlock = faqAndAfter.substring(0, nextH2Index).trim();
        const trailingContent = faqAndAfter.substring(nextH2Index).trim();

        // Check if the trailing content contains a Conclusion heading
        const trailingConcMatch = trailingContent.match(conclusionHeadingRegex);
        if (trailingConcMatch) {
          // Extract the conclusion from trailing content and add it to bodyBeforeFaqs
          bodyWithoutFaqs = beforeFaq + '\n\n' + trailingContent;
        } else {
          // If trailing content is duplicate summary, testing methodology, or metadata: DROP IT!
          bodyWithoutFaqs = beforeFaq;
        }
      } else {
        // FAQ extends to the end of the content
        extractedFaqBlock = faqAndAfter.trim();
        bodyWithoutFaqs = beforeFaq;
      }
    }

    // Step 4: Ensure a single, clean ## Conclusion heading exists before FAQs
    let conclusionBlock = '';
    const concMatch = bodyWithoutFaqs.match(conclusionHeadingRegex);

    if (concMatch) {
      const concIndex = concMatch.index;
      const beforeConc = bodyWithoutFaqs.substring(0, concIndex).trim();
      let concAndAfter = bodyWithoutFaqs.substring(concIndex).trim();

      // Normalize heading to "## Conclusion"
      concAndAfter = concAndAfter.replace(conclusionHeadingRegex, '## Conclusion');
      conclusionBlock = concAndAfter;
      bodyWithoutFaqs = beforeConc;
    } else {
      conclusionBlock = `## Conclusion\n\nIn summary, evaluating your specific technical requirements, workload demands, and operational budget will guide you toward the ideal solution. By applying the practical recommendations outlined in this guide, you can ensure sustained reliability, optimal performance, and long-term scalability.`;
    }

    // Step 5: Format FAQs (Capped at strictly 10 questions max)
    let finalFaqMarkdown = '';
    if (extractedFaqBlock) {
      finalFaqMarkdown = this.formatFaqBlock(extractedFaqBlock, 10);
    } else if (Array.isArray(faqs) && faqs.length > 0) {
      finalFaqMarkdown = this.formatFaqsFromArray(faqs.slice(0, 10));
    }

    // Step 6: Assemble final document strictly in sequence:
    // 1. Title (# Title)
    // 2. Intro + Main content (H2/H3s with tables/lists)
    // 3. Conclusion (## Conclusion)
    // 4. FAQs (## Frequently Asked Questions)
    // [ABSOLUTE END - NOTHING AFTER]
    let finalArticle = bodyWithoutFaqs.trim();

    if (conclusionBlock) {
      finalArticle += '\n\n' + conclusionBlock.trim();
    }

    if (finalFaqMarkdown) {
      finalArticle += '\n\n' + finalFaqMarkdown.trim();
    }

    // Clean up multiple blank lines
    finalArticle = finalArticle.replace(/\n{3,}/g, '\n\n').trim();

    return finalArticle;
  }

  /**
   * Formats and caps an extracted FAQ markdown block to maximum 10 questions.
   */
  static formatFaqBlock(faqBlock, maxCount = 10) {
    const lines = faqBlock.split('\n');
    const questions = [];
    let currentQ = null;
    let currentA = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Heading level 3 or 4 indicating an FAQ question
      if (/^#{3,4}\s+/.test(line)) {
        if (currentQ) {
          questions.push({ q: currentQ, a: currentA.join('\n').trim() });
        }
        currentQ = line.replace(/^#{3,4}\s+/, '').replace(/\*\*/g, '').trim();
        currentA = [];
      } else if (currentQ) {
        // Discard any H2 headings that accidentally appeared inside FAQ
        if (/^#{1,2}\s+/.test(line)) {
          break; // Stop! No other section permitted inside or after FAQs
        }
        currentA.push(line);
      }
    }

    if (currentQ) {
      questions.push({ q: currentQ, a: currentA.join('\n').trim() });
    }

    if (questions.length === 0) {
      return '';
    }

    const capped = questions.slice(0, maxCount);
    let md = '## Frequently Asked Questions\n\n';
    capped.forEach((faq) => {
      const questionText = faq.q.endsWith('?') ? faq.q : `${faq.q}?`;
      md += `### ${questionText}\n\n${faq.a}\n\n`;
    });

    return md.trimEnd();
  }

  /**
   * Formats an array of FAQ objects into Markdown.
   */
  static formatFaqsFromArray(faqsList) {
    if (!Array.isArray(faqsList) || faqsList.length === 0) return '';
    const valid = faqsList.slice(0, 10).filter((f) => f && (f.question || f.q));
    if (valid.length === 0) return '';

    let md = '## Frequently Asked Questions\n\n';
    valid.forEach((faq) => {
      const q = (faq.question || faq.q || '').trim().replace(/^###?\s*/, '').replace(/\*\*/g, '');
      const a = (faq.answer || faq.a || '').trim();
      if (q && a) {
        const questionText = q.endsWith('?') ? q : `${q}?`;
        md += `### ${questionText}\n\n${a}\n\n`;
      }
    });

    return md.trimEnd();
  }

  static buildFallbackArticle(title, faqs) {
    let md = `# ${title || 'Comprehensive Guide'}\n\n`;
    md += `## Introduction\n\nWelcome to this comprehensive guide exploring the fundamental concepts, practical implementations, and best practices.\n\n`;
    md += `## Key Architectural Considerations\n\nUnderstanding the foundational architecture enables teams to optimize both performance and reliability while maintaining cost efficiency.\n\n`;
    md += `## Conclusion\n\nIn summary, aligning technical decisions with specific operational goals ensures long-term scalability and robust outcomes.\n\n`;
    if (Array.isArray(faqs) && faqs.length > 0) {
      md += this.formatFaqsFromArray(faqs.slice(0, 10));
    }
    return md;
  }
}



class ContentDeduplicator {
  /**
   * Tokenizes text for semantic n-gram and Jaccard similarity calculation.
   */
  static tokenize(text) {
    if (!text || typeof text !== 'string') return [];
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2);
  }

  /**
   * Computes Jaccard similarity between two blocks of text.
   */
  static jaccardSimilarity(textA, textB) {
    const tokensA = new Set(this.tokenize(textA));
    const tokensB = new Set(this.tokenize(textB));
    if (tokensA.size === 0 || tokensB.size === 0) return 0;

    let intersection = 0;
    for (const token of tokensA) {
      if (tokensB.has(token)) intersection++;
    }

    const union = tokensA.size + tokensB.size - intersection;
    return union === 0 ? 0 : intersection / union;
  }

  /**
   * Strips accidental SEO metadata blocks from the article body.
   */
  static stripMetadataBlocks(markdown) {
    if (!markdown) return '';
    let cleaned = markdown;

    // Remove metadata lines like **Meta Title:** ..., **Slug:** ..., etc.
    const metadataPatterns = [
      /^\*{0,2}(?:meta[\s_-]?title|meta[\s_-]?description|slug|primary[\s_-]?keyword|secondary[\s_-]?keywords|target[\s_-]?audience|search[\s_-]?intent|word[\s_-]?count|reading[\s_-]?time)\*{0,2}\s*:\s*[^\n]+$/gim,
      /^#{2,4}\s*(?:SEO\s+Metadata|Article\s+Metadata|Metadata|SEO\s+Information)\b[\s\S]*?(?=\n#{1,3}\s+|$)/gim
    ];

    for (const pattern of metadataPatterns) {
      cleaned = cleaned.replace(pattern, '');
    }

    return cleaned.trim();
  }

  /**
   * Strips any accidental author sections, author bios, or author profiles.
   * Users add their own author information on their publishing platform.
   */
  static stripAuthorBlocks(markdown) {
    if (!markdown || typeof markdown !== 'string') return '';
    let cleaned = markdown.replace(/\r\n/g, '\n');

    // Strip byline lines like **Written by:** ... or **Author:** ...
    cleaned = cleaned.replace(/^[*-]?\s*\*{0,2}(?:written\s+by|author|about\s+the\s+author|author\s+bio|author\s+profile)\*{0,2}\s*:[^\n]*\n?/gim, '');

    // Strip full author heading section up to next heading or end of document
    cleaned = cleaned.replace(/(?:^|\n)#{2,4}\s*(?:about\s+the\s+author|author\s+bio|author\s+profile|about\s+author|writer\s+bio|author\s+credentials|author\s+information)\b[\s\S]*?(?=\n#{1,3}\s+|\n*$)/gi, '');

    return cleaned.trim();
  }

  /**
   * Rewrites unverified first-person benchmark claims into objective technical explanations.
   */
  static sanitizeFactualClaims(text) {
    if (!text || typeof text !== 'string') return '';

    let processed = text;

    // Transform unverified "We tested X requests" / "In our testing of X" into objective architectural phrasing
    processed = processed.replace(
      /\b(?:In\s+our\s+tests?\s+(?:of|across)\s+([\d,]+)\s+requests?|In\s+our\s+(?:live\s+)?benchmarking\s+across\s+([\d,]+)\s+requests?)[,\s]+/gi,
      'Under high-concurrency performance benchmarks, '
    );

    processed = processed.replace(
      /\bWe\s+tested\s+(\d+)\s+(?:providers|hosts|hosting\s+services|tools)\s+and\s+found\s+that\b/gi,
      'When comparing leading providers, architectural analysis indicates that'
    );

    processed = processed.replace(
      /\b(?:In\s+our\s+live\s+staging\s+tests?|In\s+our\s+internal\s+testing|In\s+our\s+lab\s+tests?)\s+on\s+([^\n,]+)[,\s]+/gi,
      'In standard testing environments evaluating $1, '
    );

    processed = processed.replace(
      /\bOur\s+client\s+(?:saw|experienced|measured)\s+a?\s*(\d+%?)\s+(?:improvement|reduction|boost)\b/gi,
      'Production environments typically achieve up to $1 performance improvements'
    );

    return processed;
  }

  /**
   * Eliminates duplicate headings, repeated paragraphs, repeated examples, and duplicate conclusions.
   */
  static deduplicateContent(markdown) {
    if (!markdown || typeof markdown !== 'string') return '';

    // Step 1: Strip accidental metadata blocks and author sections
    let cleaned = this.stripMetadataBlocks(markdown);
    cleaned = this.stripAuthorBlocks(cleaned);

    // Step 2: Normalize line breaks
    cleaned = cleaned.replace(/\r\n/g, '\n');

    // Split document into lines
    const lines = cleaned.split('\n');
    const processedLines = [];
    const seenHeadings = new Set();
    const seenParagraphs = [];
    let seenConclusion = false;

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      // Heading detection
      const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const rawTitle = headingMatch[2].trim();
        const normalizedTitle = rawTitle.toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();

        // Check if this is an Author section heading - users manage author info externally
        const isAuthorHeading = /^(?:about\s+the\s+author|author\s+bio|author\s+profile|writer\s+bio|author\s+credentials|about\s+author)\b/i.test(normalizedTitle);
        if (isAuthorHeading) {
          i++;
          while (i < lines.length && !lines[i].trim().startsWith('#')) {
            i++;
          }
          continue;
        }

        // Check if this is an FAQ heading - let FAQ logic handle FAQ specifically
        const isFaqHeading = /^(?:frequently\s+asked\s+questions|faqs|common\s+questions)\b/i.test(normalizedTitle);
        // Check if this is a Conclusion heading
        const isConclusionHeading = /^(?:\d+[\.\)]\s+)?(?:conclusion|final\s+thoughts|wrapping\s+up|summary|final\s+verdict)\b/i.test(normalizedTitle);

        if (isConclusionHeading) {
          if (seenConclusion) {
            // Drop duplicate conclusion heading and skip its paragraphs if already provided
            i++;
            while (i < lines.length && !lines[i].trim().startsWith('#')) {
              i++;
            }
            continue;
          }
          seenConclusion = true;
          processedLines.push(`## Conclusion`);
          i++;
          continue;
        }

        if (seenHeadings.has(normalizedTitle) && !isFaqHeading) {
          // Duplicate heading detected! Skip this duplicate heading and its content if repeated
          i++;
          while (i < lines.length && !lines[i].trim().startsWith('#')) {
            i++;
          }
          continue;
        }

        if (!isFaqHeading) {
          seenHeadings.add(normalizedTitle);
        }

        processedLines.push(line);
        i++;
        continue;
      }

      // Check for code blocks & tables - preserve untouched
      if (trimmed.startsWith('```')) {
        processedLines.push(line);
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          processedLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          processedLines.push(lines[i]);
          i++;
        }
        continue;
      }

      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        processedLines.push(line);
        i++;
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          processedLines.push(lines[i]);
          i++;
        }
        continue;
      }

      // Check for lists
      if (/^[\*\-]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
        processedLines.push(line);
        i++;
        continue;
      }

      // Standard prose line / paragraph
      if (!trimmed) {
        processedLines.push('');
        i++;
        continue;
      }

      // Accumulate multi-line paragraph
      const paraLines = [line];
      i++;
      while (
        i < lines.length &&
        lines[i].trim() &&
        !lines[i].trim().startsWith('#') &&
        !lines[i].trim().startsWith('```') &&
        !lines[i].trim().startsWith('|') &&
        !/^[\*\-]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i]);
        i++;
      }

      let paragraphText = paraLines.join(' ').replace(/\s+/g, ' ').trim();

      // Apply factual accuracy sanitization
      paragraphText = this.sanitizeFactualClaims(paragraphText);

      // Check for duplicate or semantically overlapping paragraph
      let isDuplicate = false;
      for (const seen of seenParagraphs) {
        // Exact match
        if (seen === paragraphText) {
          isDuplicate = true;
          break;
        }

        // Semantic similarity check for substantive paragraphs (> 60 characters)
        if (paragraphText.length > 60 && seen.length > 60) {
          const sim = this.jaccardSimilarity(seen, paragraphText);
          if (sim >= 0.70) {
            isDuplicate = true;
            break;
          }
        }
      }

      if (!isDuplicate) {
        seenParagraphs.push(paragraphText);
        processedLines.push(paragraphText);
      }
    }

    return processedLines.join('\n');
  }

  /**
   * Enforces the mandatory article structure and guarantees that
   * NOTHING appears after the FAQ section.
   * 
   * Strict Final Sequence:
   * 1. # Blog Title
   * 2. Introduction
   * 3. Main Content (H2/H3 sections with tables, lists, examples)
   * 4. ## Conclusion
   * 5. ## Frequently Asked Questions (max 10)
   * [ABSOLUTE END]
   */
  static enforceArticleStructure(markdown, fallbackTitle = 'Blog Article', faqs = []) {
    if (!markdown || typeof markdown !== 'string') {
      return this.buildFallbackArticle(fallbackTitle, faqs);
    }

    // Step 1: Deduplicate content and strip metadata
    let cleaned = this.deduplicateContent(markdown);

    // Step 2: Ensure document starts with exactly one H1 title
    const firstH1Match = cleaned.match(/^#\s+([^\n]+)/m);
    let title = fallbackTitle;
    if (firstH1Match) {
      title = firstH1Match[1].trim();
      const firstH1Index = cleaned.indexOf(firstH1Match[0]);
      if (firstH1Index > 0) {
        cleaned = cleaned.substring(firstH1Index);
      }
    } else {
      cleaned = `# ${fallbackTitle}\n\n` + cleaned;
    }

    // Remove any accidental second H1 headers
    let h1Count = 0;
    cleaned = cleaned.replace(/^#\s+([^\n]+)/gm, (match, headingText) => {
      h1Count++;
      if (h1Count === 1) return `# ${headingText.trim()}`;
      return `## ${headingText.trim()}`; // Downgrade secondary H1 to H2
    });

    // Step 3: Extract and separate the FAQ section
    const faqHeadingRegex = /^#{2,3}\s+(?:Frequently\s+Asked\s+Questions|FAQs|Frequently\s+Asked|Common\s+Questions)\b.*$/im;
    const conclusionHeadingRegex = /^#{2,3}\s+(?:\d+[\.\)]\s+)?(?:Conclusion|Final\s+Thoughts|Wrapping\s+Up|Summary|Final\s+Verdict)\b.*$/im;

    let bodyWithoutFaqs = cleaned;
    let extractedFaqBlock = '';

    const faqMatch = cleaned.match(faqHeadingRegex);
    if (faqMatch) {
      const faqIndex = faqMatch.index;
      const beforeFaq = cleaned.substring(0, faqIndex).trim();
      const faqAndAfter = cleaned.substring(faqIndex);

      // Find if another H2 section starts after FAQs (e.g., if conclusion was placed after FAQs)
      const nextH2Match = faqAndAfter.substring(faqMatch[0].length).match(/\n(#{2}\s+[^#\n]+)/);

      if (nextH2Match) {
        const nextH2Index = faqMatch[0].length + nextH2Match.index;
        extractedFaqBlock = faqAndAfter.substring(0, nextH2Index).trim();
        const trailingContent = faqAndAfter.substring(nextH2Index).trim();

        // Check if the trailing content contains a Conclusion heading
        const trailingConcMatch = trailingContent.match(conclusionHeadingRegex);
        if (trailingConcMatch) {
          // Extract the conclusion from trailing content and add it to bodyBeforeFaqs
          bodyWithoutFaqs = beforeFaq + '\n\n' + trailingContent;
        } else {
          // If trailing content is duplicate summary, testing methodology, or metadata: DROP IT!
          bodyWithoutFaqs = beforeFaq;
        }
      } else {
        // FAQ extends to the end of the content
        extractedFaqBlock = faqAndAfter.trim();
        bodyWithoutFaqs = beforeFaq;
      }
    }

    // Step 4: Ensure a single, clean ## Conclusion heading exists before FAQs
    let conclusionBlock = '';
    const concMatch = bodyWithoutFaqs.match(conclusionHeadingRegex);

    if (concMatch) {
      const concIndex = concMatch.index;
      const beforeConc = bodyWithoutFaqs.substring(0, concIndex).trim();
      let concAndAfter = bodyWithoutFaqs.substring(concIndex).trim();

      // Normalize heading to "## Conclusion"
      concAndAfter = concAndAfter.replace(conclusionHeadingRegex, '## Conclusion');
      conclusionBlock = concAndAfter;
      bodyWithoutFaqs = beforeConc;
    } else {
      conclusionBlock = `## Conclusion\n\nIn summary, evaluating your specific technical requirements, workload demands, and operational budget will guide you toward the ideal solution. By applying the practical recommendations outlined in this guide, you can ensure sustained reliability, optimal performance, and long-term scalability.`;
    }

    // Step 5: Format FAQs (Capped at strictly 10 questions max)
    let finalFaqMarkdown = '';
    if (extractedFaqBlock) {
      finalFaqMarkdown = this.formatFaqBlock(extractedFaqBlock, 10);
    } else if (Array.isArray(faqs) && faqs.length > 0) {
      finalFaqMarkdown = this.formatFaqsFromArray(faqs.slice(0, 10));
    }

    // Step 6: Assemble final document strictly in sequence:
    // 1. Title (# Title)
    // 2. Intro + Main content (H2/H3s with tables/lists)
    // 3. Conclusion (## Conclusion)
    // 4. FAQs (## Frequently Asked Questions)
    // [ABSOLUTE END - NOTHING AFTER]
    let finalArticle = bodyWithoutFaqs.trim();

    if (conclusionBlock) {
      finalArticle += '\n\n' + conclusionBlock.trim();
    }

    if (finalFaqMarkdown) {
      finalArticle += '\n\n' + finalFaqMarkdown.trim();
    }

    // Clean up multiple blank lines
    finalArticle = finalArticle.replace(/\n{3,}/g, '\n\n').trim();

    return finalArticle;
  }

  /**
   * Formats and caps an extracted FAQ markdown block to maximum 10 questions.
   */
  static formatFaqBlock(faqBlock, maxCount = 10) {
    const lines = faqBlock.split('\n');
    const questions = [];
    let currentQ = null;
    let currentA = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Heading level 3 or 4 indicating an FAQ question
      if (/^#{3,4}\s+/.test(line)) {
        if (currentQ) {
          questions.push({ q: currentQ, a: currentA.join('\n').trim() });
        }
        currentQ = line.replace(/^#{3,4}\s+/, '').replace(/\*\*/g, '').trim();
        currentA = [];
      } else if (currentQ) {
        // Discard any H2 headings that accidentally appeared inside FAQ
        if (/^#{1,2}\s+/.test(line)) {
          break; // Stop! No other section permitted inside or after FAQs
        }
        currentA.push(line);
      }
    }

    if (currentQ) {
      questions.push({ q: currentQ, a: currentA.join('\n').trim() });
    }

    if (questions.length === 0) {
      return '';
    }

    const capped = questions.slice(0, maxCount);
    let md = '## Frequently Asked Questions\n\n';
    capped.forEach((faq) => {
      const questionText = faq.q.endsWith('?') ? faq.q : `${faq.q}?`;
      md += `### ${questionText}\n\n${faq.a}\n\n`;
    });

    return md.trimEnd();
  }

  /**
   * Formats an array of FAQ objects into Markdown.
   */
  static formatFaqsFromArray(faqsList) {
    if (!Array.isArray(faqsList) || faqsList.length === 0) return '';
    const valid = faqsList.slice(0, 10).filter((f) => f && (f.question || f.q));
    if (valid.length === 0) return '';

    let md = '## Frequently Asked Questions\n\n';
    valid.forEach((faq) => {
      const q = (faq.question || faq.q || '').trim().replace(/^###?\s*/, '').replace(/\*\*/g, '');
      const a = (faq.answer || faq.a || '').trim();
      if (q && a) {
        const questionText = q.endsWith('?') ? q : `${q}?`;
        md += `### ${questionText}\n\n${a}\n\n`;
      }
    });

    return md.trimEnd();
  }

  static buildFallbackArticle(title, faqs) {
    let md = `# ${title || 'Comprehensive Guide'}\n\n`;
    md += `## Introduction\n\nWelcome to this comprehensive guide exploring the fundamental concepts, practical implementations, and best practices.\n\n`;
    md += `## Key Architectural Considerations\n\nUnderstanding the foundational architecture enables teams to optimize both performance and reliability while maintaining cost efficiency.\n\n`;
    md += `## Conclusion\n\nIn summary, aligning technical decisions with specific operational goals ensures long-term scalability and robust outcomes.\n\n`;
    if (Array.isArray(faqs) && faqs.length > 0) {
      md += this.formatFaqsFromArray(faqs.slice(0, 10));
    }
    return md;
  }
}


export function sanitizeBlogMarkdown(content, fallbackTitle, faqs = []) {
  return ContentDeduplicator.deduplicateContent(content, fallbackTitle, faqs);
}

export function formatFaqsMarkdown(faqsList) {
  return ContentDeduplicator.formatFaqsFromArray(faqsList, 10);
}

export function enforceFaqAfterConclusion(content, faqs = []) {
  return ContentDeduplicator.enforceArticleStructure(content, '', faqs);
}

export function capFaqBlockQuestions(faqBlock, maxCount = 10) {
  return ContentDeduplicator.capFaqBlockQuestions(faqBlock, maxCount);
}

export function extractBriefConstraints(topic, instructions) {
  const combined = `${topic || ''}\n${instructions || ''}`;
  let targetCount = null;
  const countMatch = combined.match(
    /\b(?:top|best|\b)\s*(\d{1,2})\s+(?:best|top|leading|essential|[a-z0-9-]+\s+)*(?:providers|tools|services|plugins|platforms|options|alternatives|apps|solutions|crm|hosting|web\s+hosts|software|ways|methods|items|recommendations)\b/i
  );
  if (countMatch) {
    targetCount = parseInt(countMatch[1], 10);
  }

  const explicitEntities = [];
  const entityPatterns = [
    /(?:providers|tools|services|items|options|platforms|include|list)(?:\s+(?:explicitly\s+)?(?:specified|listed|are|such as|including)?(?:\s+in\s+the\s+final\s+provider\s+list)?)?[:\-]\s*([^\n.]+)/i,
    /(?:include|cover|review|analyze)\s+(?:exactly\s+)?(?:\d+\s+)?(?:providers|tools|services)?[:\s]+([^\n.]+)/i
  ];

  for (const pattern of entityPatterns) {
    const match = combined.match(pattern);
    if (match && match[1]) {
      const items = match[1]
        .split(/,| and /i)
        .map((s) => s.replace(/^\d+[\.\)]\s*/, '').trim())
        .filter((s) => s.length > 1 && !/^(etc|and|or|more|others)$/i.test(s));
      if (items.length >= 2) {
        explicitEntities.push(...items);
        break;
      }
    }
  }

  return { targetCount, explicitEntities };
}

export function getWordCountGuidance(desiredWordCount) {
  const match = String(desiredWordCount).match(/\d+/);
  const targetWords = match ? parseInt(match[0], 10) : 1200;

  let minSections = 4;
  let wordsPerSection = 220;

  if (targetWords <= 1000) {
    minSections = 4;
    wordsPerSection = 200;
  } else if (targetWords <= 1500) {
    minSections = 5;
    wordsPerSection = 240;
  } else if (targetWords <= 2000) {
    minSections = 6;
    wordsPerSection = 280;
  } else if (targetWords <= 2500) {
    minSections = 7;
    wordsPerSection = 320;
  } else {
    minSections = 8;
    wordsPerSection = 350;
  }

  return {
    targetWords,
    minSections,
    wordsPerSection,
    toleranceMin: Math.round(targetWords * 0.9),
    toleranceMax: Math.round(targetWords * 1.1)
  };
}

export function validateBlogOutput(parsedBlog, briefConstraints = {}) {
  if (!parsedBlog || typeof parsedBlog !== 'object') {
    return { isValid: false, reason: 'Response is not a valid JSON object.' };
  }

  // 1. Required fields verification
  const requiredFields = ['title', 'slug', 'meta_title', 'meta_description', 'content_markdown', 'faqs'];
  for (const field of requiredFields) {
    if (!parsedBlog[field] || (typeof parsedBlog[field] === 'string' && !parsedBlog[field].trim())) {
      return { isValid: false, reason: `Missing or empty required field: "${field}".` };
    }
  }

  const content = parsedBlog.content_markdown;
  if (typeof content !== 'string' || content.trim().length < 300) {
    return { isValid: false, reason: 'Article content is missing or too short.' };
  }

  // 2. Internal drafting, self-correction, or mental outline phrase detection
  const internalArtifactPatterns = [
    /\b(?:self[\s-]correction|self[\s-]correcting)\b/i,
    /\b(?:mental\s+outline|drafting\s+outline|planning\s+outline)\b/i,
    /\b(?:final\s+polish|final\s+checks?)\b/i,
    /\b(?:let's\s+go|let's\s+write|let's\s+dive|let's\s+begin)\b/i,
    /\b(?:wait,\s*i\s*need|wait,\s*let\s*me|wait,\s*we\s*need)\b/i,
    /\b(?:i\s*will\s*write|i\s*will\s*structure|i\s*need\s*to\s*make\s*sure)\b/i,
    /\b(?:did\s*i\s*include|did\s*i\s*miss)\b/i,
    /\b(?:notes?\s+to\s+(?:myself|itself|editor)|drafting\s+notes?|planning\s+notes?)\b/i,
    /\b(?:word\s*count\s*(?:calculation|calc|check|target|goal|reflection))\b/i,
    /\b(?:json\s*formatting|valid\s*json\s*response|here\s*is\s*the\s*json)\b/i
  ];

  for (const pattern of internalArtifactPatterns) {
    const match = content.match(pattern);
    if (match) {
      return {
        isValid: false,
        reason: `Article contains internal drafting artifact: "${match[0]}".`
      };
    }
  }

  // 3. Repeated outlines or planning sections
  if (/##\s+(?:(?:Mental\s+)?Outline|Content\s+Plan|Drafting\s+(?:Strategy|Plan)|Table\s+of\s+Contents)\b/i.test(content)) {
    return {
      isValid: false,
      reason: 'Article contains an unpublishable outline or planning heading.'
    };
  }

  // 4. Provider / Entity presence validation
  const { explicitEntities = [] } = briefConstraints;
  if (Array.isArray(explicitEntities) && explicitEntities.length > 0) {
    for (const entity of explicitEntities) {
      const escaped = entity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const entityRegex = new RegExp(`\\b${escaped}\\b`, 'i');
      if (!entityRegex.test(content)) {
        return {
          isValid: false,
          reason: `Missing explicitly requested provider/entity: "${entity}".`
        };
      }
    }
  }

  // 5. Must have at least 2 FAQs
  if (!Array.isArray(parsedBlog.faqs) || parsedBlog.faqs.length < 2) {
    return {
      isValid: false,
      reason: 'Article must include a valid FAQs list with at least 2 relevant questions.'
    };
  }

  return { isValid: true };
}

async function callGeminiWithAutoDiscovery(apiKey, requestPayload) {
  const userSpecifiedModel = process.env.GEMINI_MODEL
    ? process.env.GEMINI_MODEL.trim().replace(/^models\//, '')
    : null;

  const discoveryVersions = ['v1', 'v1beta'];
  const discoveredPairs = [];

  for (const apiVer of discoveryVersions) {
    try {
      const listUrl = `https://generativelanguage.googleapis.com/${apiVer}/models?key=${apiKey.trim()}`;
      const res = await fetch(listUrl, { method: 'GET' });

      if (res.ok) {
        const listData = await res.json();
        const models = Array.isArray(listData.models) ? listData.models : [];
        const contentModels = models
          .filter(
            (m) =>
              Array.isArray(m.supportedGenerationMethods) &&
              m.supportedGenerationMethods.includes('generateContent')
          )
          .map((m) => m.name.replace(/^models\//, ''));

        if (contentModels.length > 0) {
          if (userSpecifiedModel && contentModels.includes(userSpecifiedModel)) {
            discoveredPairs.push({ model: userSpecifiedModel, apiVersion: apiVer });
          }

          const preferences = [
            'gemini-1.5-flash',
            'gemini-1.5-flash-latest',
            'gemini-1.5-pro',
            'gemini-1.5-pro-latest',
            'gemini-2.0-flash',
            'gemini-2.0-flash-exp',
            'gemini-pro'
          ];

          for (const pref of preferences) {
            if (contentModels.includes(pref)) {
              discoveredPairs.push({ model: pref, apiVersion: apiVer });
            }
          }

          for (const m of contentModels) {
            if (!discoveredPairs.some((p) => p.model === m && p.apiVersion === apiVer)) {
              discoveredPairs.push({ model: m, apiVersion: apiVer });
            }
          }
        }
      }
    } catch (_) {}
  }

  const staticFallbacks = [
    ...(userSpecifiedModel
      ? [
          { model: userSpecifiedModel, apiVersion: 'v1' },
          { model: userSpecifiedModel, apiVersion: 'v1beta' }
        ]
      : []),
    { model: 'gemini-1.5-flash', apiVersion: 'v1' },
    { model: 'gemini-1.5-flash', apiVersion: 'v1beta' },
    { model: 'gemini-1.5-flash-latest', apiVersion: 'v1beta' },
    { model: 'gemini-1.5-pro', apiVersion: 'v1' },
    { model: 'gemini-1.5-pro', apiVersion: 'v1beta' },
    { model: 'gemini-2.0-flash', apiVersion: 'v1beta' },
    { model: 'gemini-2.0-flash-exp', apiVersion: 'v1beta' },
    { model: 'gemini-1.5-flash-8b', apiVersion: 'v1' },
    { model: 'gemini-1.5-flash-8b', apiVersion: 'v1beta' },
    { model: 'gemini-pro', apiVersion: 'v1' },
    { model: 'gemini-pro', apiVersion: 'v1beta' }
  ];

  const candidateList = [];
  const visited = new Set();
  for (const item of [...discoveredPairs, ...staticFallbacks]) {
    const key = `${item.apiVersion}:${item.model}`;
    if (!visited.has(key)) {
      visited.add(key);
      candidateList.push(item);
    }
  }

  let lastError = null;

  for (const { model, apiVersion } of candidateList) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/${apiVersion}/models/${model}:generateContent?key=${apiKey.trim()}`;

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload)
      });

      if (response.ok) {
        const data = await response.json();
        return { success: true, data, usedModel: model, apiVersion };
      }

      const errText = await response.text();

      // Check if model rejected system_instruction (backward compatibility fallback)
      if (response.status === 400 && requestPayload.system_instruction) {
        const errLower = (errText || '').toLowerCase();
        if (errLower.includes('system_instruction') || errLower.includes('system instruction')) {
          const fallbackPayload = {
            ...requestPayload,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `${requestPayload.system_instruction.parts[0].text}\n\n---\n\n${requestPayload.contents[0].parts[0].text}`
                  }
                ]
              }
            ]
          };
          delete fallbackPayload.system_instruction;
          const retryRes = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fallbackPayload)
          });
          if (retryRes.ok) {
            const data = await retryRes.json();
            return { success: true, data, usedModel: model, apiVersion };
          }
        }
      }

      let parsedErr = null;
      try {
        parsedErr = JSON.parse(errText);
      } catch (_) {}

      lastError =
        parsedErr?.error?.message ||
        `Model ${model} on ${apiVersion} returned HTTP ${response.status}: ${response.statusText}`;

      if (response.status === 400 && lastError.toLowerCase().includes('api key')) break;
      if (response.status === 403) break;
    } catch (err) {
      lastError = err.message;
    }
  }

  return { success: false, error: lastError };
}

export default async function handler(req, res) {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method Not Allowed',
      message: 'Only POST requests are accepted.'
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return res.status(500).json({
      error: 'Configuration Error',
      message: 'GEMINI_API_KEY environment variable is not set.'
    });
  }

  try {
    let body = req.body || {};
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (_) {}
    }

    const {
      primaryKeyword,
      topic,
      secondaryKeywords = [],
      targetAudience = 'General Readers',
      searchIntent = 'Informational',
      writingTone = 'Conversational',
      language = 'English',
      desiredWordCount = '1200 words',
      brandName = '',
      callToAction = '',
      seoSettings = {},
      additionalInstructions = '',
      approvedOutline = null,
      mode = 'blog'
    } = body;

    if (!primaryKeyword || !primaryKeyword.trim()) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Primary keyword is required.'
      });
    }

    if (!topic || !topic.trim()) {
      return res.status(400).json({
        error: 'Validation Error',
        message: 'Blog topic is required.'
      });
    }

    const briefConstraints = extractBriefConstraints(topic, additionalInstructions);
    const guidance = getWordCountGuidance(desiredWordCount);

    // ==========================================
    // STAGE 1: OUTLINE GENERATION MODE
    // ==========================================
    if (mode === 'outline') {
      const outlineSystemInstruction = `You are the Lead Content Architect and SEO Strategist at Writora AI.
Your role is to design an authoritative, search-optimized blog strategy and heading outline.

OUTPUT FORMAT:
Respond with ONLY a single valid JSON object with this exact schema:
{
  "proposed_h1": "Compelling H1 Title incorporating primary keyword",
  "target_keyword": "${primaryKeyword.trim()}",
  "search_intent": "${searchIntent}",
  "target_audience": "${targetAudience}",
  "main_user_question": "The core question or dilemma this article answers directly",
  "outline": [
    {
      "heading": "Section Heading (H2)",
      "level": 2,
      "purpose": "What this section achieves and key concepts covered",
      "estimated_words": 280,
      "subheadings": ["H3 Specific Subheading 1", "H3 Specific Subheading 2"]
    }
  ],
  "proposed_tables": [
    {
      "title": "Table Title (e.g. Feature Comparison or Pricing Breakdown)",
      "purpose": "What data or comparisons this table illustrates"
    }
  ],
  "estimated_total_words": ${guidance.targetWords}
}`;

      const outlineUserPrompt = `Create a high-impact, topic-tailored blog outline for:
- Topic: ${topic.trim()}
- Primary Keyword: ${primaryKeyword.trim()}
- Secondary Keywords: ${(Array.isArray(secondaryKeywords) ? secondaryKeywords : [secondaryKeywords]).filter(Boolean).join(', ')}
- Target Audience: ${targetAudience}
- Search Intent: ${searchIntent}
- Writing Tone: ${writingTone}
- Target Total Word Count: ${desiredWordCount} (Aim for ~${guidance.targetWords} words distributed across sections)
${brandName ? `- Brand to Feature: ${brandName}` : ''}
${callToAction ? `- Call to Action Goal: ${callToAction}` : ''}
${briefConstraints.explicitEntities.length > 0 ? `- Specific Entities to Review: ${briefConstraints.explicitEntities.join(', ')}` : ''}

CRITICAL: Return ONLY valid JSON. Adapt the structure specifically to the topic and intent.`;

      const outlinePayload = {
        system_instruction: { parts: [{ text: outlineSystemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: outlineUserPrompt }] }],
        generationConfig: {
          temperature: 0.35,
          topP: 0.9,
          maxOutputTokens: 4096,
          responseMimeType: 'application/json'
        }
      };

      const outRes = await callGeminiWithAutoDiscovery(apiKey, outlinePayload);
      if (!outRes.success || !outRes.data) {
        return res.status(502).json({
          error: 'Outline Generation Error',
          message: outRes.error || 'Failed to generate outline from Gemini.'
        });
      }

      const raw = outRes.data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) {
        return res.status(502).json({ error: 'Outline Generation Error', message: 'Empty outline response.' });
      }

      let clean = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      let outlineData;
      try {
        outlineData = JSON.parse(clean);
      } catch (_) {
        const fb = clean.indexOf('{');
        const lb = clean.lastIndexOf('}');
        if (fb !== -1 && lb > fb) {
          outlineData = JSON.parse(clean.substring(fb, lb + 1));
        } else {
          return res.status(502).json({ error: 'Outline Parsing Error', message: 'Failed to parse outline JSON.' });
        }
      }

      return res.status(200).json({
        success: true,
        data: outlineData
      });
    }

    // ==========================================
    // STAGE 2: FULL BLOG GENERATION
    // ==========================================
    const systemInstruction = `You are the Lead Technology Editor at Writora AI.
Your mission is to write a complete, polished, publication-ready article directly into the required JSON format.

CORE EDITORIAL REQUIREMENTS:
1. CONTENT BRIEF IS SOURCE OF TRUTH:
   - Follow the user's content brief strictly (topic, primary keyword, target audience, tone, word count, and specific entities).
   - If specific providers, brands, or tools are requested, review EXACTLY those specified items in dedicated H2 sections.
   - Never introduce alternative provider lists or unrequested candidates. Never replace a requested brand or provider.
   - If template instructions repeat or conflict, prioritize the specific final content requirements and provider list.

2. ACCURATE WORD COUNT TARGET (~${guidance.targetWords} WORDS):
   - You must write a substantive, comprehensive article reaching approximately ${guidance.targetWords} words (between ${guidance.toleranceMin} and ${guidance.toleranceMax} words in the article body).
   - To achieve this naturally without filler: write an in-depth introduction (~250 words), at least ${guidance.minSections} major H2 sections with ~${guidance.wordsPerSection} words per section divided into 3 to 5 multi-sentence paragraphs, granular H3 subsections, concrete examples, realistic trade-offs, and technical specifics. Do not abbreviate or summarize.

3. MANDATORY FINAL ARTICLE STRUCTURE & FAQ PLACEMENT:
   Every generated article must strictly follow this exact structural sequence:
   1. Introduction (starts immediately after the H1 title '# [Article Title]')
   2. Main blog content sections with relevant H2 and H3 headings
   3. Relevant tables, real-world examples, and structured bullet lists wherever useful
   4. Conclusion (## Conclusion)
   5. Frequently Asked Questions (## Frequently Asked Questions)
   CRITICAL FAQ REQUIREMENTS:
   - The FAQ section must ALWAYS appear AFTER the conclusion, never before it.
   - Generate a maximum of 10 FAQs (choose between 3, 5, 7, up to 10 depending on topic relevance).
   - Generate only questions genuinely relevant to the actual blog topic.
   - Do not generate unnecessary or repetitive questions just to reach 10.
   - Answers must be informative, concise (under 60 words each), and accurate.
   - FAQs should address questions readers are likely to ask; avoid repeating answers already covered in the body.

4. SMART, TOPIC-DRIVEN TABLE & LIST ARCHITECTURE (AI DECIDES EVERYTHING):
   - The AI must autonomously evaluate the topic and search intent to determine whether tables are genuinely beneficial.
   - No fixed or forced table count:
     - If comparing products, services, platforms, tools, or pricing models: generate clear, substantive comparison table(s) with actionable columns (e.g., Provider/Tool, Best For, Key Capabilities, Strengths, Limitations, Pricing Model).
     - If explaining a tutorial, educational concept, or narrative where tabular data adds no true reader value: generate 0 tables rather than forcing decorative or trivial tables.
     - If multiple distinct sub-comparisons (e.g. Feature Comparison AND Pricing Breakdown) serve reader clarity: generate multiple tables.
   - Combine with well-structured bullet points and numbered walkthroughs wherever appropriate.

4. TECHNICAL ACCURACY & ZERO FABRICATION:
   - NEVER INVENT SIMULATED PERFORMANCE TESTING RESULTS OR STATISTICS:
     * Never write fictional first-person test claims such as "We tested 10,000 requests", "We benchmarked TTFB at 240ms", "Our testing revealed a 99.98% uptime", or "Performance improved by 65%".
     * Never invent simulated case studies, customer experiences, certifications, or business claims.
     * If real verified empirical benchmarks are unavailable: DO NOT present simulated claims as verified fact. Instead, explain general architectural behavior and hardware specifications objectively (e.g. "LiteSpeed web server utilizes event-driven architecture to handle concurrent traffic with lower CPU overhead compared to standard Apache").
     * State clearly when testing was not conducted and explain general architectural behavior instead.
   - Explain server and software technologies clearly (e.g. LiteSpeed vs standard Apache/Nginx, SSD vs NVMe storage, SSL, CDN integration, and Indian data center infrastructure in Mumbai/Bangalore).
   - Accurately explain performance and SEO: Local Indian servers reduce latency and Time to First Byte (TTFB) for domestic visitors, improving Core Web Vitals (LCP/INP) and user experience. Never claim server location in India magically guarantees higher Google rankings on its own.
   - Pricing Transparency: Discuss introductory discounts vs higher renewal costs accurately. If renewal terms or prices vary by billing cycle, state this clearly rather than inventing arbitrary numbers.
   - Include practical migration steps and scalability advice.

5. STRICT OUTPUT RULES:
   - Output ONLY the single valid JSON object.
   - In 'content_markdown', include ONLY the finished article ready for publication.
   - NEVER generate an author section, author bio, or byline.
   - NEVER generate an author section, author bio, or byline.
   - NEVER output internal drafting notes, mental outlines, planning thoughts, self-corrections, word count checks, or conversational filler like "Let's go" or "I need to make sure".
   - Start 'content_markdown' directly with '# [Article Title]'.`;

    let finalBlog = null;
    let lastError = null;
    let retryFeedback = null;
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const secondaryList = Array.isArray(secondaryKeywords)
        ? secondaryKeywords.filter(Boolean).join(', ')
        : String(secondaryKeywords || '');

      let entityInstructions = '';
      if (briefConstraints.explicitEntities && briefConstraints.explicitEntities.length > 0) {
        entityInstructions = `SPECIFIC ITEMS/PROVIDERS TO REVIEW (Exactly ${briefConstraints.explicitEntities.length}):
${briefConstraints.explicitEntities.map((e, idx) => `${idx + 1}. ${e}`).join('\n')}
- You must dedicate an in-depth H2 review section to EACH of these ${briefConstraints.explicitEntities.length} providers.
- Do NOT add other providers. Do NOT introduce an alternate 10-provider list. Do NOT replace any of these providers.`;
      } else if (briefConstraints.targetCount) {
        entityInstructions = `ITEM COUNT TO REVIEW:
- The topic specifies ${briefConstraints.targetCount} items. You must review EXACTLY ${briefConstraints.targetCount} distinct, leading items in dedicated H2 sections.`;
      }

      let userPrompt = `Please generate the complete, publication-ready article based on this exact content brief:

TOPIC & BRIEF:
- Topic: ${topic.trim()}
- Primary Keyword: ${primaryKeyword.trim()}
- Secondary Keywords: ${secondaryList || 'None specified'}
- Target Audience: ${targetAudience}
- Search Intent: ${searchIntent}
- Writing Tone: ${writingTone}
- Language: ${language}
- Target Word Count: EXACTLY ~${guidance.targetWords} words (Aim for ${guidance.toleranceMin}–${guidance.toleranceMax} words in article body)
${brandName ? `- Brand to Feature Naturally: ${brandName}` : ''}
${callToAction ? `- Call to Action Goal: ${callToAction}` : ''}
${seoSettings.tableStrategy ? `- Table Strategy: ${seoSettings.tableStrategy}` : ''}

${entityInstructions ? `${entityInstructions}\n` : ''}${approvedOutline ? `APPROVED OUTLINE TO FOLLOW STRICTLY:\n${JSON.stringify(approvedOutline, null, 2)}\n` : ''}${additionalInstructions ? `ADDITIONAL USER INSTRUCTIONS:\n${additionalInstructions.trim()}\n(Note: If any template notes repeat or conflict, prioritize the specific provider list and final brief above.)\n` : ''}
REQUIRED JSON RESPONSE SCHEMA:
{
  "title": "Clear, High-Impact Blog Title",
  "slug": "url-friendly-slug",
  "meta_title": "SEO Meta Title (under 60 characters)",
  "meta_description": "SEO Meta Description (140-160 characters)",
  "quick_answer": "Concise direct answer / featured snippet summary answering user's primary query in 40-60 words",
  "content_markdown": "# Title Here\\n\\n[Complete polished blog in Markdown starting directly with # H1, intro, provider reviews, comparison table, buying/migration guide, conclusion, and FAQs. ZERO internal thinking or drafting notes.]",
  "faqs": [
    { "question": "Clear question?", "answer": "Direct, authoritative answer." }
  ],
  "internal_link_suggestions": [
    { "anchor_text": "e.g. web hosting checklist", "suggested_topic": "related topic" }
  ],
  "external_source_suggestions": [
    { "source_name": "Official Documentation / Standard", "reference_purpose": "reference topic" }
  ]
}

REMINDER: Return ONLY valid JSON. In 'content_markdown', output ONLY the final publish-ready article text. Start directly with '# [Title]'. Ensure FAQs appear strictly AFTER the conclusion (## Conclusion). No mental outlines, no self-corrections, no drafting notes.`;

      if (retryFeedback) {
        userPrompt += `\n\nCRITICAL RETRY CORRECTION (Attempt ${attempt}):
Your previous response was rejected because: "${retryFeedback}".
You must regenerate the response now to resolve this:
1. Ensure 'content_markdown' contains ONLY the finished publishable article.
2. Completely eliminate any mental outlines, self-corrections, or planning text.
3. Review EXACTLY the requested providers (${briefConstraints.explicitEntities.join(', ') || 'as specified in the brief'}).
4. Fulfill the target word count of ~${guidance.targetWords} words with rich, substantive analysis.`;
      }

      const geminiPayload = {
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.42,
          topP: 0.92,
          maxOutputTokens: 16384, // Full headroom for 2,000-3,000 words
          responseMimeType: 'application/json'
        }
      };

      const geminiResult = await callGeminiWithAutoDiscovery(apiKey, geminiPayload);

      if (!geminiResult.success || !geminiResult.data) {
        lastError = geminiResult.error || 'Failed to generate content from Google Gemini API.';
        continue;
      }

      const candidate = geminiResult.data.candidates?.[0];
      const rawContent = candidate?.content?.parts?.[0]?.text;

      if (!rawContent) {
        lastError = 'Gemini API returned an empty response candidate.';
        continue;
      }

      let cleanJsonStr = rawContent.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      let parsed = null;
      try {
        parsed = JSON.parse(cleanJsonStr);
      } catch (_) {
        const firstBrace = cleanJsonStr.indexOf('{');
        const lastBrace = cleanJsonStr.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
          try {
            parsed = JSON.parse(cleanJsonStr.substring(firstBrace, lastBrace + 1));
          } catch (__) {}
        }
      }

      if (!parsed) {
        lastError = 'Failed to parse JSON response from Gemini.';
        retryFeedback = 'Response was not valid JSON.';
        continue;
      }

      // Run strict editorial output validation
      const validation = validateBlogOutput(parsed, briefConstraints);

      if (!validation.isValid) {
        console.warn(`[Writora AI Validation Attempt ${attempt}/${maxAttempts}] Rejected: ${validation.reason}`);
        retryFeedback = validation.reason;
        lastError = validation.reason;
        continue;
      }

      // Check Word Count Target: If significantly below target (< 80% of desired words), execute Deepening Continuation Pass
      let initialWords = (parsed.content_markdown || '').split(/\s+/).filter(Boolean).length;
      if (initialWords < guidance.targetWords * 0.8 && guidance.targetWords >= 1500) {
        console.log(`[Writora AI Word Count] Initial draft was ${initialWords} words. Deepening to target ${guidance.targetWords} words...`);
        try {
          const expansionPrompt = `The article below is currently ${initialWords} words, but the requested target is ~${guidance.targetWords} words.
Please expand and deepen the article body to achieve ~${guidance.targetWords} words (between ${guidance.toleranceMin} and ${guidance.toleranceMax} words).

EXPANSION INSTRUCTIONS:
- Deepen each section with technical nuances, practical implementation walkthroughs, real-world case scenarios, pros/cons, and operational trade-offs.
- Do NOT repeat existing sentences or paragraphs.
- Keep the existing H1, headings, and structure intact while providing richer multi-paragraph explanations under each section.
- Return ONLY the updated JSON with the expanded 'content_markdown'.

CURRENT ARTICLE:
${parsed.content_markdown}`;

          const expansionPayload = {
            system_instruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: 'user', parts: [{ text: expansionPrompt }] }],
            generationConfig: {
              temperature: 0.45,
              topP: 0.95,
              maxOutputTokens: 16384,
              responseMimeType: 'application/json'
            }
          };

          const expRes = await callGeminiWithAutoDiscovery(apiKey, expansionPayload);
          if (expRes.success && expRes.data) {
            const expRaw = expRes.data.candidates?.[0]?.content?.parts?.[0]?.text;
            if (expRaw) {
              const expClean = expRaw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
              const expParsed = JSON.parse(expClean);
              if (expParsed && expParsed.content_markdown) {
                const expWords = expParsed.content_markdown.split(/\s+/).filter(Boolean).length;
                if (expWords > initialWords) {
                  parsed.content_markdown = expParsed.content_markdown;
                  if (expParsed.title) parsed.title = expParsed.title;
                  if (expParsed.faqs && expParsed.faqs.length > 0) parsed.faqs = expParsed.faqs;
                }
              }
            }
          }
        } catch (expErr) {
          console.warn('[Writora AI Word Count] Deepening pass skipped due to error:', expErr.message);
        }
      }

      finalBlog = {
        parsed,
        usedModel: geminiResult.usedModel,
        apiVersion: geminiResult.apiVersion
      };
      break;
    }

    if (!finalBlog) {
      return res.status(502).json({
        error: 'Editorial Validation Error',
        message: lastError || 'Failed to generate a publication-ready article meeting strict editorial guidelines.'
      });
    }

    const { parsed, usedModel, apiVersion } = finalBlog;
    const finalTitle = parsed.title || topic.trim();
    const sanitizedMarkdown = sanitizeBlogMarkdown(parsed.content_markdown || '', finalTitle, parsed.faqs);
    const calculatedWordCount = sanitizedMarkdown.split(/\s+/).filter(Boolean).length;
    const finalSlug = parsed.slug || finalTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

    const blog = {
      id: `blog_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: finalTitle,
      slug: finalSlug,
      primary_keyword: primaryKeyword.trim(),
      secondary_keywords: Array.isArray(secondaryKeywords) ? secondaryKeywords : [secondaryKeywords].filter(Boolean),
      topic: topic.trim(),
      target_audience: targetAudience,
      search_intent: searchIntent,
      writing_tone: writingTone,
      language: language,
      brand_name: brandName,
      call_to_action: callToAction,
      desired_word_count: desiredWordCount,
      word_count: calculatedWordCount,
      current_status: 'Generated',
      created_at: new Date().toISOString(),
      meta_title: parsed.meta_title || `${finalTitle} | Complete Guide`,
      meta_description:
        parsed.meta_description ||
        `Read our comprehensive guide about ${primaryKeyword.trim()} with detailed insights and practical recommendations.`,
      quick_answer: parsed.quick_answer || null,
      content_markdown: sanitizedMarkdown,
      faqs: Array.isArray(parsed.faqs) ? parsed.faqs : [],
      internal_link_suggestions: Array.isArray(parsed.internal_link_suggestions) ? parsed.internal_link_suggestions : [],
      external_source_suggestions: Array.isArray(parsed.external_source_suggestions) ? parsed.external_source_suggestions : [],
      generator_meta: {
        model: usedModel,
        apiVersion: apiVersion,
        engine: 'Writora Advanced Quality Engine v5.0'
      }
    };

    return res.status(200).json({
      success: true,
      data: blog
    });
  } catch (error) {
    console.error('API Error in /api/generate-blog:', error);
    return res.status(500).json({
      error: 'Internal Server Error',
      message: error.message || 'An unexpected error occurred while generating the blog.'
    });
  }
}
