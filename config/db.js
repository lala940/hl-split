/**
 * config/db.js
 * MongoDB connection via Mongoose. Call connectDB() once from server.js
 * before the app starts listening.
 */
const mongoose = require('mongoose');

async function connectDB() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/ai-splitwise';

  try {
    mongoose.set('strictQuery', true);
    const conn = await mongoose.connect(uri, {
      // Pool sizing for concurrent load: each Node process shares this many
      // sockets to Mongo across all in-flight requests. 50 comfortably
      // covers a few hundred concurrent users per process; raise it (and/or
      // run multiple processes behind a load balancer — see server.js notes)
      // if you're consistently seeing pool-exhaustion warnings in logs.
      maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE) || 50,
      minPoolSize: Number(process.env.MONGO_MIN_POOL_SIZE) || 5,
      serverSelectionTimeoutMS: 8000, // fail fast instead of hanging requests if Mongo is unreachable
      socketTimeoutMS: 45000,
    });
    console.log(`✅  MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
  } catch (err) {
    console.error('❌  MongoDB connection failed:', err.message);
    process.exit(1);
  }
}

mongoose.connection.on('disconnected', () => {
  console.warn('⚠️  MongoDB disconnected.');
});

mongoose.connection.on('error', (err) => {
  console.error('MongoDB error:', err.message);
});

module.exports = connectDB;