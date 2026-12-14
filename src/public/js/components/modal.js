import { calculateMeasurement, WOOD_TYPES } from '/shared/calculations.js';
import { api } from '../api.js';
import { escapeHtml, formatCft, formatINR } from '../format.js';
import { t } from '../i18n.js';

export function showToast(message, type = 'success') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3400);
}

export function openModal({ title, html, wide = false, onReady = null }) {
  const backdrop = document.getElementById('modal-root');
  const dialog = backdrop.querySelector('.modal-dialog');
  const titleEl = document.getElementById('modal-title');
  const bodyEl = document.getElementById('modal-body');

  dialog.classList.toggle('modal-lg', Boolean(wide));
  titleEl.textContent = title || '';
  bodyEl.innerHTML = html || '';
  backdrop.hidden = false;

  const close = () => {
    backdrop.hidden = true;
    bodyEl.innerHTML = '';
  };

  document.getElementById('modal-close-btn').onclick = close;
  backdrop.onclick = (e) => {
    if (e.target === backdrop) close();
  };

  if (typeof onReady === 'function') {
    onReady({ bodyEl, close });
  }
  return close;
}

export function closeModal() {
  const backdrop = document.getElementById('modal-root');
  const bodyEl = document.getElementById('modal-body');
  backdrop.hidden = true;
  bodyEl.innerHTML = '';
}

/**
 * Reusable modal to edit a persisted measurement record (and recalculate its parent bill if linked).
 */
export function openEditMeasurementModal(measurement, onSaved) {
  const isRound = measurement.woodType === WOOD_TYPES.ROUND;

  openModal({
    title: `${t('edit')} ${isRound ? t('woodTypeRound') : t('woodTypeRect')}`,
    html: `
      <form id="edit-meas-form">
        <div class="form-grid form-cols-2">
          <div class="field">
            <label>${escapeHtml(t('thWoodType'))}</label>
            <select name="woodType" id="em-type">
              <option value="round" ${isRound ? 'selected' : ''}>${escapeHtml(t('tabRound'))}</option>
              <option value="rectangular" ${!isRound ? 'selected' : ''}>${escapeHtml(t('tabRect'))}</option>
            </select>
          </div>
          <div class="field">
            <label>${escapeHtml(t('lblWoodName'))}</label>
            <input type="text" name="woodName" value="${escapeHtml(measurement.woodName)}" required />
          </div>
          <div class="field">
            <label>${escapeHtml(t('lblLengthIn'))}</label>
            <input type="number" step="any" min="0.01" name="lengthInches" id="em-len" value="${measurement.lengthInches}" required />
          </div>
          <div class="field" id="em-ghera-wrap" ${isRound ? '' : 'style="display:none"'}>
            <label>${escapeHtml(t('lblGheraIn'))}</label>
            <input type="number" step="any" min="0.01" name="circumferenceInches" id="em-ghera" value="${measurement.circumferenceInches ?? ''}" />
          </div>
          <div class="field" id="em-width-wrap" ${!isRound ? '' : 'style="display:none"'}>
            <label>${escapeHtml(t('lblWidthIn'))}</label>
            <input type="number" step="any" min="0.01" name="widthInches" id="em-width" value="${measurement.widthInches ?? ''}" />
          </div>
          <div class="field" id="em-height-wrap" ${!isRound ? '' : 'style="display:none"'}>
            <label>${escapeHtml(t('lblHeightIn'))}</label>
            <input type="number" step="any" min="0.01" name="heightInches" id="em-height" value="${measurement.heightInches ?? ''}" />
          </div>
          <div class="field">
            <label>${escapeHtml(t('lblQuantity'))}</label>
            <input type="number" step="1" min="1" name="quantity" id="em-qty" value="${measurement.quantity}" required />
          </div>
          <div class="field">
            <label>${escapeHtml(t('lblRatePerCft'))}</label>
            <input type="number" step="any" min="0" name="ratePerCft" id="em-rate" value="${measurement.ratePerCft}" required />
          </div>
          <div class="field">
            <label>${escapeHtml(t('lblBillDate'))}</label>
            <input type="date" name="measurementDate" value="${escapeHtml(measurement.measurementDate)}" required />
          </div>
        </div>

        <div class="preview-strip" id="em-preview" style="margin-top:16px">
          <div class="preview-metrics">
            <div class="preview-metric" id="em-diam-box">
              <span>${escapeHtml(t('autoDiameter'))}</span>
              <strong id="em-diam-val">—</strong>
            </div>
            <div class="preview-metric">
              <span>${escapeHtml(t('cftPerPiece'))}</span>
              <strong id="em-cft-piece">0.000</strong>
            </div>
            <div class="preview-metric">
              <span>${escapeHtml(t('totalCft'))}</span>
              <strong id="em-cft-total">0.000</strong>
            </div>
            <div class="preview-metric">
              <span>${escapeHtml(t('thTotalAmt'))}</span>
              <strong id="em-amt-total">₹0.00</strong>
            </div>
          </div>
        </div>

        ${
          measurement.billId
            ? `<p class="card-subtitle" style="margin-top:10px">${escapeHtml(t('recalcNote'))}</p>`
            : ''
        }

        <div class="modal-footer">
          <button type="button" class="btn btn-outline" id="em-cancel">${escapeHtml(t('cancel'))}</button>
          <button type="submit" class="btn btn-primary" id="em-save">${escapeHtml(t('saveRecalcBtn'))}</button>
        </div>
      </form>
    `,
    onReady: ({ bodyEl, close }) => {
      const form = bodyEl.querySelector('#edit-meas-form');
      const typeSel = bodyEl.querySelector('#em-type');
      const gheraWrap = bodyEl.querySelector('#em-ghera-wrap');
      const widthWrap = bodyEl.querySelector('#em-width-wrap');
      const heightWrap = bodyEl.querySelector('#em-height-wrap');
      const diamBox = bodyEl.querySelector('#em-diam-box');
      const previewEl = bodyEl.querySelector('#em-preview');

      const updateVisibilityAndPreview = () => {
        const wt = typeSel.value;
        const round = wt === WOOD_TYPES.ROUND;
        gheraWrap.style.display = round ? '' : 'none';
        widthWrap.style.display = round ? 'none' : '';
        heightWrap.style.display = round ? 'none' : '';
        diamBox.style.display = round ? '' : 'none';
        previewEl.classList.toggle('wood-theme', !round);

        const fd = new FormData(form);
        const calc = calculateMeasurement({
          woodType: wt,
          lengthInches: fd.get('lengthInches'),
          circumferenceInches: fd.get('circumferenceInches'),
          widthInches: fd.get('widthInches'),
          heightInches: fd.get('heightInches'),
          quantity: fd.get('quantity'),
          ratePerCft: fd.get('ratePerCft'),
        });

        if (calc.valid) {
          bodyEl.querySelector('#em-diam-val').textContent = calc.diameterInches
            ? `${calc.diameterInches.toFixed(2)}"`
            : '—';
          bodyEl.querySelector('#em-cft-piece').textContent = formatCft(calc.cftPerPiece);
          bodyEl.querySelector('#em-cft-total').textContent = formatCft(calc.totalCft);
          bodyEl.querySelector('#em-amt-total').textContent = formatINR(calc.totalAmount);
        } else {
          bodyEl.querySelector('#em-diam-val').textContent = '—';
          bodyEl.querySelector('#em-cft-piece').textContent = '0.000';
          bodyEl.querySelector('#em-cft-total').textContent = '0.000';
          bodyEl.querySelector('#em-amt-total').textContent = '₹0.00';
        }
      };

      form.addEventListener('input', updateVisibilityAndPreview);
      typeSel.addEventListener('change', updateVisibilityAndPreview);
      updateVisibilityAndPreview();

      bodyEl.querySelector('#em-cancel').onclick = close;
      form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const wt = fd.get('woodType');
        const payload = {
          woodType: wt,
          woodName: fd.get('woodName'),
          lengthInches: Number(fd.get('lengthInches')),
          circumferenceInches: wt === 'round' ? Number(fd.get('circumferenceInches')) : null,
          widthInches: wt === 'rectangular' ? Number(fd.get('widthInches')) : null,
          heightInches: wt === 'rectangular' ? Number(fd.get('heightInches')) : null,
          quantity: Number(fd.get('quantity')),
          ratePerCft: Number(fd.get('ratePerCft')),
          measurementDate: fd.get('measurementDate'),
        };

        try {
          const result = await api.updateMeasurement(measurement.id, payload);
          showToast(
            result.updatedBill
              ? `Measurement updated & Bill #${result.updatedBill.billNumber} recalculated`
              : 'Measurement updated successfully'
          );
          close();
          if (typeof onSaved === 'function') onSaved(result);
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
    },
  });
}
