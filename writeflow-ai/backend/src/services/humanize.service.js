import { v4 as uuidv4 } from 'uuid';
import { aiService } from './ai.service.js';

class HumanizeService {
  /**
   * 100% Stateless Humanization of content
   */
  async humanizeExternal({ content, tone = 'Conversational', preferences = {}, primaryKeyword = '', secondaryKeywords = [] }) {
    if (!content || !content.trim()) {
      throw new Error('Content is required for humanization.');
    }

    const originalWordCount = content.split(/\s+/).filter(Boolean).length;
    const result = await aiService.humanizeContent({
      content,
      tone,
      preferences,
      primaryKeyword,
      secondaryKeywords
    });

    return {
      jobId: uuidv4(),
      sourceType: 'stateless',
      originalContent: content,
      humanizedContent: result.humanizedContent,
      originalWordCount,
      humanizedWordCount: result.wordCount,
      changesSummary: result.changesSummary || [],
      readabilityImprovement: result.readabilityImprovement || null,
      preferences
    };
  }
}

export const humanizeService = new HumanizeService();
