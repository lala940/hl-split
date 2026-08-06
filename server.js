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

const connectDB = require('./config/db');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const { startReminderScheduler } = require('./utils/reminderScheduler');
const { startWeeklyDigestScheduler } = require('./utils/weeklyDigestScheduler');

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
const advisorRoutes = require('./routes/advisorRoutes');
const goalRoutes = require('./routes/goalRoutes');

connectDB();

const app = express();

/* ------------------------------ core middleware ------------------------------ */
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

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
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/receipts', receiptRoutes);
app.use('/api/budgets', budgetRoutes);
app.use('/api/reminders', reminderRoutes);
app.use('/api/insights', insightRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/advisor', advisorRoutes);
app.use('/api/goals', goalRoutes);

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