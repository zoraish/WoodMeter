import {
  calculateMeasurement,
  calculateBillSummary,
  toFiniteNumber,
  WOOD_TYPES,
} from '../shared/calculations.js';

function nowIso() {
  return new Date().toISOString();
}

function todayDate() {
  return new Date().toISOString().slice(0, 10);
}

export function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

function computeBillStatus(finalAmount, advancePayment, remainingBalance) {
  if (finalAmount > 0 && remainingBalance <= 0.005) return 'paid';
  if (finalAmount === 0 && advancePayment === 0) return 'paid';
  if (advancePayment > 0) return 'partial';
  return 'unpaid';
}

function mapMeasurementRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    billId: row.bill_id,
    billNumber: row.bill_number || null,
    serialNo: row.serial_no,
    woodType: row.wood_type,
    woodName: row.wood_name,
    lengthInches: row.length_inches,
    circumferenceInches: row.circumference_inches,
    diameterInches: row.diameter_inches,
    widthInches: row.width_inches,
    heightInches: row.height_inches,
    quantity: row.quantity,
    ratePerCft: row.rate_per_cft,
    cftPerPiece: row.cft_per_piece,
    totalCft: row.total_cft,
    totalAmount: row.total_amount,
    measurementDate: row.measurement_date,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerMobile: row.customer_mobile,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapBillRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    billNumber: row.bill_number,
    billDate: row.bill_date,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerMobile: row.customer_mobile,
    customerAddress: row.customer_address,
    roundCft: row.round_cft,
    rectCft: row.rect_cft,
    totalCft: row.total_cft,
    roundAmount: row.round_amount,
    rectAmount: row.rect_amount,
    subtotal: row.subtotal,
    discount: row.discount,
    finalAmount: row.final_amount,
    advancePayment: row.advance_payment,
    remainingBalance: row.remaining_balance,
    totalPieces: row.total_pieces,
    totalQuantity: row.total_quantity,
    notes: row.notes,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCustomerRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    mobile: row.mobile,
    address: row.address,
    billCount: row.bill_count ?? 0,
    totalCft: row.total_cft ?? 0,
    totalSpent: row.total_spent ?? 0,
    totalBalance: row.total_balance ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class WoodMeterRepository {
  constructor(db) {
    this.db = db;
  }

  // ==================== SETTINGS ====================

  getSettings() {
    const rows = this.db.prepare('SELECT key, value FROM settings').all();
    const out = {};
    for (const row of rows) {
      out[row.key] = row.value;
    }
    return {
      businessName: out.business_name || 'WoodMeter Timber Mart',
      businessPhone: out.business_phone || '',
      businessAddress: out.business_address || '',
      businessGstin: out.business_gstin || '',
      billPrefix: out.bill_prefix || 'WM-',
      defaultRoundRate: Number(out.default_round_rate ?? 1500),
      defaultRectRate: Number(out.default_rect_rate ?? 1200),
      billNotes: out.bill_notes || 'Thank you for your business!',
      language: out.language === 'hi' ? 'hi' : 'en',
    };
  }

  updateSettings(payload) {
    const map = {
      businessName: 'business_name',
      businessPhone: 'business_phone',
      businessAddress: 'business_address',
      businessGstin: 'business_gstin',
      billPrefix: 'bill_prefix',
      defaultRoundRate: 'default_round_rate',
      defaultRectRate: 'default_rect_rate',
      billNotes: 'bill_notes',
      language: 'language',
    };

    if (payload.language !== undefined && !['en', 'hi'].includes(payload.language)) {
      throw new ValidationError('Language must be either "en" or "hi".');
    }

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

    const upsert = this.db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    );

    withTransaction(this.db, () => {
      for (const [prop, key] of Object.entries(map)) {
        if (payload[prop] !== undefined && payload[prop] !== null) {
          upsert.run(key, String(payload[prop]).trim());
        }
      }
    });

    return this.getSettings();
  }

  // ==================== CUSTOMERS ====================

  listCustomers(search = '') {
    const q = String(search || '').trim();
    const like = `%${q}%`;
    const sql = `
      SELECT
        c.*,
        COUNT(b.id) AS bill_count,
        COALESCE(SUM(b.total_cft), 0) AS total_cft,
        COALESCE(SUM(b.final_amount), 0) AS total_spent,
        COALESCE(SUM(b.remaining_balance), 0) AS total_balance
      FROM customers c
      LEFT JOIN bills b ON b.customer_id = c.id
      ${q ? 'WHERE c.name LIKE ? OR c.mobile LIKE ? OR c.address LIKE ?' : ''}
      GROUP BY c.id
      ORDER BY c.name COLLATE NOCASE ASC
    `;
    const rows = q
      ? this.db.prepare(sql).all(like, like, like)
      : this.db.prepare(sql).all();
    return rows.map(mapCustomerRow);
  }

  getCustomer(id) {
    const row = this.db
      .prepare(
        `
        SELECT
          c.*,
          COUNT(b.id) AS bill_count,
          COALESCE(SUM(b.total_cft), 0) AS total_cft,
          COALESCE(SUM(b.final_amount), 0) AS total_spent,
          COALESCE(SUM(b.remaining_balance), 0) AS total_balance
        FROM customers c
        LEFT JOIN bills b ON b.customer_id = c.id
        WHERE c.id = ?
        GROUP BY c.id
      `
      )
      .get(Number(id));
    return mapCustomerRow(row);
  }

  createCustomer(payload) {
    const name = String(payload.name || '').trim();
    const mobile = String(payload.mobile || '').trim();
    const address = String(payload.address || '').trim();

    if (!name) {
      throw new ValidationError('Customer name is required.');
    }

    const ts = nowIso();
    const res = this.db
      .prepare(
        'INSERT INTO customers (name, mobile, address, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(name, mobile, address, ts, ts);

    return this.getCustomer(res.lastInsertRowid);
  }

  updateCustomer(id, payload) {
    const existing = this.getCustomer(id);
    if (!existing) return null;

    const name =
      payload.name !== undefined ? String(payload.name).trim() : existing.name;
    const mobile =
      payload.mobile !== undefined
        ? String(payload.mobile).trim()
        : existing.mobile;
    const address =
      payload.address !== undefined
        ? String(payload.address).trim()
        : existing.address;

    if (!name) {
      throw new ValidationError('Customer name cannot be empty.');
    }

    const ts = nowIso();
    withTransaction(this.db, () => {
      this.db
        .prepare(
          'UPDATE customers SET name = ?, mobile = ?, address = ?, updated_at = ? WHERE id = ?'
        )
        .run(name, mobile, address, ts, Number(id));
    });

    return this.getCustomer(id);
  }

  deleteCustomer(id) {
    const existing = this.getCustomer(id);
    if (!existing) return false;
    this.db.prepare('DELETE FROM customers WHERE id = ?').run(Number(id));
    return true;
  }

  // ==================== BILL NUMBERS ====================

  getNextBillNumber() {
    const settings = this.getSettings();
    const prefix = settings.billPrefix || 'WM-';
    const rows = this.db.prepare('SELECT bill_number FROM bills').all();

    let maxNum = 1000;
    for (const row of rows) {
      const bn = String(row.bill_number || '');
      if (bn.startsWith(prefix)) {
        const tail = bn.slice(prefix.length);
        const n = Number.parseInt(tail, 10);
        if (Number.isFinite(n) && n > maxNum) {
          maxNum = n;
        }
      } else {
        const match = bn.match(/(\d+)$/);
        if (match) {
          const n = Number.parseInt(match[1], 10);
          if (Number.isFinite(n) && n > maxNum) {
            maxNum = n;
          }
        }
      }
    }

    return `${prefix}${maxNum + 1}`;
  }

  // ==================== BILLS ====================

  _validateBillPayload(payload) {
    const items = Array.isArray(payload.items) ? payload.items : [];
    if (items.length === 0) {
      throw new ValidationError('At least one wood measurement item is required.');
    }

    const validatedItems = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const calc = calculateMeasurement(item);
      if (!calc.valid) {
        throw new ValidationError(
          `Row #${i + 1}: ${calc.errors.join(' ')}`
        );
      }
      validatedItems.push({
        ...calc,
        woodName: String(item.woodName || '').trim() || `Piece ${i + 1}`,
        serialNo: i + 1,
      });
    }

    const discount = toFiniteNumber(payload.discount ?? 0);
    const advancePayment = toFiniteNumber(payload.advancePayment ?? 0);

    if (!Number.isFinite(discount) || discount < 0) {
      throw new ValidationError('Discount must be 0 or greater.');
    }
    if (!Number.isFinite(advancePayment) || advancePayment < 0) {
      throw new ValidationError('Advance payment must be 0 or greater.');
    }

    const summary = calculateBillSummary(validatedItems, {
      discount,
      advancePayment,
    });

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
      const existing = this.db
        .prepare('SELECT * FROM customers WHERE id = ?')
        .get(customerId);
      if (!existing) {
        customerId = null;
      } else {
        if (!customerName) customerName = existing.name;
        if (!customerMobile) customerMobile = existing.mobile;
        if (!customerAddress) customerAddress = existing.address;
      }
    } else if (customerName && payload.saveCustomer !== false) {
      // Check if an exact mobile match or exact name+mobile match exists, else create
      if (customerMobile) {
        const byMobile = this.db
          .prepare('SELECT * FROM customers WHERE mobile = ? LIMIT 1')
          .get(customerMobile);
        if (byMobile) {
          customerId = byMobile.id;
        }
      }
      if (!customerId && customerName.toLowerCase() !== 'walk-in customer') {
        const ts = nowIso();
        const res = this.db
          .prepare(
            'INSERT INTO customers (name, mobile, address, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
          )
          .run(customerName, customerMobile, customerAddress, ts, ts);
        customerId = Number(res.lastInsertRowid);
      }
    }

    if (!customerName) {
      customerName = 'Walk-in Customer';
    }

    return { customerId, customerName, customerMobile, customerAddress };
  }

  createBill(payload) {
    const { validatedItems, summary } = this._validateBillPayload(payload);
    const billDate = String(payload.billDate || todayDate()).trim();
    const notes = String(payload.notes || '').trim();

    return withTransaction(this.db, () => {
      const billNumber =
        String(payload.billNumber || '').trim() || this.getNextBillNumber();

      const dup = this.db
        .prepare('SELECT id FROM bills WHERE bill_number = ?')
        .get(billNumber);
      if (dup) {
        throw new ValidationError(`Bill number "${billNumber}" already exists.`);
      }

      const cust = this._resolveCustomerForBill(payload);
      const status = computeBillStatus(
        summary.finalAmount,
        summary.advancePayment,
        summary.remainingBalance
      );
      const ts = nowIso();

      const billRes = this.db
        .prepare(
          `
          INSERT INTO bills (
            bill_number, bill_date, customer_id, customer_name, customer_mobile, customer_address,
            round_cft, rect_cft, total_cft, round_amount, rect_amount, subtotal,
            discount, final_amount, advance_payment, remaining_balance,
            total_pieces, total_quantity, notes, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
        )
        .run(
          billNumber,
          billDate,
          cust.customerId,
          cust.customerName,
          cust.customerMobile,
          cust.customerAddress,
          summary.roundCft,
          summary.rectCft,
          summary.grandTotalCft,
          summary.roundAmount,
          summary.rectAmount,
          summary.subtotal,
          summary.discount,
          summary.finalAmount,
          summary.advancePayment,
          summary.remainingBalance,
          summary.totalEntries,
          summary.totalQuantity,
          notes,
          status,
          ts,
          ts
        );

      const billId = Number(billRes.lastInsertRowid);
      const insertMeas = this.db.prepare(
        `
        INSERT INTO measurements (
          bill_id, serial_no, wood_type, wood_name,
          length_inches, circumference_inches, diameter_inches, width_inches, height_inches,
          quantity, rate_per_cft, cft_per_piece, total_cft, total_amount,
          measurement_date, customer_id, customer_name, customer_mobile, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      );

      for (const item of validatedItems) {
        insertMeas.run(
          billId,
          item.serialNo,
          item.woodType,
          item.woodName,
          item.lengthInches,
          item.circumferenceInches,
          item.diameterInches,
          item.widthInches,
          item.heightInches,
          item.quantity,
          item.ratePerCft,
          item.cftPerPiece,
          item.totalCft,
          item.totalAmount,
          billDate,
          cust.customerId,
          cust.customerName,
          cust.customerMobile,
          ts,
          ts
        );
      }

      return this.getBill(billId);
    });
  }

  updateBill(id, payload) {
    const billId = Number(id);
    const existing = this.getBill(billId);
    if (!existing) return null;

    const { validatedItems, summary } = this._validateBillPayload(payload);
    const billDate = String(payload.billDate || existing.billDate).trim();
    const billNumber = String(payload.billNumber || existing.billNumber).trim();
    const notes =
      payload.notes !== undefined ? String(payload.notes).trim() : existing.notes;

    return withTransaction(this.db, () => {
      const dup = this.db
        .prepare('SELECT id FROM bills WHERE bill_number = ? AND id != ?')
        .get(billNumber, billId);
      if (dup) {
        throw new ValidationError(`Bill number "${billNumber}" already exists.`);
      }

      const cust = this._resolveCustomerForBill(payload);
      const status = computeBillStatus(
        summary.finalAmount,
        summary.advancePayment,
        summary.remainingBalance
      );
      const ts = nowIso();

      this.db
        .prepare(
          `
          UPDATE bills SET
            bill_number = ?, bill_date = ?, customer_id = ?, customer_name = ?,
            customer_mobile = ?, customer_address = ?,
            round_cft = ?, rect_cft = ?, total_cft = ?,
            round_amount = ?, rect_amount = ?, subtotal = ?,
            discount = ?, final_amount = ?, advance_payment = ?, remaining_balance = ?,
            total_pieces = ?, total_quantity = ?, notes = ?, status = ?, updated_at = ?
          WHERE id = ?
        `
        )
        .run(
          billNumber,
          billDate,
          cust.customerId,
          cust.customerName,
          cust.customerMobile,
          cust.customerAddress,
          summary.roundCft,
          summary.rectCft,
          summary.grandTotalCft,
          summary.roundAmount,
          summary.rectAmount,
          summary.subtotal,
          summary.discount,
          summary.finalAmount,
          summary.advancePayment,
          summary.remainingBalance,
          summary.totalEntries,
          summary.totalQuantity,
          notes,
          status,
          ts,
          billId
        );

      this.db.prepare('DELETE FROM measurements WHERE bill_id = ?').run(billId);

      const insertMeas = this.db.prepare(
        `
        INSERT INTO measurements (
          bill_id, serial_no, wood_type, wood_name,
          length_inches, circumference_inches, diameter_inches, width_inches, height_inches,
          quantity, rate_per_cft, cft_per_piece, total_cft, total_amount,
          measurement_date, customer_id, customer_name, customer_mobile, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      );

      for (const item of validatedItems) {
        insertMeas.run(
          billId,
          item.serialNo,
          item.woodType,
          item.woodName,
          item.lengthInches,
          item.circumferenceInches,
          item.diameterInches,
          item.widthInches,
          item.heightInches,
          item.quantity,
          item.ratePerCft,
          item.cftPerPiece,
          item.totalCft,
          item.totalAmount,
          billDate,
          cust.customerId,
          cust.customerName,
          cust.customerMobile,
          ts,
          ts
        );
      }

      return this.getBill(billId);
    });
  }

  listBills(filters = {}) {
    const clauses = [];
    const params = [];

    if (filters.search) {
      const like = `%${String(filters.search).trim()}%`;
      clauses.push(
        '(b.bill_number LIKE ? OR b.customer_name LIKE ? OR b.customer_mobile LIKE ?)'
      );
      params.push(like, like, like);
    }
    if (filters.customerId) {
      clauses.push('b.customer_id = ?');
      params.push(Number(filters.customerId));
    }
    if (filters.dateFrom) {
      clauses.push('b.bill_date >= ?');
      params.push(String(filters.dateFrom));
    }
    if (filters.dateTo) {
      clauses.push('b.bill_date <= ?');
      params.push(String(filters.dateTo));
    }
    if (filters.status && filters.status !== 'all') {
      clauses.push('b.status = ?');
      params.push(String(filters.status));
    }

    const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const limitSql = filters.limit ? `LIMIT ${Number(filters.limit)}` : '';

    const rows = this.db
      .prepare(
        `
        SELECT b.*
        FROM bills b
        ${whereSql}
        ORDER BY b.bill_date DESC, b.id DESC
        ${limitSql}
      `
      )
      .all(...params);

    return rows.map(mapBillRow);
  }

  getBill(id) {
    const row = this.db
      .prepare('SELECT * FROM bills WHERE id = ?')
      .get(Number(id));
    if (!row) return null;

    const itemRows = this.db
      .prepare(
        `
        SELECT m.*, b.bill_number
        FROM measurements m
        LEFT JOIN bills b ON b.id = m.bill_id
        WHERE m.bill_id = ?
        ORDER BY m.serial_no ASC, m.id ASC
      `
      )
      .all(Number(id));

    return {
      ...mapBillRow(row),
      items: itemRows.map(mapMeasurementRow),
    };
  }

  deleteBill(id) {
    const existing = this.db
      .prepare('SELECT id FROM bills WHERE id = ?')
      .get(Number(id));
    if (!existing) return false;
    this.db.prepare('DELETE FROM bills WHERE id = ?').run(Number(id));
    return true;
  }

  recalculateBill(billId) {
    const bill = this.db
      .prepare('SELECT * FROM bills WHERE id = ?')
      .get(Number(billId));
    if (!bill) return null;

    const rows = this.db
      .prepare('SELECT * FROM measurements WHERE bill_id = ? ORDER BY serial_no ASC, id ASC')
      .all(Number(billId));

    const items = rows.map(mapMeasurementRow);
    // Re-sequence serial numbers cleanly
    const updateSerial = this.db.prepare(
      'UPDATE measurements SET serial_no = ? WHERE id = ?'
    );
    for (let i = 0; i < rows.length; i += 1) {
      if (rows[i].serial_no !== i + 1) {
        updateSerial.run(i + 1, rows[i].id);
      }
    }

    const discount = Math.min(Number(bill.discount) || 0, items.reduce((a, b) => a + b.totalAmount, 0));
    const summary = calculateBillSummary(items, {
      discount,
      advancePayment: Number(bill.advance_payment) || 0,
    });

    const status = computeBillStatus(
      summary.finalAmount,
      summary.advancePayment,
      summary.remainingBalance
    );
    const ts = nowIso();

    this.db
      .prepare(
        `
        UPDATE bills SET
          round_cft = ?, rect_cft = ?, total_cft = ?,
          round_amount = ?, rect_amount = ?, subtotal = ?,
          discount = ?, final_amount = ?, remaining_balance = ?,
          total_pieces = ?, total_quantity = ?, status = ?, updated_at = ?
        WHERE id = ?
      `
      )
      .run(
        summary.roundCft,
        summary.rectCft,
        summary.grandTotalCft,
        summary.roundAmount,
        summary.rectAmount,
        summary.subtotal,
        summary.discount,
        summary.finalAmount,
        summary.remainingBalance,
        summary.totalEntries,
        summary.totalQuantity,
        status,
        ts,
        Number(billId)
      );

    return this.getBill(billId);
  }

  // ==================== MEASUREMENTS ====================

  listMeasurements(filters = {}) {
    const clauses = [];
    const params = [];

    if (filters.search) {
      const like = `%${String(filters.search).trim()}%`;
      clauses.push(
        '(m.wood_name LIKE ? OR m.customer_name LIKE ? OR m.customer_mobile LIKE ? OR COALESCE(b.bill_number, "") LIKE ?)'
      );
      params.push(like, like, like, like);
    }
    if (filters.customerName) {
      clauses.push('m.customer_name LIKE ?');
      params.push(`%${String(filters.customerName).trim()}%`);
    }
    if (filters.mobile) {
      clauses.push('m.customer_mobile LIKE ?');
      params.push(`%${String(filters.mobile).trim()}%`);
    }
    if (filters.woodType && filters.woodType !== 'all') {
      clauses.push('m.wood_type = ?');
      params.push(String(filters.woodType));
    }
    if (filters.dateFrom) {
      clauses.push('m.measurement_date >= ?');
      params.push(String(filters.dateFrom));
    }
    if (filters.dateTo) {
      clauses.push('m.measurement_date <= ?');
      params.push(String(filters.dateTo));
    }
    if (filters.billId) {
      clauses.push('m.bill_id = ?');
      params.push(Number(filters.billId));
    }

    const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const limitSql = filters.limit ? `LIMIT ${Number(filters.limit)}` : '';

    const rows = this.db
      .prepare(
        `
        SELECT m.*, b.bill_number
        FROM measurements m
        LEFT JOIN bills b ON b.id = m.bill_id
        ${whereSql}
        ORDER BY m.measurement_date DESC, m.id DESC
        ${limitSql}
      `
      )
      .all(...params);

    return rows.map(mapMeasurementRow);
  }

  getMeasurement(id) {
    const row = this.db
      .prepare(
        `
        SELECT m.*, b.bill_number
        FROM measurements m
        LEFT JOIN bills b ON b.id = m.bill_id
        WHERE m.id = ?
      `
      )
      .get(Number(id));
    return mapMeasurementRow(row);
  }

  createStandaloneMeasurements(payload) {
    const items = Array.isArray(payload.items) ? payload.items : [payload];
    if (items.length === 0) {
      throw new ValidationError('At least one measurement is required.');
    }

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

    withTransaction(this.db, () => {
      const insertMeas = this.db.prepare(
        `
        INSERT INTO measurements (
          bill_id, serial_no, wood_type, wood_name,
          length_inches, circumference_inches, diameter_inches, width_inches, height_inches,
          quantity, rate_per_cft, cft_per_piece, total_cft, total_amount,
          measurement_date, customer_id, customer_name, customer_mobile, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      );

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const calc = calculateMeasurement(item);
        if (!calc.valid) {
          throw new ValidationError(`Row #${i + 1}: ${calc.errors.join(' ')}`);
        }
        const woodName = String(item.woodName || '').trim() || `Piece ${i + 1}`;
        const res = insertMeas.run(
          null,
          i + 1,
          calc.woodType,
          woodName,
          calc.lengthInches,
          calc.circumferenceInches,
          calc.diameterInches,
          calc.widthInches,
          calc.heightInches,
          calc.quantity,
          calc.ratePerCft,
          calc.cftPerPiece,
          calc.totalCft,
          calc.totalAmount,
          item.measurementDate || measurementDate,
          cust.customerId,
          cust.customerName === 'Walk-in Customer' && !payload.customerName
            ? ''
            : cust.customerName,
          cust.customerMobile,
          ts,
          ts
        );
        created.push(this.getMeasurement(res.lastInsertRowid));
      }
    });

    return created;
  }

  updateMeasurement(id, payload) {
    const existing = this.getMeasurement(id);
    if (!existing) return null;

    const merged = {
      woodType: payload.woodType ?? existing.woodType,
      woodName:
        payload.woodName !== undefined
          ? String(payload.woodName).trim()
          : existing.woodName,
      lengthInches: payload.lengthInches ?? existing.lengthInches,
      circumferenceInches:
        payload.circumferenceInches ?? existing.circumferenceInches,
      widthInches: payload.widthInches ?? existing.widthInches,
      heightInches: payload.heightInches ?? existing.heightInches,
      quantity: payload.quantity ?? existing.quantity,
      ratePerCft: payload.ratePerCft ?? existing.ratePerCft,
    };

    const calc = calculateMeasurement(merged);
    if (!calc.valid) {
      throw new ValidationError(calc.errors.join(' '));
    }

    const woodName = merged.woodName || existing.woodName || `Piece ${existing.serialNo}`;
    const measurementDate =
      payload.measurementDate !== undefined
        ? String(payload.measurementDate).trim()
        : existing.measurementDate;

    const ts = nowIso();
    let updatedBill = null;

    withTransaction(this.db, () => {
      this.db
        .prepare(
          `
          UPDATE measurements SET
            wood_type = ?, wood_name = ?,
            length_inches = ?, circumference_inches = ?, diameter_inches = ?,
            width_inches = ?, height_inches = ?,
            quantity = ?, rate_per_cft = ?,
            cft_per_piece = ?, total_cft = ?, total_amount = ?,
            measurement_date = ?, updated_at = ?
          WHERE id = ?
        `
        )
        .run(
          calc.woodType,
          woodName,
          calc.lengthInches,
          calc.circumferenceInches,
          calc.diameterInches,
          calc.widthInches,
          calc.heightInches,
          calc.quantity,
          calc.ratePerCft,
          calc.cftPerPiece,
          calc.totalCft,
          calc.totalAmount,
          measurementDate,
          ts,
          Number(id)
        );

      if (existing.billId) {
        updatedBill = this.recalculateBill(existing.billId);
      }
    });

    return {
      measurement: this.getMeasurement(id),
      updatedBill,
    };
  }

  deleteMeasurement(id) {
    const existing = this.getMeasurement(id);
    if (!existing) return null;

    let updatedBill = null;
    withTransaction(this.db, () => {
      this.db.prepare('DELETE FROM measurements WHERE id = ?').run(Number(id));
      if (existing.billId) {
        const remaining = this.db
          .prepare('SELECT COUNT(*) AS cnt FROM measurements WHERE bill_id = ?')
          .get(existing.billId);
        if (remaining.cnt === 0) {
          this.db.prepare('DELETE FROM bills WHERE id = ?').run(existing.billId);
          updatedBill = null;
        } else {
          updatedBill = this.recalculateBill(existing.billId);
        }
      }
    });

    return { deleted: true, billId: existing.billId, updatedBill };
  }

  // ==================== DASHBOARD & ANALYTICS ====================

  getDashboardStats() {
    const measSummary = this.db
      .prepare(
        `
        SELECT
          COUNT(*) AS total_records,
          COALESCE(SUM(CASE WHEN wood_type = 'round' THEN quantity ELSE 0 END), 0) AS total_round_pieces,
          COALESCE(SUM(CASE WHEN wood_type = 'rectangular' THEN quantity ELSE 0 END), 0) AS total_rect_pieces,
          COALESCE(SUM(CASE WHEN wood_type = 'round' THEN total_cft ELSE 0 END), 0) AS total_round_cft,
          COALESCE(SUM(CASE WHEN wood_type = 'rectangular' THEN total_cft ELSE 0 END), 0) AS total_rect_cft,
          COALESCE(SUM(total_cft), 0) AS total_cft
        FROM measurements
      `
      )
      .get();

    const billSummary = this.db
      .prepare(
        `
        SELECT
          COUNT(*) AS total_bills,
          COALESCE(SUM(final_amount), 0) AS total_sales_amount,
          COALESCE(SUM(remaining_balance), 0) AS total_receivables
        FROM bills
      `
      )
      .get();

    const customerSummary = this.db
      .prepare('SELECT COUNT(*) AS total_customers FROM customers')
      .get();

    const recentMeasurements = this.listMeasurements({ limit: 8 });
    const recentBills = this.listBills({ limit: 6 });

    return {
      totalWoodRecords: measSummary.total_records,
      totalRoundWoodPieces: measSummary.total_round_pieces,
      totalRectangularWoodPieces: measSummary.total_rect_pieces,
      totalRoundCft: measSummary.total_round_cft,
      totalRectCft: measSummary.total_rect_cft,
      totalVolumeCft: measSummary.total_cft,
      totalBills: billSummary.total_bills,
      totalSalesAmount: billSummary.total_sales_amount,
      totalReceivables: billSummary.total_receivables,
      totalCustomers: customerSummary.total_customers,
      recentMeasurements,
      recentBills,
    };
  }

  getReports(filters = {}) {
    const clauses = [];
    const params = [];
    if (filters.dateFrom) {
      clauses.push('m.measurement_date >= ?');
      params.push(String(filters.dateFrom));
    }
    if (filters.dateTo) {
      clauses.push('m.measurement_date <= ?');
      params.push(String(filters.dateTo));
    }
    const measWhere = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

    const billClauses = [];
    const billParams = [];
    if (filters.dateFrom) {
      billClauses.push('b.bill_date >= ?');
      billParams.push(String(filters.dateFrom));
    }
    if (filters.dateTo) {
      billClauses.push('b.bill_date <= ?');
      billParams.push(String(filters.dateTo));
    }
    const billWhere = billClauses.length ? `WHERE ${billClauses.join(' AND ')}` : '';

    const totals = this.db
      .prepare(
        `
        SELECT
          COUNT(*) AS total_records,
          COALESCE(SUM(quantity), 0) AS total_quantity,
          COALESCE(SUM(total_cft), 0) AS total_cft,
          COALESCE(SUM(total_amount), 0) AS total_measurement_value,
          COALESCE(SUM(CASE WHEN wood_type = 'round' THEN total_cft ELSE 0 END), 0) AS round_cft,
          COALESCE(SUM(CASE WHEN wood_type = 'round' THEN total_amount ELSE 0 END), 0) AS round_sales,
          COALESCE(SUM(CASE WHEN wood_type = 'round' THEN quantity ELSE 0 END), 0) AS round_quantity,
          COALESCE(SUM(CASE WHEN wood_type = 'rectangular' THEN total_cft ELSE 0 END), 0) AS rect_cft,
          COALESCE(SUM(CASE WHEN wood_type = 'rectangular' THEN total_amount ELSE 0 END), 0) AS rect_sales,
          COALESCE(SUM(CASE WHEN wood_type = 'rectangular' THEN quantity ELSE 0 END), 0) AS rect_quantity
        FROM measurements m
        ${measWhere}
      `
      )
      .get(...params);

    const revenue = this.db
      .prepare(
        `
        SELECT
          COUNT(*) AS total_bills,
          COALESCE(SUM(subtotal), 0) AS subtotal,
          COALESCE(SUM(discount), 0) AS total_discount,
          COALESCE(SUM(final_amount), 0) AS total_revenue,
          COALESCE(SUM(advance_payment), 0) AS total_collected,
          COALESCE(SUM(remaining_balance), 0) AS total_balance
        FROM bills b
        ${billWhere}
      `
      )
      .get(...billParams);

    const daily = this.db
      .prepare(
        `
        SELECT
          m.measurement_date AS period,
          COUNT(*) AS entries,
          COALESCE(SUM(m.quantity), 0) AS quantity,
          COALESCE(SUM(CASE WHEN m.wood_type = 'round' THEN m.total_cft ELSE 0 END), 0) AS round_cft,
          COALESCE(SUM(CASE WHEN m.wood_type = 'rectangular' THEN m.total_cft ELSE 0 END), 0) AS rect_cft,
          COALESCE(SUM(m.total_cft), 0) AS total_cft,
          COALESCE(SUM(CASE WHEN m.wood_type = 'round' THEN m.total_amount ELSE 0 END), 0) AS round_sales,
          COALESCE(SUM(CASE WHEN m.wood_type = 'rectangular' THEN m.total_amount ELSE 0 END), 0) AS rect_sales,
          COALESCE(SUM(m.total_amount), 0) AS total_amount
        FROM measurements m
        ${measWhere}
        GROUP BY m.measurement_date
        ORDER BY m.measurement_date DESC
      `
      )
      .all(...params);

    const weekly = this.db
      .prepare(
        `
        SELECT
          strftime('%Y-W%W', m.measurement_date) AS period,
          MIN(m.measurement_date) AS week_start,
          MAX(m.measurement_date) AS week_end,
          COUNT(*) AS entries,
          COALESCE(SUM(m.quantity), 0) AS quantity,
          COALESCE(SUM(CASE WHEN m.wood_type = 'round' THEN m.total_cft ELSE 0 END), 0) AS round_cft,
          COALESCE(SUM(CASE WHEN m.wood_type = 'rectangular' THEN m.total_cft ELSE 0 END), 0) AS rect_cft,
          COALESCE(SUM(m.total_cft), 0) AS total_cft,
          COALESCE(SUM(m.total_amount), 0) AS total_amount
        FROM measurements m
        ${measWhere}
        GROUP BY strftime('%Y-W%W', m.measurement_date)
        ORDER BY period DESC
      `
      )
      .all(...params);

    const monthly = this.db
      .prepare(
        `
        SELECT
          strftime('%Y-%m', m.measurement_date) AS period,
          COUNT(*) AS entries,
          COALESCE(SUM(m.quantity), 0) AS quantity,
          COALESCE(SUM(CASE WHEN m.wood_type = 'round' THEN m.total_cft ELSE 0 END), 0) AS round_cft,
          COALESCE(SUM(CASE WHEN m.wood_type = 'rectangular' THEN m.total_cft ELSE 0 END), 0) AS rect_cft,
          COALESCE(SUM(m.total_cft), 0) AS total_cft,
          COALESCE(SUM(CASE WHEN m.wood_type = 'round' THEN m.total_amount ELSE 0 END), 0) AS round_sales,
          COALESCE(SUM(CASE WHEN m.wood_type = 'rectangular' THEN m.total_amount ELSE 0 END), 0) AS rect_sales,
          COALESCE(SUM(m.total_amount), 0) AS total_amount
        FROM measurements m
        ${measWhere}
        GROUP BY strftime('%Y-%m', m.measurement_date)
        ORDER BY period DESC
      `
      )
      .all(...params);

    const customerWise = this.db
      .prepare(
        `
        SELECT
          COALESCE(b.customer_name, 'Walk-in Customer') AS customer_name,
          COALESCE(b.customer_mobile, '') AS customer_mobile,
          COUNT(b.id) AS bill_count,
          COALESCE(SUM(b.round_cft), 0) AS round_cft,
          COALESCE(SUM(b.rect_cft), 0) AS rect_cft,
          COALESCE(SUM(b.total_cft), 0) AS total_cft,
          COALESCE(SUM(b.final_amount), 0) AS total_sales,
          COALESCE(SUM(b.advance_payment), 0) AS total_paid,
          COALESCE(SUM(b.remaining_balance), 0) AS total_balance
        FROM bills b
        ${billWhere}
        GROUP BY COALESCE(b.customer_id, b.customer_name || '|' || b.customer_mobile)
        ORDER BY total_sales DESC
      `
      )
      .all(...billParams);

    return {
      summary: {
        totalRecords: totals.total_records,
        totalQuantity: totals.total_quantity,
        totalCftSold: totals.total_cft,
        totalMeasurementValue: totals.total_measurement_value,
        roundCft: totals.round_cft,
        roundSales: totals.round_sales,
        roundQuantity: totals.round_quantity,
        rectCft: totals.rect_cft,
        rectSales: totals.rect_sales,
        rectQuantity: totals.rect_quantity,
        totalBills: revenue.total_bills,
        totalRevenue: revenue.total_revenue,
        totalDiscount: revenue.total_discount,
        totalCollected: revenue.total_collected,
        totalBalance: revenue.total_balance,
      },
      daily,
      weekly,
      monthly,
      customerWise,
    };
  }
}

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = 400;
  }
}
