import { aiService } from './src/services/ai.service.js';
import { QualityValidator } from './src/utils/qualityValidator.js';
import { ASTDocumentHumanizer } from './src/utils/astHumanizer.js';

async function runTestSuite() {
  console.log('====================================================');
  console.log('🧪 RUNNING WRITEFLOW AI VERIFICATION TEST SUITE');
  console.log('====================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  // ====================================================
  // TEST 1: Topic Relevance & EEAT/AEO Quality Validation
  // ====================================================
  totalTests++;
  console.log('▶ TEST 1: Blog Generation Topic Relevance & Structure');
  console.log('Input Topic: "phpMyAdmin Guide: How to Manage MySQL Databases in cPanel"');

  const config1 = {
    topic: 'phpMyAdmin Guide: How to Manage MySQL Databases in cPanel',
    primaryKeyword: 'phpMyAdmin',
    secondaryKeywords: ['MySQL Databases', 'cPanel', 'Export Database', 'SQL Query'],
    searchIntent: 'Informational',
    blogType: 'Technical Guide',
    targetAudience: 'Web Developers & Site Owners',
    writingTone: 'Professional',
    desiredWordCount: '1,500–2,000'
  };

  const generatedBlog = await aiService.generateBlog(config1);

  const validation1 = QualityValidator.validateGeneratedBlog(generatedBlog, config1);

  console.log(`- Word Count: ${generatedBlog.estimatedWordCount}`);
  console.log(`- H1 Count: ${validation1.stats.h1Count}`);
  console.log(`- H2 Count: ${validation1.stats.h2Count}`);
  console.log(`- Has Markdown Table: ${validation1.stats.hasTable ? 'YES' : 'NO'}`);
  console.log(`- Has Structured Lists: ${validation1.stats.hasLists ? 'YES' : 'NO'}`);
  console.log(`- FAQs Count: ${generatedBlog.faqs ? generatedBlog.faqs.length : 0}`);
  console.log(`- Validation Issues: ${validation1.issues.length}`);
  if (validation1.issues.length > 0) {
    console.log(`  Issues: ${validation1.issues.join(' | ')}`);
  }
  console.log(`- Test 1 Status: ${validation1.isValid ? 'PASSED ✅' : 'FAILED ❌'}\n`);

  if (validation1.isValid && validation1.stats.hasTable) {
    passedTests++;
  }

  // ====================================================
  // TEST 2: Humanization Structure Preservation (AST)
  // ====================================================
  totalTests++;
  console.log('▶ TEST 2: Humanization Formatting & Structure Preservation');

  const sampleOriginal = `# phpMyAdmin Mastery: Managing MySQL in cPanel

In modern web development, managing relational databases through a graphical interface is essential for rapid debugging and configuration.

## What Is phpMyAdmin?

phpMyAdmin is a free, web-based tool for administering MySQL and MariaDB servers. It provides a visual dashboard to create tables, run queries, and optimize performance.

For official documentation, consult the [phpMyAdmin Official Portal](https://www.phpmyadmin.net/) and check [cPanel Database Docs](https://docs.cpanel.net/).

## Key Capabilities

- Point-and-click table administration.
- Visual execution of SQL queries.
- Automated export and import of backup archives.
- User permission and collation management.

## Comparison: phpMyAdmin vs. MySQL CLI

| Feature | phpMyAdmin | MySQL CLI |
|---|---|---|
| User Interface | Graphical Web GUI | Terminal Shell |
| Learning Curve | Low / Beginner-friendly | Moderate to High |
| Remote Access | Accessible via browser | Requires SSH access |
| Import/Export | Web upload / download | Command-line mysqldump |

## Step-by-Step Table Creation

1. Log into your hosting account cPanel interface.
2. Locate and open the phpMyAdmin icon under the Databases section.
3. Select the target database from the left navigation tree.
4. Input the new table name and number of columns, then click Go.

\`\`\`sql
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(50) NOT NULL,
  email VARCHAR(100) NOT NULL
);
\`\`\`

> Caution: Always create a full database export prior to executing bulk DROP or ALTER statements.

## Frequently Asked Questions

### Can I repair corrupted tables in phpMyAdmin?
Yes. Select the corrupted table, choose 'Repair table' from the With selected dropdown menu, and click Go.

### What is the maximum file size for database imports?
The default upload limit is set by upload_max_filesize and post_max_size in your server php.ini settings.`;

  const humanizedDoc = await ASTDocumentHumanizer.humanizeDocument(
    sampleOriginal,
    'Conversational',
    'phpMyAdmin',
    ['MySQL', 'cPanel']
  );

  const validation2 = QualityValidator.validateHumanizationFormatting(sampleOriginal, humanizedDoc);

  console.log(`- Headings (orig vs humanized): ${validation2.metrics.original.headings} vs ${validation2.metrics.humanized.headings}`);
  console.log(`- Table Rows (orig vs humanized): ${validation2.metrics.original.tableRows} vs ${validation2.metrics.humanized.tableRows}`);
  console.log(`- Links (orig vs humanized): ${validation2.metrics.original.links} vs ${validation2.metrics.humanized.links}`);
  console.log(`- Code Blocks (orig vs humanized): ${validation2.metrics.original.codeBlocks} vs ${validation2.metrics.humanized.codeBlocks}`);
  console.log(`- Issues Count: ${validation2.issues.length}`);
  if (validation2.issues.length > 0) {
    console.log(`  Issues: ${validation2.issues.join(' | ')}`);
  }
  console.log(`- Test 2 Status: ${validation2.isValid ? 'PASSED ✅' : 'FAILED ❌'}\n`);

  if (validation2.isValid) {
    passedTests++;
  }

  // ====================================================
  // TEST 3: Long Multi-Section Article Preservation
  // ====================================================
  totalTests++;
  console.log('▶ TEST 3: Long Form Article (1500+ words) Humanization');

  const humanizedLong = await ASTDocumentHumanizer.humanizeDocument(
    generatedBlog.contentMarkdown,
    'Conversational',
    'phpMyAdmin',
    ['MySQL Databases', 'cPanel']
  );

  const validation3 = QualityValidator.validateHumanizationFormatting(generatedBlog.contentMarkdown, humanizedLong);

  console.log(`- Original Words: ${generatedBlog.estimatedWordCount}`);
  console.log(`- Humanized Words: ${humanizedLong.split(/\s+/).filter(Boolean).length}`);
  console.log(`- Headings Match: ${validation3.metrics.original.headings === validation3.metrics.humanized.headings ? 'YES' : 'NO'}`);
  console.log(`- Table Rows Match: ${validation3.metrics.original.tableRows === validation3.metrics.humanized.tableRows ? 'YES' : 'NO'}`);
  console.log(`- Code Blocks Match: ${validation3.metrics.original.codeBlocks === validation3.metrics.humanized.codeBlocks ? 'YES' : 'NO'}`);
  console.log(`- Issues Count: ${validation3.issues.length}`);
  if (validation3.issues.length > 0) {
    console.log(`  Issues: ${validation3.issues.join(' | ')}`);
  }
  console.log(`- Test 3 Status: ${validation3.isValid ? 'PASSED ✅' : 'FAILED ❌'}\n`);

  if (validation3.isValid) {
    passedTests++;
  }

  console.log('====================================================');
  console.log(`🏁 TEST RESULTS: ${passedTests}/${totalTests} TESTS PASSED`);
  console.log('====================================================');

  if (passedTests === totalTests) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

runTestSuite().catch(err => {
  console.error('Test Suite encountered fatal error:', err);
  process.exit(1);
});
