import { api } from '../api.js';
import {
  escapeHtml,
  formatCft,
  formatDim,
  formatINR,
  billStatusBadge,
} from '../format.js';
import { t } from '../i18n.js';
import { openModal, showToast } from './modal.js';

export function buildInvoiceHtml(bill, settings) {
  const items = bill.items || [];
  const roundItems = items.filter((i) => i.woodType === 'round');
  const rectItems = items.filter((i) => i.woodType === 'rectangular');

  const contactMeta = [
    settings.businessAddress,
    settings.businessPhone ? `Ph: ${settings.businessPhone}` : '',
    settings.businessGstin ? `GSTIN: ${settings.businessGstin}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  return `
    <div class="invoice-box">
      <div class="invoice-banner">
        <div>
          <h3>${escapeHtml(settings.businessName || 'WoodMeter Timber Mart')}</h3>
          <p>${escapeHtml(contactMeta || 'Timber Measurement & Billing Invoice')}</p>
        </div>
        <div style="text-align:right;">
          <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#F5B82E;font-weight:700;">${escapeHtml(t('invoiceLabel'))}</div>
          <div style="font-size:18px;font-weight:800;">#${escapeHtml(bill.billNumber)}</div>
          <div style="font-size:12px;opacity:0.9;">${escapeHtml(t('lblBillDate'))}: ${escapeHtml(bill.billDate)}</div>
        </div>
      </div>

      <div class="invoice-meta-grid">
        <div>
          <div style="font-size:11px;font-weight:700;color:#64748B;text-transform:uppercase;">${escapeHtml(t('billTo'))}</div>
          <div style="font-size:15px;font-weight:700;margin-top:2px;">${escapeHtml(bill.customerName || t('walkInCust'))}</div>
          ${
            bill.customerMobile
              ? `<div style="font-size:12.5px;color:#475569;">${escapeHtml(t('lblMobile'))}: ${escapeHtml(bill.customerMobile)}</div>`
              : ''
          }
          ${
            bill.customerAddress
              ? `<div style="font-size:12.5px;color:#475569;">${escapeHtml(t('lblAddress'))}: ${escapeHtml(bill.customerAddress)}</div>`
              : ''
          }
        </div>
        <div style="text-align:right;">
          <div style="font-size:11px;font-weight:700;color:#64748B;text-transform:uppercase;margin-bottom:4px;">${escapeHtml(t('paymentStatus'))}</div>
          ${billStatusBadge(bill.status)}
          <div style="font-size:12px;color:#64748B;margin-top:6px;">
            ${escapeHtml(t('entriesCount'))}: <strong>${bill.totalPieces}</strong> &bull; ${escapeHtml(t('totalQuantity'))}: <strong>${bill.totalQuantity}</strong>
          </div>
        </div>
      </div>

      ${
        roundItems.length > 0
          ? `
        <div class="invoice-section">
          <h4>${escapeHtml(t('roundMeasHeading'))}</h4>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>${escapeHtml(t('thWoodName'))}</th>
                  <th class="num">${escapeHtml(t('thLength'))}</th>
                  <th class="num">${escapeHtml(t('gheraShort'))}</th>
                  <th class="num">${escapeHtml(t('thQty'))}</th>
                  <th class="num">${escapeHtml(t('thCftPiece'))}</th>
                  <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                  <th class="num">${escapeHtml(t('thRateCft'))}</th>
                  <th class="num">${escapeHtml(t('thAmount'))}</th>
                </tr>
              </thead>
              <tbody>
                ${roundItems
                  .map(
                    (it, idx) => `
                  <tr>
                    <td>${idx + 1}</td>
                    <td><strong>${escapeHtml(it.woodName)}</strong></td>
                    <td class="num">${formatDim(it.lengthInches)}"</td>
                    <td class="num">${formatDim(it.circumferenceInches)}"</td>
                    <td class="num">${it.quantity}</td>
                    <td class="num">${formatCft(it.cftPerPiece)}</td>
                    <td class="num"><strong>${formatCft(it.totalCft)}</strong></td>
                    <td class="num">${formatINR(it.ratePerCft)}</td>
                    <td class="num"><strong>${formatINR(it.totalAmount)}</strong></td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      `
          : ''
      }

      ${
        rectItems.length > 0
          ? `
        <div class="invoice-section" style="padding-top:${roundItems.length > 0 ? '4px' : '16px'};">
          <h4 style="color:#8B5E3C;">${escapeHtml(t('rectMeasHeading'))}</h4>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>${escapeHtml(t('thWoodName'))}</th>
                  <th class="num">${escapeHtml(t('thLength'))}</th>
                  <th class="num">${escapeHtml(t('widthShort'))}</th>
                  <th class="num">${escapeHtml(t('thHeight'))}</th>
                  <th class="num">${escapeHtml(t('thQty'))}</th>
                  <th class="num">${escapeHtml(t('thCftPiece'))}</th>
                  <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                  <th class="num">${escapeHtml(t('thRateCft'))}</th>
                  <th class="num">${escapeHtml(t('thAmount'))}</th>
                </tr>
              </thead>
              <tbody>
                ${rectItems
                  .map(
                    (it, idx) => `
                  <tr>
                    <td>${idx + 1}</td>
                    <td><strong>${escapeHtml(it.woodName)}</strong></td>
                    <td class="num">${formatDim(it.lengthInches)}"</td>
                    <td class="num">${formatDim(it.widthInches)}"</td>
                    <td class="num">${formatDim(it.heightInches)}"</td>
                    <td class="num">${it.quantity}</td>
                    <td class="num">${formatCft(it.cftPerPiece)}</td>
                    <td class="num"><strong>${formatCft(it.totalCft)}</strong></td>
                    <td class="num">${formatINR(it.ratePerCft)}</td>
                    <td class="num"><strong>${formatINR(it.totalAmount)}</strong></td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      `
          : ''
      }

      <div class="invoice-totals-grid">
        <div class="highlight-box" style="display:flex;flex-direction:column;gap:6px;">
          <div style="font-size:11.5px;font-weight:700;color:#14532D;text-transform:uppercase;">${escapeHtml(t('volumeSummary'))}</div>
          <div class="summary-row"><span>${escapeHtml(t('totalRoundCft'))}</span><strong class="num">${formatCft(bill.roundCft)} CFT</strong></div>
          <div class="summary-row"><span>${escapeHtml(t('totalRectCft'))}</span><strong class="num">${formatCft(bill.rectCft)} CFT</strong></div>
          <div class="summary-row total" style="margin-top:4px;padding-top:6px;">
            <span>${escapeHtml(t('grandTotalCft'))}</span>
            <span class="num">${formatCft(bill.totalCft)} CFT</span>
          </div>
          ${
            bill.notes || settings.billNotes
              ? `<div style="margin-top:6px;font-size:12px;color:#64748B;">${escapeHtml(bill.notes || settings.billNotes)}</div>`
              : ''
          }
        </div>

        <div style="display:flex;flex-direction:column;gap:6px;">
          <div class="summary-row"><span>${escapeHtml(t('roundAmount'))}</span><span class="num">${formatINR(bill.roundAmount)}</span></div>
          <div class="summary-row"><span>${escapeHtml(t('rectAmount'))}</span><span class="num">${formatINR(bill.rectAmount)}</span></div>
          <div class="summary-row"><span>${escapeHtml(t('subtotal'))}</span><strong class="num">${formatINR(bill.subtotal)}</strong></div>
          <div class="summary-row"><span>${escapeHtml(t('discountLabel'))}</span><span class="num">- ${formatINR(bill.discount)}</span></div>
          <div class="summary-row total"><span>${escapeHtml(t('finalAmount'))}</span><span class="num">${formatINR(bill.finalAmount)}</span></div>
          <div class="summary-row"><span>${escapeHtml(t('advanceLabel'))}</span><span class="num">${formatINR(bill.advancePayment)}</span></div>
          <div class="summary-row balance ${bill.remainingBalance <= 0.005 ? 'settled' : ''}">
            <span>${escapeHtml(t('remainingBalance'))}</span>
            <span class="num">${formatINR(bill.remainingBalance)}</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function buildWhatsAppText(bill, settings) {
  const lines = [
    `*${settings.businessName || 'WoodMeter Timber Mart'}*`,
    `Bill No: *#${bill.billNumber}* | Date: ${bill.billDate}`,
    `Customer: *${bill.customerName || 'Walk-in Customer'}*${bill.customerMobile ? ` (${bill.customerMobile})` : ''}`,
    '',
  ];

  const items = bill.items || [];
  const roundItems = items.filter((i) => i.woodType === 'round');
  const rectItems = items.filter((i) => i.woodType === 'rectangular');

  if (roundItems.length > 0) {
    lines.push('*Round Wood:*');
    roundItems.forEach((it, idx) => {
      lines.push(
        `${idx + 1}. ${it.woodName}: ${formatDim(it.lengthInches)}"L × ${formatDim(it.circumferenceInches)}"G × ${it.quantity}pc = ${formatCft(it.totalCft)} CFT @ ${formatINR(it.ratePerCft)} = ${formatINR(it.totalAmount)}`
      );
    });
    lines.push('');
  }

  if (rectItems.length > 0) {
    lines.push('*Rectangular Wood:*');
    rectItems.forEach((it, idx) => {
      lines.push(
        `${idx + 1}. ${it.woodName}: ${formatDim(it.lengthInches)}"L × ${formatDim(it.widthInches)}"W × ${formatDim(it.heightInches)}"H × ${it.quantity}pc = ${formatCft(it.totalCft)} CFT @ ${formatINR(it.ratePerCft)} = ${formatINR(it.totalAmount)}`
      );
    });
    lines.push('');
  }

  lines.push(`Total Volume: *${formatCft(bill.totalCft)} CFT*`);
  lines.push(`Subtotal: ${formatINR(bill.subtotal)}`);
  if (bill.discount > 0) lines.push(`Discount: -${formatINR(bill.discount)}`);
  lines.push(`Final Amount: *${formatINR(bill.finalAmount)}*`);
  lines.push(`Advance Paid: ${formatINR(bill.advancePayment)}`);
  lines.push(`Remaining Balance: *${formatINR(bill.remainingBalance)}*`);
  return lines.join('\n');
}

export function printBillNow(bill, settings) {
  const printRoot = document.getElementById('print-bill-sheet');
  printRoot.innerHTML = buildInvoiceHtml(bill, settings);
  window.print();
}

export async function openBillPreviewModal(billId, { onEditBill } = {}) {
  try {
    const [bill, settings] = await Promise.all([
      api.getBill(billId),
      api.getSettings(),
    ]);

    openModal({
      title: `${t('invoiceLabel')} #${bill.billNumber}`,
      wide: true,
      html: `
        <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" class="btn btn-primary btn-sm" id="bp-print">${escapeHtml(t('printBillBtn'))}</button>
            <a class="btn btn-outline btn-sm" href="/api/bills/${bill.id}/pdf" target="_blank" rel="noopener">${escapeHtml(t('downloadPdfBtn'))}</a>
            <button type="button" class="btn btn-whatsapp btn-sm" id="bp-whatsapp">${escapeHtml(t('shareWhatsAppBtn'))}</button>
            <button type="button" class="btn btn-outline btn-sm" id="bp-copy-wa">${escapeHtml(t('copySummaryBtn'))}</button>
          </div>
          ${
            onEditBill
              ? `<button type="button" class="btn btn-accent btn-sm" id="bp-edit">${escapeHtml(t('editBillBtn'))}</button>`
              : ''
          }
        </div>
        <div id="bp-invoice-wrap">
          ${buildInvoiceHtml(bill, settings)}
        </div>
      `,
      onReady: ({ bodyEl, close }) => {
        bodyEl.querySelector('#bp-print').onclick = () => printBillNow(bill, settings);

        const waText = buildWhatsAppText(bill, settings);
        bodyEl.querySelector('#bp-whatsapp').onclick = () => {
          const digits = String(bill.customerMobile || '').replace(/\D/g, '');
          const phone = digits.length === 10 ? `91${digits}` : digits;
          const url = phone
            ? `https://wa.me/${phone}?text=${encodeURIComponent(waText)}`
            : `https://wa.me/?text=${encodeURIComponent(waText)}`;
          window.open(url, '_blank', 'noopener');
        };

        bodyEl.querySelector('#bp-copy-wa').onclick = async () => {
          try {
            await navigator.clipboard.writeText(waText);
            showToast('Bill summary copied for WhatsApp');
          } catch {
            showToast('Unable to access clipboard', 'error');
          }
        };

        const editBtn = bodyEl.querySelector('#bp-edit');
        if (editBtn && onEditBill) {
          editBtn.onclick = () => {
            close();
            onEditBill(bill);
          };
        }
      },
    });
  } catch (err) {
    showToast(err.message, 'error');
  }
}
