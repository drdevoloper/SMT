import mongoose from 'mongoose';

/**
 * Run `fn(session)` inside a MongoDB transaction so multi-document changes
 * (invoice + trips, payment + invoice balance) are all-or-nothing.
 * MongoDB Atlas always supports transactions. A standalone local mongod does not;
 * there we fall back to running without a session (development only) and log a warning.
 */
export async function withTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await fn(session); });
    return result;
  } catch (e) {
    const noTx = e?.code === 20 || /Transaction numbers are only allowed|replica set/i.test(e?.message || '');
    if (!noTx) throw e;
    if (process.env.NODE_ENV === 'production') throw e;
    console.warn('[tx] MongoDB transactions unavailable (standalone server) — running without a transaction.');
    return fn(null);
  } finally {
    await session.endSession();
  }
}
