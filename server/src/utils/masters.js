// Auto-maintain Driver & Vehicle masters from trip entries.
// The client never creates drivers/vehicles manually — they appear from Trip data.
import Driver from '../models/Driver.js';
import Vehicle from '../models/Vehicle.js';

export async function upsertMastersFromTrip(trip) {
  const tasks = [];

  const name = (trip.driverName || '').trim();
  if (name) {
    tasks.push(
      Driver.updateOne(
        { name: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') },
        {
          $setOnInsert: { name, status: 'Active' },
          $set: { assignedVehicle: trip.vehicleNo || '' },
        },
        { upsert: true }
      ).catch(() => {})
    );
  }

  const vno = (trip.vehicleNo || '').trim().toUpperCase();
  if (vno) {
    tasks.push(
      Vehicle.updateOne(
        { vehicleNo: vno },
        {
          $setOnInsert: { vehicleNo: vno, status: 'Active' },
          // keep the highest odometer we have seen
          ...(trip.kmAfter ? { $max: { currentKM: trip.kmAfter } } : {}),
        },
        { upsert: true }
      ).catch(() => {})
    );
  }

  await Promise.all(tasks);
}
