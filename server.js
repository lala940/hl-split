/**
 * server.js
 * Entry point — boots the DB connection, sets up middleware, mounts
 * every route module under /api/*, serves the static views/JS/CSS, and
 * wires up centralised error handling last.
 */
require('dotenv').config();

const os = require('os');
const path = require('path');
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const helmet = require('helmet');
const compression = require('compression');
const hpp = require('hpp');
const mongoSanitize = require('express-mongo-sanitize');

const connectDB = require('./config/db');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const { apiLimiter, authLimiter, aiLimiter } = require('./middleware/rateLimiter');
const { startReminderScheduler } = require('./utils/reminderScheduler');
const { startWeeklyDigestScheduler } = require('./utils/weeklyDigestScheduler');
const { startRecurringExpenseScheduler } = require('./utils/recurringExpenseScheduler');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const groupRoutes = require('./routes/groupRoutes');
const expenseRoutes = require('./routes/expenseRoutes');
const receiptRoutes = require('./routes/receiptRoutes');
const budgetRoutes = require('./routes/budgetRoutes');
const reminderRoutes = require('./routes/reminderRoutes');
const insightRoutes = require('./routes/insightRoutes');
const reportRoutes = require('./routes/reportRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const pushRoutes = require('./routes/pushRoutes');
const advisorRoutes = require('./routes/advisorRoutes');
const goalRoutes = require('./routes/goalRoutes');
const recurringExpenseRoutes = require('./routes/recurringExpenseRoutes');
const tripRoutes = require('./routes/tripRoutes');
const incomeRoutes = require('./routes/incomeRoutes');


// Fail fast in production if secrets are missing/left at their insecure
// dev defaults — better to refuse to start than to run with a guessable
// JWT signing key or no DB target.
if (process.env.NODE_ENV === 'production') {
  const missing = [];
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'dev_secret_change_me') missing.push('JWT_SECRET');
  if (!process.env.MONGO_URI) missing.push('MONGO_URI');
  if (missing.length) {
    console.error(`❌  Refusing to start in production: missing/insecure env vars: ${missing.join(', ')}`);
    process.exit(1);
  }
}

connectDB();

const app = express();

/* ------------------------------ trust proxy ------------------------------ */
// Needed so req.ip (used by the rate limiters) reflects the real client IP
// when running behind a reverse proxy / load balancer (Nginx, Render, etc.)
// rather than the proxy's own address.
app.set('trust proxy', 1);

/* ------------------------------ core middleware ------------------------------ */
app.use(
  helmet({
    // This app serves static HTML with inline <script> blocks (nav toggles,
    // page wiring) and pulls Google Fonts — a strict default CSP would break
    // both. Keep helmet's other protections (HSTS, no-sniff, frameguard,
    // referrer policy, etc.) but scope the CSP to what this app actually uses.
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false, // would block the Google Fonts stylesheet otherwise
  })
);
app.use(compression()); // gzip responses — cheaper bandwidth & faster under load
app.use(cors());
app.use(express.json({
  limit: '50kb', // small cap — this API doesn't need large JSON bodies
  verify: (req, res, buf) => { req.rawBody = buf; }, // needed to verify WhatsApp's X-Hub-Signature-256 header
}));
app.use(express.urlencoded({ extended: true, limit: '50kb' }));
// Strips $/. from req.body/query/params to block NoSQL injection — but Meta's
// WhatsApp webhook verification legitimately uses dotted query keys like
// "hub.mode" and "hub.verify_token", which mongoSanitize would silently
// strip (since dots are also how it detects injection attempts). That path
// doesn't touch the DB with user input anyway, so it's safe to skip there.
app.use((req, res, next) => {
  if (req.path.startsWith('/api/whatsapp')) return next();
  mongoSanitize()(req, res, next);
});
app.use(hpp()); // guards against ?a=1&a=2 style parameter pollution

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

/* ------------------------------ static assets ------------------------------ */
app.use(express.static(path.join(__dirname, 'public')));          // css/, js/, images/
app.use('/uploads', express.static(path.join(__dirname, 'uploads'))); // receipts, avatars, reports
app.use(express.static(path.join(__dirname, 'views')));           // login.html, dashboard.html, ...

/* ------------------------------ UTILITY / HELPERS ------------------------------ */
// फ्रंटएंड के उपयोग के लिए नाम से शॉर्ट फॉर्म (Initials) बनाने का बैकएंड लॉजिक (उदा. Harsh Rasadiya -> HR)
function getInitials(name) {
  if (!name) return "--";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/* ------------------------------ API routes ------------------------------ */
app.use('/api', apiLimiter); // global ceiling on all API traffic, per IP

app.use('/api/auth', authLimiter, authRoutes); // tighter limit — brute-force protection on login/register/OTP
app.use('/api/users', userRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/receipts', receiptRoutes);
app.use('/api/budgets', budgetRoutes);
app.use('/api/reminders', reminderRoutes);
app.use('/api/insights', aiLimiter, insightRoutes); // Gemini-backed — extra limit protects quota/latency
app.use('/api/reports', reportRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/advisor', aiLimiter, advisorRoutes); // Gemini-backed
app.use('/api/goals', goalRoutes);
app.use('/api/recurring-expenses', recurringExpenseRoutes);
app.use('/api/trips', tripRoutes);
app.use('/api/incomes', incomeRoutes);

app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok', uptime: process.uptime() });
});

// फ्रंटएंड अगर चाहे तो इस रूट पर नाम भेजकर सीधे शॉर्ट फॉर्म ले सकता है
app.post('/api/utils/initials', (req, res) => {
  const { name } = req.body;
  const initials = getInitials(name);
  res.status(200).json({ initials });
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'index.html'));
});

/* ------------------------------ 404 + error handling (must be last) ------------------------------ */

// Non-API 404s get the styled 404 page instead of a JSON error.
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.status(404).sendFile(path.join(__dirname, 'views', '404.html'));
});

app.use('/api', notFound); // JSON 404 for unmatched API routes
app.use(errorHandler);     // must be the very last middleware

/* ------------------------------ start ------------------------------ */
const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`🚀  HL-Split API running on http://localhost:${PORT} (${process.env.NODE_ENV || 'development'})`);
  startReminderScheduler();
  startWeeklyDigestScheduler();
  startRecurringExpenseScheduler();
});

// Wi-Fi IP nikalne ka logic
const networkInterfaces = os.networkInterfaces();
for (const interfaceName in networkInterfaces) {
  for (const net of networkInterfaces[interfaceName]) {
    // Sirf IPv4 aur non-internal (jo 127.0.0.1 na ho) IP ko print karein
    if (net.family === 'IPv4' && !net.internal) {
      console.log(`📱  Mobile testing ke liye use karein: http://${net.address}:${PORT}`);
    }
  }
}

process.on('unhandledRejection', (err) => {
  console.error('UNHANDLED REJECTION 💥 Shutting down...', err.name, err.message);
  server.close(() => process.exit(1));
});

process.on('SIGTERM', () => {
  console.log('SIGTERM received. Shutting down gracefully...');
  server.close(() => process.exit(0));
});

module.exports = app; // exported for tests (e.g. supertest)