const Group = require('../models/Group');
const Expense = require('../models/Expense');
const { catchAsync, AppError } = require('../utils/helpers');
const { generateReportFile } = require('../utils/pdfGenerator');

// In-memory index of generated reports is avoided — in a real deployment
// this would be its own Report model. For now report metadata is derived
// straight from the files written to disk by generateReportFile().
const path = require('path');
const fs = require('fs');
const REPORTS_DIR = path.join(__dirname, '..', 'uploads', 'reports');

// POST /api/reports
// body: { groupId: 'all' | <id>, from, to, format: 'PDF statement' | 'CSV export' | 'Excel export' }
exports.generateReport = catchAsync(async (req, res, next) => {
  const { groupId, from, to, format } = req.body;

  const groupFilter = groupId && groupId !== 'all'
    ? { _id: groupId, 'members.user': req.user.id }
    : { 'members.user': req.user.id };
  const groups = await Group.find(groupFilter);
  if (!groups.length) return next(new AppError('No matching group found.', 404));

  const dateFilter = {};
  if (from) dateFilter.$gte = new Date(from);
  if (to) dateFilter.$lte = new Date(to);

  const expenses = await Expense.find({
    group: { $in: groups.map((g) => g._id) },
    ...(from || to ? { date: dateFilter } : {}),
  }).populate('paidBy', 'name').populate('group', 'name').sort({ date: 1 });

  const title = `${groups.length === 1 ? groups[0].name : 'All groups'} — ${from || 'start'} to ${to || 'today'}`;

  const resolvedFormat = format === 'CSV export' ? 'csv' : format === 'Excel export' ? 'xlsx' : 'pdf';

  const file = await generateReportFile({
    title,
    userId: req.user.id,
    expenses,
    format: resolvedFormat,
  });

  res.status(201).json({
    title,
    createdAt: new Date(),
    downloadUrl: `/uploads/reports/${file.filename}`,
  });
});

// GET /api/reports — list previously generated reports for this user
exports.getReports = catchAsync(async (req, res) => {
  if (!fs.existsSync(REPORTS_DIR)) return res.status(200).json([]);

  const files = fs.readdirSync(REPORTS_DIR)
    .filter((f) => f.startsWith(`u_${req.user.id}_`))
    .map((f) => {
      const stat = fs.statSync(path.join(REPORTS_DIR, f));
      return {
        title: f.replace(`u_${req.user.id}_`, '').replace(/\.(pdf|csv|xlsx)$/, '').replace(/_/g, ' '),
        createdAt: stat.birthtime,
        downloadUrl: `/uploads/reports/${f}`,
      };
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.status(200).json(files);
});