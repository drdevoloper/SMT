import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import User from './models/User.js';

async function run() {
  await connectDB(process.env.MONGO_URI);

  // ---- Admin ----
  const username = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
  let admin = await User.findOne({ username });
  if (!admin) {
    admin = new User({ name: process.env.ADMIN_NAME || 'Administrator', username, role: 'admin' });
    await admin.setPassword(process.env.ADMIN_PASSWORD || 'Admin@12345');
    await admin.save();
    console.log(`Admin created: ${username} (password from ADMIN_PASSWORD)`);
  } else {
    console.log('Admin already exists, skipping.');
  }

  // No sample trips, vehicles or drivers are created: production data must never be mixed with demo rows.

  await mongoose.disconnect();
  console.log('Done.');
  process.exit(0);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
