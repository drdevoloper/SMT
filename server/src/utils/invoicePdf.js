// Server-side invoice PDF (pdfkit — pure JavaScript, no headless browser needed on Railway/Render).
// Layout follows the client's bill template (bill-2812.docx): company header box, TO / INVOICE NO
// box, From/To and S Name/Ref. No rows, the Vehicle/Container/Size/Weight/Rate/Amount table,
// remarks, amount in words + total, bank details and the signature block.
import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';
import { fmtLongDate } from './fy.js';
import { amountInWords } from './invoiceCalc.js';

const FONT = fileURLToPath(new URL('../../assets/fonts/DejaVuSans.ttf', import.meta.url));
const FONT_BOLD = fileURLToPath(new URL('../../assets/fonts/DejaVuSans-Bold.ttf', import.meta.url));

/** 50000 -> "50000", 1234.5 -> "1234.50" (template style: no thousands separators). */
export const money = (v) => {
  const x = Math.round((Number(v) || 0) * 100) / 100;
  return Number.isInteger(x) ? String(x) : x.toFixed(2);
};

/**
 * @param {object} d  invoice document: the issued snapshot, or a draft rendered live
 *   { invoiceNo, invoiceDate, dueDate, billTo, from, to, sName, refNo, remarks, paymentInstructions,
 *     lines, charges, discount, tax, totals, company, watermark }
 * @returns {Promise<Buffer>}
 */
export function renderInvoicePdf(d) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 28, info: { Title: `Invoice ${d.invoiceNo || 'DRAFT'}`, Author: d.company?.name || '' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try { draw(doc, d); doc.end(); } catch (e) { reject(e); }
  });
}

function draw(doc, d) {
  doc.registerFont('R', FONT);
  doc.registerFont('B', FONT_BOLD);
  const c = d.company || {};
  const L = 28, W = doc.page.width - 56; // content box
  let y = 28;
  doc.lineWidth(0.8).strokeColor('#000').fillColor('#000');

  if (d.watermark) {
    doc.save().rotate(-35, { origin: [doc.page.width / 2, doc.page.height / 2] })
      .font('B').fontSize(90).fillColor('#e6e6e6').text(d.watermark, 0, doc.page.height / 2 - 60, { width: doc.page.width, align: 'center' })
      .restore().fillColor('#000');
  }

  // ---- 1. Company header --------------------------------------------------
  const logoW = 150;
  const hdrLines = [
    { t: c.name ? `★ ${c.name.toUpperCase()} ★` : '', f: 'B', s: 17 },
    { t: c.tagline || '', f: 'B', s: 11.5 },
    ...(c.addressLines || []).filter(Boolean).map((t) => ({ t, f: 'B', s: 12 })),
    { t: c.phones ? `Phone: ${c.phones}` : '', f: 'B', s: 12 },
  ].filter((x) => x.t);
  const taxLine = [c.gstin ? `${c.gstLabel || 'GSTIN'}: ${c.gstin}` : '', c.pan ? `PAN.NO: ${c.pan}` : ''].filter(Boolean).join('   ');
  const textX = L + logoW + 8, textW = W - logoW - 16;
  let hh = 14;
  for (const x of hdrLines) hh += doc.font(x.f).fontSize(x.s).heightOfString(x.t, { width: textW }) + 2;
  if (taxLine) hh += 22;
  const headerH = Math.max(hh + 10, 130);
  doc.rect(L, y, W, headerH).stroke();
  doc.moveTo(L + logoW, y).lineTo(L + logoW, y + headerH).stroke();
  if (c.logoDataUrl) {
    try {
      const buf = Buffer.from(c.logoDataUrl.split(',')[1] || '', 'base64');
      doc.image(buf, L + 10, y + 10, { fit: [logoW - 20, headerH - 20], align: 'center', valign: 'center' });
    } catch { /* bad image -> leave the logo cell empty */ }
  }
  let ty = y + 12;
  for (const x of hdrLines) {
    doc.font(x.f).fontSize(x.s).text(x.t, textX, ty, { width: textW, align: 'center' });
    ty = doc.y + 2;
  }
  if (taxLine) doc.font('B').fontSize(10.5).text(taxLine, textX, y + headerH - 24, { width: textW, align: 'center' });
  y += headerH + 14;

  // ---- 2. TO / INVOICE NO --------------------------------------------------
  const leftW = Math.round(W * 0.56), rightW = W - leftW;
  const bt = d.billTo || {};
  const toBody = [bt.name, bt.address, bt.gstin ? `GSTIN: ${bt.gstin}` : '', bt.stateName ? `State: ${bt.stateName}` : '', bt.phone ? `Ph: ${bt.phone}` : ''].filter(Boolean).join('\n');
  doc.font('R').fontSize(9.5);
  const toH = Math.max(70, 30 + doc.heightOfString(toBody, { width: leftW - 30 }) + 8);
  doc.rect(L, y, W, toH).stroke();
  doc.moveTo(L + leftW, y).lineTo(L + leftW, y + toH).stroke();
  doc.font('B').fontSize(10.5).text('TO:', L + 6, y + 14);
  doc.font('R').fontSize(9.5).text(toBody, L + 16, y + 30, { width: leftW - 30 });
  doc.font('B').fontSize(10.5).text(`INVOICE NO: ${d.invoiceNo || 'DRAFT'}`, L + leftW + 6, y + 14, { width: rightW - 12 });
  doc.font('B').fontSize(10.5).text(`DATE: ${fmtLongDate(d.invoiceDate)}`, L + leftW + 6, y + 40, { width: rightW - 12 });
  if (d.dueDate) doc.font('R').fontSize(8.5).text(`Due date: ${fmtLongDate(d.dueDate)}`, L + leftW + 6, y + 56, { width: rightW - 12 });
  y += toH;
  const pair = (a, av, b, bv) => {
    doc.rect(L, y, W, 20).stroke();
    doc.moveTo(L + leftW, y).lineTo(L + leftW, y + 20).stroke();
    doc.font('B').fontSize(8.5).text(`${a} `, L + 6, y + 6, { continued: true }).font('R').text(av || '', { width: leftW - 12, lineBreak: false });
    doc.font('B').fontSize(8.5).text(`${b} `, L + leftW + 6, y + 6, { continued: true }).font('R').text(bv || '', { width: rightW - 12, lineBreak: false });
    y += 20;
  };
  pair('From:', d.from, 'To:', d.to);
  pair('S Name:', d.sName, 'Ref. No:', d.refNo);
  y += 14;

  // ---- 3. Items table --------------------------------------------------------
  const cols = [
    { h: 'Vehicle No', w: 0.17 }, { h: 'Container No', w: 0.19 }, { h: 'Size', w: 0.09 },
    { h: 'Weight', w: 0.11 }, { h: 'Rate', w: 0.21 }, { h: 'Amount', w: 0.23 },
  ].map((x) => ({ ...x, w: Math.round(W * x.w) }));
  cols[5].w = W - cols.slice(0, 5).reduce((a, x) => a + x.w, 0);
  const xs = cols.reduce((a, col, i) => (a.push(i ? a[i - 1] + cols[i - 1].w : L), a), []);
  const tableTop = y;
  doc.rect(L, y, W, 24).fillAndStroke('#f2f2f2', '#000').fillColor('#000');
  cols.forEach((col, i) => doc.font('B').fontSize(8.5).text(col.h, xs[i], y + 8, { width: col.w, align: 'center' }));
  y += 24;
  const rowsTop = y;
  const lines = d.lines || [];
  for (const l of lines) {
    const desc = [l.description, l.tripDate ? fmtLongDate(l.tripDate) : '', (l.from || l.to) ? `${l.from || ''} → ${l.to || ''}` : ''].filter(Boolean).join('  ·  ');
    const cells = [l.vehicleNo, l.containerNo, l.size, l.weight, `${money(l.rate)}${Number(l.qty) !== 1 ? ` × ${l.qty}` : ''}`, money(l.amount)];
    cells.forEach((v, i) => doc.font('R').fontSize(8.5).text(String(v ?? ''), xs[i] + 2, y + 8, { width: cols[i].w - 4, align: 'center' }));
    let rh = 24;
    if ((desc && lines.length > 1) || l.description) {
      doc.font('R').fontSize(7).fillColor('#444').text(desc, xs[0] + 4, y + 21, { width: W - cols[5].w - 8 }).fillColor('#000');
      rh = 34;
    }
    y += rh;
    if (y > 640 && l !== lines[lines.length - 1]) { closeTable(); doc.addPage(); y = 40; }
  }
  y = Math.max(y, rowsTop + 64); // template keeps a tall item area
  // extra rows: charges, discount, tax, round off
  const t = d.totals || {};
  const extra = [];
  const hasExtras = (d.charges || []).some((x) => Number(x.amount)) || Number(t.discount) || Number(t.taxTotal) || Number(t.roundOff);
  if (hasExtras) extra.push(['Sub Total', t.lines]);
  for (const ch of d.charges || []) if (Number(ch.amount)) extra.push([ch.label || 'Additional charge', ch.amount]);
  if (Number(t.discount)) extra.push(['Less: Discount', -t.discount]);
  if (hasExtras && (Number(t.taxTotal) || Number(t.discount) || (d.charges || []).length)) extra.push(['Taxable Value', t.taxable]);
  const rate = Number(d.tax?.rate) || 0;
  if (Number(t.cgst)) extra.push([`CGST @ ${rate / 2}%`, t.cgst]);
  if (Number(t.sgst)) extra.push([`SGST @ ${rate / 2}%`, t.sgst]);
  if (Number(t.igst)) extra.push([`IGST @ ${rate}%`, t.igst]);
  if (d.tax?.reverseCharge && Number(t.taxTotal)) extra.push(['Tax payable by recipient (reverse charge) — not included', null]);
  if (Number(t.roundOff)) extra.push(['Round off', t.roundOff]);
  function closeTable() {
    doc.rect(L, tableTop, W, y - tableTop).stroke();
    for (let i = 1; i < cols.length; i++) doc.moveTo(xs[i], tableTop).lineTo(xs[i], y).stroke();
  }
  closeTable();
  for (const [label, v] of extra) {
    doc.rect(L, y, W, 18).stroke();
    doc.moveTo(xs[5], y).lineTo(xs[5], y + 18).stroke();
    doc.font('R').fontSize(8.5).text(label, L + 6, y + 5, { width: xs[5] - L - 12, align: 'right' });
    if (v !== null) doc.text(money(v), xs[5] + 2, y + 5, { width: cols[5].w - 4, align: 'center' });
    y += 18;
  }
  y += 12;

  // ---- 4. Remarks -----------------------------------------------------------
  const remarks = d.remarks || '';
  doc.font('R').fontSize(8.5);
  const rmH = Math.max(26, doc.heightOfString(`Remarks: ${remarks}`, { width: W - 12 }) + 14);
  doc.rect(L, y, W, rmH).stroke();
  doc.font('B').fontSize(8.5).text('Remarks: ', L + 6, y + 8, { continued: true, width: W - 12 }).font('R').text(remarks);
  y += rmH + 12;

  // ---- 5. Words + total -----------------------------------------------------
  const wordsW = Math.round(W * 0.6);
  doc.rect(L, y, W, 34).stroke();
  doc.moveTo(L + wordsW, y).lineTo(L + wordsW, y + 34).stroke();
  doc.font('B').fontSize(8.5).text('RUPEES: ', L + 6, y + 12, { continued: true, width: wordsW - 12 }).font('B').text(amountInWords(t.total));
  doc.font('B').fontSize(9.5).text(`TOTAL AMOUNT: ₹ ${money(t.total)}`, L + wordsW + 6, y + 12, { width: W - wordsW - 12 });
  y += 34 + 12;

  // ---- 6. Bank details + signature ------------------------------------------
  const b = c.bank || {};
  const bankText = [b.accountName, b.accountNo ? `A/C NO: ${b.accountNo}` : '', b.ifsc ? `IFSC CODE: ${b.ifsc}` : '', b.bankName ? `Bank: ${b.bankName}` : '', b.branch ? `Branch: ${b.branch}` : '']
    .filter(Boolean).join('\n');
  const instr = d.paymentInstructions || '';
  doc.font('R').fontSize(8.5);
  const bankH = Math.max(110, 30 + doc.heightOfString(bankText + (instr ? `\n\n${instr}` : ''), { width: wordsW - 12 }) + 10);
  if (y + bankH > doc.page.height - 28) { doc.addPage(); y = 40; }
  doc.rect(L, y, W, bankH).stroke();
  doc.moveTo(L + wordsW, y).lineTo(L + wordsW, y + bankH).stroke();
  doc.font('R').fontSize(8.5).text('A/C DETAILS:', L + 6, y + 14);
  doc.text(bankText + (instr ? `\n\n${instr}` : ''), L + 6, y + 34, { width: wordsW - 12 });
  doc.font('B').fontSize(8.5).text(`For: ${(c.name || '').toUpperCase()}`, L + wordsW + 6, y + 8, { width: W - wordsW - 12, align: 'center' });
  // Signature + stamp: only on issued copies (never on drafts) and only when enabled in Settings.
  if (c.printSignature && !d.watermark) {
    const boxX = L + wordsW, boxW = W - wordsW;
    const img = (dataUrl, x, yy, fit) => {
      if (!dataUrl) return;
      try { doc.image(Buffer.from(dataUrl.split(',')[1] || '', 'base64'), x, yy, { fit, align: 'center', valign: 'center' }); } catch { /* bad image */ }
    };
    img(c.stampDataUrl, boxX + boxW - 92, y + 18, [84, 76]);
    img(c.signatureDataUrl, boxX + 14, y + bankH - 70, [110, 44]);
  }
  doc.font('B').fontSize(8.5).text(c.signatoryLabel || 'Authorised Signature', L + wordsW + 6, y + bankH - 20, { width: W - wordsW - 12, align: 'center' });
}
