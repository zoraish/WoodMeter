async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore json parse errors
    }
    throw new Error(message);
  }

  return res.json();
}

function qs(params = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      sp.set(k, String(v).trim());
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export const api = {
  getDashboard: () => request('/api/dashboard'),

  getSettings: () => request('/api/settings'),
  updateSettings: (data) =>
    request('/api/settings', { method: 'PUT', body: JSON.stringify(data) }),

  listCustomers: (search = '') =>
    request(`/api/customers${qs({ search })}`),
  createCustomer: (data) =>
    request('/api/customers', { method: 'POST', body: JSON.stringify(data) }),
  updateCustomer: (id, data) =>
    request(`/api/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCustomer: (id) =>
    request(`/api/customers/${id}`, { method: 'DELETE' }),

  getNextBillNumber: () => request('/api/bills/next-number'),
  listBills: (filters = {}) =>
    request(`/api/bills${qs(filters)}`),
  getBill: (id) => request(`/api/bills/${id}`),
  createBill: (data) =>
    request('/api/bills', { method: 'POST', body: JSON.stringify(data) }),
  updateBill: (id, data) =>
    request(`/api/bills/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteBill: (id) =>
    request(`/api/bills/${id}`, { method: 'DELETE' }),

  listMeasurements: (filters = {}) =>
    request(`/api/measurements${qs(filters)}`),
  createMeasurements: (data) =>
    request('/api/measurements', { method: 'POST', body: JSON.stringify(data) }),
  updateMeasurement: (id, data) =>
    request(`/api/measurements/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteMeasurement: (id) =>
    request(`/api/measurements/${id}`, { method: 'DELETE' }),

  getReports: (filters = {}) =>
    request(`/api/reports${qs(filters)}`),
};
