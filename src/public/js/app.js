import { api } from './api.js';
import { ICONS } from './format.js';
import { applyStaticTranslations, getLang, setLang, t } from './i18n.js';
import { renderDashboard } from './views/dashboard.js';
import {
  createWorkspaceState,
  renderMeasurementWorkspace,
} from './views/measurementWorkspace.js';
import { renderAllMeasurements } from './views/allMeasurements.js';
import { renderCustomers } from './views/customers.js';
import { renderBills } from './views/bills.js';
import { renderHistory } from './views/history.js';
import { renderReports } from './views/reports.js';
import { renderSettings } from './views/settings.js';

let currentRoute = 'dashboard';
let cachedSettings = null;
let workspaceState = null;

function syncLanguageButtons() {
  const lang = getLang();
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.lang === lang);
  });
}

async function refreshSettings() {
  cachedSettings = await api.getSettings();
  const badge = document.getElementById('business-badge');
  if (badge) {
    badge.textContent = cachedSettings.businessName || 'WoodMeter Timber Mart';
  }
  if (!workspaceState) {
    workspaceState = createWorkspaceState(cachedSettings);
  } else {
    workspaceState.defaultRoundRate = cachedSettings.defaultRoundRate;
    workspaceState.defaultRectRate = cachedSettings.defaultRectRate;
  }
  return cachedSettings;
}

async function changeLanguage(lang, { persist = true } = {}) {
  setLang(lang);
  syncLanguageButtons();
  applyStaticTranslations();

  if (persist) {
    try {
      await api.updateSettings({ language: getLang() });
    } catch {
      // keep local language active even if settings save fails
    }
  }
  await refreshSettings();
  await navigate(currentRoute);
}

function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-backdrop').hidden = true;
}

function updateActiveNav(route, woodType = null) {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === route);
  });
  document.querySelectorAll('.nav-subitem').forEach((btn) => {
    const match =
      route === 'new-measurement' &&
      btn.dataset.type === (woodType || workspaceState?.activeTab || 'round');
    btn.classList.toggle('active', match);
  });
}

async function navigate(route, options = {}) {
  currentRoute = route;
  closeMobileSidebar();

  if (!cachedSettings) {
    await refreshSettings();
  }

  if (route === 'new-measurement') {
    if (options.freshBill) {
      workspaceState = createWorkspaceState(cachedSettings);
    }
    if (options.woodType) {
      workspaceState.activeTab = options.woodType;
    }
  }

  document.getElementById('page-title').textContent = t(`route_${route}_title`);
  document.getElementById('page-subtitle').textContent = t(`route_${route}_sub`);
  updateActiveNav(route, workspaceState?.activeTab);

  const mainEl = document.getElementById('main-content');
  const ctx = {
    navigate,
    refreshSettings,
    changeLanguage,
    state: workspaceState,
    editBillInWorkspace(bill) {
      workspaceState = {
        ...createWorkspaceState(cachedSettings),
        editingBillId: bill.id,
        billNumber: bill.billNumber,
        billDate: bill.billDate,
        customerId: bill.customerId ? String(bill.customerId) : '',
        customerName: bill.customerName || '',
        customerMobile: bill.customerMobile || '',
        customerAddress: bill.customerAddress || '',
        notes: bill.notes || '',
        discount: Number(bill.discount) || 0,
        advancePayment: Number(bill.advancePayment) || 0,
        activeTab: bill.items?.[0]?.woodType || 'round',
        items: (bill.items || []).map((it) => ({
          woodType: it.woodType,
          woodName: it.woodName,
          lengthInches: it.lengthInches,
          circumferenceInches: it.circumferenceInches,
          widthInches: it.widthInches,
          heightInches: it.heightInches,
          quantity: it.quantity,
          ratePerCft: it.ratePerCft,
        })),
      };
      navigate('new-measurement');
    },
    startBillForCustomer(customer) {
      workspaceState = createWorkspaceState(cachedSettings);
      workspaceState.customerId = String(customer.id);
      workspaceState.customerName = customer.name || '';
      workspaceState.customerMobile = customer.mobile || '';
      workspaceState.customerAddress = customer.address || '';
      navigate('new-measurement');
    },
  };

  switch (route) {
    case 'dashboard':
      await renderDashboard(mainEl, ctx);
      break;
    case 'new-measurement':
      await renderMeasurementWorkspace(mainEl, ctx);
      break;
    case 'all-measurements':
      await renderAllMeasurements(mainEl, ctx);
      break;
    case 'customers':
      await renderCustomers(mainEl, ctx);
      break;
    case 'bills':
      await renderBills(mainEl, ctx);
      break;
    case 'history':
      await renderHistory(mainEl, ctx);
      break;
    case 'reports':
      await renderReports(mainEl, ctx);
      break;
    case 'settings':
      await renderSettings(mainEl, ctx);
      break;
    default:
      await renderDashboard(mainEl, ctx);
  }
}

function initIcons() {
  document.querySelectorAll('[data-icon]').forEach((el) => {
    const key = el.dataset.icon;
    if (ICONS[key]) el.innerHTML = ICONS[key];
  });
}

function initNavigation() {
  document.querySelectorAll('.nav-item, .nav-subitem').forEach((btn) => {
    btn.onclick = () => {
      const route = btn.dataset.route;
      const woodType = btn.dataset.type || null;
      navigate(route, woodType ? { woodType } : {});
    };
  });

  document.getElementById('topbar-new-bill-btn').onclick = () => {
    navigate('new-measurement', { woodType: 'round', freshBill: true });
  };

  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.onclick = () => changeLanguage(btn.dataset.lang, { persist: true });
  });

  document.getElementById('open-sidebar-btn').onclick = () => {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('sidebar-backdrop').hidden = false;
  };
  document.getElementById('close-sidebar-btn').onclick = closeMobileSidebar;
  document.getElementById('sidebar-backdrop').onclick = closeMobileSidebar;
}

async function bootstrap() {
  initIcons();
  initNavigation();
  await refreshSettings();
  if (cachedSettings?.language) {
    setLang(cachedSettings.language);
  }
  syncLanguageButtons();
  applyStaticTranslations();
  await navigate('dashboard');
}

bootstrap();
