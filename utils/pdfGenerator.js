/**
 * utils/pdfGenerator.js
 * Writes a settlement statement (PDF or CSV) to disk for reportController.
 * Requires the "pdfkit" package: npm install pdfkit
 */
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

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
 * @param {'pdf'|'csv'} opts.format
 * @returns {Promise<{filename: string, path: string}>}
 */
async function generateReportFile({ title, userId, expenses, format }) {
  ensureDir();
  const ext = format === 'csv' ? 'csv' : 'pdf';
  const filename = `u_${userId}_${slugify(title)}_${Date.now()}.${ext}`;
  const filePath = path.join(REPORTS_DIR, filename);

  if (ext === 'csv') {
    writeCSV(filePath, expenses);
  } else {
    await writePDF(filePath, title, expenses);
  }

  return { filename, path: filePath };
}

function writeCSV(filePath, expenses) {
  const header = 'Date,Description,Group,Paid By,Category,Amount\n';
  const rows = expenses.map((exp) => {
    const date = new Date(exp.date).toISOString().slice(0, 10);
    const group = exp.group && exp.group.name ? exp.group.name : '';
    const paidBy = exp.paidBy && exp.paidBy.name ? exp.paidBy.name : '';
    return [date, csvEscape(exp.description), csvEscape(group), csvEscape(paidBy), exp.category, exp.amount].join(',');
  });
  fs.writeFileSync(filePath, header + rows.join('\n'));
}

function csvEscape(value) {
  const str = String(value == null ? '' : value);
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function writePDF(filePath, title, expenses) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 44 });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    doc.fontSize(18).fillColor('#1B4332').text('AI-Splitwise Statement', { align: 'center' });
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
      const group = exp.group && exp.group.name ? exp.group.name : '';
      const paidBy = exp.paidBy && exp.paidBy.name ? exp.paidBy.name : '';
      doc.text(`${date}   ${exp.description}   (${group}, paid by ${paidBy})`, 44, doc.y, { continued: true, width: 400 });
      doc.text(`Rs. ${exp.amount.toFixed(2)}`, { align: 'right' });
    });

    doc.moveDown(0.8);
    doc.moveTo(44, doc.y).lineTo(551, doc.y).dash(2, { space: 2 }).strokeColor('#D8D3C4').stroke();
    doc.undash();
    doc.moveDown(0.5);
    doc.fontSize(13).fillColor('#1B4332').text(`Total: Rs. ${total.toFixed(2)}`, { align: 'right' });

    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

module.exports = { generateReportFile };
