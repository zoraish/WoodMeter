import { api } from '../api.js';
import {
  escapeHtml,
  formatCft,
  formatINR,
  billStatusBadge,
} from '../format.js';
import { t } from '../i18n.js';
import { openBillPreviewModal } from '../components/billPreview.js';
import { showToast } from '../components/modal.js';

export async function renderBills(container, { navigate, editBillInWorkspace }) {
  const filters = {
    search: '',
    status: 'all',
    dateFrom: '',
    dateTo: '',
  };

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${escapeHtml(t('billsTitle'))}</h3>
          <p class="card-subtitle">${escapeHtml(t('billsSub'))}</p>
        </div>
        <button class="btn btn-primary btn-sm" id="bills-new-btn">${escapeHtml(t('qaNewBill'))}</button>
      </div>

      <div class="filter-bar">
        <div class="field">
          <label>${escapeHtml(t('searchBillsLabel'))}</label>
          <input type="text" id="b-search" placeholder="${escapeHtml(t('searchBillsPh'))}" />
        </div>
        <div class="field field-sm">
          <label>${escapeHtml(t('lblPaymentStatus'))}</label>
          <select id="b-status">
            <option value="all">${escapeHtml(t('optAllStatuses'))}</option>
            <option value="paid">${escapeHtml(t('statusPaid'))}</option>
            <option value="partial">${escapeHtml(t('statusPartial'))}</option>
            <option value="unpaid">${escapeHtml(t('statusUnpaid'))}</option>
          </select>
        </div>
        <div class="field field-sm">
          <label>${escapeHtml(t('lblFromDate'))}</label>
          <input type="date" id="b-from" />
        </div>
        <div class="field field-sm">
          <label>${escapeHtml(t('lblToDate'))}</label>
          <input type="date" id="b-to" />
        </div>
        <button class="btn btn-outline btn-sm" id="b-reset">${escapeHtml(t('reset'))}</button>
      </div>

      <div id="bills-summary-bar" class="preview-strip" style="margin-top:0;margin-bottom:14px;"></div>
      <div id="bills-table-wrap">${escapeHtml(t('loading'))}</div>
    </div>
  `;

  const loadBills = async () => {
    try {
      const bills = await api.listBills(filters);
      let totalCft = 0;
      let totalBilled = 0;
      let totalAdvance = 0;
      let totalBal = 0;
      for (const b of bills) {
        totalCft += b.totalCft;
        totalBilled += b.finalAmount;
        totalAdvance += b.advancePayment;
        totalBal += b.remainingBalance;
      }

      container.querySelector('#bills-summary-bar').innerHTML = `
        <div class="preview-metrics">
          <div class="preview-metric"><span>${escapeHtml(t('thBills'))}</span><strong>${bills.length}</strong></div>
          <div class="preview-metric"><span>${escapeHtml(t('totalCft'))}</span><strong>${formatCft(totalCft)}</strong></div>
          <div class="preview-metric"><span>${escapeHtml(t('lblTotalBilled'))}</span><strong>${formatINR(totalBilled)}</strong></div>
          <div class="preview-metric"><span>${escapeHtml(t('lblAdvancePaid'))}</span><strong>${formatINR(totalAdvance)}</strong></div>
          <div class="preview-metric"><span>${escapeHtml(t('remainingBalance'))}</span><strong>${formatINR(totalBal)}</strong></div>
        </div>
      `;

      const wrap = container.querySelector('#bills-table-wrap');
      if (bills.length === 0) {
        wrap.innerHTML = `
          <div class="empty-state">
            <h4>${escapeHtml(t('noBillsYet'))}</h4>
            <p>${escapeHtml(t('noBillsHint'))}</p>
            <button class="btn btn-primary btn-sm" id="b-empty-create">${escapeHtml(t('qaNewBill'))}</button>
          </div>
        `;
        const btn = wrap.querySelector('#b-empty-create');
        if (btn) btn.onclick = () => navigate('new-measurement', { woodType: 'round', freshBill: true });
        return;
      }

      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('thBillNo'))}</th>
                <th>${escapeHtml(t('lblBillDate'))}</th>
                <th>${escapeHtml(t('thCustomer'))}</th>
                <th class="num">${escapeHtml(t('entriesCount'))} / ${escapeHtml(t('thQty'))}</th>
                <th class="num">${escapeHtml(t('totalRoundCft'))}</th>
                <th class="num">${escapeHtml(t('totalRectCft'))}</th>
                <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                <th class="num">${escapeHtml(t('thFinal'))}</th>
                <th class="num">${escapeHtml(t('lblAdvancePaid'))}</th>
                <th class="num">${escapeHtml(t('remainingBalance'))}</th>
                <th>${escapeHtml(t('thStatus'))}</th>
                <th class="num">${escapeHtml(t('actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${bills
                .map(
                  (b) => `
                <tr>
                  <td><strong>#${escapeHtml(b.billNumber)}</strong></td>
                  <td>${escapeHtml(b.billDate)}</td>
                  <td>
                    <strong>${escapeHtml(b.customerName)}</strong>
                    ${b.customerMobile ? `<div style="font-size:11.5px;color:#64748B;">${escapeHtml(b.customerMobile)}</div>` : ''}
                  </td>
                  <td class="num">${b.totalPieces} / ${b.totalQuantity}</td>
                  <td class="num">${formatCft(b.roundCft)}</td>
                  <td class="num">${formatCft(b.rectCft)}</td>
                  <td class="num"><strong>${formatCft(b.totalCft)}</strong></td>
                  <td class="num"><strong>${formatINR(b.finalAmount)}</strong></td>
                  <td class="num">${formatINR(b.advancePayment)}</td>
                  <td class="num" style="font-weight:700;color:${b.remainingBalance > 0.005 ? '#DC2626' : '#14532D'}">
                    ${formatINR(b.remainingBalance)}
                  </td>
                  <td>${billStatusBadge(b.status)}</td>
                  <td class="num">
                    <div class="row-actions">
                      <button class="btn btn-primary btn-xs b-view" data-id="${b.id}">${escapeHtml(t('viewPrintBtn'))}</button>
                      <button class="btn btn-outline btn-xs b-edit" data-id="${b.id}">${escapeHtml(t('edit'))}</button>
                      <a class="btn btn-outline btn-xs" href="/api/bills/${b.id}/pdf" target="_blank" rel="noopener">PDF</a>
                      <button class="btn btn-danger btn-xs b-del" data-id="${b.id}">${escapeHtml(t('delShort'))}</button>
                    </div>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      wrap.querySelectorAll('.b-view').forEach((btn) => {
        btn.onclick = () =>
          openBillPreviewModal(Number(btn.dataset.id), {
            onEditBill: editBillInWorkspace,
          });
      });

      wrap.querySelectorAll('.b-edit').forEach((btn) => {
        btn.onclick = async () => {
          try {
            const fullBill = await api.getBill(Number(btn.dataset.id));
            editBillInWorkspace(fullBill);
          } catch (err) {
            showToast(err.message, 'error');
          }
        };
      });

      wrap.querySelectorAll('.b-del').forEach((btn) => {
        btn.onclick = async () => {
          const b = bills.find((x) => x.id === Number(btn.dataset.id));
          if (!b) return;
          if (!window.confirm(`Delete Bill #${b.billNumber} and all its measurement items?`)) {
            return;
          }
          try {
            await api.deleteBill(b.id);
            showToast(`Bill #${b.billNumber} deleted`);
            loadBills();
          } catch (err) {
            showToast(err.message, 'error');
          }
        };
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  container.querySelector('#bills-new-btn').onclick = () =>
    navigate('new-measurement', { woodType: 'round', freshBill: true });

  const sInp = container.querySelector('#b-search');
  const stSel = container.querySelector('#b-status');
  const fInp = container.querySelector('#b-from');
  const tInp = container.querySelector('#b-to');

  sInp.oninput = () => {
    filters.search = sInp.value;
    loadBills();
  };
  stSel.onchange = () => {
    filters.status = stSel.value;
    loadBills();
  };
  fInp.onchange = () => {
    filters.dateFrom = fInp.value;
    loadBills();
  };
  tInp.onchange = () => {
    filters.dateTo = tInp.value;
    loadBills();
  };
  container.querySelector('#b-reset').onclick = () => {
    filters.search = '';
    filters.status = 'all';
    filters.dateFrom = '';
    filters.dateTo = '';
    sInp.value = '';
    stSel.value = 'all';
    fInp.value = '';
    tInp.value = '';
    loadBills();
  };

  loadBills();
}
