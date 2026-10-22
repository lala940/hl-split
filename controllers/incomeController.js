const Income = require('../models/Income');
const { catchAsync, AppError, round2 } = require('../utils/helpers');

// POST /api/incomes
exports.createIncome = catchAsync(async (req, res, next) => {
  const { title, category, quantity, price, receivedAt } = req.body;

  if (!title || !String(title).trim()) {
    return next(new AppError('Title is required.', 400));
  }

  const qty = quantity === undefined || quantity === '' ? 1 : Number(quantity);
  const unitPrice = Number(price);

  if (!Number.isFinite(qty) || qty <= 0) {
    return next(new AppError('Quantity must be greater than zero.', 400));
  }
  if (price === undefined || price === '' || !Number.isFinite(unitPrice) || unitPrice < 0) {
    return next(new AppError('Price must be a valid number.', 400));
  }

  const when = receivedAt ? new Date(receivedAt) : new Date();
  if (isNaN(when.getTime())) {
    return next(new AppError('Please enter a valid date and time.', 400));
  }

  if (category && !Income.CATEGORIES.includes(category)) {
    return next(new AppError('Invalid income category.', 400));
  }

  const income = await Income.create({
    user: req.user.id,
    title: String(title).trim(),
    category: category || 'Other',
    quantity: qty,
    price: unitPrice,
    total: round2(qty * unitPrice),
    receivedAt: when,
  });

  res.status(201).json(income);
});

// GET /api/incomes  — newest first, plus running totals
exports.getIncomes = catchAsync(async (req, res) => {
  const items = await Income.find({ user: req.user.id }).sort({ receivedAt: -1 });

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  let totalAll = 0;
  let totalThisMonth = 0;
  items.forEach((i) => {
    totalAll += i.total;
    if (i.receivedAt >= monthStart) totalThisMonth += i.total;
  });

  res.status(200).json({
    incomes: items.map((i) => ({
      id: i._id,
      title: i.title,
      category: i.category,
      quantity: i.quantity,
      price: i.price,
      total: i.total,
      receivedAt: i.receivedAt,
    })),
    summary: {
      totalAll: round2(totalAll),
      totalThisMonth: round2(totalThisMonth),
      count: items.length,
    },
  });
});

// DELETE /api/incomes/:id
exports.deleteIncome = catchAsync(async (req, res, next) => {
  const income = await Income.findOneAndDelete({ _id: req.params.id, user: req.user.id });
  if (!income) return next(new AppError('Income entry not found.', 404));

  res.status(204).json(null);
});