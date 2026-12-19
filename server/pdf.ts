import PDFDocument from 'pdfkit';
import type { AuthShop } from './auth';
import type { PaymentType } from '../src/lib/businessRules';
import { formatNPR } from '../src/lib/money';
import { formatNptDateTime, formatNptMonthLabel, formatNptShortDate, formatNptTimeOnly } from '../src/lib/timezone';

function tryEmbedLogo(doc: PDFKit.PDFDocument, logo: string | null, x: number, y: number): boolean {
  if (!logo) return false;
  const match = logo.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/);
  if (!match) return false;
  try {
    const buf = Buffer.from(match[2], 'base64');
    doc.image(buf, x, y, { fit: [48, 48] });
    return true;
  } catch {
    return false;
  }
}

function pdfToBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

export async function buildBillPdfBuffer(params: {
  shop: AuthShop;
  bill: {
    billNo: string;
    createdAt: string;
    customerName: string;
    customerMobile: string;
    paymentType: PaymentType;
    totalPaisa: number;
    isCancelled: boolean;
    cancelReason: string;
    items: Array<{
      productName: string;
      unit: string;
      qty: number;
      ratePaisa: number;
      amountPaisa: number;
    }>;
  };
}): Promise<Buffer> {
  const { shop, bill } = params;
  const doc = new PDFDocument({ size: 'A5', margin: 28 });

  let y = 28;
  const hasLogo = tryEmbedLogo(doc, shop.logo, 28, y);
  const textX = hasLogo ? 84 : 28;

  doc.font('Helvetica-Bold').fontSize(15).fillColor('#111814').text(shop.name, textX, y, { width: 320 });
  y = doc.y + 2;

  doc.font('Helvetica').fontSize(9).fillColor('#475569');
  if (shop.address) {
    doc.text(shop.address, textX, y, { width: 320 });
    y = doc.y + 1;
  }
  const contactLine = [shop.phone ? `Tel: ${shop.phone}` : '', shop.pan ? `PAN: ${shop.pan}` : '']
    .filter(Boolean)
    .join('   |   ');
  if (contactLine) {
    doc.text(contactLine, textX, y, { width: 320 });
    y = doc.y + 4;
  }

  y = Math.max(y, hasLogo ? 82 : y) + 6;
  doc.moveTo(28, y).lineTo(392, y).dash(3, { space: 3 }).strokeColor('#CBD5E1').stroke().undash();
  y += 10;

  // Bill metadata row
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#14532D').text('TAX / RETAIL INVOICE', 28, y);
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#111814').text(`Bill #${bill.billNo}`, 210, y, {
    width: 182,
    align: 'right',
  });
  y = doc.y + 3;

  doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(`Date: ${formatNptDateTime(bill.createdAt)}`, 28, y);
  doc.text(`Payment: ${bill.paymentType}`, 210, y, { width: 182, align: 'right' });
  y = doc.y + 3;

  if (bill.customerName || bill.customerMobile) {
    const cust = [bill.customerName, bill.customerMobile].filter(Boolean).join(' · ');
    doc.text(`Customer: ${cust}`, 28, y, { width: 364 });
    y = doc.y + 4;
  }

  if (bill.isCancelled) {
    y += 4;
    doc.rect(28, y, 364, 22).fill('#FEE2E2');
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor('#B91C1C')
      .text(`CANCELLED BILL — Reason: ${bill.cancelReason}`, 34, y + 6, { width: 352 });
    y += 28;
  }

  y += 6;
  // Table header
  doc.rect(28, y, 364, 20).fill('#F1F5F9');
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#334155');
  doc.text('Item', 34, y + 6, { width: 175 });
  doc.text('Qty', 210, y + 6, { width: 48, align: 'right' });
  doc.text('Rate', 262, y + 6, { width: 58, align: 'right' });
  doc.text('Amount', 324, y + 6, { width: 62, align: 'right' });
  y += 24;

  // Items
  doc.font('Helvetica').fontSize(9).fillColor('#111814');
  for (const item of bill.items) {
    if (y > 510) {
      doc.addPage();
      y = 28;
    }
    const startY = y;
    doc.text(item.productName, 34, startY, { width: 172 });
    const rowEndY = doc.y;
    doc.text(`${item.qty} ${item.unit}`, 210, startY, { width: 48, align: 'right' });
    doc.text(formatNPR(item.ratePaisa, false), 262, startY, { width: 58, align: 'right' });
    doc.text(formatNPR(item.amountPaisa, false), 324, startY, { width: 62, align: 'right' });
    y = Math.max(rowEndY, startY + 14) + 6;
    doc.moveTo(28, y - 3).lineTo(392, y - 3).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
  }

  y += 6;
  doc.moveTo(28, y).lineTo(392, y).dash(3, { space: 3 }).strokeColor('#94A3B8').stroke().undash();
  y += 10;

  doc.font('Helvetica-Bold').fontSize(12).fillColor('#111814');
  doc.text('TOTAL', 28, y);
  doc.text(formatNPR(bill.totalPaisa), 200, y, { width: 192, align: 'right' });
  y = doc.y + 18;

  doc.font('Helvetica').fontSize(8.5).fillColor('#64748B').text('Thank you for your business! Powered by DukaanSathi.', 28, y, {
    width: 364,
    align: 'center',
  });

  return pdfToBuffer(doc);
}

export async function buildDailyReportPdfBuffer(params: {
  shop: AuthShop;
  summary: {
    nptDate: string;
    billCount: number;
    totalSalePaisa: number;
    totalProfitPaisa: number;
    split: Record<PaymentType, number>;
    totalUdhaarOutstandingPaisa: number;
    jamaTodayPaisa: number;
  };
  bills: Array<{
    billNo: string;
    createdAt: string;
    customerName: string;
    customerMobile: string;
    paymentType: PaymentType;
    totalPaisa: number;
    profitPaisa: number;
    isCancelled: boolean;
    cancelReason: string;
    items: Array<{
      productName: string;
      unit: string;
      qty: number;
      ratePaisa: number;
      amountPaisa: number;
    }>;
  }>;
}): Promise<Buffer> {
  const { shop, summary, bills } = params;
  const doc = new PDFDocument({ size: 'A4', margin: 36 });

  let y = 36;
  const hasLogo = tryEmbedLogo(doc, shop.logo, 36, y);
  const textX = hasLogo ? 94 : 36;

  doc.font('Helvetica-Bold').fontSize(17).fillColor('#14532D').text(shop.name, textX, y);
  doc.font('Helvetica').fontSize(9.5).fillColor('#475569');
  if (shop.address) doc.text(shop.address, textX, doc.y + 2);
  const meta = [shop.phone ? `Tel: ${shop.phone}` : '', shop.pan ? `PAN: ${shop.pan}` : ''].filter(Boolean).join('  |  ');
  if (meta) doc.text(meta, textX, doc.y + 2);

  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#111814')
    .text(`DAILY HISAAB REPORT`, 360, 36, { width: 199, align: 'right' });
  doc
    .font('Helvetica')
    .fontSize(9.5)
    .fillColor('#475569')
    .text(`Date: ${formatNptShortDate(summary.nptDate)}`, 360, 52, { width: 199, align: 'right' });

  y = Math.max(doc.y, 92) + 12;

  // Summary box
  doc.roundedRect(36, y, 523, 86, 6).fill('#F8FAFC').stroke('#CBD5E1');
  doc.fillColor('#475569').font('Helvetica').fontSize(8.5);
  doc.text('TOTAL SALE', 50, y + 12);
  doc.text('NET PROFIT', 180, y + 12);
  doc.text('BILLS', 310, y + 12);
  doc.text('MARKET UDHAAR BAKI', 410, y + 12);

  doc.fillColor('#111814').font('Helvetica-Bold').fontSize(14);
  doc.text(formatNPR(summary.totalSalePaisa), 50, y + 25);
  doc.fillColor('#15803D').text(formatNPR(summary.totalProfitPaisa), 180, y + 25);
  doc.fillColor('#111814').text(String(summary.billCount), 310, y + 25);
  doc.fillColor('#B91C1C').text(formatNPR(summary.totalUdhaarOutstandingPaisa), 410, y + 25);

  doc.font('Helvetica').fontSize(9).fillColor('#334155');
  doc.text(
    `Cash: ${formatNPR(summary.split.Cash)}   |   eSewa: ${formatNPR(summary.split.eSewa)}   |   Khalti: ${formatNPR(summary.split.Khalti)}   |   Udhaar Sale: ${formatNPR(summary.split.Udhaar)}   |   Udhaar Jama Today: ${formatNPR(summary.jamaTodayPaisa)}`,
    50,
    y + 58,
    { width: 495 }
  );

  y += 104;

  // Bills table header
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#111814').text(`Bills Register (${bills.length})`, 36, y);
  y = doc.y + 8;

  doc.rect(36, y, 523, 22).fill('#14532D');
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF');
  doc.text('Bill No', 44, y + 7, { width: 85 });
  doc.text('Time', 132, y + 7, { width: 58 });
  doc.text('Customer & Items', 194, y + 7, { width: 190 });
  doc.text('Pay', 388, y + 7, { width: 52 });
  doc.text('Amount', 442, y + 7, { width: 55, align: 'right' });
  doc.text('Profit', 500, y + 7, { width: 52, align: 'right' });
  y += 26;

  if (bills.length === 0) {
    doc.font('Helvetica').fontSize(10).fillColor('#64748B').text('No bills recorded on this date.', 36, y + 12);
  } else {
    for (const bill of bills) {
      if (y > 750) {
        doc.addPage();
        y = 36;
      }
      const startY = y;
      const itemSummary = bill.items.map((i) => `${i.productName} x${i.qty}`).join(', ');
      const custLabel = bill.customerName ? `${bill.customerName} — ` : '';
      const descText = bill.isCancelled
        ? `[CANCELLED: ${bill.cancelReason}] ${custLabel}${itemSummary}`
        : `${custLabel}${itemSummary}`;

      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(bill.isCancelled ? '#94A3B8' : '#111814');
      doc.text(bill.billNo, 44, startY, { width: 85 });
      doc.font('Helvetica').text(formatNptTimeOnly(bill.createdAt), 132, startY, { width: 58 });
      doc.text(descText, 194, startY, { width: 190 });
      const endY = doc.y;
      doc.text(bill.isCancelled ? 'Cancel' : bill.paymentType, 388, startY, { width: 52 });
      doc.text(formatNPR(bill.totalPaisa, false), 442, startY, { width: 55, align: 'right' });
      doc.text(bill.isCancelled ? '0' : formatNPR(bill.profitPaisa, false), 500, startY, {
        width: 52,
        align: 'right',
      });

      y = Math.max(endY, startY + 14) + 8;
      doc.moveTo(36, y - 4).lineTo(559, y - 4).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
    }
  }

  return pdfToBuffer(doc);
}

export async function buildMonthlyReportPdfBuffer(params: {
  shop: AuthShop;
  summary: {
    nptMonth: string;
    billCount: number;
    totalSalePaisa: number;
    totalProfitPaisa: number;
    split: Record<PaymentType, number>;
    totalUdhaarOutstandingPaisa: number;
    jamaMonthPaisa: number;
    dailyBreakdown: Array<{
      nptDate: string;
      billCount: number;
      totalSalePaisa: number;
      totalProfitPaisa: number;
      cashPaisa: number;
      esewaPaisa: number;
      khaltiPaisa: number;
      udhaarPaisa: number;
    }>;
  };
}): Promise<Buffer> {
  const { shop, summary } = params;
  const doc = new PDFDocument({ size: 'A4', margin: 36 });

  let y = 36;
  const hasLogo = tryEmbedLogo(doc, shop.logo, 36, y);
  const textX = hasLogo ? 94 : 36;

  doc.font('Helvetica-Bold').fontSize(17).fillColor('#14532D').text(shop.name, textX, y);
  doc.font('Helvetica').fontSize(9.5).fillColor('#475569');
  if (shop.address) doc.text(shop.address, textX, doc.y + 2);
  const meta = [shop.phone ? `Tel: ${shop.phone}` : '', shop.pan ? `PAN: ${shop.pan}` : ''].filter(Boolean).join('  |  ');
  if (meta) doc.text(meta, textX, doc.y + 2);

  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#111814')
    .text('MONTHLY HISAAB REPORT', 360, 36, { width: 199, align: 'right' });
  doc
    .font('Helvetica')
    .fontSize(9.5)
    .fillColor('#475569')
    .text(`Month: ${formatNptMonthLabel(summary.nptMonth)}`, 360, 52, { width: 199, align: 'right' });

  y = Math.max(doc.y, 92) + 12;

  doc.roundedRect(36, y, 523, 86, 6).fill('#F8FAFC').stroke('#CBD5E1');
  doc.fillColor('#475569').font('Helvetica').fontSize(8.5);
  doc.text('MONTHLY SALE', 50, y + 12);
  doc.text('MONTHLY PROFIT', 180, y + 12);
  doc.text('TOTAL BILLS', 310, y + 12);
  doc.text('MARKET UDHAAR BAKI', 410, y + 12);

  doc.fillColor('#111814').font('Helvetica-Bold').fontSize(14);
  doc.text(formatNPR(summary.totalSalePaisa), 50, y + 25);
  doc.fillColor('#15803D').text(formatNPR(summary.totalProfitPaisa), 180, y + 25);
  doc.fillColor('#111814').text(String(summary.billCount), 310, y + 25);
  doc.fillColor('#B91C1C').text(formatNPR(summary.totalUdhaarOutstandingPaisa), 410, y + 25);

  doc.font('Helvetica').fontSize(9).fillColor('#334155');
  doc.text(
    `Cash: ${formatNPR(summary.split.Cash)}   |   eSewa: ${formatNPR(summary.split.eSewa)}   |   Khalti: ${formatNPR(summary.split.Khalti)}   |   Udhaar Sale: ${formatNPR(summary.split.Udhaar)}   |   Udhaar Jama: ${formatNPR(summary.jamaMonthPaisa)}`,
    50,
    y + 58,
    { width: 495 }
  );

  y += 104;

  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#111814')
    .text(`Day-wise Breakdown (${summary.dailyBreakdown.length} active days)`, 36, y);
  y = doc.y + 8;

  doc.rect(36, y, 523, 22).fill('#14532D');
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF');
  doc.text('Date', 44, y + 7, { width: 88 });
  doc.text('Bills', 136, y + 7, { width: 40, align: 'right' });
  doc.text('Cash', 184, y + 7, { width: 65, align: 'right' });
  doc.text('Digital', 254, y + 7, { width: 65, align: 'right' });
  doc.text('Udhaar', 324, y + 7, { width: 65, align: 'right' });
  doc.text('Total Sale', 394, y + 7, { width: 78, align: 'right' });
  doc.text('Profit', 476, y + 7, { width: 74, align: 'right' });
  y += 26;

  if (summary.dailyBreakdown.length === 0) {
    doc.font('Helvetica').fontSize(10).fillColor('#64748B').text('No bills recorded in this month.', 36, y + 12);
  } else {
    for (const day of summary.dailyBreakdown) {
      if (y > 760) {
        doc.addPage();
        y = 36;
      }
      const startY = y;
      const digitalPaisa = day.esewaPaisa + day.khaltiPaisa;
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#111814');
      doc.text(formatNptShortDate(day.nptDate), 44, startY, { width: 88 });
      doc.font('Helvetica').text(String(day.billCount), 136, startY, { width: 40, align: 'right' });
      doc.text(formatNPR(day.cashPaisa, false), 184, startY, { width: 65, align: 'right' });
      doc.text(formatNPR(digitalPaisa, false), 254, startY, { width: 65, align: 'right' });
      doc.text(formatNPR(day.udhaarPaisa, false), 324, startY, { width: 65, align: 'right' });
      doc.font('Helvetica-Bold').text(formatNPR(day.totalSalePaisa, false), 394, startY, { width: 78, align: 'right' });
      doc.fillColor('#15803D').text(formatNPR(day.totalProfitPaisa, false), 476, startY, {
        width: 74,
        align: 'right',
      });
      y = startY + 20;
      doc.moveTo(36, y - 4).lineTo(559, y - 4).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
    }
  }

  return pdfToBuffer(doc);
}

