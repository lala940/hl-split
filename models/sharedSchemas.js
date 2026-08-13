const mongoose = require('mongoose');

/**
 * Shape for a custom split *input* — as opposed to Expense.splits, which
 * stores the final computed rupee amount, this stores the raw value the
 * user typed (an exact amount, a percentage, or a share weight, depending
 * on the parent document's splitType) so it can be recomputed later, e.g.
 * every time a recurring expense fires and needs fresh splits against the
 * group's current member list.
 */
const splitInputSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    value: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

module.exports = { splitInputSchema };