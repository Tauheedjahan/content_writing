import { aiService } from './ai.service.js';

class AuditService {
  async analyzeContent({ content, primaryKeyword, secondaryKeywords = [] }) {
    if (!content || !content.trim()) {
      throw new Error('Content is required for audit analysis.');
    }
    return aiService.auditContent({ content, primaryKeyword, secondaryKeywords });
  }
}

export const auditService = new AuditService();
