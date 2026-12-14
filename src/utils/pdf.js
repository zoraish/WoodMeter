/**
 * Pure-JS PDF 1.4 document builder for WoodMeter bills and reports.
 * Produces standard A4 PDFs with multi-page pagination and crisp tabular layout.
 */

const PAGE_WIDTH = 595.28; // A4 portrait pt
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 36;
const MARGIN_TOP = 38;
const MARGIN_BOTTOM = 42;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

function sanitizePdfText(text) {
  return String(text ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

function escapePdfString(text) {
  return sanitizePdfText(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatCft(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n.toFixed(3) : '0.000';
}

function formatMoney(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 'Rs. 0.00';
  return `Rs. ${n.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function truncateText(text, maxChars) {
  const s = sanitizePdfText(text);
  if (s.length <= maxChars) return s;
  return `${s.slice(0, Math.max(0, maxChars - 2))}..`;
}

class PdfDocBuilder {
  constructor() {
    this.pages = [];
    this.current = [];
    this.y = PAGE_HEIGHT - MARGIN_TOP;
    this.newPage();
  }

  newPage() {
    if (this.current.length > 0) {
      this.pages.push(this.current.join('\n'));
    }
    this.current = [];
    this.y = PAGE_HEIGHT - MARGIN_TOP;
  }

  ensureSpace(heightNeeded) {
    if (this.y - heightNeeded < MARGIN_BOTTOM) {
      this.newPage();
      return true;
    }
    return false;
  }

  setFillRgb(r, g, b) {
    this.current.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`);
  }

  setStrokeRgb(r, g, b) {
    this.current.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
  }

  drawRect(x, yTop, w, h, { fill = null, stroke = null, lineWidth = 0.5 } = {}) {
    const yBottom = yTop - h;
    if (fill) this.setFillRgb(...fill);
    if (stroke) {
      this.setStrokeRgb(...stroke);
      this.current.push(`${lineWidth} w`);
    }
    const op = fill && stroke ? 'B' : fill ? 'f' : 'S';
    this.current.push(`${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${op}`);
  }

  drawLine(x1, y1, x2, y2, stroke = [0.88, 0.9, 0.92], lineWidth = 0.6) {
    this.setStrokeRgb(...stroke);
    this.current.push(`${lineWidth} w`);
    this.current.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  }

  drawText(text, x, y, { font = 'F1', size = 9, color = [0.12, 0.16, 0.22], align = 'left', maxWidth = null } = {}) {
    const clean = escapePdfString(text);
    let drawX = x;
    const approxWidth = clean.length * size * 0.52;
    if (align === 'right' && maxWidth !== null) {
      drawX = x + maxWidth - approxWidth;
    } else if (align === 'center' && maxWidth !== null) {
      drawX = x + Math.max(0, (maxWidth - approxWidth) / 2);
    }
    this.setFillRgb(...color);
    this.current.push(`BT /${font} ${size} Tf ${drawX.toFixed(2)} ${y.toFixed(2)} Td (${clean}) Tj ET`);
  }

  drawTable(columns, rows, options = {}) {
    const rowHeight = options.rowHeight || 19;
    const headerHeight = options.headerHeight || 22;
    const fontSize = options.fontSize || 8;

    const drawHeader = () => {
      this.drawRect(MARGIN_X, this.y, CONTENT_WIDTH, headerHeight, {
        fill: [0.078, 0.325, 0.176], // #14532D
      });
      let cx = MARGIN_X;
      for (const col of columns) {
        this.drawText(col.label, cx + 4, this.y - 14, {
          font: 'F2',
          size: fontSize,
          color: [1, 1, 1],
          align: col.align || 'left',
          maxWidth: col.width - 8,
        });
        cx += col.width;
      }
      this.y -= headerHeight;
    };

    this.ensureSpace(headerHeight + rowHeight);
    drawHeader();

    rows.forEach((row, idx) => {
      if (this.ensureSpace(rowHeight)) {
        drawHeader();
      }
      const bg = idx % 2 === 1 ? [0.97, 0.98, 0.97] : [1, 1, 1];
      this.drawRect(MARGIN_X, this.y, CONTENT_WIDTH, rowHeight, {
        fill: bg,
        stroke: [0.89, 0.91, 0.94],
        lineWidth: 0.4,
      });

      let cx = MARGIN_X;
      for (const col of columns) {
        const val = row[col.key] ?? '';
        const maxChars = Math.max(4, Math.floor((col.width - 8) / (fontSize * 0.52)));
        this.drawText(truncateText(val, maxChars), cx + 4, this.y - 13, {
          font: col.bold ? 'F2' : 'F1',
          size: fontSize,
          color: [0.12, 0.16, 0.22],
          align: col.align || 'left',
          maxWidth: col.width - 8,
        });
        cx += col.width;
      }
      this.y -= rowHeight;
    });
  }

  build() {
    if (this.current.length > 0) {
      this.pages.push(this.current.join('\n'));
    }

    const objects = [];
    const addObj = (body) => {
      objects.push(body);
      return objects.length;
    };

    // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold
    addObj('<< /Type /Catalog /Pages 2 0 R >>');
    addObj(''); // placeholder for Pages
    addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

    const pageIds = [];
    for (let i = 0; i < this.pages.length; i += 1) {
      const stream = `${this.pages[i]}\nBT /F1 8 Tf 36 22 Td (Generated by WoodMeter - Page ${i + 1} of ${this.pages.length}) Tj ET`;
      const len = Buffer.byteLength(stream, 'latin1');
      const contentId = addObj(`<< /Length ${len} >>\nstream\n${stream}\nendstream`);
      const pageId = addObj(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      pageIds.push(`${pageId} 0 R`);
    }

    objects[1] = `<< /Type /Pages /Kids [${pageIds.join(' ')}] /Count ${pageIds.length} >>`;

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (let i = 0; i < objects.length; i += 1) {
      offsets.push(Buffer.byteLength(pdf, 'latin1'));
      pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }
    const xrefStart = Buffer.byteLength(pdf, 'latin1');
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i += 1) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

    return Buffer.from(pdf, 'latin1');
  }
}

export function generateBillPdf(bill, settings) {
  const doc = new PdfDocBuilder();

  // Top Header Banner
  doc.drawRect(MARGIN_X, doc.y, CONTENT_WIDTH, 58, { fill: [0.078, 0.325, 0.176] });
  doc.drawText(settings.businessName || 'WoodMeter Timber Mart', MARGIN_X + 14, doc.y - 22, {
    font: 'F2',
    size: 16,
    color: [1, 1, 1],
  });
  const subParts = [settings.businessAddress, settings.businessPhone, settings.businessGstin ? `GSTIN: ${settings.businessGstin}` : ''].filter(Boolean);
  doc.drawText(subParts.join('  |  ') || 'Wood Measurement & Billing Invoice', MARGIN_X + 14, doc.y - 40, {
    font: 'F1',
    size: 8.5,
    color: [0.85, 0.95, 0.88],
  });
  doc.drawText('INVOICE', MARGIN_X + CONTENT_WIDTH - 120, doc.y - 24, {
    font: 'F2',
    size: 15,
    color: [0.96, 0.72, 0.18],
    align: 'right',
    maxWidth: 106,
  });
  doc.drawText(`#${bill.billNumber}`, MARGIN_X + CONTENT_WIDTH - 140, doc.y - 42, {
    font: 'F2',
    size: 10,
    color: [1, 1, 1],
    align: 'right',
    maxWidth: 126,
  });
  doc.y -= 72;

  // Customer & Bill Metadata Box
  doc.drawRect(MARGIN_X, doc.y, CONTENT_WIDTH, 56, {
    fill: [0.97, 0.98, 0.97],
    stroke: [0.88, 0.9, 0.92],
  });
  doc.drawText('BILL TO:', MARGIN_X + 12, doc.y - 16, { font: 'F2', size: 8, color: [0.39, 0.45, 0.55] });
  doc.drawText(bill.customerName || 'Walk-in Customer', MARGIN_X + 12, doc.y - 30, { font: 'F2', size: 11 });
  const custMeta = [bill.customerMobile ? `Ph: ${bill.customerMobile}` : '', bill.customerAddress || ''].filter(Boolean).join('  |  ');
  doc.drawText(custMeta || 'No contact details recorded', MARGIN_X + 12, doc.y - 44, {
    font: 'F1',
    size: 8.5,
    color: [0.39, 0.45, 0.55],
  });

  doc.drawText(`Bill Date: ${bill.billDate}`, MARGIN_X + CONTENT_WIDTH - 170, doc.y - 18, {
    font: 'F2',
    size: 9,
    align: 'right',
    maxWidth: 158,
  });
  doc.drawText(`Status: ${String(bill.status || 'unpaid').toUpperCase()}`, MARGIN_X + CONTENT_WIDTH - 170, doc.y - 34, {
    font: 'F2',
    size: 9,
    color: [0.078, 0.325, 0.176],
    align: 'right',
    maxWidth: 158,
  });
  doc.y -= 70;

  const items = bill.items || [];
  const roundItems = items.filter((i) => i.woodType === 'round');
  const rectItems = items.filter((i) => i.woodType === 'rectangular');

  if (roundItems.length > 0) {
    doc.drawText(`Round Wood Measurements (${roundItems.length} entries)`, MARGIN_X, doc.y - 12, {
      font: 'F2',
      size: 10.5,
      color: [0.078, 0.325, 0.176],
    });
    doc.y -= 18;

    doc.drawTable(
      [
        { key: 'sno', label: '#', width: 26 },
        { key: 'name', label: 'Wood Name', width: 115 },
        { key: 'length', label: 'Len (in)', width: 52, align: 'right' },
        { key: 'ghera', label: 'Ghera (in)', width: 56, align: 'right' },
        { key: 'qty', label: 'Qty', width: 34, align: 'right' },
        { key: 'cftPiece', label: 'CFT/Pc', width: 56, align: 'right' },
        { key: 'totalCft', label: 'Total CFT', width: 60, align: 'right', bold: true },
        { key: 'rate', label: 'Rate', width: 58, align: 'right' },
        { key: 'amount', label: 'Amount', width: 66.28, align: 'right', bold: true },
      ],
      roundItems.map((it, idx) => ({
        sno: String(idx + 1),
        name: it.woodName || `Round #${idx + 1}`,
        length: String(it.lengthInches),
        ghera: String(it.circumferenceInches),
        qty: String(it.quantity),
        cftPiece: formatCft(it.cftPerPiece),
        totalCft: formatCft(it.totalCft),
        rate: formatMoney(it.ratePerCft),
        amount: formatMoney(it.totalAmount),
      }))
    );
    doc.y -= 14;
  }

  if (rectItems.length > 0) {
    doc.ensureSpace(50);
    doc.drawText(`Rectangular Wood Measurements (${rectItems.length} entries)`, MARGIN_X, doc.y - 12, {
      font: 'F2',
      size: 10.5,
      color: [0.545, 0.369, 0.235], // Wood Brown
    });
    doc.y -= 18;

    doc.drawTable(
      [
        { key: 'sno', label: '#', width: 24 },
        { key: 'name', label: 'Wood Name', width: 100 },
        { key: 'length', label: 'Len', width: 40, align: 'right' },
        { key: 'width', label: 'Wid', width: 40, align: 'right' },
        { key: 'height', label: 'Hgt', width: 40, align: 'right' },
        { key: 'qty', label: 'Qty', width: 32, align: 'right' },
        { key: 'cftPiece', label: 'CFT/Pc', width: 56, align: 'right' },
        { key: 'totalCft', label: 'Total CFT', width: 60, align: 'right', bold: true },
        { key: 'rate', label: 'Rate', width: 58, align: 'right' },
        { key: 'amount', label: 'Amount', width: 73.28, align: 'right', bold: true },
      ],
      rectItems.map((it, idx) => ({
        sno: String(idx + 1),
        name: it.woodName || `Rect #${idx + 1}`,
        length: String(it.lengthInches),
        width: String(it.widthInches),
        height: String(it.heightInches),
        qty: String(it.quantity),
        cftPiece: formatCft(it.cftPerPiece),
        totalCft: formatCft(it.totalCft),
        rate: formatMoney(it.ratePerCft),
        amount: formatMoney(it.totalAmount),
      }))
    );
    doc.y -= 14;
  }

  // Summary Block
  doc.ensureSpace(145);
  const boxW = 245;
  const boxX = MARGIN_X + CONTENT_WIDTH - boxW;
  const leftX = MARGIN_X;

  doc.drawRect(leftX, doc.y, 250, 92, {
    fill: [0.97, 0.98, 0.97],
    stroke: [0.88, 0.9, 0.92],
  });
  doc.drawText('VOLUME SUMMARY', leftX + 10, doc.y - 16, { font: 'F2', size: 8.5, color: [0.078, 0.325, 0.176] });
  doc.drawText(`Round Wood CFT: ${formatCft(bill.roundCft)} CFT`, leftX + 10, doc.y - 34, { size: 9 });
  doc.drawText(`Rectangular Wood CFT: ${formatCft(bill.rectCft)} CFT`, leftX + 10, doc.y - 50, { size: 9 });
  doc.drawText(`Grand Total CFT: ${formatCft(bill.totalCft)} CFT`, leftX + 10, doc.y - 68, { font: 'F2', size: 10 });
  doc.drawText(`Entries: ${bill.totalPieces}  |  Total Qty: ${bill.totalQuantity}`, leftX + 10, doc.y - 83, {
    size: 8.5,
    color: [0.39, 0.45, 0.55],
  });

  const rowsSummary = [
    ['Round Wood Amount', formatMoney(bill.roundAmount)],
    ['Rectangular Wood Amount', formatMoney(bill.rectAmount)],
    ['Subtotal', formatMoney(bill.subtotal)],
    ['Discount', `- ${formatMoney(bill.discount)}`],
    ['Final Amount', formatMoney(bill.finalAmount), true],
    ['Advance Payment', formatMoney(bill.advancePayment)],
    ['Remaining Balance', formatMoney(bill.remainingBalance), true],
  ];

  const sumH = rowsSummary.length * 18 + 14;
  doc.drawRect(boxX, doc.y, boxW, sumH, { fill: [1, 1, 1], stroke: [0.82, 0.85, 0.88] });
  let sy = doc.y - 16;
  for (const [label, val, bold] of rowsSummary) {
    doc.drawText(label, boxX + 10, sy, { font: bold ? 'F2' : 'F1', size: bold ? 9.5 : 8.5 });
    doc.drawText(val, boxX + 120, sy, {
      font: bold ? 'F2' : 'F1',
      size: bold ? 9.5 : 8.5,
      align: 'right',
      maxWidth: 115,
      color: bold ? [0.078, 0.325, 0.176] : [0.12, 0.16, 0.22],
    });
    sy -= 18;
  }

  doc.y -= Math.max(sumH, 92) + 16;
  if (bill.notes || settings.billNotes) {
    doc.drawText(`Notes: ${bill.notes || settings.billNotes}`, MARGIN_X, doc.y, {
      size: 8.5,
      color: [0.39, 0.45, 0.55],
    });
  }

  return doc.build();
}

export function generateReportPdf(report, settings, filters = {}) {
  const doc = new PdfDocBuilder();

  doc.drawRect(MARGIN_X, doc.y, CONTENT_WIDTH, 52, { fill: [0.078, 0.325, 0.176] });
  doc.drawText(`${settings.businessName || 'WoodMeter'} - Sales & Measurement Report`, MARGIN_X + 14, doc.y - 22, {
    font: 'F2',
    size: 13.5,
    color: [1, 1, 1],
  });
  const rangeLabel =
    filters.dateFrom || filters.dateTo
      ? `Period: ${filters.dateFrom || 'Start'} to ${filters.dateTo || 'Today'}`
      : 'All-Time Cumulative Report';
  doc.drawText(`${rangeLabel}  |  Generated: ${new Date().toISOString().slice(0, 10)}`, MARGIN_X + 14, doc.y - 39, {
    size: 8.5,
    color: [0.85, 0.95, 0.88],
  });
  doc.y -= 66;

  const s = report.summary;
  doc.drawTable(
    [
      { key: 'metric', label: 'Key Metric', width: 260, bold: true },
      { key: 'value', label: 'Value', width: 263.28, align: 'right', bold: true },
    ],
    [
      { metric: 'Total Measurement Records', value: String(s.totalRecords) },
      { metric: 'Total Quantity (Pieces)', value: String(s.totalQuantity) },
      { metric: 'Round Wood CFT Sold', value: `${formatCft(s.roundCft)} CFT` },
      { metric: 'Rectangular Wood CFT Sold', value: `${formatCft(s.rectCft)} CFT` },
      { metric: 'Total CFT Sold', value: `${formatCft(s.totalCftSold)} CFT` },
      { metric: 'Round Wood Sales', value: formatMoney(s.roundSales) },
      { metric: 'Rectangular Wood Sales', value: formatMoney(s.rectSales) },
      { metric: 'Total Billed Revenue', value: formatMoney(s.totalRevenue) },
      { metric: 'Total Collected (Advance)', value: formatMoney(s.totalCollected) },
      { metric: 'Outstanding Balance', value: formatMoney(s.totalBalance) },
    ]
  );
  doc.y -= 16;

  if (report.monthly.length > 0) {
    doc.ensureSpace(60);
    doc.drawText('Monthly Measurements & Sales', MARGIN_X, doc.y - 12, {
      font: 'F2',
      size: 10.5,
      color: [0.078, 0.325, 0.176],
    });
    doc.y -= 18;
    doc.drawTable(
      [
        { key: 'period', label: 'Month', width: 80, bold: true },
        { key: 'entries', label: 'Entries', width: 55, align: 'right' },
        { key: 'qty', label: 'Qty', width: 55, align: 'right' },
        { key: 'roundCft', label: 'Round CFT', width: 80, align: 'right' },
        { key: 'rectCft', label: 'Rect CFT', width: 80, align: 'right' },
        { key: 'totalCft', label: 'Total CFT', width: 80, align: 'right', bold: true },
        { key: 'amount', label: 'Sales Amount', width: 93.28, align: 'right', bold: true },
      ],
      report.monthly.map((r) => ({
        period: r.period,
        entries: String(r.entries),
        qty: String(r.quantity),
        roundCft: formatCft(r.round_cft),
        rectCft: formatCft(r.rect_cft),
        totalCft: formatCft(r.total_cft),
        amount: formatMoney(r.total_amount),
      }))
    );
    doc.y -= 16;
  }

  if (report.customerWise.length > 0) {
    doc.ensureSpace(60);
    doc.drawText('Customer-wise Sales Summary', MARGIN_X, doc.y - 12, {
      font: 'F2',
      size: 10.5,
      color: [0.078, 0.325, 0.176],
    });
    doc.y -= 18;
    doc.drawTable(
      [
        { key: 'name', label: 'Customer', width: 135, bold: true },
        { key: 'mobile', label: 'Mobile', width: 80 },
        { key: 'bills', label: 'Bills', width: 40, align: 'right' },
        { key: 'cft', label: 'Total CFT', width: 78, align: 'right' },
        { key: 'sales', label: 'Total Sales', width: 95, align: 'right', bold: true },
        { key: 'balance', label: 'Balance', width: 95.28, align: 'right' },
      ],
      report.customerWise.map((c) => ({
        name: c.customer_name,
        mobile: c.customer_mobile || '-',
        bills: String(c.bill_count),
        cft: formatCft(c.total_cft),
        sales: formatMoney(c.total_sales),
        balance: formatMoney(c.total_balance),
      }))
    );
  }

  return doc.build();
}
