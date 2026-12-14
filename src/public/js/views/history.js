import { api } from '../api.js';
import {
  escapeHtml,
  formatCft,
  formatDim,
  formatINR,
  woodTypeBadge,
  billStatusBadge,
} from '../format.js';
import { t } from '../i18n.js';
import { openEditMeasurementModal, showToast } from '../components/modal.js';
import { openBillPreviewModal } from '../components/billPreview.js';

export async function renderHistory(container, { editBillInWorkspace }) {
  let activeMode = 'measurements'; // 'measurements' | 'bills'
  const filters = {
    customerName: '',
    mobile: '',
    woodType: 'all',
    dateFrom: '',
    dateTo: '',
  };

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${escapeHtml(t('histTitle'))}</h3>
          <p class="card-subtitle">${escapeHtml(t('histSub'))}</p>
        </div>
        <div class="tabs">
          <button class="tab-btn active" id="hist-tab-meas">${escapeHtml(t('tabMeasRecords'))}</button>
          <button class="tab-btn" id="hist-tab-bills">${escapeHtml(t('tabSavedBills'))}</button>
        </div>
      </div>

      <div class="filter-bar">
        <div class="field">
          <label>${escapeHtml(t('lblCustName'))}</label>
          <input type="text" id="h-cust" placeholder="${escapeHtml(t('phSearchCustName'))}" />
        </div>
        <div class="field field-sm">
          <label>${escapeHtml(t('lblMobile'))}</label>
          <input type="text" id="h-mobile" placeholder="${escapeHtml(t('phSearchMobile'))}" />
        </div>
        <div class="field field-sm" id="h-type-wrap">
          <label>${escapeHtml(t('lblWoodTypeFilter'))}</label>
          <select id="h-type">
            <option value="all">${escapeHtml(t('optAllTypes'))}</option>
            <option value="round">${escapeHtml(t('woodTypeRound'))}</option>
            <option value="rectangular">${escapeHtml(t('woodTypeRect'))}</option>
          </select>
        </div>
        <div class="field field-sm">
          <label>${escapeHtml(t('lblFromDate'))}</label>
          <input type="date" id="h-from" />
        </div>
        <div class="field field-sm">
          <label>${escapeHtml(t('lblToDate'))}</label>
          <input type="date" id="h-to" />
        </div>
        <button class="btn btn-outline btn-sm" id="h-reset">${escapeHtml(t('reset'))}</button>
      </div>

      <div id="hist-content">${escapeHtml(t('loading'))}</div>
    </div>
  `;

  const loadContent = async () => {
    const contentEl = container.querySelector('#hist-content');
    container.querySelector('#h-type-wrap').style.display =
      activeMode === 'measurements' ? '' : 'none';

    try {
      if (activeMode === 'measurements') {
        const rows = await api.listMeasurements(filters);
        if (rows.length === 0) {
          contentEl.innerHTML = `
            <div class="empty-state">
              <h4>${escapeHtml(t('noHistFound'))}</h4>
              <p>${escapeHtml(t('noHistHint'))}</p>
            </div>
          `;
          return;
        }

        contentEl.innerHTML = `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>${escapeHtml(t('lblBillDate'))}</th>
                  <th>${escapeHtml(t('thCustomer'))}</th>
                  <th>${escapeHtml(t('thBillNo'))}</th>
                  <th>${escapeHtml(t('thWoodType'))}</th>
                  <th>${escapeHtml(t('thWoodName'))}</th>
                  <th class="num">${escapeHtml(t('thLength'))}</th>
                  <th class="num">${escapeHtml(t('thGheraWidth'))}</th>
                  <th class="num">${escapeHtml(t('thHeight'))}</th>
                  <th class="num">${escapeHtml(t('thQty'))}</th>
                  <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                  <th class="num">${escapeHtml(t('thTotalAmt'))}</th>
                  <th class="num">${escapeHtml(t('actions'))}</th>
                </tr>
              </thead>
              <tbody>
                ${rows
                  .map((m) => {
                    const isRound = m.woodType === 'round';
                    return `
                      <tr>
                        <td>${escapeHtml(m.measurementDate)}</td>
                        <td>
                          <strong>${escapeHtml(m.customerName || '—')}</strong>
                          ${m.customerMobile ? `<div style="font-size:11.5px;color:#64748B;">${escapeHtml(m.customerMobile)}</div>` : ''}
                        </td>
                        <td>
                          ${
                            m.billId
                              ? `<button class="btn btn-outline btn-xs h-view-bill" data-bill-id="${m.billId}">#${escapeHtml(m.billNumber)}</button>`
                              : '<span class="cell-na">—</span>'
                          }
                        </td>
                        <td>${woodTypeBadge(m.woodType)}</td>
                        <td><strong>${escapeHtml(m.woodName)}</strong></td>
                        <td class="num">${formatDim(m.lengthInches)}"</td>
                        <td class="num">${isRound ? `${formatDim(m.circumferenceInches)}" (${escapeHtml(t('gheraShort'))})` : `${formatDim(m.widthInches)}" (${escapeHtml(t('widthShort'))})`}</td>
                        <td class="num">${isRound ? '<span class="cell-na">—</span>' : `${formatDim(m.heightInches)}"`}</td>
                        <td class="num">${m.quantity}</td>
                        <td class="num"><strong>${formatCft(m.totalCft)}</strong></td>
                        <td class="num"><strong>${formatINR(m.totalAmount)}</strong></td>
                        <td class="num">
                          <div class="row-actions">
                            <button class="btn btn-outline btn-xs h-edit-meas" data-id="${m.id}">${escapeHtml(t('edit'))}</button>
                            <button class="btn btn-danger btn-xs h-del-meas" data-id="${m.id}">${escapeHtml(t('delete'))}</button>
                          </div>
                        </td>
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        `;

        contentEl.querySelectorAll('.h-view-bill').forEach((btn) => {
          btn.onclick = () =>
            openBillPreviewModal(Number(btn.dataset.billId), {
              onEditBill: editBillInWorkspace,
            });
        });

        contentEl.querySelectorAll('.h-edit-meas').forEach((btn) => {
          btn.onclick = () => {
            const m = rows.find((r) => r.id === Number(btn.dataset.id));
            if (m) openEditMeasurementModal(m, loadContent);
          };
        });

        contentEl.querySelectorAll('.h-del-meas').forEach((btn) => {
          btn.onclick = async () => {
            const m = rows.find((r) => r.id === Number(btn.dataset.id));
            if (!m) return;
            const msg = m.billId
              ? `Delete "${m.woodName}"? Linked Bill #${m.billNumber} will recalculate automatically.`
              : `Delete measurement "${m.woodName}"?`;
            if (!window.confirm(msg)) return;
            try {
              await api.deleteMeasurement(m.id);
              showToast('Record deleted and totals recalculated');
              loadContent();
            } catch (err) {
              showToast(err.message, 'error');
            }
          };
        });
      } else {
        const searchTerm = [filters.customerName, filters.mobile].filter(Boolean).join(' ').trim();
        const bills = await api.listBills({
          search: searchTerm,
          dateFrom: filters.dateFrom,
          dateTo: filters.dateTo,
        });

        if (bills.length === 0) {
          contentEl.innerHTML = `
            <div class="empty-state">
              <h4>${escapeHtml(t('noBillsYet'))}</h4>
              <p>${escapeHtml(t('noHistHint'))}</p>
            </div>
          `;
          return;
        }

        contentEl.innerHTML = `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>${escapeHtml(t('thBillNo'))}</th>
                  <th>${escapeHtml(t('lblBillDate'))}</th>
                  <th>${escapeHtml(t('thCustomer'))}</th>
                  <th class="num">${escapeHtml(t('entriesCount'))} / ${escapeHtml(t('thQty'))}</th>
                  <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                  <th class="num">${escapeHtml(t('finalAmount'))}</th>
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
                    <td class="num"><strong>${formatCft(b.totalCft)}</strong></td>
                    <td class="num"><strong>${formatINR(b.finalAmount)}</strong></td>
                    <td class="num">${formatINR(b.remainingBalance)}</td>
                    <td>${billStatusBadge(b.status)}</td>
                    <td class="num">
                      <div class="row-actions">
                        <button class="btn btn-primary btn-xs hb-view" data-id="${b.id}">${escapeHtml(t('view'))}</button>
                        <button class="btn btn-outline btn-xs hb-edit" data-id="${b.id}">${escapeHtml(t('edit'))}</button>
                        <button class="btn btn-danger btn-xs hb-del" data-id="${b.id}">${escapeHtml(t('delete'))}</button>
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

        contentEl.querySelectorAll('.hb-view').forEach((btn) => {
          btn.onclick = () =>
            openBillPreviewModal(Number(btn.dataset.id), {
              onEditBill: editBillInWorkspace,
            });
        });

        contentEl.querySelectorAll('.hb-edit').forEach((btn) => {
          btn.onclick = async () => {
            const bill = await api.getBill(Number(btn.dataset.id));
            editBillInWorkspace(bill);
          };
        });

        contentEl.querySelectorAll('.hb-del').forEach((btn) => {
          btn.onclick = async () => {
            const b = bills.find((x) => x.id === Number(btn.dataset.id));
            if (!b) return;
            if (!window.confirm(`Delete Bill #${b.billNumber}?`)) return;
            await api.deleteBill(b.id);
            showToast(`Bill #${b.billNumber} deleted`);
            loadContent();
          };
        });
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const tabMeas = container.querySelector('#hist-tab-meas');
  const tabBills = container.querySelector('#hist-tab-bills');
  tabMeas.onclick = () => {
    activeMode = 'measurements';
    tabMeas.classList.add('active');
    tabBills.classList.remove('active');
    loadContent();
  };
  tabBills.onclick = () => {
    activeMode = 'bills';
    tabBills.classList.add('active');
    tabMeas.classList.remove('active');
    loadContent();
  };

  const cInp = container.querySelector('#h-cust');
  const mInp = container.querySelector('#h-mobile');
  const tSel = container.querySelector('#h-type');
  const fInp = container.querySelector('#h-from');
  const toInp = container.querySelector('#h-to');

  cInp.oninput = () => {
    filters.customerName = cInp.value;
    loadContent();
  };
  mInp.oninput = () => {
    filters.mobile = mInp.value;
    loadContent();
  };
  tSel.onchange = () => {
    filters.woodType = tSel.value;
    loadContent();
  };
  fInp.onchange = () => {
    filters.dateFrom = fInp.value;
    loadContent();
  };
  toInp.onchange = () => {
    filters.dateTo = toInp.value;
    loadContent();
  };
  container.querySelector('#h-reset').onclick = () => {
    filters.customerName = '';
    filters.mobile = '';
    filters.woodType = 'all';
    filters.dateFrom = '';
    filters.dateTo = '';
    cInp.value = '';
    mInp.value = '';
    tSel.value = 'all';
    fInp.value = '';
    toInp.value = '';
    loadContent();
  };

  loadContent();
}
