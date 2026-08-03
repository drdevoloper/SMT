import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import User from './models/User.js';
import Trip from './models/Trip.js';
import Vehicle from './models/Vehicle.js';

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

  // ---- Registered vehicles (client's owned lorries) ----
  const OWNED = ['TN88K6970', 'AP26TF4877'];
  for (const v of OWNED) {
    await Vehicle.updateOne({ vehicleNo: v }, { $setOnInsert: { vehicleNo: v, status: 'Active' } }, { upsert: true });
  }
  console.log(`Ensured ${OWNED.length} registered vehicles.`);

  // ---- A couple of drivers in the Driver Master ----
  const DRIVERS = [{ name: 'D.Yogaraj', assignedVehicle: 'TN88K6970' }, { name: 'D.Sivakumar', assignedVehicle: 'AP26TF4877' }];
  for (const d of DRIVERS) {
    await Driver.updateOne({ name: d.name }, { $setOnInsert: { ...d, status: 'Active' } }, { upsert: true });
  }
  console.log(`Ensured ${DRIVERS.length} drivers.`);

  // ---- Sample trips (only if empty) ----
  if ((await Trip.countDocuments()) === 0) {
    const samples = [
      { date: new Date('2026-04-01'), vehicleNo: 'TN88K6970', driverName: 'D.Yogaraj', containerNo: 'FFAU6307907',
        partyName: 'Sri sai', from: 'Guntur', to: 'Chennai', weight: '15+', size: 40, imEx: 'EX',
        partyFreight: 20000, advanceReceived: 15000, rBalance: 5000, vehicleFreight: 20000, vehicleExpense: 1550,
        driverAdvance: 5000, status: 'Completed' },
      { date: new Date('2026-04-02'), vehicleNo: 'AP26TF4877', driverName: 'D.Sivakumar',
        partyName: 'VSS', from: 'ECCT', to: 'Kamachipalaya', weight: '27+', size: 40, imEx: 'IM',
        partyFreight: 58000, advanceReceived: 58000, vehicleFreight: 55000, fuelLitres: 264.35, fuelAmount: 24429,
        toll: 7535, vehicleExpense: 2200, driverAdvance: 8000, kmBefore: 100000, kmAfter: 101200, status: 'Completed' },
      { date: new Date('2026-04-03'), vehicleNo: 'TN88K6970', driverName: 'D.Yogaraj',
        partyName: 'Solai', from: 'Sattva', to: 'Palladam', weight: '24+', size: 40, imEx: 'IM',
        partyFreight: 52000, advanceReceived: 45000, loadingExp: 630, vehicleFreight: 50000,
        driverAdvance: 6000, status: 'Booking' },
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
