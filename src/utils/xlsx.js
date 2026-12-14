import zlib from 'node:zlib';

/**
 * Pure-JS multi-sheet OOXML (.xlsx) workbook generator using node:zlib.
 * Zero external dependencies.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const rawBuf = Buffer.isBuffer(file.data)
      ? file.data
      : Buffer.from(file.data, 'utf8');
    const compressed = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(8, 8); // compression method: deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra length

    localParts.push(localHeader, nameBuf, compressed);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function escapeXml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetters(colIdx) {
  let n = colIdx + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function buildSheetXml(rows) {
  let xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetData>';

  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r];
    const rowNum = r + 1;
    const styleAttr = r === 0 ? ' s="1"' : '';
    xml += `<row r="${rowNum}">`;
    for (let c = 0; c < row.length; c += 1) {
      const ref = `${colLetters(c)}${rowNum}`;
      const val = row[c];
      if (typeof val === 'number' && Number.isFinite(val)) {
        xml += `<c r="${ref}"${styleAttr}><v>${val}</v></c>`;
      } else {
        xml += `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${escapeXml(val)}</t></is></c>`;
      }
    }
    xml += '</row>';
  }

  xml += '</sheetData></worksheet>';
  return xml;
}

export function buildXlsxWorkbook(sheets) {
  const safeSheets = sheets.map((s, idx) => ({
    name: String(s.name || `Sheet${idx + 1}`)
      .replace(/[\\/?*[\]:]/g, '')
      .slice(0, 31) || `Sheet${idx + 1}`,
    rows: s.rows || [],
  }));

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    safeSheets
      .map(
        (_, idx) =>
          `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      )
      .join('') +
    '</Types>';

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    safeSheets
      .map(
        (_, idx) =>
          `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
      )
      .join('') +
    `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets>' +
    safeSheets
      .map(
        (s, idx) =>
          `<sheet name="${escapeXml(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
      )
      .join('') +
    '</sheets></workbook>';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF14532D"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="2">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '</cellXfs>' +
    '</styleSheet>';

  const zipFiles = [
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rootRels },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
    { name: 'xl/styles.xml', data: stylesXml },
    ...safeSheets.map((s, idx) => ({
      name: `xl/worksheets/sheet${idx + 1}.xml`,
      data: buildSheetXml(s.rows),
    })),
  ];

  return createZip(zipFiles);
}

export function generateReportXlsx(report) {
  const s = report.summary;
  const round3 = (v) => Number((Number(v) || 0).toFixed(3));
  const round2 = (v) => Number((Number(v) || 0).toFixed(2));

  return buildXlsxWorkbook([
    {
      name: 'Summary',
      rows: [
        ['Metric', 'Value'],
        ['Total Measurement Records', s.totalRecords],
        ['Total Quantity (Pieces)', s.totalQuantity],
        ['Round Wood CFT Sold', round3(s.roundCft)],
        ['Rectangular Wood CFT Sold', round3(s.rectCft)],
        ['Total CFT Sold', round3(s.totalCftSold)],
        ['Round Wood Sales (INR)', round2(s.roundSales)],
        ['Rectangular Wood Sales (INR)', round2(s.rectSales)],
        ['Total Bills', s.totalBills],
        ['Total Billed Revenue (INR)', round2(s.totalRevenue)],
        ['Total Discount (INR)', round2(s.totalDiscount)],
        ['Total Collected (INR)', round2(s.totalCollected)],
        ['Outstanding Balance (INR)', round2(s.totalBalance)],
      ],
    },
    {
      name: 'Daily Measurements',
      rows: [
        ['Date', 'Entries', 'Quantity', 'Round CFT', 'Rect CFT', 'Total CFT', 'Round Sales (INR)', 'Rect Sales (INR)', 'Total Amount (INR)'],
        ...report.daily.map((r) => [
          r.period,
          r.entries,
          r.quantity,
          round3(r.round_cft),
          round3(r.rect_cft),
          round3(r.total_cft),
          round2(r.round_sales),
          round2(r.rect_sales),
          round2(r.total_amount),
        ]),
      ],
    },
    {
      name: 'Weekly Measurements',
      rows: [
        ['Week', 'Start Date', 'End Date', 'Entries', 'Quantity', 'Round CFT', 'Rect CFT', 'Total CFT', 'Total Amount (INR)'],
        ...report.weekly.map((r) => [
          r.period,
          r.week_start,
          r.week_end,
          r.entries,
          r.quantity,
          round3(r.round_cft),
          round3(r.rect_cft),
          round3(r.total_cft),
          round2(r.total_amount),
        ]),
      ],
    },
    {
      name: 'Monthly Measurements',
      rows: [
        ['Month', 'Entries', 'Quantity', 'Round CFT', 'Rect CFT', 'Total CFT', 'Round Sales (INR)', 'Rect Sales (INR)', 'Total Amount (INR)'],
        ...report.monthly.map((r) => [
          r.period,
          r.entries,
          r.quantity,
          round3(r.round_cft),
          round3(r.rect_cft),
          round3(r.total_cft),
          round2(r.round_sales),
          round2(r.rect_sales),
          round2(r.total_amount),
        ]),
      ],
    },
    {
      name: 'Customer-wise Sales',
      rows: [
        ['Customer Name', 'Mobile', 'Bills', 'Round CFT', 'Rect CFT', 'Total CFT', 'Total Sales (INR)', 'Paid (INR)', 'Balance (INR)'],
        ...report.customerWise.map((c) => [
          c.customer_name,
          c.customer_mobile || '',
          c.bill_count,
          round3(c.round_cft),
          round3(c.rect_cft),
          round3(c.total_cft),
          round2(c.total_sales),
          round2(c.total_paid),
          round2(c.total_balance),
        ]),
      ],
    },
  ]);
}
