/*
 * One-time: fill Settings → Invoice details with the company details printed on
 * bill 2812 (Sri Meenakshi Transport) and the SMT star logo.
 *
 *   npm run setup-company            # fills only if the details are still empty
 *   npm run setup-company -- --force # overwrite what is saved (logo, address, bank…)
 *
 * Everything can still be edited later in the app under Settings → Invoice details.
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import CompanySettings from '../models/CompanySettings.js';

const logo = readFileSync(new URL('../../assets/logo-smt.png', import.meta.url)).toString('base64');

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
  logoDataUrl: `data:image/png;base64,${logo}`,
  signatoryLabel: 'Authorised Signature',
  defaultRemarks: 'Goods transported as per instructions',
};

const force = process.argv.includes('--force');
await connectDB(process.env.MONGO_URI);
const existing = await CompanySettings.findOne({ key: 'company' }).lean();
if (existing?.name && !force) {
  console.log(`Invoice details already saved for "${existing.name}" — nothing changed. Use --force to overwrite.`);
} else {
  await CompanySettings.updateOne({ key: 'company' }, { $set: DETAILS, $setOnInsert: { key: 'company' } }, { upsert: true });
  console.log(`Invoice details saved for "${DETAILS.name}" (logo included). Open Settings → Invoice details to review.`);
}
await mongoose.disconnect();
