import fs from 'node:fs';
import path from 'node:path';
import {
  calculateMeasurement,
  calculateBillSummary,
  toFiniteNumber,
  WOOD_TYPES,
} from '../shared/calculations.js';
import { ValidationError } from './repositories.js';

const DEFAULT_SETTINGS = {
  businessName: 'WoodMeter Timber Mart',
  businessPhone: '',
  businessAddress: '',
  businessGstin: '',
  billPrefix: 'WM-',
  defaultRoundRate: 1500,
  defaultRectRate: 1200,
  billNotes: 'Thank you for your business!',
  language: 'en',
};

function nowIso() {
  return new Date().toISOString();
}

function todayDate() {
  return new Date().toISOString().slice(0, 10);
}

function computeBillStatus(finalAmount, advancePayment, remainingBalance) {
  if (finalAmount > 0 && remainingBalance <= 0.005) return 'paid';
  if (finalAmount === 0 && advancePayment === 0) return 'paid';
  if (advancePayment > 0) return 'partial';
  return 'unpaid';
}

function isoWeekKey(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '0000-W00';
  const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const days = Math.floor((d - jan1) / 86400000);
  const week = Math.floor((days + jan1.getUTCDay()) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export class JsonWoodMeterRepository {
  constructor(filePath = null) {
    this.filePath = filePath;
    this.data = this._load();
  }

  _load() {
    if (this.filePath && fs.existsSync(this.filePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        return {
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
          customers: Array.isArray(parsed.customers) ? parsed.customers : [],
          bills: Array.isArray(parsed.bills) ? parsed.bills : [],
          measurements: Array.isArray(parsed.measurements) ? parsed.measurements : [],
          seq: parsed.seq || { customer: 0, bill: 0, measurement: 0 },
        };
      } catch {
        // fall through to fresh store
      }
    }
    return {
      settings: { ...DEFAULT_SETTINGS },
      customers: [],
      bills: [],
      measurements: [],
      seq: { customer: 0, bill: 0, measurement: 0 },
    };
  }

  _save() {
    if (!this.filePath) return;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(this.data), 'utf8');
  }

  // ==================== SETTINGS ====================

  getSettings() {
    return { ...DEFAULT_SETTINGS, ...this.data.settings };
  }

  updateSettings(payload) {
    if (payload.defaultRoundRate !== undefined) {
      const r = toFiniteNumber(payload.defaultRoundRate);
      if (!Number.isFinite(r) || r < 0) {
        throw new ValidationError('Default round wood rate must be 0 or greater.');
      }
    }
    if (payload.defaultRectRate !== undefined) {
      const r = toFiniteNumber(payload.defaultRectRate);
      if (!Number.isFinite(r) || r < 0) {
        throw new ValidationError('Default rectangular wood rate must be 0 or greater.');
      }
    }
    if (payload.language !== undefined && !['en', 'hi'].includes(payload.language)) {
      throw new ValidationError('Language must be either "en" or "hi".');
    }

    const s = this.data.settings;
    if (payload.businessName !== undefined) s.businessName = String(payload.businessName).trim();
    if (payload.businessPhone !== undefined) s.businessPhone = String(payload.businessPhone).trim();
    if (payload.businessAddress !== undefined) s.businessAddress = String(payload.businessAddress).trim();
    if (payload.businessGstin !== undefined) s.businessGstin = String(payload.businessGstin).trim();
    if (payload.billPrefix !== undefined) s.billPrefix = String(payload.billPrefix).trim();
    if (payload.defaultRoundRate !== undefined) s.defaultRoundRate = Number(payload.defaultRoundRate);
    if (payload.defaultRectRate !== undefined) s.defaultRectRate = Number(payload.defaultRectRate);
    if (payload.billNotes !== undefined) s.billNotes = String(payload.billNotes).trim();
    if (payload.language !== undefined) s.language = payload.language;

    this._save();
    return this.getSettings();
  }

  // ==================== CUSTOMERS ====================

  _enrichCustomer(c) {
    const custBills = this.data.bills.filter((b) => b.customerId === c.id);
    return {
      ...c,
      billCount: custBills.length,
      totalCft: custBills.reduce((sum, b) => sum + b.totalCft, 0),
      totalSpent: custBills.reduce((sum, b) => sum + b.finalAmount, 0),
      totalBalance: custBills.reduce((sum, b) => sum + b.remainingBalance, 0),
    };
  }

  listCustomers(search = '') {
    const q = String(search || '').trim().toLowerCase();
    return this.data.customers
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.mobile.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q)
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => this._enrichCustomer(c));
  }

  getCustomer(id) {
    const c = this.data.customers.find((x) => x.id === Number(id));
    return c ? this._enrichCustomer(c) : null;
  }

  createCustomer(payload) {
    const name = String(payload.name || '').trim();
    const mobile = String(payload.mobile || '').trim();
    const address = String(payload.address || '').trim();
    if (!name) throw new ValidationError('Customer name is required.');

    const ts = nowIso();
    this.data.seq.customer += 1;
    const customer = {
      id: this.data.seq.customer,
      name,
      mobile,
      address,
      createdAt: ts,
      updatedAt: ts,
    };
    this.data.customers.push(customer);
    this._save();
    return this._enrichCustomer(customer);
  }

  updateCustomer(id, payload) {
    const c = this.data.customers.find((x) => x.id === Number(id));
    if (!c) return null;
    const name = payload.name !== undefined ? String(payload.name).trim() : c.name;
    if (!name) throw new ValidationError('Customer name cannot be empty.');
    c.name = name;
    if (payload.mobile !== undefined) c.mobile = String(payload.mobile).trim();
    if (payload.address !== undefined) c.address = String(payload.address).trim();
    c.updatedAt = nowIso();
    this._save();
    return this._enrichCustomer(c);
  }

  deleteCustomer(id) {
    const idx = this.data.customers.findIndex((x) => x.id === Number(id));
    if (idx === -1) return false;
    this.data.customers.splice(idx, 1);
    for (const b of this.data.bills) {
      if (b.customerId === Number(id)) b.customerId = null;
    }
    for (const m of this.data.measurements) {
      if (m.customerId === Number(id)) m.customerId = null;
    }
    this._save();
    return true;
  }

  // ==================== BILLS ====================

  getNextBillNumber() {
    const prefix = this.data.settings.billPrefix || 'WM-';
    let maxNum = 1000;
    for (const b of this.data.bills) {
      const bn = String(b.billNumber || '');
      if (bn.startsWith(prefix)) {
        const n = Number.parseInt(bn.slice(prefix.length), 10);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      } else {
        const match = bn.match(/(\d+)$/);
        if (match) {
          const n = Number.parseInt(match[1], 10);
          if (Number.isFinite(n) && n > maxNum) maxNum = n;
        }
      }
    }
    return `${prefix}${maxNum + 1}`;
  }

  _validateBillPayload(payload) {
    const items = Array.isArray(payload.items) ? payload.items : [];
    if (items.length === 0) {
      throw new ValidationError('At least one wood measurement item is required.');
    }
    const validatedItems = items.map((item, i) => {
      const calc = calculateMeasurement(item);
      if (!calc.valid) {
        throw new ValidationError(`Row #${i + 1}: ${calc.errors.join(' ')}`);
      }
      return {
        ...calc,
        woodName: String(item.woodName || '').trim() || `Piece ${i + 1}`,
        serialNo: i + 1,
      };
    });

    const discount = toFiniteNumber(payload.discount ?? 0);
    const advancePayment = toFiniteNumber(payload.advancePayment ?? 0);
    if (!Number.isFinite(discount) || discount < 0) {
      throw new ValidationError('Discount must be 0 or greater.');
    }
    if (!Number.isFinite(advancePayment) || advancePayment < 0) {
      throw new ValidationError('Advance payment must be 0 or greater.');
    }
    const summary = calculateBillSummary(validatedItems, { discount, advancePayment });
    if (discount > summary.subtotal + 0.0001) {
      throw new ValidationError('Discount cannot exceed subtotal.');
    }
    return { validatedItems, summary };
  }

  _resolveCustomerForBill(payload) {
    let customerId = payload.customerId ? Number(payload.customerId) : null;
    let customerName = String(payload.customerName || '').trim();
    let customerMobile = String(payload.customerMobile || '').trim();
    let customerAddress = String(payload.customerAddress || '').trim();

    if (customerId) {
      const existing = this.data.customers.find((c) => c.id === customerId);
      if (!existing) customerId = null;
      else {
        if (!customerName) customerName = existing.name;
        if (!customerMobile) customerMobile = existing.mobile;
        if (!customerAddress) customerAddress = existing.address;
      }
    } else if (customerName && payload.saveCustomer !== false) {
      if (customerMobile) {
        const byMobile = this.data.customers.find((c) => c.mobile === customerMobile);
        if (byMobile) customerId = byMobile.id;
      }
      if (!customerId && customerName.toLowerCase() !== 'walk-in customer') {
        const created = this.createCustomer({
          name: customerName,
          mobile: customerMobile,
          address: customerAddress,
        });
        customerId = created.id;
      }
    }
    if (!customerName) customerName = 'Walk-in Customer';
    return { customerId, customerName, customerMobile, customerAddress };
  }

  createBill(payload) {
    const { validatedItems, summary } = this._validateBillPayload(payload);
    const billDate = String(payload.billDate || todayDate()).trim();
    const notes = String(payload.notes || '').trim();
    const billNumber = String(payload.billNumber || '').trim() || this.getNextBillNumber();

    if (this.data.bills.some((b) => b.billNumber === billNumber)) {
      throw new ValidationError(`Bill number "${billNumber}" already exists.`);
    }

    const cust = this._resolveCustomerForBill(payload);
    const status = computeBillStatus(
      summary.finalAmount,
      summary.advancePayment,
      summary.remainingBalance
    );
    const ts = nowIso();
    this.data.seq.bill += 1;
    const bill = {
      id: this.data.seq.bill,
      billNumber,
      billDate,
      customerId: cust.customerId,
      customerName: cust.customerName,
      customerMobile: cust.customerMobile,
      customerAddress: cust.customerAddress,
      roundCft: summary.roundCft,
      rectCft: summary.rectCft,
      totalCft: summary.grandTotalCft,
      roundAmount: summary.roundAmount,
      rectAmount: summary.rectAmount,
      subtotal: summary.subtotal,
      discount: summary.discount,
      finalAmount: summary.finalAmount,
      advancePayment: summary.advancePayment,
      remainingBalance: summary.remainingBalance,
      totalPieces: summary.totalEntries,
      totalQuantity: summary.totalQuantity,
      notes,
      status,
      createdAt: ts,
      updatedAt: ts,
    };
    this.data.bills.push(bill);

    for (const item of validatedItems) {
      this.data.seq.measurement += 1;
      this.data.measurements.push({
        id: this.data.seq.measurement,
        billId: bill.id,
        billNumber: bill.billNumber,
        serialNo: item.serialNo,
        woodType: item.woodType,
        woodName: item.woodName,
        lengthInches: item.lengthInches,
        circumferenceInches: item.circumferenceInches,
        diameterInches: item.diameterInches,
        widthInches: item.widthInches,
        heightInches: item.heightInches,
        quantity: item.quantity,
        ratePerCft: item.ratePerCft,
        cftPerPiece: item.cftPerPiece,
        totalCft: item.totalCft,
        totalAmount: item.totalAmount,
        measurementDate: billDate,
        customerId: cust.customerId,
        customerName: cust.customerName,
        customerMobile: cust.customerMobile,
        createdAt: ts,
        updatedAt: ts,
      });
    }

    this._save();
    return this.getBill(bill.id);
  }

  updateBill(id, payload) {
    const billId = Number(id);
    const bill = this.data.bills.find((b) => b.id === billId);
    if (!bill) return null;

    const { validatedItems, summary } = this._validateBillPayload(payload);
    const billDate = String(payload.billDate || bill.billDate).trim();
    const billNumber = String(payload.billNumber || bill.billNumber).trim();
    const notes = payload.notes !== undefined ? String(payload.notes).trim() : bill.notes;

    if (this.data.bills.some((b) => b.billNumber === billNumber && b.id !== billId)) {
      throw new ValidationError(`Bill number "${billNumber}" already exists.`);
    }

    const cust = this._resolveCustomerForBill(payload);
    const ts = nowIso();
    Object.assign(bill, {
      billNumber,
      billDate,
      customerId: cust.customerId,
      customerName: cust.customerName,
      customerMobile: cust.customerMobile,
      customerAddress: cust.customerAddress,
      roundCft: summary.roundCft,
      rectCft: summary.rectCft,
      totalCft: summary.grandTotalCft,
      roundAmount: summary.roundAmount,
      rectAmount: summary.rectAmount,
      subtotal: summary.subtotal,
      discount: summary.discount,
      finalAmount: summary.finalAmount,
      advancePayment: summary.advancePayment,
      remainingBalance: summary.remainingBalance,
      totalPieces: summary.totalEntries,
      totalQuantity: summary.totalQuantity,
      notes,
      status: computeBillStatus(
        summary.finalAmount,
        summary.advancePayment,
        summary.remainingBalance
      ),
      updatedAt: ts,
    });

    this.data.measurements = this.data.measurements.filter((m) => m.billId !== billId);
    for (const item of validatedItems) {
      this.data.seq.measurement += 1;
      this.data.measurements.push({
        id: this.data.seq.measurement,
        billId: bill.id,
        billNumber: bill.billNumber,
        serialNo: item.serialNo,
        woodType: item.woodType,
        woodName: item.woodName,
        lengthInches: item.lengthInches,
        circumferenceInches: item.circumferenceInches,
        diameterInches: item.diameterInches,
        widthInches: item.widthInches,
        heightInches: item.heightInches,
        quantity: item.quantity,
        ratePerCft: item.ratePerCft,
        cftPerPiece: item.cftPerPiece,
        totalCft: item.totalCft,
        totalAmount: item.totalAmount,
        measurementDate: billDate,
        customerId: cust.customerId,
        customerName: cust.customerName,
        customerMobile: cust.customerMobile,
        createdAt: ts,
        updatedAt: ts,
      });
    }

    this._save();
    return this.getBill(billId);
  }

  listBills(filters = {}) {
    let rows = [...this.data.bills];
    if (filters.search) {
      const q = String(filters.search).trim().toLowerCase();
      rows = rows.filter(
        (b) =>
          b.billNumber.toLowerCase().includes(q) ||
          b.customerName.toLowerCase().includes(q) ||
          b.customerMobile.toLowerCase().includes(q)
      );
    }
    if (filters.customerId) {
      rows = rows.filter((b) => b.customerId === Number(filters.customerId));
    }
    if (filters.dateFrom) rows = rows.filter((b) => b.billDate >= filters.dateFrom);
    if (filters.dateTo) rows = rows.filter((b) => b.billDate <= filters.dateTo);
    if (filters.status && filters.status !== 'all') {
      rows = rows.filter((b) => b.status === filters.status);
    }
    rows.sort((a, b) => b.billDate.localeCompare(a.billDate) || b.id - a.id);
    if (filters.limit) rows = rows.slice(0, Number(filters.limit));
    return rows;
  }

  getBill(id) {
    const bill = this.data.bills.find((b) => b.id === Number(id));
    if (!bill) return null;
    const items = this.data.measurements
      .filter((m) => m.billId === bill.id)
      .sort((a, b) => a.serialNo - b.serialNo || a.id - b.id);
    return { ...bill, items };
  }

  deleteBill(id) {
    const billId = Number(id);
    const idx = this.data.bills.findIndex((b) => b.id === billId);
    if (idx === -1) return false;
    this.data.bills.splice(idx, 1);
    this.data.measurements = this.data.measurements.filter((m) => m.billId !== billId);
    this._save();
    return true;
  }

  recalculateBill(billId) {
    const bill = this.data.bills.find((b) => b.id === Number(billId));
    if (!bill) return null;
    const items = this.data.measurements
      .filter((m) => m.billId === Number(billId))
      .sort((a, b) => a.serialNo - b.serialNo || a.id - b.id);

    items.forEach((it, idx) => {
      it.serialNo = idx + 1;
    });

    const discount = Math.min(
      Number(bill.discount) || 0,
      items.reduce((a, b) => a + b.totalAmount, 0)
    );
    const summary = calculateBillSummary(items, {
      discount,
      advancePayment: Number(bill.advancePayment) || 0,
    });

    Object.assign(bill, {
      roundCft: summary.roundCft,
      rectCft: summary.rectCft,
      totalCft: summary.grandTotalCft,
      roundAmount: summary.roundAmount,
      rectAmount: summary.rectAmount,
      subtotal: summary.subtotal,
      discount: summary.discount,
      finalAmount: summary.finalAmount,
      remainingBalance: summary.remainingBalance,
      totalPieces: summary.totalEntries,
      totalQuantity: summary.totalQuantity,
      status: computeBillStatus(
        summary.finalAmount,
        summary.advancePayment,
        summary.remainingBalance
      ),
      updatedAt: nowIso(),
    });
    this._save();
    return this.getBill(billId);
  }

  // ==================== MEASUREMENTS ====================

  listMeasurements(filters = {}) {
    let rows = [...this.data.measurements];
    if (filters.search) {
      const q = String(filters.search).trim().toLowerCase();
      rows = rows.filter(
        (m) =>
          m.woodName.toLowerCase().includes(q) ||
          m.customerName.toLowerCase().includes(q) ||
          m.customerMobile.toLowerCase().includes(q) ||
          String(m.billNumber || '').toLowerCase().includes(q)
      );
    }
    if (filters.customerName) {
      const q = String(filters.customerName).trim().toLowerCase();
      rows = rows.filter((m) => m.customerName.toLowerCase().includes(q));
    }
    if (filters.mobile) {
      const q = String(filters.mobile).trim().toLowerCase();
      rows = rows.filter((m) => m.customerMobile.toLowerCase().includes(q));
    }
    if (filters.woodType && filters.woodType !== 'all') {
      rows = rows.filter((m) => m.woodType === filters.woodType);
    }
    if (filters.dateFrom) rows = rows.filter((m) => m.measurementDate >= filters.dateFrom);
    if (filters.dateTo) rows = rows.filter((m) => m.measurementDate <= filters.dateTo);
    if (filters.billId) rows = rows.filter((m) => m.billId === Number(filters.billId));

    rows.sort((a, b) => b.measurementDate.localeCompare(a.measurementDate) || b.id - a.id);
    if (filters.limit) rows = rows.slice(0, Number(filters.limit));
    return rows;
  }

  getMeasurement(id) {
    return this.data.measurements.find((m) => m.id === Number(id)) || null;
  }

  createStandaloneMeasurements(payload) {
    const items = Array.isArray(payload.items) ? payload.items : [payload];
    if (items.length === 0) throw new ValidationError('At least one measurement is required.');
    const measurementDate = String(payload.measurementDate || todayDate()).trim();
    const cust = this._resolveCustomerForBill({
      customerId: payload.customerId,
      customerName: payload.customerName,
      customerMobile: payload.customerMobile,
      customerAddress: payload.customerAddress,
      saveCustomer: payload.saveCustomer ?? false,
    });

    const created = [];
    const ts = nowIso();
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const calc = calculateMeasurement(item);
      if (!calc.valid) {
        throw new ValidationError(`Row #${i + 1}: ${calc.errors.join(' ')}`);
      }
      this.data.seq.measurement += 1;
      const m = {
        id: this.data.seq.measurement,
        billId: null,
        billNumber: null,
        serialNo: i + 1,
        woodType: calc.woodType,
        woodName: String(item.woodName || '').trim() || `Piece ${i + 1}`,
        lengthInches: calc.lengthInches,
        circumferenceInches: calc.circumferenceInches,
        diameterInches: calc.diameterInches,
        widthInches: calc.widthInches,
        heightInches: calc.heightInches,
        quantity: calc.quantity,
        ratePerCft: calc.ratePerCft,
        cftPerPiece: calc.cftPerPiece,
        totalCft: calc.totalCft,
        totalAmount: calc.totalAmount,
        measurementDate: item.measurementDate || measurementDate,
        customerId: cust.customerId,
        customerName:
          cust.customerName === 'Walk-in Customer' && !payload.customerName
            ? ''
            : cust.customerName,
        customerMobile: cust.customerMobile,
        createdAt: ts,
        updatedAt: ts,
      };
      this.data.measurements.push(m);
      created.push(m);
    }

    this._save();
    return created;
  }

  updateMeasurement(id, payload) {
    const m = this.getMeasurement(id);
    if (!m) return null;

    const merged = {
      woodType: payload.woodType ?? m.woodType,
      woodName: payload.woodName !== undefined ? String(payload.woodName).trim() : m.woodName,
      lengthInches: payload.lengthInches ?? m.lengthInches,
      circumferenceInches: payload.circumferenceInches ?? m.circumferenceInches,
      widthInches: payload.widthInches ?? m.widthInches,
      heightInches: payload.heightInches ?? m.heightInches,
      quantity: payload.quantity ?? m.quantity,
      ratePerCft: payload.ratePerCft ?? m.ratePerCft,
    };

    const calc = calculateMeasurement(merged);
    if (!calc.valid) throw new ValidationError(calc.errors.join(' '));

    Object.assign(m, {
      woodType: calc.woodType,
      woodName: merged.woodName || m.woodName || `Piece ${m.serialNo}`,
      lengthInches: calc.lengthInches,
      circumferenceInches: calc.circumferenceInches,
      diameterInches: calc.diameterInches,
      widthInches: calc.widthInches,
      heightInches: calc.heightInches,
      quantity: calc.quantity,
      ratePerCft: calc.ratePerCft,
      cftPerPiece: calc.cftPerPiece,
      totalCft: calc.totalCft,
      totalAmount: calc.totalAmount,
      measurementDate:
        payload.measurementDate !== undefined
          ? String(payload.measurementDate).trim()
          : m.measurementDate,
      updatedAt: nowIso(),
    });

    let updatedBill = null;
    if (m.billId) {
      updatedBill = this.recalculateBill(m.billId);
    } else {
      this._save();
    }
    return { measurement: m, updatedBill };
  }

  deleteMeasurement(id) {
    const idx = this.data.measurements.findIndex((m) => m.id === Number(id));
    if (idx === -1) return null;
    const existing = this.data.measurements[idx];
    this.data.measurements.splice(idx, 1);

    let updatedBill = null;
    if (existing.billId) {
      const remaining = this.data.measurements.filter((m) => m.billId === existing.billId);
      if (remaining.length === 0) {
        this.data.bills = this.data.bills.filter((b) => b.id !== existing.billId);
      } else {
        updatedBill = this.recalculateBill(existing.billId);
      }
    }
    this._save();
    return { deleted: true, billId: existing.billId, updatedBill };
  }

  // ==================== DASHBOARD & ANALYTICS ====================

  getDashboardStats() {
    let totalRoundWoodPieces = 0;
    let totalRectangularWoodPieces = 0;
    let totalRoundCft = 0;
    let totalRectCft = 0;
    let totalVolumeCft = 0;

    for (const m of this.data.measurements) {
      totalVolumeCft += m.totalCft;
      if (m.woodType === WOOD_TYPES.ROUND) {
        totalRoundWoodPieces += m.quantity;
        totalRoundCft += m.totalCft;
      } else {
        totalRectangularWoodPieces += m.quantity;
        totalRectCft += m.totalCft;
      }
    }

    return {
      totalWoodRecords: this.data.measurements.length,
      totalRoundWoodPieces,
      totalRectangularWoodPieces,
      totalRoundCft,
      totalRectCft,
      totalVolumeCft,
      totalBills: this.data.bills.length,
      totalSalesAmount: this.data.bills.reduce((a, b) => a + b.finalAmount, 0),
      totalReceivables: this.data.bills.reduce((a, b) => a + b.remainingBalance, 0),
      totalCustomers: this.data.customers.length,
      recentMeasurements: this.listMeasurements({ limit: 8 }),
      recentBills: this.listBills({ limit: 6 }),
    };
  }

  getReports(filters = {}) {
    const meas = this.listMeasurements({
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
    });
    const bills = this.listBills({
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
    });

    const summary = {
      totalRecords: meas.length,
      totalQuantity: 0,
      totalCftSold: 0,
      totalMeasurementValue: 0,
      roundCft: 0,
      roundSales: 0,
      roundQuantity: 0,
      rectCft: 0,
      rectSales: 0,
      rectQuantity: 0,
      totalBills: bills.length,
      totalRevenue: bills.reduce((a, b) => a + b.finalAmount, 0),
      totalDiscount: bills.reduce((a, b) => a + b.discount, 0),
      totalCollected: bills.reduce((a, b) => a + b.advancePayment, 0),
      totalBalance: bills.reduce((a, b) => a + b.remainingBalance, 0),
    };

    const dailyMap = new Map();
    const weeklyMap = new Map();
    const monthlyMap = new Map();

    for (const m of meas) {
      summary.totalQuantity += m.quantity;
      summary.totalCftSold += m.totalCft;
      summary.totalMeasurementValue += m.totalAmount;
      const isRound = m.woodType === WOOD_TYPES.ROUND;
      if (isRound) {
        summary.roundCft += m.totalCft;
        summary.roundSales += m.totalAmount;
        summary.roundQuantity += m.quantity;
      } else {
        summary.rectCft += m.totalCft;
        summary.rectSales += m.totalAmount;
        summary.rectQuantity += m.quantity;
      }

      const addPeriod = (map, period, extra = {}) => {
        if (!map.has(period)) {
          map.set(period, {
            period,
            ...extra,
            entries: 0,
            quantity: 0,
            round_cft: 0,
            rect_cft: 0,
            total_cft: 0,
            round_sales: 0,
            rect_sales: 0,
            total_amount: 0,
          });
        }
        const row = map.get(period);
        row.entries += 1;
        row.quantity += m.quantity;
        row.total_cft += m.totalCft;
        row.total_amount += m.totalAmount;
        if (isRound) {
          row.round_cft += m.totalCft;
          row.round_sales += m.totalAmount;
        } else {
          row.rect_cft += m.totalCft;
          row.rect_sales += m.totalAmount;
        }
        if (row.week_start && m.measurementDate < row.week_start) row.week_start = m.measurementDate;
        if (row.week_end && m.measurementDate > row.week_end) row.week_end = m.measurementDate;
      };

      addPeriod(dailyMap, m.measurementDate);
      addPeriod(weeklyMap, isoWeekKey(m.measurementDate), {
        week_start: m.measurementDate,
        week_end: m.measurementDate,
      });
      addPeriod(monthlyMap, m.measurementDate.slice(0, 7));
    }

    const custMap = new Map();
    for (const b of bills) {
      const key = b.customerId ? `id:${b.customerId}` : `${b.customerName}|${b.customerMobile}`;
      if (!custMap.has(key)) {
        custMap.set(key, {
          customer_name: b.customerName || 'Walk-in Customer',
          customer_mobile: b.customerMobile || '',
          bill_count: 0,
          round_cft: 0,
          rect_cft: 0,
          total_cft: 0,
          total_sales: 0,
          total_paid: 0,
          total_balance: 0,
        });
      }
      const c = custMap.get(key);
      c.bill_count += 1;
      c.round_cft += b.roundCft;
      c.rect_cft += b.rectCft;
      c.total_cft += b.totalCft;
      c.total_sales += b.finalAmount;
      c.total_paid += b.advancePayment;
      c.total_balance += b.remainingBalance;
    }

    return {
      summary,
      daily: [...dailyMap.values()].sort((a, b) => b.period.localeCompare(a.period)),
      weekly: [...weeklyMap.values()].sort((a, b) => b.period.localeCompare(a.period)),
      monthly: [...monthlyMap.values()].sort((a, b) => b.period.localeCompare(a.period)),
      customerWise: [...custMap.values()].sort((a, b) => b.total_sales - a.total_sales),
    };
  }
}
