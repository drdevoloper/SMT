import mongoose from 'mongoose';

// Company details printed on customer invoices. One document (key: "company").
// Nothing here is hard-coded in the code base: the administrator fills it in
// under Settings → Invoice details. Issued invoices keep their own snapshot.
const companySettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'company' },
    name: { type: String, trim: true, default: '' },
    tagline: { type: String, trim: true, default: '' },          // e.g. (FLEET OWNER & TRANSPORT CONTRACTOR)
    addressLines: { type: [String], default: [] },
    phones: { type: String, trim: true, default: '' },
    gstLabel: { type: String, trim: true, default: 'GSTIN' },    // label printed before the GST number
    gstin: { type: String, trim: true, uppercase: true, default: '' },
    pan: { type: String, trim: true, uppercase: true, default: '' },
    stateName: { type: String, trim: true, default: '' },
    bank: {
      accountName: { type: String, trim: true, default: '' },
      accountNo: { type: String, trim: true, default: '' },
      ifsc: { type: String, trim: true, uppercase: true, default: '' },
      bankName: { type: String, trim: true, default: '' },
      branch: { type: String, trim: true, default: '' },
    },
    logoDataUrl: { type: String, default: '' },                 // small PNG/JPEG as data: URL
    signatureDataUrl: { type: String, default: '' },            // authorised signature image
    stampDataUrl: { type: String, default: '' },                // company seal / round stamp
    printSignature: { type: Boolean, default: false },          // print sign + stamp on ISSUED invoices only
    signatoryLabel: { type: String, trim: true, default: 'Authorised Signature' },
    defaultRemarks: { type: String, trim: true, default: '' },
    defaultPaymentTermsDays: { type: Number, default: 0 },
    defaultPaymentInstructions: { type: String, trim: true, default: '' },
    invoicePrefix: { type: String, trim: true, default: '' },   // '' => plain bill numbers like 2865
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'companysettings' }
);

export default mongoose.model('CompanySettings', companySettingsSchema);

export async function getCompanySettings(session = null) {
  const doc = await mongoose.model('CompanySettings').findOne({ key: 'company' }).session(session).lean();
  return doc || { key: 'company', name: '', tagline: '', addressLines: [], phones: '', gstLabel: 'GSTIN', gstin: '', pan: '',
    stateName: '', bank: {}, logoDataUrl: '', signatureDataUrl: '', stampDataUrl: '', printSignature: false, signatoryLabel: 'Authorised Signature', defaultRemarks: '',
    defaultPaymentTermsDays: 0, defaultPaymentInstructions: '', invoicePrefix: '' };
}
