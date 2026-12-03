import { Router } from 'express';
import CompanySettings, { getCompanySettings } from '../models/CompanySettings.js';
import Counter from '../models/Counter.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { companySettingsSchema } from '../utils/validators.js';
import { audit } from '../utils/audit.js';
import { nextInvoiceNumberPreview } from '../utils/numbering.js';

// Company details for invoices (admin only). Stored in MongoDB, never in the code.
const router = Router();
router.use(requireAuth, requireRole('admin'));

router.get('/company', async (_req, res, next) => {
  try {
    const settings = await getCompanySettings();
    res.json({ settings, nextInvoiceNo: await nextInvoiceNumberPreview() });
  } catch (e) { next(e); }
});

router.put('/company', validate(companySettingsSchema), async (req, res, next) => {
  try {
    const { nextInvoiceNo, ...data } = req.body;
    const settings = await CompanySettings.findOneAndUpdate(
      { key: 'company' },
      { $set: { ...data, defaultPaymentTermsDays: data.defaultPaymentTermsDays ?? 0, updatedBy: req.user.id }, $setOnInsert: { key: 'company' } },
      { new: true, upsert: true, runValidators: true }
    ).lean();
    if (nextInvoiceNo) {
      await Counter.updateOne({ _id: 'invoice' }, { $set: { seq: nextInvoiceNo - 1 } }, { upsert: true });
    }
    const { logoDataUrl, signatureDataUrl, stampDataUrl, ...rest } = data;
    await audit(req, 'UPDATE_COMPANY_SETTINGS', 'Settings', settings._id, { ...rest, logoChanged: Boolean(logoDataUrl), signatureSet: Boolean(signatureDataUrl), stampSet: Boolean(stampDataUrl), nextInvoiceNo: nextInvoiceNo ?? undefined });
    res.json({ settings, nextInvoiceNo: await nextInvoiceNumberPreview() });
  } catch (e) { next(e); }
});

export default router;
