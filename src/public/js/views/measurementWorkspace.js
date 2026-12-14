import {
  calculateMeasurement,
  calculateBillSummary,
  WOOD_TYPES,
} from '/shared/calculations.js';
import { api } from '../api.js';
import {
  escapeHtml,
  formatCft,
  formatDim,
  formatINR,
  todayIso,
  woodTypeBadge,
} from '../format.js';
import { t } from '../i18n.js';
import { openBillPreviewModal, printBillNow } from '../components/billPreview.js';
import { openModal, showToast } from '../components/modal.js';

export function createWorkspaceState(settings) {
  return {
    editingBillId: null,
    activeTab: WOOD_TYPES.ROUND,
    items: [],
    customerId: '',
    customerName: '',
    customerMobile: '',
    customerAddress: '',
    billDate: todayIso(),
    billNumber: '',
    notes: settings?.billNotes || '',
    discount: 0,
    advancePayment: 0,
    defaultRoundRate: settings?.defaultRoundRate ?? 1500,
    defaultRectRate: settings?.defaultRectRate ?? 1200,
  };
}

export async function renderMeasurementWorkspace(
  container,
  { state, navigate, refreshSettings }
) {
  const settings = await refreshSettings();
  const customers = await api.listCustomers();

  if (!state.editingBillId && !state.billNumber) {
    try {
      const next = await api.getNextBillNumber();
      state.billNumber = next.billNumber;
    } catch {
      state.billNumber = 'WM-1001';
    }
  }

  const isRound = state.activeTab === WOOD_TYPES.ROUND;

  container.innerHTML = `
    <div class="workspace-layout">
      <div style="display:flex;flex-direction:column;gap:18px;min-width:0;">
        <!-- Measurement Entry Card -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">
                ${state.editingBillId ? `${escapeHtml(t('wsTitleEditing'))} #${escapeHtml(state.billNumber)}` : escapeHtml(t('wsTitleNew'))}
              </h3>
              <p class="card-subtitle">
                ${escapeHtml(t('wsSub'))}
              </p>
            </div>
            <div class="tabs" role="tablist">
              <button type="button" class="tab-btn ${isRound ? 'active' : ''}" id="tab-round">
                ${escapeHtml(t('tabRound'))}
              </button>
              <button type="button" class="tab-btn tab-wood ${!isRound ? 'active' : ''}" id="tab-rect">
                ${escapeHtml(t('tabRect'))}
              </button>
            </div>
          </div>

          <form id="ws-entry-form">
            <div class="form-grid form-cols-6">
              <div class="field" style="grid-column: span 2;">
                <label>${escapeHtml(t('lblWoodName'))}</label>
                <input type="text" id="entry-name" placeholder="${escapeHtml(isRound ? t('phRoundName') : t('phRectName'))}" />
              </div>

              <div class="field">
                <label>${escapeHtml(t('lblLengthIn'))}</label>
                <input type="number" id="entry-length" step="any" min="0.01" placeholder="120" required />
              </div>

              <div class="field" id="wrap-ghera" ${isRound ? '' : 'style="display:none"'}>
                <label>${escapeHtml(t('lblGheraIn'))}</label>
                <input type="number" id="entry-ghera" step="any" min="0.01" placeholder="36" ${isRound ? 'required' : ''} />
              </div>

              <div class="field" id="wrap-width" ${!isRound ? '' : 'style="display:none"'}>
                <label>${escapeHtml(t('lblWidthIn'))}</label>
                <input type="number" id="entry-width" step="any" min="0.01" placeholder="6" ${!isRound ? 'required' : ''} />
              </div>

              <div class="field" id="wrap-height" ${!isRound ? '' : 'style="display:none"'}>
                <label>${escapeHtml(t('lblHeightIn'))}</label>
                <input type="number" id="entry-height" step="any" min="0.01" placeholder="4" ${!isRound ? 'required' : ''} />
              </div>

              <div class="field">
                <label>${escapeHtml(t('lblQuantity'))}</label>
                <input type="number" id="entry-qty" step="1" min="1" value="1" required />
              </div>

              <div class="field">
                <label>${escapeHtml(t('lblRatePerCft'))}</label>
                <input type="number" id="entry-rate" step="any" min="0" value="${isRound ? state.defaultRoundRate : state.defaultRectRate}" required />
              </div>
            </div>

            <div class="preview-strip ${!isRound ? 'wood-theme' : ''}" id="entry-preview">
              <div class="preview-metrics">
                <div class="preview-metric" id="prev-diam-box" ${isRound ? '' : 'style="display:none"'}>
                  <span>${escapeHtml(t('autoDiameter'))}</span>
                  <strong id="prev-diam">—</strong>
                </div>
                <div class="preview-metric">
                  <span>${escapeHtml(t('cftPerPiece'))}</span>
                  <strong id="prev-cft-piece">0.000</strong>
                </div>
                <div class="preview-metric">
                  <span>${escapeHtml(t('totalCft'))}</span>
                  <strong id="prev-cft-total">0.000</strong>
                </div>
                <div class="preview-metric">
                  <span>${escapeHtml(t('totalPrice'))}</span>
                  <strong id="prev-price">₹0.00</strong>
                </div>
              </div>
              <button type="submit" class="btn ${isRound ? 'btn-secondary' : 'btn-wood'}" id="add-row-btn">
                ${escapeHtml(isRound ? t('addRoundRow') : t('addRectRow'))}
              </button>
            </div>
          </form>
        </div>

        <!-- Measurement Table Card -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${escapeHtml(t('measTableTitle'))} (<span id="tbl-count">${state.items.length}</span> ${escapeHtml(t('entriesCount'))})</h3>
              <p class="card-subtitle">${escapeHtml(t('measTableSub'))}</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-outline btn-xs" id="ws-clear-items">${escapeHtml(t('clearRows'))}</button>
            </div>
          </div>

          <div id="ws-table-container"></div>
        </div>

        <!-- Customer & Bill Info Card -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${escapeHtml(t('custBillInfo'))}</h3>
              <p class="card-subtitle">${escapeHtml(t('custBillSub'))}</p>
            </div>
          </div>

          <div class="form-grid form-cols-3">
            <div class="field">
              <label>${escapeHtml(t('selectExistingCust'))}</label>
              <select id="cust-select">
                <option value="">${escapeHtml(t('newWalkinCust'))}</option>
                ${customers
                  .map(
                    (c) =>
                      `<option value="${c.id}" ${Number(state.customerId) === c.id ? 'selected' : ''}>${escapeHtml(c.name)}${c.mobile ? ` (${escapeHtml(c.mobile)})` : ''}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label>${escapeHtml(t('lblCustName'))}</label>
              <input type="text" id="cust-name" value="${escapeHtml(state.customerName)}" placeholder="${escapeHtml(t('phCustName'))}" />
            </div>
            <div class="field">
              <label>${escapeHtml(t('lblMobile'))}</label>
              <input type="text" id="cust-mobile" value="${escapeHtml(state.customerMobile)}" placeholder="${escapeHtml(t('phMobile'))}" />
            </div>
            <div class="field" style="grid-column: span 1;">
              <label>${escapeHtml(t('lblBillDate'))}</label>
              <input type="date" id="bill-date" value="${escapeHtml(state.billDate)}" />
            </div>
            <div class="field">
              <label>${escapeHtml(t('lblBillNumber'))}</label>
              <input type="text" id="bill-number" value="${escapeHtml(state.billNumber)}" placeholder="WM-1001" />
            </div>
            <div class="field">
              <label>${escapeHtml(t('lblAddress'))}</label>
              <input type="text" id="cust-address" value="${escapeHtml(state.customerAddress)}" placeholder="${escapeHtml(t('phAddress'))}" />
            </div>
          </div>
          <div class="field" style="margin-top:12px;">
            <label>${escapeHtml(t('lblBillNotes'))}</label>
            <input type="text" id="bill-notes" value="${escapeHtml(state.notes)}" placeholder="${escapeHtml(t('phBillNotes'))}" />
          </div>
        </div>
      </div>

      <!-- Sticky Live Calculation Summary Panel -->
      <aside class="summary-sticky">
        <div class="summary-panel">
          <div class="summary-header">
            <h3>${escapeHtml(t('liveSummaryTitle'))}</h3>
            <span class="badge" style="background:rgba(255,255,255,0.18);color:#fff;">${escapeHtml(t('instantBadge'))}</span>
          </div>
          <div class="summary-body" id="ws-live-summary"></div>
        </div>
      </aside>
    </div>
  `;

  const entryForm = container.querySelector('#ws-entry-form');
  const lenInput = container.querySelector('#entry-length');
  const gheraInput = container.querySelector('#entry-ghera');
  const widthInput = container.querySelector('#entry-width');
  const heightInput = container.querySelector('#entry-height');
  const qtyInput = container.querySelector('#entry-qty');
  const rateInput = container.querySelector('#entry-rate');
  const nameInput = container.querySelector('#entry-name');

  const updateEntryPreview = () => {
    const calc = calculateMeasurement({
      woodType: state.activeTab,
      lengthInches: lenInput.value,
      circumferenceInches: gheraInput.value,
      widthInches: widthInput.value,
      heightInches: heightInput.value,
      quantity: qtyInput.value,
      ratePerCft: rateInput.value,
    });

    if (calc.valid) {
      container.querySelector('#prev-diam').textContent = calc.diameterInches
        ? `${calc.diameterInches.toFixed(2)}"`
        : '—';
      container.querySelector('#prev-cft-piece').textContent = formatCft(calc.cftPerPiece);
      container.querySelector('#prev-cft-total').textContent = formatCft(calc.totalCft);
      container.querySelector('#prev-price').textContent = formatINR(calc.totalAmount);
    } else {
      container.querySelector('#prev-diam').textContent = '—';
      container.querySelector('#prev-cft-piece').textContent = '0.000';
      container.querySelector('#prev-cft-total').textContent = '0.000';
      container.querySelector('#prev-price').textContent = '₹0.00';
    }
  };

  const renderTableAndSummary = () => {
    container.querySelector('#tbl-count').textContent = String(state.items.length);
    const tblWrap = container.querySelector('#ws-table-container');

    if (state.items.length === 0) {
      tblWrap.innerHTML = `
        <div class="empty-state">
          <h4>${escapeHtml(t('noRowsAdded'))}</h4>
          <p>${escapeHtml(t('noRowsHint'))}</p>
        </div>
      `;
    } else {
      tblWrap.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('thSNo'))}</th>
                <th>${escapeHtml(t('thWoodType'))}</th>
                <th>${escapeHtml(t('thWoodName'))}</th>
                <th class="num">${escapeHtml(t('thLength'))}</th>
                <th class="num">${escapeHtml(t('thGheraWidth'))}</th>
                <th class="num">${escapeHtml(t('thHeight'))}</th>
                <th class="num">${escapeHtml(t('thQty'))}</th>
                <th class="num">${escapeHtml(t('thCftPiece'))}</th>
                <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                <th class="num">${escapeHtml(t('thRateCft'))}</th>
                <th class="num">${escapeHtml(t('thTotalAmt'))}</th>
                <th class="num">${escapeHtml(t('actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${state.items
                .map((item, idx) => {
                  const calc = calculateMeasurement(item);
                  const roundRow = item.woodType === WOOD_TYPES.ROUND;
                  return `
                    <tr data-index="${idx}">
                      <td><strong>${idx + 1}</strong></td>
                      <td>${woodTypeBadge(item.woodType)}</td>
                      <td><strong>${escapeHtml(item.woodName)}</strong></td>
                      <td class="num">${formatDim(item.lengthInches)}"</td>
                      <td class="num">
                        ${
                          roundRow
                            ? `<span>${formatDim(item.circumferenceInches)}" <small style="color:#16A36A;font-weight:600;">${escapeHtml(t('gheraShort'))}</small></span>`
                            : `<span>${formatDim(item.widthInches)}" <small style="color:#8B5E3C;font-weight:600;">${escapeHtml(t('widthShort'))}</small></span>`
                        }
                      </td>
                      <td class="num">
                        ${
                          roundRow
                            ? '<span class="cell-na">—</span>'
                            : `${formatDim(item.heightInches)}"`
                        }
                      </td>
                      <td class="num">
                        <input type="number" class="input-inline row-qty-input" data-idx="${idx}" min="1" step="1" value="${item.quantity}" style="width:62px;" />
                      </td>
                      <td class="num">${formatCft(calc.cftPerPiece)}</td>
                      <td class="num"><strong>${formatCft(calc.totalCft)}</strong></td>
                      <td class="num">
                        <input type="number" class="input-inline row-rate-input" data-idx="${idx}" min="0" step="any" value="${item.ratePerCft}" style="width:86px;" />
                      </td>
                      <td class="num"><strong>${formatINR(calc.totalAmount)}</strong></td>
                      <td class="num">
                        <div class="row-actions">
                          <button type="button" class="btn btn-outline btn-xs row-edit-btn" data-idx="${idx}">${escapeHtml(t('edit'))}</button>
                          <button type="button" class="btn btn-outline btn-xs row-dup-btn" data-idx="${idx}">${escapeHtml(t('duplicate'))}</button>
                          <button type="button" class="btn btn-danger btn-xs row-del-btn" data-idx="${idx}">${escapeHtml(t('delShort'))}</button>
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

      // Inline quantity & rate handlers
      tblWrap.querySelectorAll('.row-qty-input').forEach((inp) => {
        inp.addEventListener('input', () => {
          const idx = Number(inp.dataset.idx);
          const val = Number(inp.value);
          if (Number.isInteger(val) && val > 0) {
            state.items[idx].quantity = val;
            updateRowDisplayOnly(idx);
            renderLiveSummary();
          }
        });
        inp.addEventListener('change', () => {
          const idx = Number(inp.dataset.idx);
          const val = Math.max(1, Math.floor(Number(inp.value) || 1));
          state.items[idx].quantity = val;
          inp.value = String(val);
          renderTableAndSummary();
        });
      });

      tblWrap.querySelectorAll('.row-rate-input').forEach((inp) => {
        inp.addEventListener('input', () => {
          const idx = Number(inp.dataset.idx);
          const val = Number(inp.value);
          if (Number.isFinite(val) && val >= 0) {
            state.items[idx].ratePerCft = val;
            updateRowDisplayOnly(idx);
            renderLiveSummary();
          }
        });
      });

      tblWrap.querySelectorAll('.row-dup-btn').forEach((btn) => {
        btn.onclick = () => {
          const idx = Number(btn.dataset.idx);
          const clone = { ...state.items[idx] };
          clone.woodName = `${clone.woodName} (Copy)`;
          state.items.splice(idx + 1, 0, clone);
          renderTableAndSummary();
          showToast('Measurement duplicated');
        };
      });

      tblWrap.querySelectorAll('.row-del-btn').forEach((btn) => {
        btn.onclick = () => {
          const idx = Number(btn.dataset.idx);
          state.items.splice(idx, 1);
          renderTableAndSummary();
        };
      });

      tblWrap.querySelectorAll('.row-edit-btn').forEach((btn) => {
        btn.onclick = () => openRowEditModal(Number(btn.dataset.idx));
      });
    }

    renderLiveSummary();
  };

  const updateRowDisplayOnly = (idx) => {
    const row = container.querySelector(`tr[data-index="${idx}"]`);
    if (!row) return;
    const calc = calculateMeasurement(state.items[idx]);
    if (!calc.valid) return;
    const cells = row.querySelectorAll('td');
    cells[7].textContent = formatCft(calc.cftPerPiece);
    cells[8].innerHTML = `<strong>${formatCft(calc.totalCft)}</strong>`;
    cells[10].innerHTML = `<strong>${formatINR(calc.totalAmount)}</strong>`;
  };

  const renderLiveSummary = () => {
    const sum = calculateBillSummary(state.items, {
      discount: state.discount,
      advancePayment: state.advancePayment,
    });

    const summaryEl = container.querySelector('#ws-live-summary');
    summaryEl.innerHTML = `
      <div class="summary-highlight">
        <div class="highlight-box">
          <span>${escapeHtml(t('grandTotalCft'))}</span>
          <strong>${formatCft(sum.grandTotalCft)}</strong>
        </div>
        <div class="highlight-box">
          <span>${escapeHtml(t('grandTotalAmt'))}</span>
          <strong>${formatINR(sum.finalAmount)}</strong>
        </div>
      </div>

      <div class="summary-row"><span>${escapeHtml(t('totalRoundCft'))}</span><strong class="num">${formatCft(sum.roundCft)} CFT</strong></div>
      <div class="summary-row"><span>${escapeHtml(t('totalRectCft'))}</span><strong class="num">${formatCft(sum.rectCft)} CFT</strong></div>
      <div class="summary-row muted"><span>${escapeHtml(t('entriesRows'))}</span><span class="num">${sum.totalEntries}</span></div>
      <div class="summary-row muted"><span>${escapeHtml(t('totalQuantity'))}</span><span class="num">${sum.totalQuantity} ${escapeHtml(t('pcs'))}</span></div>

      <hr style="border:0;border-top:1px solid #E2E8F0;margin:4px 0;" />

      <div class="summary-row"><span>${escapeHtml(t('roundAmount'))}</span><span class="num">${formatINR(sum.roundAmount)}</span></div>
      <div class="summary-row"><span>${escapeHtml(t('rectAmount'))}</span><span class="num">${formatINR(sum.rectAmount)}</span></div>
      <div class="summary-row total"><span>${escapeHtml(t('subtotal'))}</span><span class="num">${formatINR(sum.subtotal)}</span></div>

      <div class="form-grid form-cols-2" style="margin-top:4px;">
        <div class="field">
          <label>${escapeHtml(t('discountLabel'))}</label>
          <input type="number" id="sum-discount" min="0" step="any" value="${state.discount}" />
        </div>
        <div class="field">
          <label>${escapeHtml(t('advanceLabel'))}</label>
          <input type="number" id="sum-advance" min="0" step="any" value="${state.advancePayment}" />
        </div>
      </div>

      <div class="summary-row total">
        <span>${escapeHtml(t('finalAmount'))}</span>
        <span class="num" id="sum-final">${formatINR(sum.finalAmount)}</span>
      </div>

      <div class="summary-row balance ${sum.remainingBalance <= 0.005 && sum.finalAmount > 0 ? 'settled' : ''}" id="sum-balance-box">
        <span>${escapeHtml(t('remainingBalance'))}</span>
        <span class="num" id="sum-balance">${formatINR(sum.remainingBalance)}</span>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;margin-top:6px;">
        <button type="button" class="btn btn-primary" id="ws-save-bill" ${state.items.length === 0 ? 'disabled' : ''}>
          ${escapeHtml(state.editingBillId ? t('updateBillBtn') : t('saveBillBtn'))}
        </button>
        <button type="button" class="btn btn-secondary" id="ws-save-print" ${state.items.length === 0 ? 'disabled' : ''}>
          ${escapeHtml(state.editingBillId ? t('updatePrintBtn') : t('savePrintBtn'))}
        </button>
        ${
          !state.editingBillId
            ? `<button type="button" class="btn btn-outline" id="ws-save-meas-only" ${state.items.length === 0 ? 'disabled' : ''}>
                 ${escapeHtml(t('saveMeasOnlyBtn'))}
               </button>`
            : `<button type="button" class="btn btn-outline" id="ws-cancel-edit">
                 ${escapeHtml(t('cancelEditBtn'))}
               </button>`
        }
      </div>
    `;

    const discInp = summaryEl.querySelector('#sum-discount');
    const advInp = summaryEl.querySelector('#sum-advance');

    const updateMoneyDisplays = () => {
      const s = calculateBillSummary(state.items, {
        discount: state.discount,
        advancePayment: state.advancePayment,
      });
      summaryEl.querySelector('#sum-final').textContent = formatINR(s.finalAmount);
      summaryEl.querySelector('#sum-balance').textContent = formatINR(s.remainingBalance);
      summaryEl
        .querySelector('#sum-balance-box')
        .classList.toggle('settled', s.remainingBalance <= 0.005 && s.finalAmount > 0);
    };

    discInp.addEventListener('input', () => {
      const val = Number(discInp.value);
      state.discount = Number.isFinite(val) && val >= 0 ? val : 0;
      updateMoneyDisplays();
    });

    advInp.addEventListener('input', () => {
      const val = Number(advInp.value);
      state.advancePayment = Number.isFinite(val) && val >= 0 ? val : 0;
      updateMoneyDisplays();
    });

    summaryEl.querySelector('#ws-save-bill').onclick = () => submitBill({ printAfter: false });
    summaryEl.querySelector('#ws-save-print').onclick = () => submitBill({ printAfter: true });

    const saveMeasBtn = summaryEl.querySelector('#ws-save-meas-only');
    if (saveMeasBtn) {
      saveMeasBtn.onclick = submitStandaloneMeasurements;
    }

    const cancelEditBtn = summaryEl.querySelector('#ws-cancel-edit');
    if (cancelEditBtn) {
      cancelEditBtn.onclick = async () => {
        Object.assign(state, createWorkspaceState(settings));
        navigate('bills');
      };
    }
  };

  const openRowEditModal = (idx) => {
    const item = state.items[idx];
    const r = item.woodType === WOOD_TYPES.ROUND;

    openModal({
      title: `Edit Row #${idx + 1}`,
      html: `
        <form id="ws-row-edit-form">
          <div class="form-grid form-cols-2">
            <div class="field">
              <label>Wood Type</label>
              <select name="woodType" id="wre-type">
                <option value="round" ${r ? 'selected' : ''}>Round Wood (गोल)</option>
                <option value="rectangular" ${!r ? 'selected' : ''}>Rectangular Wood (चौरस)</option>
              </select>
            </div>
            <div class="field">
              <label>Wood Name</label>
              <input type="text" name="woodName" value="${escapeHtml(item.woodName)}" required />
            </div>
            <div class="field">
              <label>Length (Inches)</label>
              <input type="number" step="any" min="0.01" name="lengthInches" value="${item.lengthInches}" required />
            </div>
            <div class="field" id="wre-ghera" ${r ? '' : 'style="display:none"'}>
              <label>Ghera / Circumference (Inches)</label>
              <input type="number" step="any" min="0.01" name="circumferenceInches" value="${item.circumferenceInches ?? ''}" />
            </div>
            <div class="field" id="wre-width" ${!r ? '' : 'style="display:none"'}>
              <label>Width (Inches)</label>
              <input type="number" step="any" min="0.01" name="widthInches" value="${item.widthInches ?? ''}" />
            </div>
            <div class="field" id="wre-height" ${!r ? '' : 'style="display:none"'}>
              <label>Height / Thickness (Inches)</label>
              <input type="number" step="any" min="0.01" name="heightInches" value="${item.heightInches ?? ''}" />
            </div>
            <div class="field">
              <label>Quantity</label>
              <input type="number" step="1" min="1" name="quantity" value="${item.quantity}" required />
            </div>
            <div class="field">
              <label>Rate Per CFT (₹)</label>
              <input type="number" step="any" min="0" name="ratePerCft" value="${item.ratePerCft}" required />
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="wre-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary">Update Row</button>
          </div>
        </form>
      `,
      onReady: ({ bodyEl, close }) => {
        const form = bodyEl.querySelector('#ws-row-edit-form');
        const sel = bodyEl.querySelector('#wre-type');
        sel.onchange = () => {
          const isRnd = sel.value === WOOD_TYPES.ROUND;
          bodyEl.querySelector('#wre-ghera').style.display = isRnd ? '' : 'none';
          bodyEl.querySelector('#wre-width').style.display = isRnd ? 'none' : '';
          bodyEl.querySelector('#wre-height').style.display = isRnd ? 'none' : '';
        };
        bodyEl.querySelector('#wre-cancel').onclick = close;
        form.onsubmit = (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const wt = fd.get('woodType');
          const candidate = {
            woodType: wt,
            woodName: String(fd.get('woodName') || '').trim() || `Piece ${idx + 1}`,
            lengthInches: Number(fd.get('lengthInches')),
            circumferenceInches: wt === 'round' ? Number(fd.get('circumferenceInches')) : null,
            widthInches: wt === 'rectangular' ? Number(fd.get('widthInches')) : null,
            heightInches: wt === 'rectangular' ? Number(fd.get('heightInches')) : null,
            quantity: Number(fd.get('quantity')),
            ratePerCft: Number(fd.get('ratePerCft')),
          };
          const calc = calculateMeasurement(candidate);
          if (!calc.valid) {
            showToast(calc.errors.join(' '), 'error');
            return;
          }
          state.items[idx] = candidate;
          close();
          renderTableAndSummary();
          showToast('Row updated');
        };
      },
    });
  };

  const submitBill = async ({ printAfter }) => {
    if (state.items.length === 0) {
      showToast('Add at least one wood measurement first.', 'error');
      return;
    }

    const summary = calculateBillSummary(state.items, {
      discount: state.discount,
      advancePayment: state.advancePayment,
    });
    if (state.discount > summary.subtotal + 0.0001) {
      showToast('Discount cannot exceed subtotal.', 'error');
      return;
    }

    const payload = {
      billNumber: state.billNumber.trim(),
      billDate: state.billDate,
      customerId: state.customerId ? Number(state.customerId) : null,
      customerName: state.customerName.trim(),
      customerMobile: state.customerMobile.trim(),
      customerAddress: state.customerAddress.trim(),
      discount: state.discount,
      advancePayment: state.advancePayment,
      notes: state.notes.trim(),
      items: state.items,
    };

    try {
      const savedBill = state.editingBillId
        ? await api.updateBill(state.editingBillId, payload)
        : await api.createBill(payload);

      showToast(
        state.editingBillId
          ? `Bill #${savedBill.billNumber} updated!`
          : `Bill #${savedBill.billNumber} saved!`
      );

      // Reset workspace for next bill
      Object.assign(state, createWorkspaceState(settings));
      renderMeasurementWorkspace(container, { state, navigate, refreshSettings });

      if (printAfter) {
        printBillNow(savedBill, settings);
      } else {
        openBillPreviewModal(savedBill.id);
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const submitStandaloneMeasurements = async () => {
    if (state.items.length === 0) return;
    try {
      const saved = await api.createMeasurements({
        measurementDate: state.billDate,
        customerId: state.customerId ? Number(state.customerId) : null,
        customerName: state.customerName.trim(),
        customerMobile: state.customerMobile.trim(),
        customerAddress: state.customerAddress.trim(),
        items: state.items,
      });
      showToast(`Saved ${saved.length} measurement record(s) to history.`);
      Object.assign(state, createWorkspaceState(settings));
      renderMeasurementWorkspace(container, { state, navigate, refreshSettings });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  // Tab switches
  container.querySelector('#tab-round').onclick = () => {
    state.activeTab = WOOD_TYPES.ROUND;
    renderMeasurementWorkspace(container, { state, navigate, refreshSettings });
  };
  container.querySelector('#tab-rect').onclick = () => {
    state.activeTab = WOOD_TYPES.RECTANGULAR;
    renderMeasurementWorkspace(container, { state, navigate, refreshSettings });
  };

  // Live preview listener
  entryForm.addEventListener('input', updateEntryPreview);

  // Add row handler
  entryForm.onsubmit = (e) => {
    e.preventDefault();
    const wt = state.activeTab;
    const rawName = nameInput.value.trim();
    const defaultName = `${wt === 'round' ? 'Round Log' : 'Rect Piece'} #${state.items.length + 1}`;
    const item = {
      woodType: wt,
      woodName: rawName || defaultName,
      lengthInches: Number(lenInput.value),
      circumferenceInches: wt === WOOD_TYPES.ROUND ? Number(gheraInput.value) : null,
      widthInches: wt === WOOD_TYPES.RECTANGULAR ? Number(widthInput.value) : null,
      heightInches: wt === WOOD_TYPES.RECTANGULAR ? Number(heightInput.value) : null,
      quantity: Number(qtyInput.value),
      ratePerCft: Number(rateInput.value),
    };

    const calc = calculateMeasurement(item);
    if (!calc.valid) {
      showToast(calc.errors.join(' '), 'error');
      return;
    }

    state.items.push(item);
    nameInput.value = '';
    lenInput.value = '';
    gheraInput.value = '';
    widthInput.value = '';
    heightInput.value = '';
    qtyInput.value = '1';
    updateEntryPreview();
    renderTableAndSummary();
    lenInput.focus();
  };

  container.querySelector('#ws-clear-items').onclick = () => {
    if (state.items.length === 0) return;
    state.items = [];
    renderTableAndSummary();
  };

  // Customer & bill fields sync
  const custSelect = container.querySelector('#cust-select');
  const custName = container.querySelector('#cust-name');
  const custMobile = container.querySelector('#cust-mobile');
  const custAddr = container.querySelector('#cust-address');
  const billDate = container.querySelector('#bill-date');
  const billNum = container.querySelector('#bill-number');
  const billNotes = container.querySelector('#bill-notes');

  custSelect.onchange = () => {
    state.customerId = custSelect.value;
    const match = customers.find((c) => c.id === Number(custSelect.value));
    if (match) {
      state.customerName = match.name;
      state.customerMobile = match.mobile;
      state.customerAddress = match.address;
      custName.value = match.name;
      custMobile.value = match.mobile;
      custAddr.value = match.address;
    }
  };
  custName.oninput = () => (state.customerName = custName.value);
  custMobile.oninput = () => (state.customerMobile = custMobile.value);
  custAddr.oninput = () => (state.customerAddress = custAddr.value);
  billDate.oninput = () => (state.billDate = billDate.value);
  billNum.oninput = () => (state.billNumber = billNum.value);
  billNotes.oninput = () => (state.notes = billNotes.value);

  updateEntryPreview();
  renderTableAndSummary();
}
