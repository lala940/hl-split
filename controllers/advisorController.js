const { catchAsync, AppError } = require('../utils/helpers');
const { askFinancialAdvisor } = require('../utils/aiFinancialAdvisor');

// POST /api/advisor/chat
// body: { message: string, history?: [{ role: 'user'|'assistant', content: string }] }
exports.chat = catchAsync(async (req, res, next) => {
  const { message, history } = req.body;

  if (!message || !message.trim()) {
    return next(new AppError('A message is required.', 400));
  }

  const reply = await askFinancialAdvisor(req.user.id, message.trim(), Array.isArray(history) ? history : []);
  res.status(200).json({ reply });
});