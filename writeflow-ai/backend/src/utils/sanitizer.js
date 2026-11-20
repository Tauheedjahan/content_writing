export function sanitizeBlogMarkdown(content, fallbackTitle) {
  if (!content || typeof content !== 'string') return '# ' + (fallbackTitle || 'Blog Article') + '\n\n';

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

  // 4. Clean up multiple blank lines
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n').trim();

  // 5. Ensure document starts with H1 title
  if (!cleaned.startsWith('# ')) {
    cleaned = '# ' + (fallbackTitle || 'Blog Article') + '\n\n' + cleaned;
  }

  return cleaned;
}
