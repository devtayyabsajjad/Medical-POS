// app/main/preload.js
const { contextBridge, ipcRenderer } = require('electron');

/** Invoke wrapper that surfaces `{ error }` payloads as real JS errors */
async function safeInvoke(channel, payload) {
  const res = await ipcRenderer.invoke(channel, payload);
  if (res && typeof res === 'object' && Object.prototype.hasOwnProperty.call(res, 'error')) {
    throw new Error(res.error || 'Unknown IPC error');
  }
  return res;
}

const api = {
  // Generic
  ping: () => safeInvoke('ping'),

  // Products
  products: {
    list: (query) => safeInvoke('products:list', query),
    listWithStock: (query) => safeInvoke('products:listWithStock', query),
    get: (id) => safeInvoke('products:get', id),
    save: (payload) => safeInvoke('products:save', payload),
    saveWithDuplicateCheck: (payload) => safeInvoke('products:saveWithDuplicateCheck', payload),
    delete: (id) => safeInvoke('products:delete', id),
    getStats: () => safeInvoke('products:getStats'),
    getLowStock: () => safeInvoke('products:getLowStock'),
    getPurchaseTotals: () => safeInvoke('products:getPurchaseTotals'),
  },

  // Suppliers
  suppliers: {
    list: () => safeInvoke('suppliers:list'),
    save: (payload) => safeInvoke('suppliers:save', payload),
    delete: (id) => safeInvoke('suppliers:delete', id),
    getStats: () => safeInvoke('suppliers:getStats'),
  },

  // Purchases
  purchases: {
    create: (payload) => safeInvoke('purchases:create', payload),
    list: (range) => safeInvoke('purchases:list', range),
    getWithItems: (range) => safeInvoke('purchases:getWithItems', range),
  },

  // Sales
  sales: {
    create: (payload) => safeInvoke('sales:create', payload),
    list: (range) => safeInvoke('sales:list', range),
    get: (id) => safeInvoke('sales:get', id),
    getItems: (saleId) => safeInvoke('sales:getItems', saleId),
    getByDate: (date) => safeInvoke('sales:getByDate', date),
    getWithItemsByRange: (range) => safeInvoke('sales:getWithItemsByRange', range),
    getRecent: (limit) => safeInvoke('dashboard:getRecentSales', limit),
  },

  // Returns
  returns: {
    create: (payload) => safeInvoke('returns:create', payload),
    list: (range) => safeInvoke('returns:list', range),
  },

  // Reports
  reports: {
    expiring: (days) => safeInvoke('reports:expiring', days),
    lowStock: (min) => safeInvoke('reports:lowStock', min),
    salesSummary: (range) => safeInvoke('reports:salesSummary', range),
  },

  // Settings
  settings: {
    get: () => safeInvoke('settings:get'),
    save: (payload) => safeInvoke('settings:save', payload),
  },

  // Invoices / Billing (optional: requires invoice handlers in main)
  invoices: {
    create: (payload) => safeInvoke('invoice:create', payload),
    get: (invoice_id) => safeInvoke('invoice:get', { invoice_id }),
    print: (invoice_id, opts = {}) =>
      safeInvoke('invoice:print', { invoice_id, ...opts }), // { printerName, silent, paperSize }
  },

  // Dashboard
  dashboard: {
    getStats: () => safeInvoke('dashboard:getStats'),
    getTodaySales: () => safeInvoke('dashboard:getTodaySales'),
    getRecentSales: (limit) => safeInvoke('dashboard:getRecentSales', limit),
  },

  // Database maintenance
  database: {
    checkIntegrity: () => safeInvoke('database:checkIntegrity'),
    fixInventoryIssues: () => safeInvoke('database:fixInventoryIssues'),
  },
};

// Expose a read-only API
contextBridge.exposeInMainWorld('api', Object.freeze(api));
