import type { BillDTO, DailyReportDTO, MonthlyReportDTO, ShopDTO } from './api';
import { formatNPR, resolveBillPaymentState } from './money';
import { formatNptDateTime, formatNptMonthLabel, formatNptShortDate } from './timezone';

function escapeHtml(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function printHtmlDocument(title: string, bodyHtml: string): void {
  if (typeof document === 'undefined') return;
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; color: #111814; margin: 0; padding: 20px; font-size: 13px; line-height: 1.45; }
    .sheet { max-width: 680px; margin: 0 auto; }
    .center { text-align: center; }
    .muted { color: #4B554E; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
    h1 { margin: 0 0 4px; font-size: 20px; }
    h2 { margin: 16px 0 8px; font-size: 14px; border-bottom: 1px solid #d4d4d0; padding-bottom: 4px; }
    .divider { border-top: 1px dashed #9ca3af; margin: 12px 0; }
    .meta { display: flex; justify-content: space-between; margin: 3px 0; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { padding: 6px 4px; border-bottom: 1px solid #e5e7eb; text-align: left; font-size: 12px; }
    th.num, td.num { text-align: right; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin: 12px 0; }
    .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 10px 0; }
    .box { border: 1px solid #d4d4d0; border-radius: 8px; padding: 8px 10px; }
    .label { font-size: 11px; color: #4B554E; }
    .val { font-size: 16px; font-weight: 800; margin-top: 2px; }
    .total-row { display: flex; justify-content: space-between; font-size: 16px; font-weight: 800; margin-top: 8px; }
    .cancelled { color: #DC2626; font-weight: 700; margin: 8px 0; }
    @media print { body { padding: 8px; } }
  </style>
</head>
<body>
  <div class="sheet">${bodyHtml}</div>
</body>
</html>`;

  document.body.appendChild(iframe);
  const win = iframe.contentWindow;
  if (!win) {
    iframe.remove();
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();

  window.setTimeout(() => {
    try {
      win.focus();
      win.print();
    } finally {
      window.setTimeout(() => iframe.remove(), 1200);
    }
  }, 150);
}

export function printBillInvoice(shop: Pick<ShopDTO, 'name' | 'address' | 'phone' | 'pan'>, bill: BillDTO): void {
  const items = bill.items ?? [];
  const rows = items
    .map(
      (it) => `<tr>
        <td>${escapeHtml(it.productName)}</td>
        <td class="num mono">${it.qty} ${escapeHtml(it.unit)}</td>
        <td class="num mono">${escapeHtml(formatNPR(it.ratePaisa, false))}</td>
        <td class="num mono"><strong>${escapeHtml(formatNPR(it.amountPaisa, false))}</strong></td>
      </tr>`
    )
    .join('');

  const body = `
    <div class="center">
      <h1>${escapeHtml(shop.name)}</h1>
      ${shop.address ? `<div class="muted">${escapeHtml(shop.address)}</div>` : ''}
      <div class="muted mono">${escapeHtml([shop.phone ? `Tel: ${shop.phone}` : '', shop.pan ? `PAN: ${shop.pan}` : ''].filter(Boolean).join(' · '))}</div>
    </div>
    <div class="divider"></div>
    <div class="meta"><span class="muted">Bill No:</span><strong class="mono">${escapeHtml(bill.billNo)}</strong></div>
    <div class="meta"><span class="muted">Date:</span><span>${escapeHtml(formatNptDateTime(bill.createdAt))}</span></div>
    <div class="meta"><span class="muted">Payment:</span><strong>${escapeHtml(bill.paymentType)}</strong></div>
    ${bill.customerName || bill.customerMobile ? `<div class="meta"><span class="muted">Customer:</span><span>${escapeHtml([bill.customerName, bill.customerMobile].filter(Boolean).join(' · '))}</span></div>` : ''}
    ${bill.isCancelled ? `<div class="cancelled">CANCELLED: ${escapeHtml(bill.cancelReason || 'Cancelled')}</div>` : ''}
    <table>
      <thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="total-row">
      <span>Total</span>
      <span class="mono">${escapeHtml(formatNPR(bill.totalPaisa))}</span>
    </div>
    ${(() => {
      const ps = resolveBillPaymentState(bill);
      if (!ps.hasPartialHistory || bill.isCancelled) return '';
      return `
        <div class="meta" style="margin-top:6px;"><span class="muted">Paid (${escapeHtml(ps.paidVia)}):</span><strong class="mono">${escapeHtml(formatNPR(ps.paidPaisa))}</strong></div>
        <div class="meta"><span class="muted">${ps.duePaisa > 0 ? 'Udhaar Baki:' : 'Status:'}</span><strong class="mono" style="color:${ps.duePaisa > 0 ? '#DC2626' : '#15803D'};">${escapeHtml(ps.duePaisa > 0 ? formatNPR(ps.duePaisa) : 'Paid in Full')}</strong></div>
      `;
    })()}
    <div class="divider"></div>
    <div class="center muted" style="font-size:11px;">Thank you for shopping with ${escapeHtml(shop.name)}</div>
  `;
  printHtmlDocument(`Bill-${bill.billNo}`, body);
}

export function printDailyReport(
  shop: Pick<ShopDTO, 'name' | 'address' | 'phone' | 'pan'>,
  report: Omit<DailyReportDTO, 'bills'> & { bills?: BillDTO[] }
): void {
  const billRows = (report.bills ?? [])
    .map(
      (b) => `<tr>
        <td class="mono">${escapeHtml(b.billNo)}</td>
        <td>${escapeHtml(b.paymentType)}${b.isCancelled ? ' (Cancelled)' : ''}</td>
        <td>${escapeHtml(b.customerName || '-')}</td>
        <td class="num mono">${escapeHtml(formatNPR(b.totalPaisa))}</td>
        <td class="num mono">${escapeHtml(formatNPR(b.profitPaisa))}</td>
      </tr>`
    )
    .join('');

  const body = `
    <div class="center">
      <h1>${escapeHtml(shop.name)}</h1>
      <div class="muted">Daily Report — ${escapeHtml(formatNptShortDate(report.nptDate))}</div>
    </div>
    <div class="grid">
      <div class="box"><div class="label">Total Sale (${report.billCount} bills)</div><div class="val mono">${escapeHtml(formatNPR(report.totalSalePaisa))}</div></div>
      <div class="box"><div class="label">Total Profit</div><div class="val mono">${escapeHtml(formatNPR(report.totalProfitPaisa))}</div></div>
    </div>
    <div class="grid-4">
      <div class="box"><div class="label">Cash</div><div class="mono"><strong>${escapeHtml(formatNPR(report.split.Cash))}</strong></div></div>
      <div class="box"><div class="label">eSewa</div><div class="mono"><strong>${escapeHtml(formatNPR(report.split.eSewa))}</strong></div></div>
      <div class="box"><div class="label">Khalti</div><div class="mono"><strong>${escapeHtml(formatNPR(report.split.Khalti))}</strong></div></div>
      <div class="box"><div class="label">Udhaar</div><div class="mono"><strong>${escapeHtml(formatNPR(report.split.Udhaar))}</strong></div></div>
    </div>
    ${billRows ? `<h2>Bills</h2><table><thead><tr><th>Bill No</th><th>Payment</th><th>Customer</th><th class="num">Total</th><th class="num">Profit</th></tr></thead><tbody>${billRows}</tbody></table>` : ''}
  `;
  printHtmlDocument(`Daily-Report-${report.nptDate}`, body);
}

export function printMonthlyReport(
  shop: Pick<ShopDTO, 'name' | 'address' | 'phone' | 'pan'>,
  report: MonthlyReportDTO
): void {
  const dayRows = report.dailyBreakdown
    .map(
      (d) => `<tr>
        <td>${escapeHtml(formatNptShortDate(d.nptDate))}</td>
        <td class="num mono">${d.billCount}</td>
        <td class="num mono">${escapeHtml(formatNPR(d.totalSalePaisa))}</td>
        <td class="num mono">${escapeHtml(formatNPR(d.totalProfitPaisa))}</td>
      </tr>`
    )
    .join('');

  const body = `
    <div class="center">
      <h1>${escapeHtml(shop.name)}</h1>
      <div class="muted">Monthly Report — ${escapeHtml(formatNptMonthLabel(report.nptMonth))}</div>
    </div>
    <div class="grid">
      <div class="box"><div class="label">Monthly Sale (${report.billCount} bills)</div><div class="val mono">${escapeHtml(formatNPR(report.totalSalePaisa))}</div></div>
      <div class="box"><div class="label">Monthly Profit</div><div class="val mono">${escapeHtml(formatNPR(report.totalProfitPaisa))}</div></div>
    </div>
    <div class="grid-4">
      <div class="box"><div class="label">Cash</div><div class="mono"><strong>${escapeHtml(formatNPR(report.split.Cash))}</strong></div></div>
      <div class="box"><div class="label">eSewa</div><div class="mono"><strong>${escapeHtml(formatNPR(report.split.eSewa))}</strong></div></div>
      <div class="box"><div class="label">Khalti</div><div class="mono"><strong>${escapeHtml(formatNPR(report.split.Khalti))}</strong></div></div>
      <div class="box"><div class="label">Udhaar</div><div class="mono"><strong>${escapeHtml(formatNPR(report.split.Udhaar))}</strong></div></div>
    </div>
    ${dayRows ? `<h2>Day-wise Breakdown</h2><table><thead><tr><th>Date</th><th class="num">Bills</th><th class="num">Sale</th><th class="num">Profit</th></tr></thead><tbody>${dayRows}</tbody></table>` : ''}
  `;
  printHtmlDocument(`Monthly-Report-${report.nptMonth}`, body);
}
