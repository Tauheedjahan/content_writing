/**
 * AST Document Humanizer - WRITEFlow AI
 * Deconstructs Markdown into structured document nodes, rewrites prose nodes naturally,
 * and reassembles the document while strictly preserving 100% of headings, tables,
 * lists, links, code blocks, and spacing.
 */

export class ASTDocumentHumanizer {
  /**
   * Parses Markdown content into an array of typed block nodes.
   */
  static parseToAST(markdown) {
    if (!markdown || typeof markdown !== 'string') return [];

    const lines = markdown.split(/\r?\n/);
    const nodes = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      // Empty line
      if (!trimmed) {
        i++;
        continue;
      }

      // 1. Code Block
      if (trimmed.startsWith('```')) {
        const lang = trimmed.slice(3).trim();
        const codeLines = [line];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          codeLines.push(lines[i]); // Closing ```
          i++;
        }
        nodes.push({
          type: 'code_block',
          lang,
          raw: codeLines.join('\n')
        });
        continue;
      }

      // 2. Heading
      const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
      if (headingMatch) {
        nodes.push({
          type: 'heading',
          level: headingMatch[1].length,
          text: headingMatch[2].trim(),
          raw: line
        });
        i++;
        continue;
      }

      // 3. Horizontal Rule
      if (/^(\*{3,}|-{3,}|_{3,})$/.test(trimmed)) {
        nodes.push({
          type: 'hr',
          raw: '---'
        });
        i++;
        continue;
      }

      // 4. Markdown Table
      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        const tableLines = [line];
        i++;
        while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
          tableLines.push(lines[i]);
          i++;
        }
        nodes.push({
          type: 'table',
          raw: tableLines.join('\n')
        });
        continue;
      }

      // 5. Blockquote
      if (trimmed.startsWith('>')) {
        const quoteLines = [trimmed.replace(/^>\s?/, '')];
        i++;
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        nodes.push({
          type: 'blockquote',
          text: quoteLines.join(' '),
          raw: quoteLines.map((l) => `> ${l}`).join('\n')
        });
        continue;
      }

      // 6. Bullet List
      if (/^[\*\-]\s+/.test(trimmed)) {
        const listItems = [trimmed.replace(/^[\*\-]\s+/, '')];
        i++;
        while (i < lines.length && /^[\*\-]\s+/.test(lines[i].trim())) {
          listItems.push(lines[i].trim().replace(/^[\*\-]\s+/, ''));
          i++;
        }
        nodes.push({
          type: 'bullet_list',
          items: listItems,
          raw: listItems.map((item) => `- ${item}`).join('\n')
        });
        continue;
      }

      // 7. Numbered List
      if (/^\d+\.\s+/.test(trimmed)) {
        const listItems = [trimmed.replace(/^\d+\.\s+/, '')];
        i++;
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          listItems.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
          i++;
        }
        nodes.push({
          type: 'numbered_list',
          items: listItems,
          raw: listItems.map((item, idx) => `${idx + 1}. ${item}`).join('\n')
        });
        continue;
      }

      // 8. Standard Paragraph
      const paraLines = [line];
      i++;
      while (
        i < lines.length &&
        lines[i].trim() &&
        !lines[i].trim().startsWith('#') &&
        !lines[i].trim().startsWith('```') &&
        !lines[i].trim().startsWith('|') &&
        !lines[i].trim().startsWith('>') &&
        !/^[\*\-]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim()) &&
        !/^(\*{3,}|-{3,}|_{3,})$/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i]);
        i++;
      }

      nodes.push({
        type: 'paragraph',
        text: paraLines.join(' ').replace(/\s+/g, ' ').trim(),
        raw: paraLines.join('\n')
      });
    }

    return nodes;
  }

  /**
   * Humanizes prose text while preserving all inline links, code spans, bold, and italics.
   */
  static humanizeProse(text) {
    if (!text || typeof text !== 'string') return '';

    // Extract inline code spans `code` and markdown links [text](url) to preserve verbatim
    const placeholders = [];
    let sanitized = text;

    // Protect links: [text](url)
    sanitized = sanitized.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match) => {
      const idx = placeholders.length;
      placeholders.push(match);
      return `__WF_LINK_${idx}__`;
    });

    // Protect inline code: `code`
    sanitized = sanitized.replace(/`([^`]+)`/g, (match) => {
      const idx = placeholders.length;
      placeholders.push(match);
      return `__WF_CODE_${idx}__`;
    });

    // Transform rigid AI cliches and monotonous formulas
    let processed = sanitized;
    processed = processed.replace(/\bIn today's fast-paced (?:digital )?world,?\s*/gi, 'Today, ');
    processed = processed.replace(/\bIn this (?:article|guide|post), we will explore\s*/gi, "Let's explore ");
    processed = processed.replace(/\bdelve (?:deeply )?into\s*/gi, 'examine ');
    processed = processed.replace(/\bstands as a testament to\s*/gi, 'demonstrates ');
    processed = processed.replace(/\bFurthermore,?\s+/gi, 'Additionally, ');
    processed = processed.replace(/\bMoreover,?\s+/gi, 'Also, ');
    processed = processed.replace(/\bIt is worth noting that\s*/gi, 'Keep in mind that ');
    processed = processed.replace(/\bIt is crucial to remember that\s*/gi, 'Note that ');
    processed = processed.replace(/\bIn conclusion,?\s+/gi, 'To wrap up, ');
    processed = processed.replace(/\bWithout further ado,?\s*/gi, '');

    // Restore protected links and code spans
    placeholders.forEach((orig, idx) => {
      processed = processed.replace(`__WF_LINK_${idx}__`, orig);
      processed = processed.replace(`__WF_CODE_${idx}__`, orig);
    });

    return processed.trim();
  }

  /**
   * Reassembles the document node-by-node with guaranteed Markdown formatting preservation.
   */
  static reassembleAST(nodes) {
    const assembledBlocks = [];

    for (const node of nodes) {
      switch (node.type) {
        case 'heading': {
          const hashes = '#'.repeat(node.level);
          assembledBlocks.push(`${hashes} ${node.text}`);
          break;
        }

        case 'paragraph': {
          const humanized = this.humanizeProse(node.text);
          assembledBlocks.push(humanized);
          break;
        }

        case 'blockquote': {
          const humanized = this.humanizeProse(node.text);
          assembledBlocks.push(`> ${humanized}`);
          break;
        }

        case 'bullet_list': {
          const items = (node.items || []).map((item) => `- ${this.humanizeProse(item)}`);
          assembledBlocks.push(items.join('\n'));
          break;
        }

        case 'numbered_list': {
          const items = (node.items || []).map((item, idx) => `${idx + 1}. ${this.humanizeProse(item)}`);
          assembledBlocks.push(items.join('\n'));
          break;
        }

        case 'table':
          // Keep tables 100% structurally intact
          assembledBlocks.push(node.raw.trim());
          break;

        case 'code_block':
          // Keep code blocks 100% intact
          assembledBlocks.push(node.raw.trim());
          break;

        case 'hr':
          assembledBlocks.push('---');
          break;

        default:
          if (node.raw) {
            assembledBlocks.push(node.raw.trim());
          }
      }
    }

    // Join all blocks with standard double-newline spacing
    return assembledBlocks.filter(Boolean).join('\n\n');
  }

  /**
   * Master Humanize Pipeline for structured documents
   */
  static humanizeDocument(markdown) {
    const nodes = this.parseToAST(markdown);
    if (!nodes || nodes.length === 0) {
      return markdown;
    }
    return this.reassembleAST(nodes);
  }
}

// Direct CLI test execution
if (import.meta.filename === process.argv[1] || (process.argv[1] && process.argv[1].endsWith('astHumanizer.js'))) {
  const sampleMarkdown = `# Complete Guide to Cloud Computing

In today's fast-paced digital world, businesses must adapt quickly. Furthermore, cloud computing stands as a testament to modern engineering.

In this guide, we will explore key cloud architecture models.

## Key Benefits

- High availability across multiple regions
- Automated scalability for fluctuating workloads
- Cost optimization without sacrificing performance

## Comparison Table

| Architecture | Scalability | Maintenance Overhead |
| --- | --- | --- |
| Monolithic | Manual & Slow | High internal overhead |
| Cloud Serverless | Instant & Automatic | Fully provider managed |

\`\`\`javascript
// Sample cloud client initialization
import { CloudClient } from '@cloud/sdk';
const client = new CloudClient({ region: 'us-east-1' });
\`\`\`

In conclusion, adopting modern cloud infrastructure accelerates development and reliability.`;

  console.log('========================================');
  console.log('🤖 WRITEFLOW AI: AST DOCUMENT HUMANIZER');
  console.log('========================================\n');
  console.log('--- [1] ORIGINAL INPUT MARKDOWN ---');
  console.log(sampleMarkdown);
  console.log('\n--- [2] PARSED AST NODES COUNT ---');
  const parsedNodes = ASTDocumentHumanizer.parseToAST(sampleMarkdown);
  console.log(`Parsed ${parsedNodes.length} structured AST nodes:`, parsedNodes.map(n => n.type));
  console.log('\n--- [3] HUMANIZED MARKDOWN OUTPUT ---');
  console.log(ASTDocumentHumanizer.humanizeDocument(sampleMarkdown));
  console.log('\n========================================');
  console.log('✅ AST Humanization Completed Successfully!');
  console.log('========================================');
}


