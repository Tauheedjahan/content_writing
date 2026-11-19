import { marked } from 'marked';

// Configure marked with tables and line breaks
marked.setOptions({
  gfm: true,
  breaks: true
});

/**
 * Sanitizes markdown content by removing AI thinking tags, internal planning,
 * self-corrections, raw JSON wrappers, and trailing word count notes.
 */
export function sanitizeBlogMarkdown(content, fallbackTitle = 'Blog Post') {
  if (!content || typeof content !== 'string') return '';

  let cleaned = content.trim();

  // Handle case where raw JSON object was passed directly as markdown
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

  // 3. Remove preamble before the first H1 (# Title) if preamble contains thinking markers
  const firstH1Index = cleaned.search(/^#\s+[^\n]+/m);
  if (firstH1Index > 0) {
    const preamble = cleaned.substring(0, firstH1Index);
    if (/thinking|thought|let's write|outline|planning|strategy|prompt/i.test(preamble)) {
      cleaned = cleaned.substring(firstH1Index);
    }
  }

  // 4. Remove duplicate outline / drafting plan sections
  cleaned = cleaned.replace(/##\s+(?:Outline|Content Plan|Table of Contents|Drafting Strategy|Content Outline)[\s\S]*?(?=\n##\s+(?!Outline|Content Plan|Table of Contents|Drafting Strategy|Content Outline))/gi, '');

  // 5. Remove meta lines like Self-correction, Word count calculation, Drafting notes
  cleaned = cleaned.replace(/^(\*+)?(?:Self-correction|Wait,\s*I\s*need|Let's\s*write|Word\s*count\s*(?:check|calc|goal)|Drafting\s*notes?|Internal\s*plan|Planning\s*notes?)[:\s][^\n]*$/gim, '');

  // 6. Clean robotic AI opening cliches if they appear at paragraph start
  cleaned = cleaned.replace(/^(?:In today's fast-paced (?:digital )?world,?\s*|In the modern (?:digital )?landscape,?\s*)/gim, 'Today, ');
  cleaned = cleaned.replace(/^Without further ado,?\s*/gim, '');

  // 7. Remove trailing word count / disclaimer notes
  cleaned = cleaned.replace(/\n+(?:\*+)?(?:Word count:|Total words:|Note: The above article)[^\n]*$/gi, '');

  // 8. Clean up multiple blank lines
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n').trim();

  // 9. Ensure document starts with H1 title if fallbackTitle is provided
  if (fallbackTitle && !cleaned.startsWith('# ')) {
    cleaned = '# ' + fallbackTitle + '\n\n' + cleaned;
  }

  return cleaned;
}

/**
 * Converts Markdown string to clean semantic HTML for TipTap and ProseMirror editor.
 * Guarantees no raw JSON, thinking tags, or AI reasoning notes are rendered.
 */
export function markdownToHtml(markdown) {
  if (!markdown || typeof markdown !== 'string') return '';
  const sanitized = sanitizeBlogMarkdown(markdown);
  return marked.parse(sanitized);
}

/**
 * Converts TipTap HTML back to clean, standardized GitHub-Flavored Markdown
 */
export function htmlToMarkdown(html) {
  if (!html || typeof html !== 'string') return '';

  // Use DOMParser in the browser
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  function nodeToMd(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }

    const tag = node.tagName.toLowerCase();
    const childrenMd = Array.from(node.childNodes).map(nodeToMd).join('');

    switch (tag) {
      case 'h1':
        return `\n\n# ${childrenMd.trim()}\n\n`;
      case 'h2':
        return `\n\n## ${childrenMd.trim()}\n\n`;
      case 'h3':
        return `\n\n### ${childrenMd.trim()}\n\n`;
      case 'h4':
        return `\n\n#### ${childrenMd.trim()}\n\n`;
      case 'p':
        return `\n\n${childrenMd.trim()}\n\n`;
      case 'strong':
      case 'b':
        return `**${childrenMd}**`;
      case 'em':
      case 'i':
        return `*${childrenMd}*`;
      case 'code':
        if (node.parentNode?.tagName.toLowerCase() === 'pre') {
          return childrenMd;
        }
        return `\`${childrenMd}\``;
      case 'pre':
        return `\n\n\`\`\`\n${childrenMd.trim()}\n\`\`\`\n\n`;
      case 'blockquote':
        return `\n\n> ${childrenMd.trim()}\n\n`;
      case 'ul': {
        const items = Array.from(node.children)
          .map((li) => `- ${Array.from(li.childNodes).map(nodeToMd).join('').trim()}`)
          .join('\n');
        return `\n\n${items}\n\n`;
      }
      case 'ol': {
        const items = Array.from(node.children)
          .map((li, idx) => `${idx + 1}. ${Array.from(li.childNodes).map(nodeToMd).join('').trim()}`)
          .join('\n');
        return `\n\n${items}\n\n`;
      }
      case 'li':
        return childrenMd;
      case 'a': {
        const href = node.getAttribute('href') || '#';
        return `[${childrenMd}](${href})`;
      }
      case 'table': {
        const rows = Array.from(node.querySelectorAll('tr'));
        if (rows.length === 0) return '';

        const mdRows = [];
        let colCount = 0;

        rows.forEach((row, rIdx) => {
          const cells = Array.from(row.querySelectorAll('th, td'));
          colCount = Math.max(colCount, cells.length);
          const cellTexts = cells.map((c) => Array.from(c.childNodes).map(nodeToMd).join('').trim());
          mdRows.push(`| ${cellTexts.join(' | ')} |`);

          // Insert separator after the header row (row 0)
          if (rIdx === 0) {
            const separator = Array(cells.length).fill('---').join(' | ');
            mdRows.push(`| ${separator} |`);
          }
        });

        return `\n\n${mdRows.join('\n')}\n\n`;
      }
      case 'hr':
        return `\n\n---\n\n`;
      case 'br':
        return `\n`;
      default:
        return childrenMd;
    }
  }

  const rawMd = nodeToMd(doc.body);
  // Clean up excessive newlines
  return rawMd.replace(/\n{3,}/g, '\n\n').trim();
}

