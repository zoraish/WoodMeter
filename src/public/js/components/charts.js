import { escapeHtml, formatCft, formatINR } from '../format.js';
import { t } from '../i18n.js';

export function renderWoodSplitChart(container, { roundCft, rectCft, roundAmount, rectAmount }) {
  const totalCft = (Number(roundCft) || 0) + (Number(rectCft) || 0);
  if (totalCft <= 0) {
    container.innerHTML =
      `<div class="empty-state" style="padding:20px"><p>${escapeHtml(t('chartEmpty'))}</p></div>`;
    return;
  }

  const roundPct = (roundCft / totalCft) * 100;
  const rectPct = (rectCft / totalCft) * 100;

  container.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:14px;">
      <div>
        <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:6px;">
          <span><strong>${escapeHtml(t('woodTypeRound'))}</strong> (${formatCft(roundCft)} ${escapeHtml(t('cftUnit'))} &bull; ${roundPct.toFixed(1)}%)</span>
          <span><strong>${escapeHtml(t('woodTypeRect'))}</strong> (${formatCft(rectCft)} ${escapeHtml(t('cftUnit'))} &bull; ${rectPct.toFixed(1)}%)</span>
        </div>
        <div style="height:18px;border-radius:999px;overflow:hidden;display:flex;background:#E2E8F0;">
          <div style="width:${roundPct}%;background:#16A36A;" title="${escapeHtml(t('woodTypeRound'))}: ${formatCft(roundCft)} CFT"></div>
          <div style="width:${rectPct}%;background:#8B5E3C;" title="${escapeHtml(t('woodTypeRect'))}: ${formatCft(rectCft)} CFT"></div>
        </div>
      </div>
      <div class="grid grid-2" style="gap:10px;">
        <div class="highlight-box">
          <span>${escapeHtml(t('chartRoundVal'))}</span>
          <strong style="color:#16A36A;font-size:15px;">${formatINR(roundAmount)}</strong>
        </div>
        <div class="highlight-box">
          <span>${escapeHtml(t('chartRectVal'))}</span>
          <strong style="color:#8B5E3C;font-size:15px;">${formatINR(rectAmount)}</strong>
        </div>
      </div>
    </div>
  `;
}

export function renderStackedBarChart(container, rows, labelKey = 'period') {
  const list = (rows || []).slice(0, 10).reverse();
  if (list.length === 0) {
    container.innerHTML =
      '<div class="empty-state" style="padding:22px"><p>No period data available for this date range.</p></div>';
    return;
  }

  const maxCft = Math.max(
    1,
    ...list.map((r) => (Number(r.round_cft) || 0) + (Number(r.rect_cft) || 0))
  );

  const width = Math.max(520, list.length * 64 + 60);
  const height = 210;
  const chartTop = 18;
  const chartBottom = 170;
  const chartH = chartBottom - chartTop;
  const barW = 30;
  const gap = (width - 60) / list.length;

  let barsSvg = '';
  list.forEach((row, idx) => {
    const x = 44 + idx * gap + (gap - barW) / 2;
    const roundVal = Number(row.round_cft) || 0;
    const rectVal = Number(row.rect_cft) || 0;
    const roundH = (roundVal / maxCft) * chartH;
    const rectH = (rectVal / maxCft) * chartH;
    const rectY = chartBottom - rectH;
    const roundY = rectY - roundH;
    const totalLabel = formatCft(roundVal + rectVal);

    barsSvg += `
      <g>
        <title>${escapeHtml(row[labelKey])}: Round ${formatCft(roundVal)} CFT, Rect ${formatCft(rectVal)} CFT</title>
        <rect x="${x}" y="${rectY}" width="${barW}" height="${Math.max(0, rectH)}" fill="#8B5E3C" rx="2" />
        <rect x="${x}" y="${roundY}" width="${barW}" height="${Math.max(0, roundH)}" fill="#16A36A" rx="2" />
        <text x="${x + barW / 2}" y="${Math.max(11, roundY - 4)}" text-anchor="middle" font-size="9.5" fill="#475569">${totalLabel}</text>
        <text x="${x + barW / 2}" y="${chartBottom + 16}" text-anchor="middle" font-size="10" fill="#64748B">${escapeHtml(String(row[labelKey]).slice(-7))}</text>
      </g>
    `;
  });

  container.innerHTML = `
    <div class="legend-row">
      <span class="legend-item"><span class="legend-swatch" style="background:#16A36A"></span> ${escapeHtml(t('woodTypeRound'))} ${escapeHtml(t('cftUnit'))}</span>
      <span class="legend-item"><span class="legend-swatch" style="background:#8B5E3C"></span> ${escapeHtml(t('woodTypeRect'))} ${escapeHtml(t('cftUnit'))}</span>
    </div>
    <div class="chart-box">
      <svg viewBox="0 0 ${width} ${height}" width="100%" style="min-width:${Math.min(width, 460)}px;max-height:220px;">
        <line x1="36" y1="${chartBottom}" x2="${width - 12}" y2="${chartBottom}" stroke="#E2E8F0" stroke-width="1" />
        <line x1="36" y1="${chartTop}" x2="36" y2="${chartBottom}" stroke="#E2E8F0" stroke-width="1" />
        ${barsSvg}
      </svg>
    </div>
  `;
}
