import { api } from '../api.js';
import { escapeHtml, formatCft, formatINR } from '../format.js';
import { t } from '../i18n.js';
import { renderStackedBarChart, renderWoodSplitChart } from '../components/charts.js';
import { showToast } from '../components/modal.js';

export async function renderReports(container) {
  const filters = { dateFrom: '', dateTo: '' };
  let activeReportTab = 'daily';

  container.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:18px;">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${escapeHtml(t('reportsTitle'))}</h3>
            <p class="card-subtitle">${escapeHtml(t('reportsSub'))}</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" id="rep-export-xlsx">${escapeHtml(t('exportExcelBtn'))}</button>
            <button class="btn btn-primary btn-sm" id="rep-export-pdf">${escapeHtml(t('exportPdfBtn'))}</button>
          </div>
        </div>

        <div class="filter-bar" style="margin-bottom:0;">
          <div class="field field-sm">
            <label>${escapeHtml(t('lblFromDate'))}</label>
            <input type="date" id="rep-from" />
          </div>
          <div class="field field-sm">
            <label>${escapeHtml(t('lblToDate'))}</label>
            <input type="date" id="rep-to" />
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-outline btn-sm" data-preset="today">${escapeHtml(t('presetToday'))}</button>
            <button class="btn btn-outline btn-sm" data-preset="week">${escapeHtml(t('presetWeek'))}</button>
            <button class="btn btn-outline btn-sm" data-preset="month">${escapeHtml(t('presetMonth'))}</button>
            <button class="btn btn-outline btn-sm" data-preset="all">${escapeHtml(t('presetAll'))}</button>
          </div>
        </div>
      </div>

      <div id="rep-kpis" class="grid grid-6"></div>

      <div class="grid grid-2">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${escapeHtml(t('chartRoundVsRect'))}</h3>
          </div>
          <div id="rep-split-chart"></div>
        </div>
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${escapeHtml(t('chartVolumeTrend'))}</h3>
          </div>
          <div id="rep-bar-chart"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="tabs">
            <button class="tab-btn active" data-rtab="daily">${escapeHtml(t('tabDaily'))}</button>
            <button class="tab-btn" data-rtab="weekly">${escapeHtml(t('tabWeekly'))}</button>
            <button class="tab-btn" data-rtab="monthly">${escapeHtml(t('tabMonthly'))}</button>
            <button class="tab-btn" data-rtab="customer">${escapeHtml(t('tabCustomerSales'))}</button>
          </div>
        </div>
        <div id="rep-table-wrap">${escapeHtml(t('loading'))}</div>
      </div>
    </div>
  `;

  let latestReport = null;

  const renderActiveTable = () => {
    const wrap = container.querySelector('#rep-table-wrap');
    if (!latestReport) return;

    if (activeReportTab === 'daily') {
      const rows = latestReport.daily;
      if (!rows.length) {
        wrap.innerHTML = `<div class="empty-state"><h4>${escapeHtml(t('noHistFound'))}</h4><p>${escapeHtml(t('noHistHint'))}</p></div>`;
        return;
      }
      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('lblBillDate'))}</th>
                <th class="num">${escapeHtml(t('entriesCount'))}</th>
                <th class="num">${escapeHtml(t('thQty'))}</th>
                <th class="num">${escapeHtml(t('totalRoundCft'))}</th>
                <th class="num">${escapeHtml(t('totalRectCft'))}</th>
                <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                <th class="num">${escapeHtml(t('kpiRoundSales'))}</th>
                <th class="num">${escapeHtml(t('kpiRectSales'))}</th>
                <th class="num">${escapeHtml(t('thTotalAmt'))}</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (r) => `
                <tr>
                  <td><strong>${escapeHtml(r.period)}</strong></td>
                  <td class="num">${r.entries}</td>
                  <td class="num">${r.quantity}</td>
                  <td class="num">${formatCft(r.round_cft)}</td>
                  <td class="num">${formatCft(r.rect_cft)}</td>
                  <td class="num"><strong>${formatCft(r.total_cft)}</strong></td>
                  <td class="num">${formatINR(r.round_sales)}</td>
                  <td class="num">${formatINR(r.rect_sales)}</td>
                  <td class="num"><strong>${formatINR(r.total_amount)}</strong></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (activeReportTab === 'weekly') {
      const rows = latestReport.weekly;
      if (!rows.length) {
        wrap.innerHTML = `<div class="empty-state"><h4>${escapeHtml(t('noHistFound'))}</h4><p>${escapeHtml(t('noHistHint'))}</p></div>`;
        return;
      }
      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('tabWeekly'))}</th>
                <th>${escapeHtml(t('lblFromDate'))} - ${escapeHtml(t('lblToDate'))}</th>
                <th class="num">${escapeHtml(t('entriesCount'))}</th>
                <th class="num">${escapeHtml(t('thQty'))}</th>
                <th class="num">${escapeHtml(t('totalRoundCft'))}</th>
                <th class="num">${escapeHtml(t('totalRectCft'))}</th>
                <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                <th class="num">${escapeHtml(t('thTotalAmt'))}</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (r) => `
                <tr>
                  <td><strong>${escapeHtml(r.period)}</strong></td>
                  <td>${escapeHtml(r.week_start)} to ${escapeHtml(r.week_end)}</td>
                  <td class="num">${r.entries}</td>
                  <td class="num">${r.quantity}</td>
                  <td class="num">${formatCft(r.round_cft)}</td>
                  <td class="num">${formatCft(r.rect_cft)}</td>
                  <td class="num"><strong>${formatCft(r.total_cft)}</strong></td>
                  <td class="num"><strong>${formatINR(r.total_amount)}</strong></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (activeReportTab === 'monthly') {
      const rows = latestReport.monthly;
      if (!rows.length) {
        wrap.innerHTML = `<div class="empty-state"><h4>${escapeHtml(t('noHistFound'))}</h4><p>${escapeHtml(t('noHistHint'))}</p></div>`;
        return;
      }
      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('tabMonthly'))}</th>
                <th class="num">${escapeHtml(t('entriesCount'))}</th>
                <th class="num">${escapeHtml(t('thQty'))}</th>
                <th class="num">${escapeHtml(t('totalRoundCft'))}</th>
                <th class="num">${escapeHtml(t('totalRectCft'))}</th>
                <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                <th class="num">${escapeHtml(t('kpiRoundSales'))}</th>
                <th class="num">${escapeHtml(t('kpiRectSales'))}</th>
                <th class="num">${escapeHtml(t('thTotalAmt'))}</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (r) => `
                <tr>
                  <td><strong>${escapeHtml(r.period)}</strong></td>
                  <td class="num">${r.entries}</td>
                  <td class="num">${r.quantity}</td>
                  <td class="num">${formatCft(r.round_cft)}</td>
                  <td class="num">${formatCft(r.rect_cft)}</td>
                  <td class="num"><strong>${formatCft(r.total_cft)}</strong></td>
                  <td class="num">${formatINR(r.round_sales)}</td>
                  <td class="num">${formatINR(r.rect_sales)}</td>
                  <td class="num"><strong>${formatINR(r.total_amount)}</strong></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      const rows = latestReport.customerWise;
      if (!rows.length) {
        wrap.innerHTML = `<div class="empty-state"><h4>${escapeHtml(t('noCustFound'))}</h4><p>${escapeHtml(t('noBillsHint'))}</p></div>`;
        return;
      }
      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('lblCustName'))}</th>
                <th>${escapeHtml(t('lblMobile'))}</th>
                <th class="num">${escapeHtml(t('thBills'))}</th>
                <th class="num">${escapeHtml(t('totalRoundCft'))}</th>
                <th class="num">${escapeHtml(t('totalRectCft'))}</th>
                <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                <th class="num">${escapeHtml(t('thTotalSales'))}</th>
                <th class="num">${escapeHtml(t('lblAdvancePaid'))}</th>
                <th class="num">${escapeHtml(t('thBalanceDue'))}</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (c) => `
                <tr>
                  <td><strong>${escapeHtml(c.customer_name)}</strong></td>
                  <td>${c.customer_mobile ? escapeHtml(c.customer_mobile) : '<span class="cell-na">—</span>'}</td>
                  <td class="num">${c.bill_count}</td>
                  <td class="num">${formatCft(c.round_cft)}</td>
                  <td class="num">${formatCft(c.rect_cft)}</td>
                  <td class="num"><strong>${formatCft(c.total_cft)}</strong></td>
                  <td class="num"><strong>${formatINR(c.total_sales)}</strong></td>
                  <td class="num">${formatINR(c.total_paid)}</td>
                  <td class="num" style="color:${c.total_balance > 0.01 ? '#DC2626' : '#14532D'};font-weight:700;">
                    ${formatINR(c.total_balance)}
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    }
  };

  const loadReports = async () => {
    try {
      latestReport = await api.getReports(filters);
      const s = latestReport.summary;

      container.querySelector('#rep-kpis').innerHTML = `
        <div class="kpi-card kpi-green">
          <span class="kpi-label">${escapeHtml(t('kpiTotalCftSold'))}</span>
          <strong class="kpi-value">${formatCft(s.totalCftSold)}</strong>
          <span class="kpi-meta">${s.totalRecords} ${escapeHtml(t('entriesCount'))} &bull; ${s.totalQuantity} ${escapeHtml(t('pcs'))}</span>
        </div>
        <div class="kpi-card kpi-yellow">
          <span class="kpi-label">${escapeHtml(t('kpiTotalRevenue'))}</span>
          <strong class="kpi-value">${formatINR(s.totalRevenue)}</strong>
          <span class="kpi-meta">${s.totalBills} ${escapeHtml(t('kpiBillsLabel'))}</span>
        </div>
        <div class="kpi-card kpi-green">
          <span class="kpi-label">${escapeHtml(t('kpiRoundSales'))}</span>
          <strong class="kpi-value">${formatINR(s.roundSales)}</strong>
          <span class="kpi-meta">${formatCft(s.roundCft)} CFT &bull; ${s.roundQuantity} ${escapeHtml(t('pcs'))}</span>
        </div>
        <div class="kpi-card kpi-wood">
          <span class="kpi-label">${escapeHtml(t('kpiRectSales'))}</span>
          <strong class="kpi-value">${formatINR(s.rectSales)}</strong>
          <span class="kpi-meta">${formatCft(s.rectCft)} CFT &bull; ${s.rectQuantity} ${escapeHtml(t('pcs'))}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${escapeHtml(t('kpiTotalCollected'))}</span>
          <strong class="kpi-value">${formatINR(s.totalCollected)}</strong>
          <span class="kpi-meta">${escapeHtml(t('lblAdvancePaid'))}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${escapeHtml(t('kpiOutstanding'))}</span>
          <strong class="kpi-value">${formatINR(s.totalBalance)}</strong>
          <span class="kpi-meta">${escapeHtml(t('thBalanceDue'))}</span>
        </div>
      `;

      renderWoodSplitChart(container.querySelector('#rep-split-chart'), {
        roundCft: s.roundCft,
        rectCft: s.rectCft,
        roundAmount: s.roundSales,
        rectAmount: s.rectSales,
      });

      const chartRows =
        activeReportTab === 'monthly'
          ? latestReport.monthly
          : activeReportTab === 'weekly'
          ? latestReport.weekly
          : latestReport.daily;
      renderStackedBarChart(container.querySelector('#rep-bar-chart'), chartRows, 'period');

      renderActiveTable();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const fromInp = container.querySelector('#rep-from');
  const toInp = container.querySelector('#rep-to');

  fromInp.onchange = () => {
    filters.dateFrom = fromInp.value;
    loadReports();
  };
  toInp.onchange = () => {
    filters.dateTo = toInp.value;
    loadReports();
  };

  container.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.onclick = () => {
      const now = new Date();
      const today = now.toISOString().slice(0, 10);
      const preset = btn.dataset.preset;
      if (preset === 'today') {
        filters.dateFrom = today;
        filters.dateTo = today;
      } else if (preset === 'week') {
        const d = new Date(now);
        d.setDate(d.getDate() - 6);
        filters.dateFrom = d.toISOString().slice(0, 10);
        filters.dateTo = today;
      } else if (preset === 'month') {
        filters.dateFrom = `${today.slice(0, 7)}-01`;
        filters.dateTo = today;
      } else {
        filters.dateFrom = '';
        filters.dateTo = '';
      }
      fromInp.value = filters.dateFrom;
      toInp.value = filters.dateTo;
      loadReports();
    };
  });

  container.querySelectorAll('[data-rtab]').forEach((btn) => {
    btn.onclick = () => {
      activeReportTab = btn.dataset.rtab;
      container.querySelectorAll('[data-rtab]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (latestReport) {
        const chartRows =
          activeReportTab === 'monthly'
            ? latestReport.monthly
            : activeReportTab === 'weekly'
            ? latestReport.weekly
            : latestReport.daily;
        renderStackedBarChart(container.querySelector('#rep-bar-chart'), chartRows, 'period');
        renderActiveTable();
      }
    };
  });

  const buildExportUrl = (format) => {
    const sp = new URLSearchParams({ format });
    if (filters.dateFrom) sp.set('dateFrom', filters.dateFrom);
    if (filters.dateTo) sp.set('dateTo', filters.dateTo);
    return `/api/reports/export?${sp.toString()}`;
  };

  container.querySelector('#rep-export-xlsx').onclick = () => {
    window.location.href = buildExportUrl('xlsx');
  };
  container.querySelector('#rep-export-pdf').onclick = () => {
    window.open(buildExportUrl('pdf'), '_blank', 'noopener');
  };

  loadReports();
}
