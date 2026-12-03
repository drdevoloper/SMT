/*
 * One-time: fill Settings → Invoice details with the company details printed on
 * bill 2812 (Sri Meenakshi Transport): SMT star logo, signature and round stamp.
 *
 *   npm run setup-company            # fills empty details only (safe to re-run)
 *   npm run setup-company -- --force # overwrite what is saved (logo, address, bank…)
 *
 * Everything can still be edited later in the app under Settings → Invoice details.
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import CompanySettings from '../models/CompanySettings.js';

const png = (f) => `data:image/png;base64,${readFileSync(new URL(`../../assets/${f}`, import.meta.url)).toString('base64')}`;

const DETAILS = {
  name: 'Sri Meenakshi Transport',
  tagline: '(FLEET OWNER & TRANSPORT CONTRACTOR)',
  addressLines: ['29/24 Brindavan Nagar, Ernavoor,', 'Chennai-57'],
  phones: '9444033552, 8056236512',
  gstLabel: 'IGST NO',
  gstin: '33EGAPS4876N1ZP',
  pan: 'EGAPS4876N',
  stateName: 'Tamil Nadu',
  bank: { accountName: 'SRI MEENAKSHI TRANSPORT', accountNo: '1157135000018720', ifsc: 'KVBL0001157', bankName: 'KARUR VYSYA BANK', branch: '' },
  logoDataUrl: png('logo-smt.png'),
  signatureDataUrl: png('signature.png'),   // from bill 2812
  stampDataUrl: png('stamp.png'),           // round seal from bill 2812
  printSignature: true,                     // printed on ISSUED invoices only
  signatoryLabel: 'Authorised Signature',
  defaultRemarks: 'Goods transported as per instructions',
};

const force = process.argv.includes('--force');
await connectDB(process.env.MONGO_URI);
const existing = await CompanySettings.findOne({ key: 'company' }).lean();
if (existing?.name && !force) {
  // Details already saved: only fill in what is still empty (e.g. signature/stamp added later).
  const missing = Object.fromEntries(Object.entries(DETAILS).filter(([k]) => existing[k] === undefined || existing[k] === '' || (k === 'printSignature' && existing[k] === undefined)));
  if (existing.signatureDataUrl === undefined || existing.signatureDataUrl === '') missing.printSignature = true;
  delete missing.bank; delete missing.addressLines;
  if (Object.keys(missing).length) {
    await CompanySettings.updateOne({ key: 'company' }, { $set: missing });
    console.log(`Added missing invoice details: ${Object.keys(missing).join(', ')}. Existing values were kept.`);
  } else {
    console.log(`Invoice details already complete for "${existing.name}" — nothing changed. Use --force to overwrite.`);
  }
} else {
  await CompanySettings.updateOne({ key: 'company' }, { $set: DETAILS, $setOnInsert: { key: 'company' } }, { upsert: true });
  console.log(`Invoice details saved for "${DETAILS.name}" (logo, signature and stamp included). Open Settings → Invoice details to review.`);
}
await mongoose.disconnect();
