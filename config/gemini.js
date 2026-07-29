/**
 * config/gemini.js
 * Configured Gemini model instance, shared by every AI util
 * (aiReceiptScanner, aiInsights, aiBudgetPrediction, aiReminderGenerator).
 * Requires the "@google/generative-ai" package: npm install @google/generative-ai
 *
 * Usage elsewhere:
 *   const model = require('../config/gemini');
 *   const result = await model.generateContent(prompt);
 *   const text = result.response.text();
 */
const { GoogleGenerativeAI } = require('@google/generative-ai');

if (!process.env.GEMINI_API_KEY) {
  console.warn(
    '⚠️  GEMINI_API_KEY is not set — AI features (receipt scanning, insights, ' +
    'budget prediction, reminders) will fail until it is configured in .env.'
  );
}

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const model = genAI.getGenerativeModel({
  model: process.env.GEMINI_MODEL || 'gemini-1.5-flash',
  generationConfig: {
    temperature: 0.4, // low-ish: receipts/insights need consistency over creativity
    maxOutputTokens: 1024,
  },
});

module.exports = model;
