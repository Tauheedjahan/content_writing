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

    const hasFaqs = /##.*(frequently asked questions|faq)/i.test(content) || (blog.faqs && blog.faqs.length >= 3);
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
