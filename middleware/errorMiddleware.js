/**
 * middleware/errorMiddleware.js
 * Central error handling for the whole API.
 *
 *  - AppError: throw/next() this for any "expected" error (bad input,
 *    not found, unauthorised, etc.) with a specific status code.
 *  - notFound: catches requests to routes that don't exist (mount last,
 *    right before errorHandler, in server.js).
 *  - errorHandler: the 4-arg Express error middleware (mount last of all).
 *
 * Note: utils/helpers.js re-exports { AppError, catchAsync } so
 * controllers only need one import — `require('../utils/helpers')`.
 */

class AppError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode || 500;
    this.status = `${this.statusCode}`.startsWith('4') ? 'fail' : 'error';
    this.isOperational = true; // trusted, expected error — safe to show the message to the client
    Error.captureStackTrace(this, this.constructor);
  }
}

// 404 for any request that didn't match a route
function notFound(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

function handleCastError(err) {
  return new AppError(`Invalid value for ${err.path}: ${err.value}.`, 400);
}

function handleDuplicateFieldError(err) {
  const field = Object.keys(err.keyValue || {})[0] || 'field';
  const value = err.keyValue ? err.keyValue[field] : '';
  return new AppError(`${field} "${value}" is already in use.`, 409);
}

function handleValidationError(err) {
  const messages = Object.values(err.errors).map((e) => e.message);
  return new AppError(`Invalid input: ${messages.join(' ')}`, 400);
}

function handleMulterError(err) {
  const messages = {
    LIMIT_FILE_SIZE: 'File is too large.',
    LIMIT_UNEXPECTED_FILE: 'Unexpected file field.',
    LIMIT_FILE_COUNT: 'Too many files uploaded.',
  };
  return new AppError(messages[err.code] || `Upload error: ${err.message}`, 400);
}

function handleJWTError() {
  return new AppError('Invalid authentication token. Please log in again.', 401);
}

function handleJWTExpiredError() {
  return new AppError('Your session expired. Please log in again.', 401);
}

function sendDev(err, res) {
  res.status(err.statusCode).json({
    status: err.status,
    message: err.message,
    error: err,
    stack: err.stack,
  });
}

function sendProd(err, res) {
  if (err.isOperational) {
    return res.status(err.statusCode).json({ status: err.status, message: err.message });
  }
  // Unexpected / programming error — don't leak details to the client.
  console.error('UNEXPECTED ERROR 💥', err);
  res.status(500).json({ status: 'error', message: 'Something went wrong. Please try again.' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  err.statusCode = err.statusCode || 500;
  err.status = err.status || 'error';

  let handled = err;
  if (err.name === 'CastError') handled = handleCastError(err);
  else if (err.code === 11000) handled = handleDuplicateFieldError(err);
  else if (err.name === 'ValidationError') handled = handleValidationError(err);
  else if (err.name === 'MulterError') handled = handleMulterError(err);
  else if (err.name === 'JsonWebTokenError') handled = handleJWTError();
  else if (err.name === 'TokenExpiredError') handled = handleJWTExpiredError();
  else if (!(err instanceof AppError)) {
    handled = new AppError(err.message || 'Something went wrong.', err.statusCode || 500);
    handled.isOperational = false;
    handled.stack = err.stack;
  }

  if (process.env.NODE_ENV === 'development') {
    sendDev(handled, res);
  } else {
    sendProd(handled, res);
  }
}

module.exports = { AppError, notFound, errorHandler };
