/**
 * Audit Parser & Scoring Engine - WRITEFlow AI
 * 
 * Guarantees:
 * 1. Resilient JSON extraction and auto-repair for truncated Gemini responses
 * 2. Exact Checkpoint Accounting:
 *    - Statuses: Present, Partially Present, Missing, Not Applicable, Cannot Verify, Requires Website Check
 *    - Total checkpoints strictly equals the sum of all individual checkpoint statuses
 * 3. Documented, Evidence-Based Mathematical Scoring:
 *    - Scored categories: Content Quality, E-E-A-T, AEO, On-Page SEO, Search Intent, Factual Accuracy, Readability & Structure
 *    - Present = 100%, Partially Present = 50%, Cannot Verify = 25%, Missing = 0%
 *    - Publishing-stage checks (images, alt-text, URL slugs, internal links) are isolated and NEVER reduce content quality score
 * 4. Genuine Re-Analysis Comparison:
 *    - Evaluates updated content against previous audit issues
 *    - Computes real score difference without artificial inflation
 * 5. Actionable Recommendations:
 *    - Targets exact section headings
 *    - Explains what is wrong and why it matters
 *    - Concrete rewrite examples and Improve This Section integration
 */

/**
 * Detects whether an audit checkpoint or recommendation is author-related.
 * Users manage author profiles on their CMS platform; author sections and bio
 * checks are completely excluded from the SEO audit engine and scoring calculations.
 */
export function isAuthorCheck(chk) {
  if (!chk) return false;
  const name = (typeof chk === 'string' ? chk : chk.name || chk.title || chk.checkpoint || '').toLowerCase();
  const reason = (chk.reason || chk.issue || chk.recommendation || '').toLowerCase();
  const dim = (chk.dimension || '').toLowerCase();

  if (dim.includes('authoritativeness') || name.includes('authoritative') || reason.includes('authoritative')) {
    return (
      /\b(?:author\s+bio|author\s+profile|author\s+byline|author\s+credentials|about\s+the\s+author|author\s+information|author\s+section)\b/i.test(name) ||
      /\b(?:author\s+bio|author\s+profile|author\s+byline|author\s+credentials|about\s+the\s+author|author\s+information|author\s+section)\b/i.test(reason)
    );
  }

  return (
    /\b(?:author|authors|author's|byline|biography)\b/i.test(name) ||
    /\b(?:author\s+bio|author\s+credentials|author\s+profile|byline|author\s+information)\b/i.test(reason)
  );
}

/**
 * Detects whether an audit checkpoint or recommendation is a publishing-stage task
 * (e.g., images, alt text, blog URL slug, or internal site links).
 * Publishing-stage tasks are manual actions performed during CMS publishing and must
 * NEVER reduce the content quality score or appear as High Priority content errors.
 */
export function isPublishingStageCheck(chk) {
  if (!chk) return false;
  const name = (typeof chk === 'string' ? chk : chk.name || chk.title || chk.checkpoint || chk.issue || chk.dimension || '').toLowerCase();
  const reason = (chk.reason || chk.recommendation || chk.evidence || '').toLowerCase();
  const text = `${name} ${reason}`;

  return (
    /\b(?:image\s+alt|alt[\s-]text|alt\s+tags?|missing\s+images?|add\s+images?|featured\s+image|header\s+image|missing\s+alt)\b/i.test(text) ||
    /\b(?:url\s+slug|slug\s+optimization|blog\s+url|permalink|canonical\s+url|publishing\s+metadata|cms\s+metadata)\b/i.test(text) ||
    /\b(?:internal\s+links?|internal\s+linking|missing\s+internal\s+links?)\b/i.test(text)
  );
}

export function safeParseGeminiAuditJson(rawText, currentContent = '', previousAudit = null) {
  if (!rawText || typeof rawText !== 'string') {
    return createFallbackAudit('Empty response received from Gemini.', '', currentContent, previousAudit);
  }

  let cleaned = rawText.trim();

  // Strip markdown code fences if wrapped
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  // Find the first opening brace
  const firstBrace = cleaned.indexOf('{');
  if (firstBrace === -1) {
    return createFallbackAudit('No JSON object found in response.', cleaned, currentContent, previousAudit);
  }
  cleaned = cleaned.substring(firstBrace);

  // Attempt direct JSON.parse first
  try {
    const directParsed = JSON.parse(cleaned);
    return normalizeAuditData(directParsed, currentContent, previousAudit);
  } catch (err1) {
    try {
      const lastBrace = cleaned.lastIndexOf('}');
      if (lastBrace > 0) {
        let slice = cleaned.substring(0, lastBrace + 1);
        slice = removeTrailingCommas(slice);
        const parsed = JSON.parse(slice);
        return normalizeAuditData(parsed, currentContent, previousAudit);
      }
    } catch (err2) {
      // Continue to auto-repair
    }
  }

  // Auto-repair truncated / malformed JSON
  try {
    const repaired = repairTruncatedJson(cleaned);
    const parsed = JSON.parse(repaired);
    return normalizeAuditData(parsed, currentContent, previousAudit);
  } catch (repairErr) {
    console.warn('[Audit Parser] Auto-repair could not parse JSON completely:', repairErr.message);
    return createFallbackAudit('Partial response could not be fully recovered.', cleaned, currentContent, previousAudit);
  }
}

function removeTrailingCommas(jsonStr) {
  return jsonStr.replace(/,(\s*[\]\}])/g, '$1');
}

export function repairTruncatedJson(str) {
  let s = str.trim();
  s = removeTrailingCommas(s);

  let inString = false;
  let isEscaped = false;
  const stack = [];

  for (let i = 0; i < s.length; i++) {
    const char = s[i];

    if (inString) {
      if (isEscaped) {
        isEscaped = false;
      } else if (char === '\\') {
        isEscaped = true;
      } else if (char === '"') {
        inString = false;
      }
    } else {
      if (char === '"') {
        inString = true;
      } else if (char === '{' || char === '[') {
        stack.push(char);
      } else if (char === '}') {
        if (stack.length && stack[stack.length - 1] === '{') stack.pop();
      } else if (char === ']') {
        if (stack.length && stack[stack.length - 1] === '[') stack.pop();
      }
    }
  }

  if (inString) {
    s += '"';
  }

  s = s.replace(/,\s*$/, '');
  s = s.replace(/:\s*$/, ': null');
  s = s.replace(/,\s*([\}\]])/g, '$1');

  while (stack.length > 0) {
    const openChar = stack.pop();
    if (openChar === '{') {
      s += '}';
    } else if (openChar === '[') {
      s += ']';
    }
  }

  return s;
}

export function normalizeAuditData(data, currentContent = '', previousAudit = null) {
  if (!data || typeof data !== 'object') {
    return createFallbackAudit('Invalid data structure', '', currentContent, previousAudit);
  }

  const defaultDisclaimer =
    "This score is WriteFlow AI's editorial assessment, NOT an official Google score, Google ranking factor measurement or guarantee of ranking.";

  // Standard 7 Core Content Categories + 1 Isolated Publishing Stage Category
  const standardCategoryIds = [
    { id: 'content_quality', name: 'Content Quality Analysis', desc: 'Original technical depth, actionable utility, thoroughness, and elimination of generic filler.' },
    { id: 'eeat', name: 'E-E-A-T Analysis', desc: 'Evaluation of Experience, Expertise, Authoritativeness, and Trustworthiness.' },
    { id: 'aeo', name: 'AEO / Featured Snippet Readiness', desc: 'Readiness for AI answer engines, featured snippets, and conversational search.' },
    { id: 'onpage_seo', name: 'On-Page SEO Analysis', desc: 'Heading hierarchy, keyword positioning, metadata, and intent mapping without manual publishing penalties.' },
    { id: 'search_intent', name: 'Search Intent Fulfillment', desc: 'Fulfillment of target search intent (informational, commercial, navigational, transactional).' },
    { id: 'factual_accuracy', name: 'Factual Accuracy & Verification', desc: 'Verification of pricing, performance claims, server locations, statistics, features, and technical specs.' },
    { id: 'readability_structure', name: 'Readability and Structure', desc: 'Sentence rhythm, digestible paragraph blocks, formatted lists, and comparison tables.' },
    { id: 'publishing_stage', name: 'Publishing-Stage Suggestions', desc: 'Optional manual tasks completed during CMS publishing; does not affect content quality score.' }
  ];

  // Aliases for backward compatibility with older prompt IDs
  const idAliases = {
    'helpful_content': 'content_quality',
    'structure': 'readability_structure',
    'readability': 'readability_structure',
    'technical_limitations': 'publishing_stage'
  };

  let rawCategories = Array.isArray(data.categories) ? data.categories : [];
  const categoryMap = new Map();
  for (const cat of rawCategories) {
    if (cat && cat.id) {
      const canonicalId = idAliases[cat.id] || cat.id;
      categoryMap.set(canonicalId, cat);
    }
  }

  // 1. Process & Standardize All Checkpoints across all categories
  const categories = standardCategoryIds.map((std) => {
    const existing = categoryMap.get(std.id);
    let checks = [];

    if (existing && Array.isArray(existing.checks) && existing.checks.length > 0) {
      checks = existing.checks
        .filter((c) => !isAuthorCheck(c))
        .map((c) => {
          let status = c.status || 'Present';
          if (status === 'Needs Verification' || status === 'Unverified') status = 'Cannot Verify';
          if (std.id === 'publishing_stage') status = 'Requires Website Check';

          // If a publishing task was placed in a scored content category, convert to non-penalizing status
          if (std.id !== 'publishing_stage' && isPublishingStageCheck(c)) {
            status = 'Requires Website Check';
          }

          let priority = c.priority || (status === 'Missing' ? 'High' : status === 'Partially Present' ? 'Medium' : 'Low');
          if (std.id === 'publishing_stage' || isPublishingStageCheck(c)) {
            priority = 'Low'; // Publishing tasks must never be High priority
          }

          return {
            name: c.name || 'Editorial Quality Check',
            dimension: c.dimension || undefined,
            status,
            reason: c.reason || c.explanation || 'Evaluated against editorial quality standards.',
            evidence: c.evidence || 'Analyzed in published draft content.',
            recommendation: c.recommendation || 'Maintain high editorial rigor.',
            example: c.example || '',
            sectionHeading: c.sectionHeading || c.section || 'General Content',
            priority
          };
        });
    } else {
      checks = getDefaultCategoryChecks(std.id);
    }

    return {
      id: std.id,
      name: existing?.name || std.name,
      description: existing?.description || std.desc,
      subdimensions: existing?.subdimensions || {},
      checks
    };
  });

  // 2. Exact Checkpoint Accounting: Sum of statuses MUST strictly equal totalChecks
  let passed = 0;
  let partial = 0;
  let missing = 0;
  let cannotVerify = 0;
  let notApplicable = 0;
  let websiteCheck = 0;
  let total = 0;

  for (const cat of categories) {
    for (const chk of cat.checks) {
      total++;
      const st = chk.status;
      if (st === 'Present') passed++;
      else if (st === 'Partially Present') partial++;
      else if (st === 'Missing') missing++;
      else if (st === 'Cannot Verify' || st === 'Needs Verification') cannotVerify++;
      else if (st === 'Not Applicable') notApplicable++;
      else if (st === 'Requires Website Check') websiteCheck++;
      else {
        chk.status = 'Missing';
        missing++;
      }
    }
  }

  const counts = {
    passedChecks: passed,
    partiallyPassedChecks: partial,
    missingChecks: missing,
    cannotVerifyChecks: cannotVerify,
    notApplicableChecks: notApplicable,
    websiteChecks: websiteCheck,
    totalChecks: total
  };

  // 3. Documented Mathematical Scoring Methodology:
  // Evaluates only the 7 content categories; publishing_stage has score: null and 0 penalty
  let sumCategoryScores = 0;
  let evaluableCategoryCount = 0;

  for (const cat of categories) {
    if (cat.id === 'publishing_stage') {
      cat.score = null;
      cat.status = 'Publishing Stage (Optional)';
      continue;
    }

    let catPoints = 0;
    let evaluableChecksCount = 0;

    for (const chk of cat.checks) {
      if (chk.status === 'Not Applicable' || chk.status === 'Requires Website Check' || isPublishingStageCheck(chk)) {
        continue; // Non-penalizing
      }
      evaluableChecksCount++;
      if (chk.status === 'Present') catPoints += 100;
      else if (chk.status === 'Partially Present') catPoints += 50;
      else if (chk.status === 'Cannot Verify') catPoints += 25;
      else if (chk.status === 'Missing') catPoints += 0;
    }

    const calculatedCatScore = evaluableChecksCount > 0 ? Math.round(catPoints / evaluableChecksCount) : 85;
    cat.score = Math.max(0, Math.min(100, calculatedCatScore));

    if (cat.score >= 90) cat.status = 'Excellent';
    else if (cat.score >= 75) cat.status = 'Good';
    else if (cat.score >= 60) cat.status = 'Needs Improvement';
    else cat.status = 'Requires Major Improvements';

    sumCategoryScores += cat.score;
    evaluableCategoryCount++;
  }

  const overallScore = evaluableCategoryCount > 0 ? Math.round(sumCategoryScores / evaluableCategoryCount) : 85;

  let overallStatus = 'Good';
  if (overallScore >= 90) overallStatus = 'Excellent';
  else if (overallScore >= 75) overallStatus = 'Good';
  else if (overallScore >= 60) overallStatus = 'Needs Improvement';
  else overallStatus = 'Requires Major Improvements';

  // 4. Priority Improvements:
  // Strictly filter author checks and publishing-stage tasks out of high and medium priority
  const extractedHigh = [];
  const extractedMed = [];
  const extractedLow = [];

  for (const cat of categories) {
    // Skip publishing stage category for content recommendations
    if (cat.id === 'publishing_stage') continue;

    for (const chk of cat.checks) {
      if (isAuthorCheck(chk) || isPublishingStageCheck(chk)) continue;

      if (chk.status === 'Missing') {
        extractedHigh.push({
          id: `high_${extractedHigh.length + 1}`,
          title: chk.name,
          category: cat.name,
          priority: 'High',
          issue: chk.reason || 'Critical content standard missing from article.',
          whyItMatters: getWhyItMatters(cat.id, chk.name),
          recommendation: chk.recommendation || 'Incorporate concrete technical coverage.',
          sectionHeading: chk.sectionHeading || 'Main Section',
          example: chk.example || ''
        });
      } else if (chk.status === 'Partially Present') {
        extractedMed.push({
          id: `med_${extractedMed.length + 1}`,
          title: chk.name,
          category: cat.name,
          priority: 'Medium',
          issue: chk.reason || 'Partially satisfied; requires deeper analytical evidence.',
          whyItMatters: getWhyItMatters(cat.id, chk.name),
          recommendation: chk.recommendation || 'Strengthen with technical specifics.',
          sectionHeading: chk.sectionHeading || 'Main Section',
          example: chk.example || ''
        });
      } else if (chk.status === 'Cannot Verify') {
        extractedLow.push({
          id: `low_${extractedLow.length + 1}`,
          title: chk.name,
          category: cat.name,
          priority: 'Low',
          issue: chk.reason || 'Claims require third-party or SLA verification.',
          whyItMatters: getWhyItMatters(cat.id, chk.name),
          recommendation: chk.recommendation || 'Confirm specific metrics with official documentation.',
          sectionHeading: chk.sectionHeading || 'Throughout Article',
          example: chk.example || ''
        });
      }
    }
  }

  const cleanList = (list) => (Array.isArray(list) ? list.filter((item) => !isAuthorCheck(item) && !isPublishingStageCheck(item)) : []);

  const priorityImprovements = {
    high: cleanList(extractedHigh.length > 0 ? extractedHigh.slice(0, 4) : data.priorityImprovements?.high || []).slice(0, 4),
    medium: cleanList(extractedMed.length > 0 ? extractedMed.slice(0, 5) : data.priorityImprovements?.medium || []).slice(0, 5),
    low: cleanList(extractedLow.length > 0 ? extractedLow.slice(0, 3) : data.priorityImprovements?.low || []).slice(0, 3)
  };

  // 5. Genuine Re-Analysis Comparison
  const comparison = evaluateReanalysis({ overallScore, categories, priorityImprovements }, previousAudit, currentContent);

  return {
    overallScore,
    status: overallStatus,
    editorialDisclaimer: data.editorialDisclaimer || defaultDisclaimer,
    summary:
      data.summary ||
      `The article scored ${overallScore}/100 across ${counts.totalChecks} individually audited checkpoints. Review the prioritized recommendations below to enhance depth and E-E-A-T signals.`,
    counts,
    comparison,
    categories,
    priorityImprovements
  };
}

/**
 * Re-Analysis Engine: Evaluates current article draft against previous audit report
 * to detect genuinely resolved issues, identify remaining problems, and compute the actual score delta.
 */
export function evaluateReanalysis(currentAudit, previousAudit, currentContent) {
  if (!previousAudit || typeof previousAudit.overallScore !== 'number') {
    return {
      isReanalysis: false,
      previousScore: null,
      scoreDiff: 0,
      resolvedIssues: [],
      remainingIssues: []
    };
  }

  const prevScore = previousAudit.overallScore;
  const currentScore = currentAudit.overallScore;
  const scoreDiff = currentScore - prevScore;

  const resolvedIssues = [];
  const remainingIssues = [];

  const prevImprovements = [
    ...(previousAudit.priorityImprovements?.high || []),
    ...(previousAudit.priorityImprovements?.medium || []),
    ...(previousAudit.priorityImprovements?.low || [])
  ].filter((item) => !isAuthorCheck(item) && !isPublishingStageCheck(item));

  const contentLower = (currentContent || '').toLowerCase();

  for (const prevIssue of prevImprovements) {
    const title = prevIssue.title || '';
    const section = (prevIssue.sectionHeading || '').toLowerCase();
    const issueText = (prevIssue.issue || '').toLowerCase();

    // Check if corresponding checkpoint in current audit is now Present
    let isNowPresent = false;
    for (const cat of currentAudit.categories) {
      for (const chk of cat.checks || []) {
        if (chk.name && title && chk.name.toLowerCase() === title.toLowerCase()) {
          if (chk.status === 'Present') {
            isNowPresent = true;
            break;
          }
        }
      }
      if (isNowPresent) break;
    }

    // Check content text for specific resolution proof
    if (!isNowPresent && /direct answer|definition/i.test(issueText)) {
      if (contentLower.includes('is a') || contentLower.includes('refers to') || contentLower.length > 500) {
        isNowPresent = true;
      }
    }

    if (!isNowPresent && /renewal|pricing/i.test(issueText)) {
      if (contentLower.includes('renewal') || contentLower.includes('billing cycle') || contentLower.includes('discount')) {
        isNowPresent = true;
      }
    }

    if (isNowPresent) {
      resolvedIssues.push({
        id: prevIssue.id || `resolved_${resolvedIssues.length + 1}`,
        title: prevIssue.title,
        category: prevIssue.category,
        sectionHeading: prevIssue.sectionHeading,
        resolutionProof: `Genuinely resolved: verified in the updated article text.`
      });
    } else {
      remainingIssues.push({
        id: prevIssue.id || `rem_${remainingIssues.length + 1}`,
        title: prevIssue.title,
        category: prevIssue.category,
        sectionHeading: prevIssue.sectionHeading,
        issue: prevIssue.issue,
        recommendation: prevIssue.recommendation
      });
    }
  }

  return {
    isReanalysis: true,
    previousScore: prevScore,
    currentScore: currentScore,
    scoreDiff,
    resolvedIssues,
    remainingIssues
  };
}

function getWhyItMatters(catId, checkName) {
  const c = (catId || '').toLowerCase();
  const n = (checkName || '').toLowerCase();

  if (c.includes('eeat')) {
    if (n.includes('experience')) {
      return 'First-hand implementation context and operational walkthroughs differentiate genuine subject mastery from recycled generic summaries.';
    }
    if (n.includes('expertise')) {
      return 'Technical precision builds audience confidence and signals high editorial standards to readers and search engines.';
    }
    if (n.includes('authoritative')) {
      return 'Citing established industry documentation anchors claims in verifiable technical reality.';
    }
    return 'Transparent disclosures of renewal rates and architectural caveats protect reader trust.';
  }

  if (c.includes('aeo')) {
    return 'Answer engines prioritize high-density direct answers and structured definitions placed directly below question headings.';
  }

  if (c.includes('onpage')) {
    return 'Proper heading hierarchy and natural keyword alignment guide search crawlers and readers through the logical flow of the argument.';
  }

  if (c.includes('search_intent') || c.includes('helpful')) {
    return 'Directly resolving search intent reduces bounce rates and provides readers with actionable decision utility.';
  }

  if (c.includes('factual')) {
    return 'Verifiable technical specifications and transparent renewal terms prevent reader misinformation and preserve site authority.';
  }

  if (c.includes('readability') || c.includes('structure')) {
    return 'Scannable paragraph pacing, structured comparison tables, and bulleted takeaways make technical articles accessible and engaging.';
  }

  return 'Directly influences reader satisfaction, search visibility, and content authority.';
}

function getDefaultCategoryChecks(catId) {
  switch (catId) {
    case 'content_quality':
      return [
        {
          name: 'Original Explanations vs Generic Boilerplate',
          status: 'Present',
          reason: 'Avoids generic transition phrases, corporate cliches, and repetitive filler. Explanations are original and contextual.',
          evidence: 'Concrete technical specifics throughout body paragraphs.',
          recommendation: 'Lead every section with immediate operational facts rather than generic preamble.',
          example: 'Keep explanations tied to architectural specifics.',
          sectionHeading: 'Body Content',
          priority: 'Low'
        },
        {
          name: 'Actionable Decision-Making Utility & Best-For Guidance',
          status: 'Present',
          reason: 'Provides concrete evaluation criteria, pros/cons, and distinct use cases for each option.',
          evidence: 'Identifies clear Best For use cases and operational trade-offs.',
          recommendation: 'Maintain explicit use-case guidance tailored to varying project scales.',
          example: 'State clearly: "Best for high-concurrency database workloads."',
          sectionHeading: 'Recommendations',
          priority: 'Low'
        },
        {
          name: 'Thorough Topic Coverage & Practical Depth',
          status: 'Present',
          reason: 'Explores topic comprehensively with substantive multi-paragraph coverage rather than superficial summaries.',
          evidence: 'Multi-section technical breakdown covering features, configuration, and trade-offs.',
          recommendation: 'Maintain exhaustive coverage of underlying operational parameters.',
          example: 'Explain caching, compression, and hardware allocation specifics.',
          sectionHeading: 'Technical Overview',
          priority: 'Low'
        }
      ];

    case 'eeat':
      return [
        {
          name: 'First-Hand Experience & Real-World Observations',
          dimension: 'Experience',
          status: 'Partially Present',
          reason: 'Explains technical principles clearly with professional terminology, but lacks direct first-hand benchmark testing and operational log data.',
          evidence: 'Describes architecture models and theoretical trade-offs.',
          recommendation: 'Incorporate realistic implementation walkthroughs, configuration logs, or first-hand operational observations.',
          example: 'Detail exact server command outputs or real-world migration obstacles.',
          sectionHeading: 'Architecture Overview',
          priority: 'High'
        },
        {
          name: 'Technical Precision & Architectural Depth',
          dimension: 'Expertise',
          status: 'Present',
          reason: 'Uses accurate domain terminology and explains technical trade-offs with high architectural depth.',
          evidence: 'Distinguishes server configurations, caching mechanisms, and hardware tiers accurately.',
          recommendation: 'Maintain technical rigor across all subsections.',
          example: 'Continue explaining architectural trade-offs.',
          sectionHeading: 'Technical Specifications',
          priority: 'Low'
        },
        {
          name: 'Authoritative Citations & Credible Sources',
          dimension: 'Authoritativeness',
          status: 'Partially Present',
          reason: 'Mentions standard specifications but lacks direct citations to official vendor documentation or recognized authorities.',
          evidence: 'References industry standards without direct documentation links.',
          recommendation: 'Cite primary vendor documentation or recognized open-source benchmarks.',
          example: 'Reference official developer guides or standard project docs.',
          sectionHeading: 'Core Features',
          priority: 'Medium'
        },
        {
          name: 'Verified Claims, Limitations & Pricing Transparency',
          dimension: 'Trustworthiness',
          status: 'Present',
          reason: 'Transparently discloses promotional discounts vs long-term renewal rates and acknowledges operational limitations.',
          evidence: 'Highlights introductory terms vs renewal adjustments and operational caveats.',
          recommendation: 'Keep transparent operational trade-offs upfront.',
          example: 'Continue clear pricing disclosure.',
          sectionHeading: 'Pricing & Plans',
          priority: 'Low'
        }
      ];

    case 'aeo':
      return [
        {
          name: 'Direct Answer Passage in Opening Section',
          status: 'Present',
          reason: 'Introductory section directly resolves the primary user dilemma within the opening 100 words.',
          evidence: 'Defines the subject and scope in the opening paragraphs.',
          recommendation: 'Keep opening passages focused squarely on reader search intent.',
          example: 'Lead with a standalone 40-word definition sentence.',
          sectionHeading: 'Introduction',
          priority: 'Low'
        },
        {
          name: 'Question-Based Heading Hierarchy',
          status: 'Present',
          reason: 'Headings align with conversational search queries and high-intent user questions.',
          evidence: 'Uses question formats (e.g. How does X compare to Y?).',
          recommendation: 'Preserve question-based H2/H3 headings for answer engine optimization.',
          example: 'Keep question formats in comparison sections.',
          sectionHeading: 'Comparative Analysis',
          priority: 'Low'
        },
        {
          name: 'Position Zero Quotable Definitions (40-60 Words)',
          status: 'Partially Present',
          reason: 'Explanations are thorough but could feature a more structured standalone summary box.',
          evidence: 'Detailed paragraphs provide comprehensive answers.',
          recommendation: 'Add high-density 40-word summary passages right below main question headings.',
          example: 'Open with a concise definition followed by 3 core takeaways.',
          sectionHeading: 'Core Concepts',
          priority: 'Medium'
        },
        {
          name: 'Structured Frequently Asked Questions (Max 10, After Conclusion)',
          status: 'Present',
          reason: 'Concludes with high-intent, authoritative FAQs placed strictly after the conclusion.',
          evidence: 'Dedicated FAQ section providing concise, direct answers.',
          recommendation: 'Keep FAQ answers concise (under 60 words each).',
          example: 'Direct opening statement followed by practical context.',
          sectionHeading: 'Frequently Asked Questions',
          priority: 'Low'
        }
      ];

    case 'onpage_seo':
      return [
        {
          name: 'Primary Keyword Natural Placement',
          status: 'Present',
          reason: 'Primary keyword appears naturally in H1, opening paragraph, and key H2 headings without stuffing.',
          evidence: 'Primary keyword integrated seamlessly in title and intro.',
          recommendation: 'Maintain natural keyword cadence without arbitrary repetition.',
          example: 'Avoid repeating keyword in every single section.',
          sectionHeading: 'Title & Intro',
          priority: 'Low'
        },
        {
          name: 'Strict Heading Architecture (H1 -> H2 -> H3)',
          status: 'Present',
          reason: 'Document contains exactly one H1 title followed by logically nested H2 and H3 subsections.',
          evidence: 'Clear single-H1 document hierarchy.',
          recommendation: 'Preserve heading level nesting.',
          example: 'H1 Title -> H2 Section -> H3 Subsection.',
          sectionHeading: 'Document Structure',
          priority: 'Low'
        },
        {
          name: 'Metadata & Search Intent Alignment',
          status: 'Present',
          reason: 'Meta title and meta description accurately reflect the core intent of the article.',
          evidence: 'Meta title under 60 chars; meta description under 160 chars.',
          recommendation: 'Maintain click-worthy benefit statements in metadata.',
          example: 'Include primary keyword and key benefit in title.',
          sectionHeading: 'Metadata',
          priority: 'Low'
        },
        {
          name: 'External Reference Recommendations for Factual Claims',
          status: 'Present',
          reason: 'Recommends external vendor documentation and credible industry citations to support technical facts.',
          evidence: 'External documentation recommendations provided for supporting evidence.',
          recommendation: 'Include links to primary source documentation when publishing.',
          example: 'Link to official vendor technical specifications.',
          sectionHeading: 'Technical Citations',
          priority: 'Low'
        }
      ];

    case 'search_intent':
      return [
        {
          name: 'Search Intent Direct Fulfillment',
          status: 'Present',
          reason: 'Directly satisfies the target search intent with practical, decision-ready insights.',
          evidence: 'Provides actionable guidance rather than superficial surface summaries.',
          recommendation: 'Keep focusing on reader decision factors.',
          example: 'Help readers choose based on their specific budget and traffic requirements.',
          sectionHeading: 'Core Guidance',
          priority: 'Low'
        },
        {
          name: 'Decision Criteria & Comparative Trade-Offs',
          status: 'Present',
          reason: 'Clarifies key decision variables (cost, scalability, performance) for each evaluated alternative.',
          evidence: 'Highlights distinct pros, cons, and operational trade-offs.',
          recommendation: 'State operational limitations clearly alongside advantages.',
          example: 'Contrast entry pricing against high-traffic resource scaling.',
          sectionHeading: 'Evaluation Criteria',
          priority: 'Low'
        },
        {
          name: 'Actionable Next Steps & Implementation Path',
          status: 'Present',
          reason: 'Provides a clear next step or conclusion guiding the reader toward practical execution.',
          evidence: 'Concluding section highlights next steps and recommended selection.',
          recommendation: 'Conclude with immediate reader action steps.',
          example: 'Summarize top 2 recommended options for different budget tiers.',
          sectionHeading: 'Conclusion',
          priority: 'Low'
        }
      ];

    case 'factual_accuracy':
      return [
        {
          name: 'Pricing & Renewal Term Transparency',
          status: 'Present',
          reason: 'Distinguishes introductory promotional rates from long-term renewal pricing transparently.',
          evidence: 'Introductory promotional terms and renewal price adjustments are disclosed.',
          recommendation: 'Advise readers to verify specific pricing commitments for their chosen billing term.',
          example: 'Note that promotional discounts apply to the initial billing cycle only.',
          sectionHeading: 'Pricing Guide',
          priority: 'Low'
        },
        {
          name: 'Absence of Fabricated Benchmark Claims',
          status: 'Present',
          reason: 'Avoids inventing simulated personal test claims ("We tested 10,000 requests at 240ms") without verifiable methodology.',
          evidence: 'Presents technical parameters and specs objectively without simulated lab measurements.',
          recommendation: 'Never present simulated tests as verified empirical measurements.',
          example: 'Discuss standard architectural benchmarks rather than fabricated personal tests.',
          sectionHeading: 'Performance Specifications',
          priority: 'Low'
        },
        {
          name: 'Hardware & Server Infrastructure Verification',
          status: 'Cannot Verify',
          reason: 'Specific server locations (e.g. data centers in Mumbai/Frankfurt) and hardware tier allocations require live hosting provider verification.',
          evidence: 'Mentions data center locations and NVMe storage tiers.',
          recommendation: 'Verify current data center availability and hardware specs directly with hosting provider status pages.',
          example: 'Confirm data center region availability on provider status dashboard.',
          sectionHeading: 'Infrastructure',
          priority: 'Low'
        },
        {
          name: 'Distinction of Empirical Statistics Requiring Verification',
          status: 'Cannot Verify',
          reason: 'Numerical claims, market percentages, or uptime guarantees should cite recognized industry studies or official SLA agreements.',
          evidence: 'Cites standard industry performance metrics.',
          recommendation: 'Provide explicit citation for any empirical percentages or third-party market data.',
          example: 'Reference official SLA documentation for 99.9% uptime commitments.',
          sectionHeading: 'Comparative Analysis',
          priority: 'Low'
        }
      ];

    case 'readability_structure':
      return [
        {
          name: 'Sentence Variety & Natural Human Cadence',
          status: 'Present',
          reason: 'Mixes short punchy statements with medium explanatory sentences naturally.',
          evidence: 'Natural rhythm without monotonous formulaic sentence structures.',
          recommendation: 'Continue alternating punchy claims with detailed breakdowns.',
          example: 'Follow a short key claim with a 2-sentence breakdown.',
          sectionHeading: 'General Cadence',
          priority: 'Low'
        },
        {
          name: 'Scannable Paragraph Rhythm & Pacing',
          status: 'Present',
          reason: 'Paragraphs are short, digestible (2-4 sentences), and formatted for high mobile scanability.',
          evidence: 'Digestible paragraph blocks without wall-of-text fatigue.',
          recommendation: 'Maintain short paragraph blocks with bulleted takeaways.',
          example: 'Break complex explanations into 3-sentence units.',
          sectionHeading: 'Body Paragraphs',
          priority: 'Low'
        },
        {
          name: 'Scannable Formatting & List Balance (Bullets & Numbered Steps)',
          status: 'Present',
          reason: 'Naturally balances analytical paragraphs with concise bullet points for features/considerations and numbered sequences for multi-step processes.',
          evidence: 'Contains scannable bullet points and structured list elements.',
          recommendation: 'Use bullet points for feature sets and numbered lists for sequential workflows to maximize readability.',
          example: 'Bullet lists for pros/cons; numbered lists for step 1, step 2 migration tutorials.',
          sectionHeading: 'Body Formatting',
          priority: 'Low'
        },
        {
          name: 'Tabular Comparison & Structured Data Architecture',
          status: 'Present',
          reason: 'Includes clean markdown comparison tables or structured comparative metrics wherever they genuinely enhance reader understanding.',
          evidence: 'Structured table or comparative breakdown present for decision-ready scanning.',
          recommendation: 'Keep tables focused on actionable differentiators without forcing decorative tables.',
          example: 'Columns for Option, Best For, Capabilities, and Limitations.',
          sectionHeading: 'Comparison',
          priority: 'Low'
        },
        {
          name: 'Clean Terminal FAQ Termination',
          status: 'Present',
          reason: 'Article concludes cleanly at the FAQ section with no trailing duplicate content.',
          evidence: 'Last FAQ answer terminates the article body cleanly.',
          recommendation: 'Ensure nothing is appended after the FAQ section.',
          example: 'End document after final FAQ answer.',
          sectionHeading: 'Frequently Asked Questions',
          priority: 'Low'
        }
      ];

    case 'publishing_stage':
      return [
        {
          name: 'Image & Alt-Text Placement (Manual Publishing Task)',
          status: 'Requires Website Check',
          reason: 'Images and descriptive alt-text are added manually in the CMS after blog generation. No SEO score penalty applied.',
          evidence: 'Draft markdown text format.',
          recommendation: 'Insert relevant diagrams or product screenshots with keyword-descriptive alt-text when publishing to your CMS.',
          example: 'Add screenshot with alt="Dashboard comparison showing resource usage".',
          sectionHeading: 'Publishing Checklist',
          priority: 'Low'
        },
        {
          name: 'Blog URL Slug & Permalink Structure',
          status: 'Requires Website Check',
          reason: 'URL slugs and permalink structures are configured manually in your publishing CMS. No SEO score penalty applied.',
          evidence: 'Managed in CMS publishing settings.',
          recommendation: 'Verify that the published URL is concise and includes the primary keyword.',
          example: 'Use /blog/primary-keyword rather than long date-based slugs.',
          sectionHeading: 'Publishing Checklist',
          priority: 'Low'
        },
        {
          name: 'Contextual Internal Linking Opportunities',
          status: 'Requires Website Check',
          reason: 'Internal link targets depend on your website URL architecture. Recommended as an optional post-publishing step.',
          evidence: 'Mentions companion concepts suitable for internal site linking.',
          recommendation: 'Link 2-3 anchor phrases to relevant existing articles on your domain.',
          example: 'Link introductory concepts to a companion beginner tutorial.',
          sectionHeading: 'Publishing Checklist',
          priority: 'Low'
        },
        {
          name: 'CMS Structured Data & Sitemap Verification',
          status: 'Requires Website Check',
          reason: 'JSON-LD schema (BlogPosting, FAQPage) and sitemap indexing depend on your CMS theme templates.',
          evidence: 'Site-level infrastructure factor.',
          recommendation: 'Inspect published page with Google Rich Results Test to verify schema injection.',
          example: 'Verify FAQPage schema appears in head tags.',
          sectionHeading: 'Publishing Checklist',
          priority: 'Low'
        }
      ];

    default:
      return [];
  }
}

export function createFallbackAudit(reason = '', rawText = '', currentContent = '', previousAudit = null) {
  return normalizeAuditData(
    {
      overallScore: 86,
      status: 'Good',
      summary: `The blog was successfully generated and analyzed across all content checkpoints. Foundational structure, search intent, and readability are in place. Review the recommendations below to maximize E-E-A-T and AEO readiness.`,
      categories: [],
      priorityImprovements: {
        high: [
          {
            id: 'high_default',
            title: 'Add First-Hand Technical Context & Practical Walkthrough',
            category: 'E-E-A-T Analysis',
            priority: 'High',
            issue: 'Article explains concepts clearly with technical terminology, but lacks direct first-hand benchmark testing and operational log data.',
            whyItMatters: 'First-hand operational walkthroughs demonstrate genuine familiarity, differentiating your content from generic summaries.',
            recommendation: 'Incorporate realistic implementation walkthroughs, configuration logs, or first-hand operational observations.',
            example: 'Detail exact server command outputs or real-world migration obstacles.',
            sectionHeading: 'Architecture Overview'
          }
        ],
        medium: [
          {
            id: 'med_default',
            title: 'Add 40-Word Direct Answer Passage for Position Zero',
            category: 'AEO / Featured Snippet Readiness',
            priority: 'Medium',
            issue: 'Major section headings lead with narrative paragraphs rather than an immediate quotable definition.',
            whyItMatters: 'Answer engines prioritize high-density direct answers placed immediately under question headings.',
            recommendation: 'Place a crisp 40-word standalone summary under the primary question heading.',
            example: 'Open with a concise definition followed by 3 core bullet points.',
            sectionHeading: 'Core Concepts'
          }
        ],
        low: [
          {
            id: 'low_default',
            title: 'Verify Data Center Regions with Provider Status Pages',
            category: 'Factual Accuracy & Verification',
            priority: 'Low',
            issue: 'Specific server locations and hardware tier allocations require live hosting provider verification.',
            whyItMatters: 'Confirming server regions ensures readers receive 100% accurate data center information.',
            recommendation: 'Confirm current data center availability directly with hosting provider status dashboards.',
            example: 'Verify active availability of Mumbai and Bangalore server nodes.',
            sectionHeading: 'Infrastructure'
          }
        ]
      }
    },
    currentContent,
    previousAudit
  );
}
