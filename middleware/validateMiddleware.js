/**
 * middleware/validateMiddleware.js
 * Small, dependency-free request validation. Define a rules object
 * mapping field -> array of validator functions, run it through
 * validate(rules), and mount it before the controller. Each field is
 * read from req.body unless a validator specifies otherwise.
 *
 *   router.post('/auth/register', validate(rules.register), authController.register);
 */
const { AppError } = require('./errorMiddleware');

/* ---------------------------- validators ---------------------------- */

const required = (label) => (value) =>
  value === undefined || value === null || String(value).trim() === ''
    ? `${label} is required.`
    : null;

const isEmail = (label) => (value) =>
  value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? `${label} must be a valid email address.` : null;

const minLength = (label, n) => (value) =>
  value && String(value).length < n ? `${label} must be at least ${n} characters.` : null;

const isNumber = (label) => (value) =>
  value !== undefined && value !== '' && isNaN(Number(value)) ? `${label} must be a number.` : null;

const isPositiveNumber = (label) => (value) =>
  value !== undefined && value !== '' && Number(value) <= 0 ? `${label} must be greater than zero.` : null;

const isIn = (label, allowed) => (value) =>
  value !== undefined && value !== '' && !allowed.includes(value) ? `${label} must be one of: ${allowed.join(', ')}.` : null;

const isDate = (label) => (value) =>
  value && isNaN(new Date(value).getTime()) ? `${label} must be a valid date.` : null;

const matchesField = (label, otherField, otherLabel) => (value, body) =>
  value !== body[otherField] ? `${label} must match ${otherLabel}.` : null;

// Same as required(), but skipped entirely when another field on the body
// is truthy — e.g. groupId isn't required once isPersonal is set.
const requiredUnless = (label, otherField) => (value, body) =>
  body[otherField] === true || body[otherField] === 'true' ? null : required(label)(value);

/* ---------------------------- middleware factory ---------------------------- */

/**
 * @param {Object} rules e.g. { email: [required('Email'), isEmail('Email')] }
 */
function validate(rules) {
  return (req, res, next) => {
    const errors = [];

    Object.entries(rules).forEach(([field, checks]) => {
      const value = req.body[field];
      checks.forEach((check) => {
        const message = check(value, req.body);
        if (message) errors.push(message);
      });
    });

    if (errors.length) {
      return next(new AppError(errors.join(' '), 400));
    }
    next();
  };
}

/* ---------------------------- pre-built rule sets ---------------------------- */

const rules = {
  register: {
    name: [required('Name')],
    email: [required('Email'), isEmail('Email')],
    password: [required('Password'), minLength('Password', 8)],
  },
  login: {
    email: [required('Email'), isEmail('Email')],
    password: [required('Password')],
  },
  forgotPassword: {
    email: [required('Email'), isEmail('Email')],
  },
  resetPassword: {
    password: [required('Password'), minLength('Password', 8)],
  },
  createGroup: {
    name: [required('Group name')],
  },
  addExpense: {
    description: [required('Description')],
    amount: [required('Amount'), isNumber('Amount'), isPositiveNumber('Amount')],
    groupId: [requiredUnless('Group', 'isPersonal')],
    date: [isDate('Date')],
  },
  setBudget: {
    groupId: [required('Group')],
    monthlyLimit: [required('Monthly limit'), isNumber('Monthly limit'), isPositiveNumber('Monthly limit')],
  },
  updateReminderSettings: {
    frequency: [required('Frequency'), isIn('Frequency', [
      'Every 3 days until paid', 'Weekly', 'Only when overdue', "Never (I'll send manually)",
    ])],
  },
  generateReport: {
    format: [isIn('Format', ['PDF statement', 'CSV export', 'Excel export'])],
  },
  contactForm: {
    name: [required('Name')],
    email: [required('Email'), isEmail('Email')],
    message: [required('Message'), minLength('Message', 5)],
  },
};

module.exports = {
  validate,
  rules,
  validators: { required, isEmail, minLength, isNumber, isPositiveNumber, isIn, isDate, matchesField, requiredUnless },
};