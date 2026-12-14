import { api } from '../api.js';
import {
  escapeHtml,
  formatCft,
  formatDim,
  formatINR,
  woodTypeBadge,
} from '../format.js';
import { t } from '../i18n.js';
import { openEditMeasurementModal, showToast } from '../components/modal.js';
import { openBillPreviewModal } from '../components/billPreview.js';

export async function renderAllMeasurements(container, { navigate, editBillInWorkspace }) {
  const filters = {
    search: '',
    woodType: 'all',
    dateFrom: '',
    dateTo: '',
  };

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${escapeHtml(t('allMeasTitle'))}</h3>
          <p class="card-subtitle">${escapeHtml(t('allMeasSub'))}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-secondary btn-sm" id="am-add-round">${escapeHtml(t('qaAddRound'))}</button>
          <button class="btn btn-wood btn-sm" id="am-add-rect">${escapeHtml(t('qaAddRect'))}</button>
        </div>
      </div>

      <div class="filter-bar">
        <div class="field">
          <label>${escapeHtml(t('lblSearchRecords'))}</label>
          <input type="text" id="am-search" placeholder="${escapeHtml(t('searchAllPlaceholder'))}" />
        </div>
        <div class="field field-sm">
          <label>${escapeHtml(t('lblWoodTypeFilter'))}</label>
          <select id="am-type">
            <option value="all">${escapeHtml(t('optAllTypes'))}</option>
            <option value="round">${escapeHtml(t('woodTypeRound'))}</option>
            <option value="rectangular">${escapeHtml(t('woodTypeRect'))}</option>
          </select>
        </div>
        <div class="field field-sm">
          <label>${escapeHtml(t('lblFromDate'))}</label>
          <input type="date" id="am-from" />
        </div>
        <div class="field field-sm">
          <label>${escapeHtml(t('lblToDate'))}</label>
          <input type="date" id="am-to" />
        </div>
        <button class="btn btn-outline btn-sm" id="am-reset">${escapeHtml(t('reset'))}</button>
      </div>

      <div id="am-summary-bar" class="preview-strip" style="margin-top:0;margin-bottom:14px;"></div>
      <div id="am-table-wrap">${escapeHtml(t('loading'))}</div>
    </div>
  `;

  const loadAndRender = async () => {
    try {
      const rows = await api.listMeasurements(filters);
      let roundCft = 0;
      let rectCft = 0;
      let totalQty = 0;
      let totalVal = 0;
      for (const r of rows) {
        totalQty += r.quantity;
        totalVal += r.totalAmount;
        if (r.woodType === 'round') roundCft += r.totalCft;
        else rectCft += r.totalCft;
      }

      container.querySelector('#am-summary-bar').innerHTML = `
        <div class="preview-metrics">
          <div class="preview-metric"><span>${escapeHtml(t('entriesCount'))}</span><strong>${rows.length}</strong></div>
          <div class="preview-metric"><span>${escapeHtml(t('totalQuantity'))}</span><strong>${totalQty}</strong></div>
          <div class="preview-metric"><span>${escapeHtml(t('totalRoundCft'))}</span><strong>${formatCft(roundCft)}</strong></div>
          <div class="preview-metric"><span>${escapeHtml(t('totalRectCft'))}</span><strong>${formatCft(rectCft)}</strong></div>
          <div class="preview-metric"><span>${escapeHtml(t('totalCft'))}</span><strong>${formatCft(roundCft + rectCft)}</strong></div>
          <div class="preview-metric"><span>${escapeHtml(t('lblTotalValue'))}</span><strong>${formatINR(totalVal)}</strong></div>
        </div>
      `;

      const wrap = container.querySelector('#am-table-wrap');
      if (rows.length === 0) {
        wrap.innerHTML = `
          <div class="empty-state">
            <h4>${escapeHtml(t('noMatchingMeas'))}</h4>
            <p>${escapeHtml(t('noMatchingMeasHint'))}</p>
          </div>
        `;
        return;
      }

      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('lblBillDate'))} / ${escapeHtml(t('thBillNo'))}</th>
                <th>${escapeHtml(t('thWoodType'))}</th>
                <th>${escapeHtml(t('thWoodName'))}</th>
                <th>${escapeHtml(t('thCustomer'))}</th>
                <th class="num">${escapeHtml(t('thLength'))}</th>
                <th class="num">${escapeHtml(t('thGheraWidth'))}</th>
                <th class="num">${escapeHtml(t('thHeight'))}</th>
                <th class="num">${escapeHtml(t('thQty'))}</th>
                <th class="num">${escapeHtml(t('thCftPiece'))}</th>
                <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                <th class="num">${escapeHtml(t('thRateCft'))}</th>
                <th class="num">${escapeHtml(t('thAmount'))}</th>
                <th class="num">${escapeHtml(t('actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map((m) => {
                  const isRound = m.woodType === 'round';
                  return `
                    <tr>
                      <td>
                        <div>${escapeHtml(m.measurementDate)}</div>
                        ${
                          m.billId
                            ? `<button class="btn btn-outline btn-xs am-bill-link" data-bill-id="${m.billId}" style="margin-top:2px;">#${escapeHtml(m.billNumber)}</button>`
                            : `<span style="font-size:11px;color:#64748B;">${escapeHtml(t('standalone'))}</span>`
                        }
                      </td>
                      <td>${woodTypeBadge(m.woodType)}</td>
                      <td><strong>${escapeHtml(m.woodName)}</strong></td>
                      <td>
                        ${m.customerName ? escapeHtml(m.customerName) : '<span class="cell-na">—</span>'}
                        ${m.customerMobile ? `<div style="font-size:11px;color:#64748B;">${escapeHtml(m.customerMobile)}</div>` : ''}
                      </td>
                      <td class="num">${formatDim(m.lengthInches)}"</td>
                      <td class="num">
                        ${
                          isRound
                            ? `${formatDim(m.circumferenceInches)}" <small style="color:#16A36A;">${escapeHtml(t('gheraShort'))}</small>`
                            : `${formatDim(m.widthInches)}" <small style="color:#8B5E3C;">${escapeHtml(t('widthShort'))}</small>`
                        }
                      </td>
                      <td class="num">${isRound ? '<span class="cell-na">—</span>' : `${formatDim(m.heightInches)}"`}</td>
                      <td class="num">${m.quantity}</td>
                      <td class="num">${formatCft(m.cftPerPiece)}</td>
                      <td class="num"><strong>${formatCft(m.totalCft)}</strong></td>
                      <td class="num">${formatINR(m.ratePerCft)}</td>
                      <td class="num"><strong>${formatINR(m.totalAmount)}</strong></td>
                      <td class="num">
                        <div class="row-actions">
                          <button class="btn btn-outline btn-xs am-edit" data-id="${m.id}">${escapeHtml(t('edit'))}</button>
                          <button class="btn btn-danger btn-xs am-del" data-id="${m.id}">${escapeHtml(t('delete'))}</button>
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

      wrap.querySelectorAll('.am-bill-link').forEach((btn) => {
        btn.onclick = () =>
          openBillPreviewModal(Number(btn.dataset.billId), {
            onEditBill: editBillInWorkspace,
          });
      });

      wrap.querySelectorAll('.am-edit').forEach((btn) => {
        btn.onclick = () => {
          const item = rows.find((r) => r.id === Number(btn.dataset.id));
          if (item) openEditMeasurementModal(item, loadAndRender);
        };
      });

      wrap.querySelectorAll('.am-del').forEach((btn) => {
        btn.onclick = async () => {
          const item = rows.find((r) => r.id === Number(btn.dataset.id));
          if (!item) return;
          const msg = item.billId
            ? `Delete "${item.woodName}"? Linked Bill #${item.billNumber} totals will be recalculated.`
            : `Delete measurement "${item.woodName}"?`;
          if (!window.confirm(msg)) return;
          try {
            await api.deleteMeasurement(item.id);
            showToast('Measurement deleted');
            loadAndRender();
          } catch (err) {
            showToast(err.message, 'error');
          }
        };
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  container.querySelector('#am-add-round').onclick = () =>
    navigate('new-measurement', { woodType: 'round' });
  container.querySelector('#am-add-rect').onclick = () =>
    navigate('new-measurement', { woodType: 'rectangular' });

  const searchInp = container.querySelector('#am-search');
  const typeSel = container.querySelector('#am-type');
  const fromInp = container.querySelector('#am-from');
  const toInp = container.querySelector('#am-to');

  searchInp.oninput = () => {
    filters.search = searchInp.value;
    loadAndRender();
  };
  typeSel.onchange = () => {
    filters.woodType = typeSel.value;
    loadAndRender();
  };
  fromInp.onchange = () => {
    filters.dateFrom = fromInp.value;
    loadAndRender();
  };
  toInp.onchange = () => {
    filters.dateTo = toInp.value;
    loadAndRender();
  };
  container.querySelector('#am-reset').onclick = () => {
    filters.search = '';
    filters.woodType = 'all';
    filters.dateFrom = '';
    filters.dateTo = '';
    searchInp.value = '';
    typeSel.value = 'all';
    fromInp.value = '';
    toInp.value = '';
    loadAndRender();
  };

  loadAndRender();
}
