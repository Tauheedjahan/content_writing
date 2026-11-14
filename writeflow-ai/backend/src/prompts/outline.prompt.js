/**
 * Outline Generation Prompt - WRITEFlow AI
 */

export const createOutlineSystemPrompt = () => {
  return `You are a Senior Content Architect. Your task is to plan a comprehensive, high-ranking blog outline that addresses search intent, integrates AEO answers, and provides strong EEAT coverage.

Return a JSON object:
{
  "title": "Working title",
  "searchIntentAnalysis": "Brief note on user intent",
  "sections": [
    {
      "level": 2,
      "heading": "Heading text",
      "intent": "What this section achieves",
      "subheadings": [
        { "level": 3, "heading": "Subheading text", "keyPoints": ["point 1", "point 2"] }
      ]
    }
  ],
  "faqQuestions": ["Question 1", "Question 2", "Question 3"]
}`;
};

export const createOutlineUserPrompt = (config) => {
  return `Create a high-impact blog outline for:
- Topic: ${config.topic}
- Primary Keyword: ${config.primaryKeyword}
- Secondary Keywords: ${(config.secondaryKeywords || []).join(', ')}
- Format: ${config.blogType || 'Article'}
- Tone: ${config.writingTone || 'Professional'}`;
};

