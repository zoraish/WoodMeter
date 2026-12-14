import { api } from '../api.js';
import { escapeHtml } from '../format.js';
import { getLang, t } from '../i18n.js';
import { showToast } from '../components/modal.js';

export async function renderSettings(container, { refreshSettings, changeLanguage }) {
  const settings = await refreshSettings();
  const activeLang = settings.language || getLang();

  container.innerHTML = `
    <div class="card" style="max-width:780px;">
      <div class="card-header">
        <div>
          <h3 class="card-title">${escapeHtml(t('settingsTitle'))}</h3>
          <p class="card-subtitle">${escapeHtml(t('settingsSub'))}</p>
        </div>
      </div>

      <form id="settings-form">
        <div class="form-grid form-cols-2">
          <div class="field">
            <label>${escapeHtml(t('lblBusinessName'))}</label>
            <input type="text" name="businessName" value="${escapeHtml(settings.businessName)}" required />
          </div>
          <div class="field">
            <label>${escapeHtml(t('lblBusinessPhone'))}</label>
            <input type="text" name="businessPhone" value="${escapeHtml(settings.businessPhone)}" placeholder="+91 98765 43210" />
          </div>
          <div class="field" style="grid-column: span 2;">
            <label>${escapeHtml(t('lblBusinessAddr'))}</label>
            <input type="text" name="businessAddress" value="${escapeHtml(settings.businessAddress)}" placeholder="Timber Market, Industrial Area..." />
          </div>
          <div class="field">
            <label>${escapeHtml(t('lblBusinessGstin'))}</label>
            <input type="text" name="businessGstin" value="${escapeHtml(settings.businessGstin)}" placeholder="27AAAAA0000A1Z5" />
          </div>
          <div class="field">
            <label>${escapeHtml(t('lblBillPrefix'))}</label>
            <input type="text" name="billPrefix" value="${escapeHtml(settings.billPrefix)}" placeholder="WM-" />
          </div>
          <div class="field">
            <label>${escapeHtml(t('lblDefaultRoundRate'))}</label>
            <input type="number" name="defaultRoundRate" step="any" min="0" value="${settings.defaultRoundRate}" required />
          </div>
          <div class="field">
            <label>${escapeHtml(t('lblDefaultRectRate'))}</label>
            <input type="number" name="defaultRectRate" step="any" min="0" value="${settings.defaultRectRate}" required />
          </div>
          <div class="field">
            <label>${escapeHtml(t('lblLanguage'))}</label>
            <select name="language">
              <option value="en" ${activeLang === 'en' ? 'selected' : ''}>English</option>
              <option value="hi" ${activeLang === 'hi' ? 'selected' : ''}>हिंदी (Hindi)</option>
            </select>
          </div>
          <div class="field">
            <label>${escapeHtml(t('lblDefaultNotes'))}</label>
            <input type="text" name="billNotes" value="${escapeHtml(settings.billNotes)}" />
          </div>
        </div>

        <div style="margin-top:18px;display:flex;justify-content:flex-end;">
          <button type="submit" class="btn btn-primary">${escapeHtml(t('saveSettingsBtn'))}</button>
        </div>
      </form>
    </div>
  `;

  container.querySelector('#settings-form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const nextLang = fd.get('language');
    try {
      await api.updateSettings({
        businessName: fd.get('businessName'),
        businessPhone: fd.get('businessPhone'),
        businessAddress: fd.get('businessAddress'),
        businessGstin: fd.get('businessGstin'),
        billPrefix: fd.get('billPrefix'),
        defaultRoundRate: Number(fd.get('defaultRoundRate')),
        defaultRectRate: Number(fd.get('defaultRectRate')),
        billNotes: fd.get('billNotes'),
        language: nextLang,
      });
      await changeLanguage(nextLang, { persist: false });
      showToast(nextLang === 'hi' ? 'सेटिंग्स सहेजी गईं' : 'Settings saved successfully');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
}
