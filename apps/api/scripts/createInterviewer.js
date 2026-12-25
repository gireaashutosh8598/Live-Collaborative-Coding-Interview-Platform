const { connectDatabase, disconnectDatabase } = require('../src/db');
const { getConfig } = require('../src/config');
const { User } = require('../src/models/User');
const { hashPassword, normalizeEmail } = require('../src/services/authService');

async function main() {
  const config = getConfig();
  const name = process.env.INTERVIEWER_NAME;
  const email = process.env.INTERVIEWER_EMAIL;
  const password = process.env.INTERVIEWER_PASSWORD;

  if (!name || !email || !password) {
    throw new Error('Set INTERVIEWER_NAME, INTERVIEWER_EMAIL, and INTERVIEWER_PASSWORD before running this script');
  }

  await connectDatabase(config.mongoUri);
  const normalizedEmail = normalizeEmail(email);
  const existing = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
  const passwordHash = await hashPassword(password);
  const user = existing
    ? await User.findByIdAndUpdate(existing._id, { name, passwordHash, role: 'interviewer' }, { new: true })
    : await User.create({ name, email: normalizedEmail, passwordHash, role: 'interviewer' });

  console.log(`Interviewer ready: ${user.email}`);
  await disconnectDatabase();
}

main().catch(async (error) => {
  console.error(error.message);
  await disconnectDatabase().catch(() => {});
  process.exitCode = 1;
});
