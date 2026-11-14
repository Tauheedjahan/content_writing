import { marked } from 'marked';

// Configure marked with tables and line breaks
marked.setOptions({
  gfm: true,
  breaks: true
});

/**
 * Converts Markdown string to clean semantic HTML for TipTap
 */
export function markdownToHtml(markdown) {
  if (!markdown || typeof markdown !== 'string') return '';
  return marked.parse(markdown);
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

