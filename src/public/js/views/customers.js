import { api } from '../api.js';
import { escapeHtml, formatCft, formatINR } from '../format.js';
import { t } from '../i18n.js';
import { openModal, showToast } from '../components/modal.js';

export async function renderCustomers(container, { startBillForCustomer }) {
  let search = '';

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${escapeHtml(t('custTitle'))}</h3>
          <p class="card-subtitle">${escapeHtml(t('custSub'))}</p>
        </div>
        <button class="btn btn-primary btn-sm" id="cust-add-btn">${escapeHtml(t('addCustBtn'))}</button>
      </div>

      <div class="filter-bar">
        <div class="field">
          <label>${escapeHtml(t('lblSearchCust'))}</label>
          <input type="text" id="cust-search-inp" placeholder="${escapeHtml(t('phSearchCust'))}" />
        </div>
      </div>

      <div id="cust-table-wrap">${escapeHtml(t('loading'))}</div>
    </div>
  `;

  const openCustomerFormModal = (existing = null) => {
    openModal({
      title: existing ? t('editCustTitle') : t('addNewCustTitle'),
      html: `
        <form id="cust-modal-form">
          <div class="form-grid" style="gap:12px;">
            <div class="field">
              <label>${escapeHtml(t('lblCustName'))} *</label>
              <input type="text" name="name" value="${escapeHtml(existing?.name || '')}" required placeholder="${escapeHtml(t('phCustName'))}" />
            </div>
            <div class="field">
              <label>${escapeHtml(t('lblMobile'))}</label>
              <input type="text" name="mobile" value="${escapeHtml(existing?.mobile || '')}" placeholder="${escapeHtml(t('phMobile'))}" />
            </div>
            <div class="field">
              <label>${escapeHtml(t('lblAddress'))}</label>
              <textarea name="address" rows="2" placeholder="${escapeHtml(t('phAddress'))}">${escapeHtml(existing?.address || '')}</textarea>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline" id="cm-cancel">${escapeHtml(t('cancel'))}</button>
            <button type="submit" class="btn btn-primary">${escapeHtml(existing ? t('updateCustomer') : t('saveCustomer'))}</button>
          </div>
        </form>
      `,
      onReady: ({ bodyEl, close }) => {
        bodyEl.querySelector('#cm-cancel').onclick = close;
        bodyEl.querySelector('#cust-modal-form').onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const payload = {
            name: fd.get('name'),
            mobile: fd.get('mobile'),
            address: fd.get('address'),
          };
          try {
            if (existing) {
              await api.updateCustomer(existing.id, payload);
              showToast('Customer updated');
            } else {
              await api.createCustomer(payload);
              showToast('Customer added');
            }
            close();
            loadCustomers();
          } catch (err) {
            showToast(err.message, 'error');
          }
        };
      },
    });
  };

  const loadCustomers = async () => {
    try {
      const list = await api.listCustomers(search);
      const wrap = container.querySelector('#cust-table-wrap');

      if (list.length === 0) {
        wrap.innerHTML = `
          <div class="empty-state">
            <h4>${escapeHtml(t('noCustFound'))}</h4>
            <p>${escapeHtml(t('noCustHint'))}</p>
            <button class="btn btn-primary btn-sm" id="cust-empty-add">${escapeHtml(t('addCustBtn'))}</button>
          </div>
        `;
        const btn = wrap.querySelector('#cust-empty-add');
        if (btn) btn.onclick = () => openCustomerFormModal(null);
        return;
      }

      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('lblCustName'))}</th>
                <th>${escapeHtml(t('lblMobile'))}</th>
                <th>${escapeHtml(t('lblAddress'))}</th>
                <th class="num">${escapeHtml(t('thBills'))}</th>
                <th class="num">${escapeHtml(t('thTotalCft'))}</th>
                <th class="num">${escapeHtml(t('thTotalSales'))}</th>
                <th class="num">${escapeHtml(t('thBalanceDue'))}</th>
                <th class="num">${escapeHtml(t('actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${list
                .map(
                  (c) => `
                <tr>
                  <td><strong>${escapeHtml(c.name)}</strong></td>
                  <td>${c.mobile ? escapeHtml(c.mobile) : '<span class="cell-na">—</span>'}</td>
                  <td>${c.address ? escapeHtml(c.address) : '<span class="cell-na">—</span>'}</td>
                  <td class="num">${c.billCount}</td>
                  <td class="num">${formatCft(c.totalCft)}</td>
                  <td class="num"><strong>${formatINR(c.totalSpent)}</strong></td>
                  <td class="num" style="color:${c.totalBalance > 0.01 ? '#DC2626' : '#14532D'};font-weight:700;">
                    ${formatINR(c.totalBalance)}
                  </td>
                  <td class="num">
                    <div class="row-actions">
                      <button class="btn btn-secondary btn-xs cust-bill" data-id="${c.id}">${escapeHtml(t('btnPlusBill'))}</button>
                      <button class="btn btn-outline btn-xs cust-edit" data-id="${c.id}">${escapeHtml(t('edit'))}</button>
                      <button class="btn btn-danger btn-xs cust-del" data-id="${c.id}">${escapeHtml(t('delete'))}</button>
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

      wrap.querySelectorAll('.cust-bill').forEach((btn) => {
        btn.onclick = () => {
          const cust = list.find((c) => c.id === Number(btn.dataset.id));
          if (cust) startBillForCustomer(cust);
        };
      });

      wrap.querySelectorAll('.cust-edit').forEach((btn) => {
        btn.onclick = () => {
          const cust = list.find((c) => c.id === Number(btn.dataset.id));
          if (cust) openCustomerFormModal(cust);
        };
      });

      wrap.querySelectorAll('.cust-del').forEach((btn) => {
        btn.onclick = async () => {
          const cust = list.find((c) => c.id === Number(btn.dataset.id));
          if (!cust) return;
          if (!window.confirm(`Delete customer "${cust.name}"? Existing bills will preserve their name.`)) {
            return;
          }
          try {
            await api.deleteCustomer(cust.id);
            showToast('Customer deleted');
            loadCustomers();
          } catch (err) {
            showToast(err.message, 'error');
          }
        };
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  container.querySelector('#cust-add-btn').onclick = () => openCustomerFormModal(null);
  container.querySelector('#cust-search-inp').oninput = (e) => {
    search = e.target.value;
    loadCustomers();
  };

  loadCustomers();
}
