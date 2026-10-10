/**
 * Personal expenses have no group (group: null, isPersonal: true). Reports used
 * to ignore them completely; these check the generated files actually contain
 * them. DB-free: expenses are plain objects shaped like populated Expense docs.
 */
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const { generateReportFile, categoryTotals } = require('../utils/pdfGenerator');

const USER_ID = 'test_user_personal_report';
const expenses = [
  { date: '2026-07-01', description: 'Lunch', amount: 150, category: 'Food', group: null, isPersonal: true, paidBy: { name: 'Me' } },
  { date: '2026-07-02', description: 'Bus, pass', amount: 350, category: 'Travel', group: null, isPersonal: true, paidBy: { name: 'Me' } },
  { date: '2026-07-03', description: 'Dinner', amount: 100, category: 'Food', group: null, isPersonal: true, paidBy: { name: 'Me' } },
];

const created = [];
afterAll(() => created.forEach((f) => fs.existsSync(f) && fs.unlinkSync(f)));

async function make(format, list = expenses) {
  const file = await generateReportFile({ title: 'Personal expenses', userId: USER_ID, expenses: list, format, personal: true });
  created.push(file.path);
  return file;
}

describe('personal expense reports', () => {
  test('categoryTotals groups and sorts by total', () => {
    expect(categoryTotals(expenses)).toEqual([
      { category: 'Travel', total: 350, count: 1 },
      { category: 'Food', total: 250, count: 2 },
    ]);
  });

  test('CSV lists every personal expense, labelled "Personal", with commas escaped', async () => {
    const file = await make('csv');
    const lines = fs.readFileSync(file.path, 'utf8').trim().split('\n');
    expect(lines).toHaveLength(4); // header + 3 rows
    expect(lines[1]).toContain('Lunch,Personal');
    expect(lines[2]).toContain('"Bus, pass"');
  });

  test('XLSX has the statement rows, a total, and a "By category" sheet', async () => {
    const file = await make('xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(file.path);
    const sheet = wb.getWorksheet('Statement');
    expect(sheet.getCell('A1').value).toMatch(/Personal Expense Report/);
    expect(sheet.lastRow.getCell(6).value).toBe(600);
    const cats = wb.getWorksheet('By category');
    expect(cats.getRow(2).getCell(1).value).toBe('Travel');
    expect(cats.getRow(2).getCell(3).value).toBe(350);
  });

  test('PDF is generated for personal expenses, and for an empty period', async () => {
    const withData = await make('pdf');
    const empty = await make('pdf', []);
    expect(fs.statSync(withData.path).size).toBeGreaterThan(500);
    expect(fs.readFileSync(withData.path).slice(0, 4).toString()).toBe('%PDF');
    expect(fs.statSync(empty.path).size).toBeGreaterThan(500);
  });

  test('files are written under uploads/reports with the user prefix getReports expects', async () => {
    const file = await make('csv');
    expect(path.basename(file.path).startsWith(`u_${USER_ID}_`)).toBe(true);
  });
});