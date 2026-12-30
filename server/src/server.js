const env = require('./config/env');
const { connectDB } = require('./config/db');
const createApp = require('./app');
const { User } = require('./models');
const { seedDatabase } = require('./seed/seed');

async function start() {
  const dbInfo = await connectDB();
  console.log(`[SPPRS API] Connected to database (${dbInfo.mode}).`);

  const userCount = await User.countDocuments();
  if (userCount === 0 && !env.isProd) {
    console.log('[SPPRS API] Empty database detected — seeding demo academic data...');
    await seedDatabase();
    console.log('[SPPRS API] Seed complete.');
  }

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[SPPRS API] Listening on http://localhost:${env.port} (docs: /api/docs)`);
  });
}

start().catch((err) => {
  console.error('[SPPRS API] Fatal startup error:', err);
  process.exit(1);
});
