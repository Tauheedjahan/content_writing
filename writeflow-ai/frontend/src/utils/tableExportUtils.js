/**
 * Table Export Utility - WRITEFlow AI
 * Renders any HTML table element onto an HTML5 Canvas and exports a high-resolution PNG image.
 * Uses vanilla Canvas APIs (zero external dependencies).
 */

export function exportTableToPng(tableElement, title = 'table-export') {
  if (!tableElement || !(tableElement instanceof HTMLElement)) {
    console.error('Invalid table element provided to exportTableToPng');
    return;
  }

  const rows = Array.from(tableElement.querySelectorAll('tr'));
  if (rows.length === 0) return;

  // Extract cell matrix and measure content
  const matrix = rows.map((tr) => {
    const isHeader = tr.parentElement?.tagName.toLowerCase() === 'thead' || tr.querySelector('th') !== null;
    const cells = Array.from(tr.querySelectorAll('th, td')).map((c) => ({
      text: c.innerText.trim(),
      isHeader
    }));
    return cells;
  });

  const numCols = Math.max(...matrix.map((r) => r.length));
  if (numCols === 0) return;

  // High-resolution scale factor for crisp retina rendering
  const scale = 2;
  const paddingX = 18;
  const paddingY = 14;
  const minColWidth = 140;
  const maxColWidth = 360;

  // Approximate character-width measurement
  const colWidths = new Array(numCols).fill(minColWidth);

  matrix.forEach((row) => {
    row.forEach((cell, cIdx) => {
      const approxWidth = cell.text.length * 8.5 + paddingX * 2;
      colWidths[cIdx] = Math.min(maxColWidth, Math.max(colWidths[cIdx], approxWidth));
    });
  });

  // Calculate total canvas dimensions
  const tableWidth = colWidths.reduce((a, b) => a + b, 0);
  const titleHeight = 50;
  const headerRowHeight = 44;
  const bodyRowHeight = 40;

  // Estimate total height
  let totalHeight = titleHeight;
  matrix.forEach((row) => {
    totalHeight += row[0]?.isHeader ? headerRowHeight : bodyRowHeight;
  });
  totalHeight += 20; // Bottom margin

  // Create canvas
  const canvas = document.createElement('canvas');
  canvas.width = (tableWidth + 40) * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);

  // Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, tableWidth + 40, totalHeight);

  // Card outline shadow background
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;

  // Title Banner
  const startX = 20;
  let currentY = 20;

  ctx.fillStyle = '#231B17';
  ctx.font = 'bold 15px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(title.replace(/-/g, ' ').toUpperCase(), startX, currentY + 18);
  currentY += titleHeight - 15;

  // Render Rows
  matrix.forEach((row, rIdx) => {
    const isHeader = row[0]?.isHeader;
    const rowHeight = isHeader ? headerRowHeight : bodyRowHeight;

    // Row Background
    if (isHeader) {
      ctx.fillStyle = '#231B17'; // Premium Dark Charcoal Header
      ctx.fillRect(startX, currentY, tableWidth, rowHeight);
    } else {
      ctx.fillStyle = rIdx % 2 === 0 ? '#FFFFFF' : '#FBF9F6'; // Alternating Subtle Cream
      ctx.fillRect(startX, currentY, tableWidth, rowHeight);
    }

    // Border line bottom
    ctx.strokeStyle = isHeader ? '#332720' : '#E8DFD5';
    ctx.beginPath();
    ctx.moveTo(startX, currentY + rowHeight);
    ctx.lineTo(startX + tableWidth, currentY + rowHeight);
    ctx.stroke();

    // Render Cells
    let cellX = startX;
    row.forEach((cell, cIdx) => {
      const colWidth = colWidths[cIdx];

      // Vertical separator
      if (cIdx > 0) {
        ctx.strokeStyle = isHeader ? '#382B24' : '#EFE8E0';
        ctx.beginPath();
        ctx.moveTo(cellX, currentY);
        ctx.lineTo(cellX, currentY + rowHeight);
        ctx.stroke();
      }

      // Cell Text
      ctx.fillStyle = isHeader ? '#FFFFFF' : '#2D241E';
      ctx.font = isHeader
        ? 'bold 12.5px "Plus Jakarta Sans", sans-serif'
        : '13px "Inter", -apple-system, BlinkMacSystemFont, sans-serif';

      // Text truncation if too long
      let displayStr = cell.text;
      const maxTextWidth = colWidth - paddingX * 2;
      while (ctx.measureText(displayStr).width > maxTextWidth && displayStr.length > 3) {
        displayStr = displayStr.slice(0, -4) + '...';
      }

      ctx.fillText(displayStr, cellX + paddingX, currentY + rowHeight / 2 + 4.5);

      cellX += colWidth;
    });

    currentY += rowHeight;
  });

  // Outer border
  ctx.strokeStyle = '#D5C9BD';
  ctx.lineWidth = 1;
  ctx.strokeRect(startX, 20 + titleHeight - 15, tableWidth, currentY - (20 + titleHeight - 15));

  // Trigger download
  try {
    const pngUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-table.png`;
    link.click();
  } catch (err) {
    console.error('Failed to export table as PNG:', err);
  }
}
