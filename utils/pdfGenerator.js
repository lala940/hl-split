/**
 * utils/pdfGenerator.js
 * Writes a settlement statement (PDF, CSV, or XLSX) to disk for reportController.
 * Requires "pdfkit" (PDF) and "exceljs" (XLSX) — both are regular npm deps
 * in package.json, so `npm install` picks them up automatically.
 */
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');

const REPORTS_DIR = path.join(__dirname, '..', 'uploads', 'reports');

function ensureDir() {
  if (!fs.existsSync(REPORTS_DIR)) fs.mkdirSync(REPORTS_DIR, { recursive: true });
}

function slugify(title) {
  return title.trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'report';
}

/**
 * @param {Object} opts
 * @param {string} opts.title
 * @param {string} opts.userId
 * @param {Array}  opts.expenses populated Expense docs (paidBy.name, group.name)
 * @param {'pdf'|'csv'|'xlsx'} opts.format
 * @param {boolean} [opts.personal] personal-only report: adds a spending-by-category breakdown
 * @returns {Promise<{filename: string, path: string}>}
 */
async function generateReportFile({ title, userId, expenses, format, personal = false }) {
  ensureDir();
  const ext = format === 'csv' ? 'csv' : format === 'xlsx' ? 'xlsx' : 'pdf';
  const filename = `u_${userId}_${slugify(title)}_${Date.now()}.${ext}`;
  const filePath = path.join(REPORTS_DIR, filename);

  if (ext === 'csv') {
    writeCSV(filePath, expenses);
  } else if (ext === 'xlsx') {
    await writeXLSX(filePath, title, expenses, personal);
  } else {
    await writePDF(filePath, title, expenses, personal);
  }

  return { filename, path: filePath };
}

/** Group column text: personal expenses have no group, so label them. */
function groupLabel(exp) {
  if (exp.isPersonal) return 'Personal';
  return exp.group && exp.group.name ? exp.group.name : '';
}

/** [{ category, total, count }] sorted by total, highest first. */
function categoryTotals(expenses) {
  const map = new Map();
  expenses.forEach((exp) => {
    const key = exp.category || 'Other';
    const cur = map.get(key) || { category: key, total: 0, count: 0 };
    cur.total += exp.amount;
    cur.count += 1;
    map.set(key, cur);
  });
  return [...map.values()].sort((a, b) => b.total - a.total);
}

function writeCSV(filePath, expenses) {
  const header = 'Date,Description,Group,Paid By,Category,Amount\n';
  const rows = expenses.map((exp) => {
    const date = new Date(exp.date).toISOString().slice(0, 10);
    const group = groupLabel(exp);
    const paidBy = exp.paidBy && exp.paidBy.name ? exp.paidBy.name : '';
    return [date, csvEscape(exp.description), csvEscape(group), csvEscape(paidBy), exp.category, exp.amount].join(',');
  });
  fs.writeFileSync(filePath, header + rows.join('\n'));
}

function csvEscape(value) {
  const str = String(value == null ? '' : value);
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function writePDF(filePath, title, expenses, personal) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 44 });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    doc.fontSize(18).fillColor('#1B4332').text((personal ? 'HL Split — Personal Expense Report' : 'HL Split Statement'), { align: 'center' });
    doc.moveDown(0.3);
    doc.fontSize(11).fillColor('#586158').text(title, { align: 'center' });
    doc.moveDown(1);
    doc.moveTo(44, doc.y).lineTo(551, doc.y).dash(2, { space: 2 }).strokeColor('#D8D3C4').stroke();
    doc.undash();
    doc.moveDown(0.8);

    let total = 0;
    doc.fontSize(10).fillColor('#1A1E1B');
    expenses.forEach((exp) => {
      total += exp.amount;
      const date = new Date(exp.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
      const group = groupLabel(exp);
      const paidBy = exp.paidBy && exp.paidBy.name ? exp.paidBy.name : '';
      const meta = personal ? exp.category : `${group}, paid by ${paidBy}`;
      doc.text(`${date}   ${exp.description}   (${meta})`, 44, doc.y, { continued: true, width: 400 });
      doc.text(`Rs. ${exp.amount.toFixed(2)}`, { align: 'right' });
    });

    doc.moveDown(0.8);
    doc.moveTo(44, doc.y).lineTo(551, doc.y).dash(2, { space: 2 }).strokeColor('#D8D3C4').stroke();
    doc.undash();
    doc.moveDown(0.5);
    doc.fontSize(13).fillColor('#1B4332').text(`Total: Rs. ${total.toFixed(2)}`, { align: 'right' });

    if (personal && expenses.length) {
      doc.moveDown(1.2);
      doc.fontSize(12).fillColor('#1B4332').text('Spending by category', 44, doc.y, { align: 'left' });
      doc.moveDown(0.4);
      doc.fontSize(10).fillColor('#1A1E1B');
      categoryTotals(expenses).forEach((c) => {
        const pct = total ? Math.round((c.total / total) * 100) : 0;
        doc.text(`${c.category}  ·  ${c.count} expense${c.count === 1 ? '' : 's'}  ·  ${pct}%`, 44, doc.y, { continued: true, width: 400 });
        doc.text(`Rs. ${c.total.toFixed(2)}`, { align: 'right' });
      });
    }
    if (!expenses.length) {
      doc.fontSize(10).fillColor('#586158').text('No expenses found for this period.', 44, doc.y);
    }

    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

async function writeXLSX(filePath, title, expenses, personal) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HL Split';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Statement', {
    views: [{ state: 'frozen', ySplit: 4 }], // freeze the title/header rows while scrolling
  });

  sheet.mergeCells('A1:F1');
  sheet.getCell('A1').value = personal ? 'HL Split — Personal Expense Report' : 'HL Split — Statement';
  sheet.getCell('A1').font = { size: 16, bold: true, color: { argb: 'FF1B4332' } };

  sheet.mergeCells('A2:F2');
  sheet.getCell('A2').value = title;
  sheet.getCell('A2').font = { size: 11, color: { argb: 'FF586158' } };

  const headerRow = sheet.getRow(4);
  headerRow.values = ['Date', 'Description', 'Group', 'Paid by', 'Category', 'Amount'];
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B4332' } };
  });

  let total = 0;
  expenses.forEach((exp) => {
    total += exp.amount;
    const group = groupLabel(exp);
    const paidBy = exp.paidBy && exp.paidBy.name ? exp.paidBy.name : '';
    sheet.addRow([new Date(exp.date), exp.description, group, paidBy, exp.category, exp.amount]);
  });

  const totalRow = sheet.addRow(['', '', '', '', 'Total', total]);
  totalRow.font = { bold: true };

  sheet.getColumn(1).numFmt = 'dd-mmm-yyyy';
  sheet.getColumn(6).numFmt = '#,##0.00';
  sheet.columns.forEach((col, i) => {
    // A reasonable auto-width so the sheet doesn't need manual resizing —
    // capped so one long description doesn't blow the column out to screen-width.
    const headerLen = String(headerRow.values[i + 1] || '').length;
    const maxDataLen = Math.max(headerLen, ...sheet.getColumn(i + 1).values.slice(4).map((v) => String(v == null ? '' : v).length));
    col.width = Math.min(Math.max(maxDataLen + 2, 10), 40);
  });

  if (personal) {
    const catSheet = workbook.addWorksheet('By category');
    const head = catSheet.getRow(1);
    head.values = ['Category', 'Expenses', 'Total', '% of total'];
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    head.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B4332' } };
    });
    categoryTotals(expenses).forEach((c) => {
      catSheet.addRow([c.category, c.count, c.total, total ? c.total / total : 0]);
    });
    catSheet.getColumn(3).numFmt = '#,##0.00';
    catSheet.getColumn(4).numFmt = '0%';
    catSheet.columns.forEach((col) => { col.width = 16; });
  }

  await workbook.xlsx.writeFile(filePath);
}

module.exports = { generateReportFile, categoryTotals };