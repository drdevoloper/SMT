import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import User from './models/User.js';
import Trip from './models/Trip.js';

async function run() {
  await connectDB(process.env.MONGO_URI);

  // ---- Admin ----
  const username = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
  let admin = await User.findOne({ username });
  if (!admin) {
    admin = new User({ name: process.env.ADMIN_NAME || 'Administrator', username, role: 'admin' });
    await admin.setPassword(process.env.ADMIN_PASSWORD || 'Admin@12345');
    await admin.save();
    console.log(`Admin created: ${username} / ${process.env.ADMIN_PASSWORD || 'Admin@12345'}`);
  } else {
    console.log('Admin already exists, skipping.');
  }

  // ---- Sample trips (only if empty) ----
  if ((await Trip.countDocuments()) === 0) {
    const samples = [
      { date: new Date('2022-08-02'), vehicleNo: 'AP26TF4877', driverName: 'D.Sakthi', partyName: 'Solai', from: 'Chennai', to: 'Pollachi', weight: 26, size: 40, imEx: 'im',
        freight: 56000, advanceReceived: 48000, exp: 670, driverAdvance: 6000,
        dieselLitres: 409.24, dieselAmount: 38569, toll: 5888, driverBata: 6600, vehicleExpense: 580, startKM: 330709, endKM: 331948, finalPayment: 8000, status: 'COMPLETED' },
      { date: new Date('2022-08-04'), vehicleNo: 'AP26TF4797', driverName: 'D.Sangar', partyName: 'Solai', from: 'Chennai', to: 'Bangalore', weight: 26, size: 40, imEx: 'im',
        freight: 45000, advanceReceived: 37000, exp: 670, driverAdvance: 6500,
        dieselLitres: 233, dieselAmount: 21946, toll: 4147, driverBata: 5280, vehicleExpense: 2080, startKM: 344585, endKM: 345315, finalPayment: 8000, status: 'COMPLETED' },
      { date: new Date('2022-08-20'), vehicleNo: 'AP26TF4877', driverName: 'D.Sangar', partyName: 'TMT', from: 'Chennai', to: 'Keesara', containerNo: 'TCLU1234567', weight: 20, size: 40, imEx: 'im',
        freight: 47000, advanceReceived: 40000, driverAdvance: 6000, status: 'RUNNING' },
    ];
    for (const s of samples) {
      const t = new Trip({ ...s, createdBy: admin._id, updatedBy: admin._id });
      await t.save();
    }
    console.log(`Seeded ${samples.length} sample trips.`);
  }

  await mongoose.disconnect();
  console.log('Done.');
  process.exit(0);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
