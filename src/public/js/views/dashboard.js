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
import { renderWoodSplitChart } from '../components/charts.js';
import { openBillPreviewModal } from '../components/billPreview.js';
import { showToast } from '../components/modal.js';

export async function renderDashboard(container, { navigate, editBillInWorkspace }) {
  container.innerHTML = `<div class="card">${escapeHtml(t('loading'))}</div>`;

  try {
    const data = await api.getDashboard();

    container.innerHTML = `
      <div class="quick-actions">
        <button class="btn btn-secondary" data-action="add-round">
          ${escapeHtml(t('qaAddRound'))}
        </button>
        <button class="btn btn-wood" data-action="add-rect">
          ${escapeHtml(t('qaAddRect'))}
        </button>
        <button class="btn btn-primary" data-action="new-meas">
          ${escapeHtml(t('qaNewMeas'))}
        </button>
        <button class="btn btn-accent" data-action="new-bill">
          ${escapeHtml(t('qaNewBill'))}
        </button>
        <button class="btn btn-outline" data-action="view-history">
          ${escapeHtml(t('qaViewHistory'))}
        </button>
      </div>

      <div class="grid grid-6" style="margin-bottom:18px;">
        <div class="kpi-card">
          <span class="kpi-label">${escapeHtml(t('kpiTotalRecords'))}</span>
          <strong class="kpi-value">${data.totalWoodRecords}</strong>
          <span class="kpi-meta">${escapeHtml(t('kpiTotalRecordsSub'))}</span>
        </div>
        <div class="kpi-card kpi-green">
          <span class="kpi-label">${escapeHtml(t('kpiRoundPieces'))}</span>
          <strong class="kpi-value">${data.totalRoundWoodPieces}</strong>
          <span class="kpi-meta">${formatCft(data.totalRoundCft)} ${escapeHtml(t('kpiCftVolume'))}</span>
        </div>
        <div class="kpi-card kpi-wood">
          <span class="kpi-label">${escapeHtml(t('kpiRectPieces'))}</span>
          <strong class="kpi-value">${data.totalRectangularWoodPieces}</strong>
          <span class="kpi-meta">${formatCft(data.totalRectCft)} ${escapeHtml(t('kpiCftVolume'))}</span>
        </div>
        <div class="kpi-card kpi-green">
          <span class="kpi-label">${escapeHtml(t('kpiTotalVolume'))}</span>
          <strong class="kpi-value">${formatCft(data.totalVolumeCft)} CFT</strong>
          <span class="kpi-meta">${escapeHtml(t('kpiCombinedVol'))}</span>
        </div>
        <div class="kpi-card kpi-yellow">
          <span class="kpi-label">${escapeHtml(t('kpiTotalSales'))}</span>
          <strong class="kpi-value">${formatINR(data.totalSalesAmount)}</strong>
          <span class="kpi-meta">${data.totalBills} ${escapeHtml(t('kpiBillsLabel'))} &bull; ${formatINR(data.totalReceivables)} ${escapeHtml(t('kpiBalanceLabel'))}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${escapeHtml(t('kpiTotalCustomers'))}</span>
          <strong class="kpi-value">${data.totalCustomers}</strong>
          <span class="kpi-meta">${escapeHtml(t('kpiCustomersSub'))}</span>
        </div>
      </div>

      <div class="card" style="margin-bottom:18px;">
        <div class="card-header">
          <div>
            <h3 class="card-title">${escapeHtml(t('dashSplitTitle'))}</h3>
            <p class="card-subtitle">${escapeHtml(t('dashSplitSub'))}</p>
          </div>
        </div>
        <div id="dash-split-chart"></div>
      </div>

      <div class="grid grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${escapeHtml(t('recentMeasurements'))}</h3>
              <p class="card-subtitle">${escapeHtml(t('recentMeasSub'))}</p>
            </div>
            <button class="btn btn-outline btn-xs" id="dash-all-meas">${escapeHtml(t('viewAll'))}</button>
          </div>
          ${
            data.recentMeasurements.length === 0
              ? `<div class="empty-state">
                   <h4>${escapeHtml(t('noMeasurementsYet'))}</h4>
                   <p>${escapeHtml(t('noMeasurementsHint'))}</p>
                   <button class="btn btn-primary btn-sm" id="dash-empty-meas">${escapeHtml(t('addFirstMeas'))}</button>
                 </div>`
              : `<div class="table-wrap">
                   <table class="data-table">
                     <thead>
                       <tr>
                         <th>${escapeHtml(t('thWoodName'))}</th>
                         <th>${escapeHtml(t('thType'))}</th>
                         <th>${escapeHtml(t('thDimensions'))}</th>
                         <th class="num">${escapeHtml(t('thQty'))}</th>
                         <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                         <th class="num">${escapeHtml(t('thAmount'))}</th>
                       </tr>
                     </thead>
                     <tbody>
                       ${data.recentMeasurements
                         .map(
                           (m) => `
                         <tr>
                           <td>
                             <strong>${escapeHtml(m.woodName)}</strong>
                             <div style="font-size:11.5px;color:#64748B;">${escapeHtml(m.measurementDate)}${m.customerName ? ` &bull; ${escapeHtml(m.customerName)}` : ''}</div>
                           </td>
                           <td>${woodTypeBadge(m.woodType)}</td>
                           <td>
                             ${
                               m.woodType === 'round'
                                 ? `${formatDim(m.lengthInches)}"L &times; ${formatDim(m.circumferenceInches)}"G`
                                 : `${formatDim(m.lengthInches)}"L &times; ${formatDim(m.widthInches)}"W &times; ${formatDim(m.heightInches)}"H`
                             }
                           </td>
                           <td class="num">${m.quantity}</td>
                           <td class="num"><strong>${formatCft(m.totalCft)}</strong></td>
                           <td class="num">${formatINR(m.totalAmount)}</td>
                         </tr>
                       `
                         )
                         .join('')}
                     </tbody>
                   </table>
                 </div>`
          }
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${escapeHtml(t('recentBills'))}</h3>
              <p class="card-subtitle">${escapeHtml(t('recentBillsSub'))}</p>
            </div>
            <button class="btn btn-outline btn-xs" id="dash-all-bills">${escapeHtml(t('viewAll'))}</button>
          </div>
          ${
            data.recentBills.length === 0
              ? `<div class="empty-state">
                   <h4>${escapeHtml(t('noBillsYet'))}</h4>
                   <p>${escapeHtml(t('noBillsHint'))}</p>
                   <button class="btn btn-accent btn-sm" id="dash-empty-bill">${escapeHtml(t('createFirstBill'))}</button>
                 </div>`
              : `<div class="table-wrap">
                   <table class="data-table">
                     <thead>
                       <tr>
                         <th>${escapeHtml(t('thBillNo'))}</th>
                         <th>${escapeHtml(t('thCustomer'))}</th>
                         <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                         <th class="num">${escapeHtml(t('thFinal'))}</th>
                         <th>${escapeHtml(t('thStatus'))}</th>
                         <th class="num">${escapeHtml(t('thAction'))}</th>
                       </tr>
                     </thead>
                     <tbody>
                       ${data.recentBills
                         .map(
                           (b) => `
                         <tr>
                           <td>
                             <strong>#${escapeHtml(b.billNumber)}</strong>
                             <div style="font-size:11.5px;color:#64748B;">${escapeHtml(b.billDate)}</div>
                           </td>
                           <td>${escapeHtml(b.customerName)}</td>
                           <td class="num">${formatCft(b.totalCft)}</td>
                           <td class="num"><strong>${formatINR(b.finalAmount)}</strong></td>
                           <td>${billStatusBadge(b.status)}</td>
                           <td class="num">
                             <button class="btn btn-outline btn-xs view-bill-btn" data-id="${b.id}">${escapeHtml(t('view'))}</button>
                           </td>
                         </tr>
                       `
                         )
                         .join('')}
                     </tbody>
                   </table>
                 </div>`
          }
        </div>
      </div>
    `;

    let roundVal = 0;
    let rectVal = 0;
    try {
      const rep = await api.getReports();
      roundVal = rep.summary.roundSales;
      rectVal = rep.summary.rectSales;
    } catch {
      roundVal = 0;
      rectVal = 0;
    }
    const splitEl = container.querySelector('#dash-split-chart');
    if (splitEl) {
      renderWoodSplitChart(splitEl, {
        roundCft: data.totalRoundCft,
        rectCft: data.totalRectCft,
        roundAmount: roundVal,
        rectAmount: rectVal,
      });
    }

    container.querySelector('[data-action="add-round"]').onclick = () =>
      navigate('new-measurement', { woodType: 'round' });
    container.querySelector('[data-action="add-rect"]').onclick = () =>
      navigate('new-measurement', { woodType: 'rectangular' });
    container.querySelector('[data-action="new-meas"]').onclick = () =>
      navigate('new-measurement', { woodType: 'round' });
    container.querySelector('[data-action="new-bill"]').onclick = () =>
      navigate('new-measurement', { woodType: 'round', freshBill: true });
    container.querySelector('[data-action="view-history"]').onclick = () =>
      navigate('history');

    const allMeasBtn = container.querySelector('#dash-all-meas');
    if (allMeasBtn) allMeasBtn.onclick = () => navigate('all-measurements');
    const allBillsBtn = container.querySelector('#dash-all-bills');
    if (allBillsBtn) allBillsBtn.onclick = () => navigate('bills');

    const emptyMeas = container.querySelector('#dash-empty-meas');
    if (emptyMeas) emptyMeas.onclick = () => navigate('new-measurement', { woodType: 'round' });
    const emptyBill = container.querySelector('#dash-empty-bill');
    if (emptyBill) emptyBill.onclick = () => navigate('new-measurement', { woodType: 'round', freshBill: true });

    container.querySelectorAll('.view-bill-btn').forEach((btn) => {
      btn.onclick = () =>
        openBillPreviewModal(Number(btn.dataset.id), {
          onEditBill: editBillInWorkspace,
        });
    });
  } catch (err) {
    showToast(err.message, 'error');
    container.innerHTML = `<div class="card"><p style="color:#DC2626">${escapeHtml(err.message)}</p></div>`;
  }
}
