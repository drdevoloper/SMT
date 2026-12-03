import dns from 'node:dns';
import mongoose from 'mongoose';

const OPTIONS = { autoIndex: true, serverSelectionTimeoutMS: 10000 };

// "mongodb+srv://" links need a DNS SRV lookup. Many home/ISP routers (and some
// Windows setups) cannot answer it and fail with "querySrv ENOTFOUND / ECONNREFUSED".
// Optional DNS_SERVERS in .env (e.g. "8.8.8.8,1.1.1.1") forces specific resolvers;
// otherwise we retry once with public resolvers when the SRV lookup fails.
const PUBLIC_DNS = ['8.8.8.8', '1.1.1.1', '8.8.4.4'];
const isSrvLookupError = (e) => /querySrv|queryTxt/i.test(e?.message || '') && /ENOTFOUND|ECONNREFUSED|ETIMEOUT|ESERVFAIL|EREFUSED/i.test(e?.message || '');

export async function connectDB(uri) {
  if (!uri) throw new Error('MONGO_URI is not defined');
  mongoose.set('strictQuery', true);

  if (process.env.DNS_SERVERS) {
    dns.setServers(process.env.DNS_SERVERS.split(',').map((s) => s.trim()).filter(Boolean));
  }

  try {
    await mongoose.connect(uri, OPTIONS);
  } catch (e) {
    if (!uri.startsWith('mongodb+srv://') || !isSrvLookupError(e) || process.env.DNS_SERVERS) throw e;
    console.warn(`[db] ${e.message} — your network's DNS could not resolve the Atlas SRV record. Retrying with public DNS (${PUBLIC_DNS.join(', ')})…`);
    dns.setServers(PUBLIC_DNS);
    try { await mongoose.disconnect(); } catch { /* not connected */ }
    await mongoose.connect(uri, OPTIONS);
  }
  console.log('MongoDB connected');
}

mongoose.connection.on('error', (err) => console.error('MongoDB error:', err.message));
mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected'));
