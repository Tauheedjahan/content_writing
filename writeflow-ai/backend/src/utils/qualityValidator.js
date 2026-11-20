/**
 * Quality Validator - WRITEFlow AI
 * Performs rigorous structural and topical validation on blog generation and humanization.
 */

export class QualityValidator {
  /**
   * Validates generated blog content against the user's title, keyword, and editorial standards.
   */
  static validateGeneratedBlog(blogOrContent, config = {}) {
    const issues = [];
    const content = typeof blogOrContent === 'string' ? blogOrContent : (blogOrContent?.contentMarkdown || '');
    const topic = (typeof config === 'string' ? config : (config.topic || '')).toLowerCase();
    const primary = (typeof config === 'object' ? (config.primaryKeyword || '') : '').toLowerCase();

    // 1. Topic Relevance & Killer Checks
    // Check if the article contains off-topic SEO/EEAT/GEO boilerplate when topic is unrelated
    const isTopicAboutSEO = /seo|search engine|content marketing|geo|aeo/i.test(topic) || /seo|geo|aeo/i.test(primary);
    
    if (!isTopicAboutSEO) {
      const offTopicTerms = [
        'generative engine optimization (geo)',
        'core pillars of an eeat',
        'traditional rank tracking only tells half',
        'digital publishing landscape',
        'b2b enterprise software brand'
      ];

      for (const term of offTopicTerms) {
        if (content.toLowerCase().includes(term)) {
          issues.push(`Detected off-topic boilerplate filler: "${term}". Article must focus strictly on ${config.topic}.`);
        }
      }
    }

    // 2. Heading Structure Verification
    const h1Matches = content.match(/^#\s+[^\n]+/gm) || [];
    if (h1Matches.length === 0) {
      issues.push('Missing H1 heading.');
    } else if (h1Matches.length > 1) {
      issues.push('Multiple H1 headings detected. Articles must have exactly one H1 title.');
    }

    const h2Matches = content.match(/^##\s+[^\n]+/gm) || [];
    if (h2Matches.length < 3) {
      issues.push(`Insufficient H2 headings (${h2Matches.length} found, minimum 3 required for comprehensive structure).`);
    }

    // 3. Structural Elements: Lists, Tables, FAQs
    const hasBulletList = /^[\*\-]\s+[^\n]+/m.test(content);
    const hasNumberedList = /^\d+\.\s+[^\n]+/m.test(content);
    if (!hasBulletList && !hasNumberedList) {
      issues.push('Missing structured lists (bulleted or numbered steps).');
    }

    const hasTable = /\|.+?\|\r?\n\|[\s\-:|]+\|\r?\n\|.+?\|/m.test(content);
    if (!hasTable && content.split(/\s+/).length > 800) {
      issues.push('Missing comparison or reference table for long-form guide.');
    }

    const hasFaqs = /##.*(frequently asked questions|faq)/i.test(content) || (blogOrContent?.faqs && blogOrContent.faqs.length >= 3);
    if (!hasFaqs) {
      issues.push('Missing relevant FAQ section.');
    }

    // 4. Primary Keyword Usage
    if (primary) {
      const keywordRegex = new RegExp(`\\b${primary.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\b`, 'gi');
      const matches = content.match(keywordRegex) || [];
      if (matches.length === 0) {
        issues.push(`Primary keyword "${config.primaryKeyword}" is not mentioned in the article.`);
      }
    }

    return {
      isValid: issues.length === 0,
      issues,
      stats: {
        wordCount: content.split(/\s+/).filter(Boolean).length,
        h1Count: h1Matches.length,
        h2Count: h2Matches.length,
        hasLists: hasBulletList || hasNumberedList,
        hasTable,
        hasFaqs: Boolean(hasFaqs)
      }
    };
  }

  /**
   * Validates that humanization preserved 100% of formatting, headings, lists, tables, links, and code blocks.
   */
  static validateHumanizationFormatting(originalContent, humanizedContent) {
    const issues = [];

    // 1. Heading Count Comparison
    const getHeadings = (text) => text.match(/^#{1,6}\s+[^\n]+/gm) || [];
    const origHeadings = getHeadings(originalContent);
    const humHeadings = getHeadings(humanizedContent);

    if (origHeadings.length !== humHeadings.length) {
      issues.push(
        `Heading count mismatch: original had ${origHeadings.length} headings, but humanized has ${humHeadings.length}. Headings must never be converted to plain text.`
      );
    }

    // 2. Table Structure Comparison
    const getTableRows = (text) => text.match(/^\|.+?\|$/gm) || [];
    const origTableRows = getTableRows(originalContent);
    const humTableRows = getTableRows(humanizedContent);

    if (origTableRows.length > 0 && humTableRows.length === 0) {
      issues.push('Markdown table was deleted or flattened during humanization.');
    } else if (Math.abs(origTableRows.length - humTableRows.length) > 2) {
      issues.push(`Table row discrepancy: original had ${origTableRows.length} rows, humanized has ${humTableRows.length}.`);
    }

    // 3. Code Block Comparison
    const getCodeBlocks = (text) => text.match(/```[\s\S]*?```/g) || [];
    const origCodeBlocks = getCodeBlocks(originalContent);
    const humCodeBlocks = getCodeBlocks(humanizedContent);

    if (origCodeBlocks.length !== humCodeBlocks.length) {
      issues.push(
        `Code block count mismatch: original had ${origCodeBlocks.length}, humanized has ${humCodeBlocks.length}. Code must remain untouched.`
      );
    }

    // 4. Link Count Comparison
    const getLinks = (text) => text.match(/\[([^\]]+)\]\(([^)]+)\)/g) || [];
    const origLinks = getLinks(originalContent);
    const humLinks = getLinks(humanizedContent);

    if (origLinks.length > 0 && humLinks.length < origLinks.length) {
      issues.push(`Link count dropped from ${origLinks.length} to ${humLinks.length}. Hyperlinks must be preserved.`);
    }

    // 5. Paragraph Merging Check
    const origParas = originalContent.split(/\n\s*\n/).filter(p => !p.trim().startsWith('#') && !p.trim().startsWith('|'));
    const humParas = humanizedContent.split(/\n\s*\n/).filter(p => !p.trim().startsWith('#') && !p.trim().startsWith('|'));

    if (origParas.length >= 3 && humParas.length < Math.floor(origParas.length * 0.6)) {
      issues.push(
        `Severe paragraph collapse detected: original had ${origParas.length} paragraphs, humanized collapsed to ${humParas.length}. Paragraphs must stay separated.`
      );
    }

    return {
      isValid: issues.length === 0,
      issues,
      metrics: {
        original: {
          headings: origHeadings.length,
          tableRows: origTableRows.length,
          codeBlocks: origCodeBlocks.length,
          links: origLinks.length
        },
        humanized: {
          headings: humHeadings.length,
          tableRows: humTableRows.length,
          codeBlocks: humCodeBlocks.length,
          links: humLinks.length
        }
      }
    };
  }
}

/**
 * Extracts explicit entity constraints and item count from topic & instructions.
 */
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

/**
 * Strict Editorial Output Validator for Writora AI
 * Rejects any response containing internal drafting notes, self-corrections,
 * mental outlines, missing fields, or provider count mismatches.
 */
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

  // 4. Provider / Entity count and presence validation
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
