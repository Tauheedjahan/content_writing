/**
 * Content Deduplicator & Structural Integrity Engine - WRITEFlow AI
 * 
 * Enforces:
 * 1. Strict Final Structure:
 *    - # Title
 *    - Introduction
 *    - Main Content (H2/H3 sections with tables, examples, lists)
 *    - ## Conclusion
 *    - ## Frequently Asked Questions (max 10)
 *    - Absolute ending: ZERO content after FAQs (removes trailing summaries, repeated intros, metadata)
 * 2. Elimination of Duplicate Content:
 *    - Duplicate & synonym headings (e.g. repeated conclusions)
 *    - Exact & semantically similar paragraphs (Jaccard similarity threshold >= 0.70)
 *    - Repeated methodology, examples, and statistics
 *    - Accidental SEO metadata inside the markdown body
 * 3. Factual Accuracy & Zero Fabrication:
 *    - Rewrites unverified first-person testing claims ("We tested 10,000 requests") into objective technical principles
 */

export class ContentDeduplicator {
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
