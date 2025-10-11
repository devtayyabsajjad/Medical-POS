// app/renderer/pages/reports.js
let refreshTimer = null;

// ---------- MONEY HELPERS (exact cents; no float drift) ----------
function toCents(n) {
  const x = Number(n || 0);
  return Number.isFinite(x) ? Math.round(x * 100) : 0;
}
function fromCents(c) {
  const x = Number(c || 0);
  return Number.isFinite(x) ? x / 100 : 0;
}
function fmtAmount(n) {
  const cents = toCents(n);
  const val = fromCents(cents);
  return val.toFixed(2);
}
function fmtPKR(n) {
  return `PKR ${fmtAmount(n)}`;
}
function addCents(a, b) { return (a|0) + (b|0); }
function mulToCents(qty, price) { return toCents(Number(qty||0) * Number(price||0)); }
function safeDiv(a, b) {
  const A = Number(a||0), B = Number(b||0);
  if (!B) return 0;
  return A / B;
}

// ---------- UI RENDER ----------
export async function render(root) {
  root.innerHTML = `
    <!-- Comprehensive Report Generator -->
    <div class="card">
      <div class="form-container">
        <h2>📊 Comprehensive Business Reports</h2>
        <p style="color: #666; margin-bottom: 20px;">Generate detailed reports for sales, profit analysis, and business performance</p>
        
        <div style="margin-bottom: 25px;">
          <label style="font-weight: 600; margin-bottom: 10px; display: block;">Report Type</label>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px;">
            <button class="report-type-btn active" data-type="sales" style="background: linear-gradient(135deg, #007bff 0%, #0056b3 100%); color: white; border: none; padding: 12px 15px; border-radius: 8px; font-weight: 600; cursor: pointer;">📈 Sales & Analysis</button>
            <button class="report-type-btn" data-type="inventory" style="background: #f8f9fa; color: #495057; border: 2px solid #dee2e6; padding: 12px 15px; border-radius: 8px; font-weight: 600; cursor: pointer;">📦 Inventory Report</button>
            <button class="report-type-btn" data-type="purchase" style="background: #f8f9fa; color: #495057; border: 2px solid #dee2e6; padding: 12px 15px; border-radius: 8px; font-weight: 600; cursor: pointer;">📋 Purchases Report</button>
            <button class="report-type-btn" data-type="financial" style="background: #f8f9fa; color: #495057; border: 2px solid #dee2e6; padding: 12px 15px; border-radius: 8px; font-weight: 600; cursor: pointer;">💰 Financial Summary</button>
          </div>
        </div>
        
        <div class="form-row">
          <div class="form-group">
            <label>Report Period</label>
            <select id="reportPeriod">
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="thisWeek">This Week</option>
              <option value="lastWeek">Last Week</option>
              <option value="thisMonth" selected>This Month</option>
              <option value="lastMonth">Last Month</option>
              <option value="thisYear">This Year</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>
          <div class="form-group" id="customDateInputs" style="display: none;">
            <label>From Date</label>
            <input id="fromDate" type="date" />
          </div>
          <div class="form-group" id="customDateInputs2" style="display: none;">
            <label>To Date</label>
            <input id="toDate" type="date" />
          </div>
        </div>
        
        <div class="form-actions">
          <button id="generateReport" class="primary">📋 Generate Report</button>
          <button id="exportPDF" style="background: linear-gradient(135deg, #dc3545 0%, #c82333 100%); color: white; border: none; border-radius: 8px; padding: 12px 15px; cursor: pointer; font-weight: 600;">📄 Export PDF</button>
          <button id="exportExcel" style="background: linear-gradient(135deg, #17a2b8 0%, #138496 100%); color: white; border: none; border-radius: 8px; padding: 12px 15px; cursor: pointer; font-weight: 600;">📊 Export Excel</button>
        </div>
        
        <div id="reportProgress" style="display: none; margin-top: 20px;">
          <div style="background: #e9ecef; border-radius: 10px; height: 20px; overflow: hidden;">
            <div id="progressFill" style="background: linear-gradient(90deg, #007bff, #0056b3); height: 100%; width: 0%; transition: width 0.3s ease;"></div>
          </div>
          <p style="color: #666; margin-top: 8px; font-size: 0.9em;" id="progressText">Generating report...</p>
        </div>
        
        <div id="reportResults" style="margin-top: 20px;"></div>
      </div>
    </div>

    <!-- Quick Reports Section -->
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px;">
      <div class="card">
        <div class="form-container">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
            <h3 style="margin: 0; display: flex; align-items: center; gap: 8px;">🚨 Medicines Expiring Soon</h3>
            <div style="display: flex; gap: 8px; align-items: center;">
              <div class="form-group" style="margin: 0;">
                <label style="font-size: 0.8em;">Within (days)</label>
                <input id="expDays" type="number" min="1" value="60" style="width: 80px;" />
              </div>
              <button id="btnExpRefresh" style="background: #17a2b8; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 0.8em;">Refresh</button>
              <button id="btnExpCSV" style="background: #6c757d; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 0.8em;">Export CSV</button>
            </div>
          </div>
          <div id="expState" style="color: #666; font-size: 0.9em;">Loading…</div>
          <div id="expTable" style="margin-top: 12px;"></div>
        </div>
      </div>
      
      <div class="card">
        <div class="form-container">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
            <h3 style="margin: 0; display: flex; align-items: center; gap: 8px;">📉 Low Stock Alerts</h3>
            <div style="display: flex; gap: 8px; align-items: center;">
              <div class="form-group" style="margin: 0;">
                <label style="font-size: 0.8em;">Min threshold</label>
                <input id="lowMin" type="number" min="0" value="0" style="width: 80px;" />
              </div>
              <button id="btnLowRefresh" style="background: #17a2b8; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 0.8em;">Refresh</button>
              <button id="btnLowCSV" style="background: #6c757d; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 0.8em;">Export CSV</button>
            </div>
          </div>
          <div id="lowState" style="color: #666; font-size: 0.9em;">Loading…</div>
          <div id="lowTable" style="margin-top: 12px;"></div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="form-container">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
          <h3 style="margin: 0; display: flex; align-items: center; gap: 8px;">📊 Recent Sales Performance</h3>
          <div style="display: flex; gap: 8px; align-items: center;">
            <div class="form-group" style="margin: 0;">
              <label style="font-size: 0.8em;">Days back</label>
              <input id="salesDays" type="number" min="1" value="30" style="width: 80px;" />
            </div>
            <button id="btnSalesRefresh" style="background: #17a2b8; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 0.8em;">Refresh</button>
            <button id="btnSalesCSV" style="background: #6c757d; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 0.8em;">Export CSV</button>
          </div>
        </div>
        <div id="salesState" style="color: #666; font-size: 0.9em;">Loading…</div>
        <div id="salesTable" style="margin-top: 12px;"></div>
        <div id="salesTotals" style="color: #666; font-size: 0.9em; margin-top: 8px;"></div>
      </div>
    </div>
  `;

  // Wire buttons
  document.getElementById('btnExpRefresh').onclick = loadExpiring;
  document.getElementById('btnLowRefresh').onclick = loadLow;
  document.getElementById('btnSalesRefresh').onclick = loadSales;
  document.getElementById('btnExpCSV').onclick = () => exportCSV('expTable', 'expiring.csv');
  document.getElementById('btnLowCSV').onclick = () => exportCSV('lowTable', 'low_stock.csv');
  document.getElementById('btnSalesCSV').onclick = () => exportCSV('salesTable', 'sales_summary.csv');

  // Wire comprehensive report controls
  setupReportControls();

  // Initial load
  await Promise.all([loadExpiring(), loadLow(), loadSales()]);

  // (Optional) auto-refresh every 2 minutes
  refreshTimer = setInterval(() => {
    loadExpiring(false);
    loadLow(false);
    loadSales(false);
  }, 120_000);
}

export async function destroy() {
  if (refreshTimer) clearInterval(refreshTimer);
}

// ---------- QUICK TABLE LOADERS ----------
async function loadExpiring(showSpinner = true) {
  const state = document.getElementById('expState');
  const tableEl = document.getElementById('expTable');
  const days = +document.getElementById('expDays').value || 60;

  if (showSpinner) { state.textContent = 'Loading…'; state.style.display = 'block'; }
  try {
    const rows = await window.api.reports.expiring(days);
    if (!rows?.length) {
      state.innerHTML = '<span class="badge success">✅ No medicines expiring within ' + days + ' days</span>';
      tableEl.innerHTML = '';
      return;
    }
    
    const criticalCount = rows.filter(r => {
      const daysLeft = Math.ceil((new Date(r.expiry_date) - new Date()) / (1000 * 60 * 60 * 24));
      return daysLeft <= 7;
    }).length;
    
    state.innerHTML = `<span class="badge warn">⚠️ ${rows.length} medicines expiring within ${days} days (${criticalCount} critical)</span>`;
    state.style.display = 'block';
    
    const tableHTML = `
      <table class="table">
        <thead>
          <tr>
            <th>Medicine Name</th>
            <th>Company</th>
            <th>Batch Number</th>
            <th>Expiry Date</th>
            <th>Days Left</th>
            <th>Stock</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(r => {
            const daysLeft = Math.ceil((new Date(r.expiry_date) - new Date()) / (1000 * 60 * 60 * 24));
            const isExpired = daysLeft < 0;
            const isCritical = daysLeft <= 7;
            const isWarning = daysLeft <= 30;
            
            let statusClass = 'success';
            let statusText = '✅ Good';
            
            if (isExpired) {
              statusClass = 'danger';
              statusText = '❌ EXPIRED';
            } else if (isCritical) {
              statusClass = 'danger';
              statusText = '🕐 Critical';
            } else if (isWarning) {
              statusClass = 'warn';
              statusText = '⏰ Warning';
            }
            
            return `
              <tr style="background: ${isExpired ? 'rgba(231, 76, 60, 0.1)' : isCritical ? 'rgba(231, 76, 60, 0.05)' : isWarning ? 'rgba(255, 193, 7, 0.1)' : 'transparent'};">
                <td><strong>${escapeHtml(r.name)}</strong></td>
                <td>${escapeHtml(r.company || 'N/A')}</td>
                <td>${escapeHtml(r.batch_no || 'N/A')}</td>
                <td>${escapeHtml(fmtDate(r.expiry_date))}</td>
                <td><strong style="color: ${isExpired ? '#e74c3c' : isCritical ? '#e74c3c' : isWarning ? '#ffc107' : '#27ae60'};">${isExpired ? 'EXPIRED' : daysLeft}</strong></td>
                <td>${r.qty_on_hand || 0}</td>
                <td><span class="badge ${statusClass}">${statusText}</span></td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
    
    tableEl.innerHTML = tableHTML;
    window.expiringData = rows;
    
  } catch (e) {
    state.innerHTML = `<span class="badge danger">❌ Error: ${escapeHtml(e.message)}</span>`;
    tableEl.innerHTML = '';
  }
}

async function loadLow(showSpinner = true) {
  const state = document.getElementById('lowState');
  const tableEl = document.getElementById('lowTable');

  if (showSpinner) { state.textContent = 'Loading…'; state.style.display = 'block'; }
  try {
    const products = await window.api.products.listWithStock({ includeInactive: false });
    
    const lowStockProducts = products.filter(p => {
      const stock = p.total_stock || 0;
      const minStock = p.min_stock || 0;
      return stock > 0 && stock <= minStock;
    });
    const outOfStockProducts = products.filter(p => (p.total_stock || 0) === 0);
    const allLowStock = [...lowStockProducts, ...outOfStockProducts];
    
    if (!allLowStock.length) {
      state.innerHTML = '<span class="badge success">✅ All products have sufficient stock</span>';
      tableEl.innerHTML = '';
      return;
    }
    
    const outOfStockCount = outOfStockProducts.length;
    const lowStockCount = lowStockProducts.length;
    
    state.innerHTML = `<span class="badge warn">⚠️ ${allLowStock.length} products need attention (${outOfStockCount} out of stock, ${lowStockCount} low stock)</span>`;
    state.style.display = 'block';
    
    const tableHTML = `
      <table class="table">
        <thead>
          <tr>
            <th>Product Name</th>
            <th>Generic Name</th>
            <th>Unit</th>
            <th>Min Stock</th>
            <th>Current Stock</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${allLowStock.map(product => {
            const stock = product.total_stock || 0;
            const minStock = product.min_stock || 0;
            const piecesPerBox = Number(product.pieces_per_box || 1);
            const isOutOfStock = stock === 0;
            
            let stockDisplay = `${stock} pieces`;
            if (piecesPerBox > 1 && stock > 0) {
              const boxes = Math.floor(stock / piecesPerBox);
              const pieces = stock % piecesPerBox;
              if (boxes > 0 && pieces > 0) {
                stockDisplay = `${boxes} box${boxes > 1 ? 'es' : ''} + ${pieces} piece${pieces > 1 ? 's' : ''}`;
              } else if (boxes > 0) {
                stockDisplay = `${boxes} box${boxes > 1 ? 'es' : ''}`;
              } else {
                stockDisplay = `${pieces} piece${pieces > 1 ? 's' : ''}`;
              }
            }
            
            const statusClass = isOutOfStock ? 'danger' : 'warn';
            const statusText = isOutOfStock ? '❌ Out of Stock' : '⚠️ Low Stock';
            
            return `
              <tr style="background: ${isOutOfStock ? 'rgba(231, 76, 60, 0.1)' : 'rgba(255, 193, 7, 0.1)'};">
                <td><strong>${escapeHtml(product.name)}</strong></td>
                <td><em>${escapeHtml(product.generic_name || 'N/A')}</em></td>
                <td>${escapeHtml(product.unit || 'pc')}</td>
                <td>${minStock}</td>
                <td><strong style="color: ${isOutOfStock ? '#e74c3c' : '#ffc107'};" title="${stock} total pieces">${stockDisplay}</strong></td>
                <td><span class="badge ${statusClass}">${statusText}</span></td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
    
    tableEl.innerHTML = tableHTML;
    window.lowStockData = allLowStock;
    
  } catch (e) {
    state.innerHTML = `<span class="badge danger">❌ Error: ${escapeHtml(e.message)}</span>`;
    tableEl.innerHTML = '';
  }
}

async function loadSales(showSpinner = true) {
  const state = document.getElementById('salesState');
  const tableEl = document.getElementById('salesTable');
  const totalsEl = document.getElementById('salesTotals');
  const _days = +document.getElementById('salesDays').value || 30;

  if (showSpinner) { state.textContent = 'Loading…'; state.style.display = 'block'; }
  try {
    const rows = await window.api.reports.salesSummary();
    if (!rows?.length) {
      state.textContent = 'No sales yet';
      tableEl.innerHTML = '';
      totalsEl.textContent = '';
      return;
    }
    state.style.display = 'none';

    const formatted = rows.map(r => ({
      date: fmtDate(r.date),
      invoices: Number(r.invoices || 0),
      revenue: fmtPKR(r.revenue)
    }));
    tableEl.innerHTML = table(formatted, ['date','invoices','revenue']);

    const totals = rows.reduce((acc, r) => {
      acc.invoices += Number(r.invoices || 0);
      acc.revenueC += toCents(r.revenue);
      return acc;
    }, { invoices: 0, revenueC: 0 });

    totalsEl.innerHTML = `<strong>Totals:</strong> ${totals.invoices} invoices • ${fmtPKR(fromCents(totals.revenueC))}`;
  } catch (e) {
    state.innerHTML = `<span class="badge danger">Error</span> ${escapeHtml(e.message)}`;
    tableEl.innerHTML = '';
    totalsEl.textContent = '';
  }
}

// ---------- GENERIC HELPERS ----------
function table(rows, cols) {
  const head = cols.map(c => `<th>${label(c)}</th>`).join('');
  const body = rows.map(r => `<tr>${cols.map(c => `<td>${r[c] ?? ''}</td>`).join('')}</tr>`).join('');
  return `<table id="tbl-${Math.random().toString(36).slice(2)}" class="table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}
function label(s){ return s.replaceAll('_',' ').replace(/\b\w/g, m=>m.toUpperCase()); }
function fmtDate(d) {
  try {
    const dt = d?.length === 10 ? new Date(`${d}T00:00:00`) : new Date(d);
    return isNaN(dt) ? (d || '') : dt.toLocaleDateString();
  } catch { return d || ''; }
}
function escapeHtml(s=''){
  return String(s)
    .replaceAll('&','&amp;')
    .replaceAll('<','&lt;')
    .replaceAll('>','&gt;')
    .replaceAll('"','&quot;')
    .replaceAll("'",'&#39;');
}
function formatStockDisplay(totalPieces, piecesPerBox = 1) {
  if (totalPieces === 0) return '0 pieces';
  if (piecesPerBox > 1 && totalPieces > 0) {
    const boxes = Math.floor(totalPieces / piecesPerBox);
    const pieces = totalPieces % piecesPerBox;
    if (boxes > 0 && pieces > 0) {
      return `${boxes} box${boxes > 1 ? 'es' : ''} + ${pieces} piece${pieces > 1 ? 's' : ''}`;
    } else if (boxes > 0) {
      return `${boxes} box${boxes > 1 ? 'es' : ''}`;
    } else {
      return `${pieces} piece${pieces > 1 ? 's' : ''}`;
    }
  }
  return `${totalPieces} piece${totalPieces !== 1 ? 's' : ''}`;
}
function validateProfitMargin(margin) {
  if (margin > 100) return 100;
  if (margin < -100) return -100;
  return margin;
}

// ---------- SIMPLE CSV (for quick tables) ----------
function exportCSV(containerId, filename='export.csv') {
  const wrap = document.getElementById(containerId);
  if (!wrap) return;
  const table = wrap.querySelector('table');
  if (!table) return;

  const rows = Array.from(table.querySelectorAll('tr'));
  const csv = rows.map(tr => {
    const cells = Array.from(tr.children);
    return cells.map(td => {
      const raw = td.textContent ?? '';
      const v = raw.replaceAll('"','""');
      return `"${v}"`;
    }).join(',');
  }).join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 0);
}

// ---------- COMPREHENSIVE REPORT FLOW ----------
let __lastReport = null; // { type, data, fromDate, toDate }

function setupReportControls() {
  // Report type selector
  document.querySelectorAll('.report-type-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.report-type-btn').forEach(b => {
        b.style.background = '#f8f9fa';
        b.style.color = '#495057';
        b.style.border = '2px solid #dee2e6';
        b.classList.remove('active');
      });
      btn.style.background = 'linear-gradient(135deg, #007bff 0%, #0056b3 100%)';
      btn.style.color = 'white';
      btn.style.border = 'none';
      btn.classList.add('active');
    });
  });

  // Period selector
  document.getElementById('reportPeriod').addEventListener('change', (e) => {
    const customInputs = document.getElementById('customDateInputs');
    const customInputs2 = document.getElementById('customDateInputs2');
    if (e.target.value === 'custom') {
      customInputs.style.display = 'block';
      customInputs2.style.display = 'block';
      const today = new Date().toISOString().slice(0, 10);
      const lastMonth = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      document.getElementById('fromDate').value = lastMonth;
      document.getElementById('toDate').value = today;
    } else {
      customInputs.style.display = 'none';
      customInputs2.style.display = 'none';
    }
  });

  // Actions
  document.getElementById('generateReport').addEventListener('click', generateComprehensiveReport);
  document.getElementById('exportPDF').addEventListener('click', () => exportReportAs('pdf'));
  document.getElementById('exportExcel').addEventListener('click', () => exportReportAs('excel'));
}

async function generateComprehensiveReport() {
  const reportType = document.querySelector('.report-type-btn.active').dataset.type;
  const period = document.getElementById('reportPeriod').value;
  const { fromDate, toDate } = getDateRange(period);
  
  showProgress(true);
  
  try {
    let reportData;
    switch (reportType) {
      case 'sales':
        reportData = await generateSalesReport(fromDate, toDate);
        break;
      case 'inventory':
        reportData = await generateInventoryReport();
        break;
      case 'financial':
        reportData = await generateFinancialReport(fromDate, toDate);
        break;
      case 'purchase':
        reportData = await generatePurchaseReport(fromDate, toDate);
        break;
    }
    __lastReport = { type: reportType, data: reportData, fromDate, toDate };
    displayReport(reportData, reportType, fromDate, toDate);
  } catch (error) {
    document.getElementById('reportResults').innerHTML = `
      <div class="alert danger">
        <strong>Error generating report:</strong> ${escapeHtml(error.message)}
      </div>
    `;
  } finally {
    showProgress(false);
  }
}

function getDateRange(period) {
  const today = new Date();
  let fromDate, toDate;
  switch (period) {
    case 'today':
      fromDate = toDate = today.toISOString().slice(0, 10); break;
    case 'yesterday': {
      const y = new Date(today); y.setDate(y.getDate() - 1);
      fromDate = toDate = y.toISOString().slice(0, 10); break;
    }
    case 'thisWeek': {
      const s = new Date(today); s.setDate(today.getDate() - today.getDay());
      fromDate = s.toISOString().slice(0,10); toDate = today.toISOString().slice(0,10); break;
    }
    case 'lastWeek': {
      const e = new Date(today); e.setDate(today.getDate() - today.getDay() - 1);
      const s = new Date(e); s.setDate(e.getDate() - 6);
      fromDate = s.toISOString().slice(0,10); toDate = e.toISOString().slice(0,10); break;
    }
    case 'thisMonth':
      fromDate = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0,10);
      toDate = today.toISOString().slice(0,10); break;
    case 'lastMonth': {
      const m = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const e = new Date(today.getFullYear(), today.getMonth(), 0);
      fromDate = m.toISOString().slice(0,10); toDate = e.toISOString().slice(0,10); break;
    }
    case 'thisYear':
      fromDate = new Date(today.getFullYear(), 0, 1).toISOString().slice(0,10);
      toDate = today.toISOString().slice(0,10); break;
    case 'custom':
      fromDate = document.getElementById('fromDate').value;
      toDate = document.getElementById('toDate').value;
      break;
  }
  return { fromDate, toDate };
}

// ---------- DATA BUILDERS (EXACT CALC IN CENTS) ----------
async function generateSalesReport(fromDate, toDate) {
  updateProgress(15, 'Fetching sales & products...');
  const allSales = await window.api.sales.list();
  const salesWithItems = await window.api.sales.getWithItemsByRange({ fromDate, toDate });
  const products = await window.api.products.listWithStock({ includeInactive: true });
  const productMap = new Map(products.map(p => [p.id, p]));

  // Weighted-average cost per piece from purchases up to the end date
  updateProgress(35, 'Building weighted average costs...');
  const purchasesForCost = await window.api.purchases.getWithItems({ fromDate: '1900-01-01', toDate });
  const wacPerPieceC = new Map(); // product_id -> cents per piece

  const accum = new Map(); // product_id -> { pieces: number, cents: number }
  purchasesForCost.forEach(p => {
    (p.items || []).forEach(item => {
      const prod = productMap.get(item.product_id);
      const ppb = Number(item.pieces_per_box || prod?.pieces_per_box || 1) || 1;
      const qty = Number(item.qty || 0);
      const pricePerBoxC = toCents(item.buy_price_box || item.buy_price || 0);
      const pieces = qty * ppb;
      const costC = qty * pricePerBoxC;

      const a = accum.get(item.product_id) || { pieces: 0, cents: 0 };
      a.pieces += pieces;
      a.cents += costC;
      accum.set(item.product_id, a);
    });
  });
  accum.forEach((a, pid) => {
    if (a.pieces > 0) wacPerPieceC.set(pid, Math.round(a.cents / a.pieces));
  });

  updateProgress(60, 'Summarizing revenue & profit...');
  // Filter sales list to range (for counts)
  const filteredSales = (allSales || []).filter(sale => {
    const d = (sale.date||'').slice(0,10);
    return d >= fromDate && d <= toDate;
  });

  let revenueC = 0;
  let profitC = 0;
  let excludedRevenueC = 0;

  salesWithItems.forEach(sale => {
    (sale.items || []).forEach(it => {
      const prod = productMap.get(it.product_id);
      const ppb = Number(it.pieces_per_box || prod?.pieces_per_box || 1) || 1;
      const qty = Number(it.qty || 0);
      const unitType = it.unit_type || 'piece';
      const sellPriceC = toCents(it.price);

      // revenue calculation
      const lineRevenueC = qty * sellPriceC;
      revenueC = addCents(revenueC, lineRevenueC);

      // cost calculation using WAC
      const perPieceCostC = wacPerPieceC.get(it.product_id);
      if (perPieceCostC && perPieceCostC > 0) {
        const unitCostC = unitType === 'box' ? perPieceCostC * ppb : perPieceCostC;
        const lineCostC = qty * unitCostC;
        profitC = addCents(profitC, (lineRevenueC - lineCostC));
      } else {
        excludedRevenueC = addCents(excludedRevenueC, lineRevenueC);
      }
    });
  });

  const totalPurchasedC = purchasesForCost
    .filter(p => (p.date || '').slice(0,10) >= fromDate) // restrict to period for "purchased" metric
    .reduce((sum, p) => addCents(sum, toCents(p.total)), 0);

  // quantities
  let totalProductsPurchased = 0;
  purchasesForCost
    .filter(p => (p.date || '').slice(0,10) >= fromDate)
    .forEach(p => (p.items||[]).forEach(it => { totalProductsPurchased += Number(it.qty || 0); }));

  let totalProductsSold = 0;
  salesWithItems.forEach(s => (s.items||[]).forEach(it => { totalProductsSold += Number(it.qty || 0); }));

  updateProgress(100, 'Report ready!');
  return {
    type: 'sales',
    summary: {
      totalPurchased: fromCents(totalPurchasedC),
      totalSale: fromCents(revenueC),
      totalProductsPurchased,
      totalProductsSold,
      grossProfit: fromCents(profitC),
      profitExcludedRevenue: fromCents(excludedRevenueC) // info only
    },
    details: salesWithItems
  };
}

async function generateInventoryReport() {
  updateProgress(20, 'Fetching inventory...');
  const products = await window.api.products.listWithStock({ includeInactive: false });
  const productMap = new Map(products.map(p => [p.id, p]));

  updateProgress(40, 'Fetching purchases...');
  const purchasesWithItems = await window.api.purchases.getWithItems({});

  updateProgress(50, 'Fetching historical sales (for retail valuation)...');
  const todayStr = new Date().toISOString().slice(0, 10);
  let salesWithItems = [];
  try {
    salesWithItems = await window.api.sales.getWithItemsByRange({ fromDate: '1900-01-01', toDate: todayStr });
  } catch { salesWithItems = []; }

  // Sales-based average selling price per piece
  const salesPriceMap = new Map(); // product_id -> { pieces, cents }
  salesWithItems.forEach(sale => {
    (sale.items || []).forEach(it => {
      const prod = productMap.get(it.product_id);
      const ppb = Number(prod?.pieces_per_box || it.pieces_per_box || 1) || 1;
      const qty = Number(it.qty || 0);
      const unit = it.unit_type || 'piece';
      const priceC = toCents(it.price);
      const pieces = unit === 'box' ? qty * ppb : qty;
      const ag = salesPriceMap.get(it.product_id) || { pieces: 0, cents: 0 };
      ag.pieces += pieces;
      ag.cents  += qty * priceC; // revenue in selling unit
      salesPriceMap.set(it.product_id, ag);
    });
  });

  updateProgress(60, 'Analyzing inventory values...');
  const inventoryAnalysis = products.map(product => {
    const productId = product.id;
    const ppb = Number(product.pieces_per_box || 1) || 1;

    // Purchases → calculate total pieces purchased and convert to boxes + pieces display
    let totalPurchasedPieces = 0;
    let totalPurchasedValueC = 0;
    purchasesWithItems.forEach(p => {
      (p.items || []).forEach(item => {
        if (item.product_id === productId) {
          const boxes = Number(item.qty || 0);
          const itemPpb = Number(item.pieces_per_box || ppb || 1);
          const pieces = boxes * itemPpb;
          const perBoxC = toCents(item.buy_price_box || item.buy_price || 0);
          totalPurchasedPieces += pieces;
          totalPurchasedValueC += boxes * perBoxC;
        }
      });
    });

    // Convert purchased pieces to boxes + pieces format
    const purchasedBoxes = ppb > 1 ? Math.floor(totalPurchasedPieces / ppb) : 0;
    const purchasedPiecesRemainder = ppb > 1 ? (totalPurchasedPieces % ppb) : totalPurchasedPieces;
    
    // Format purchased display
    let purchasedDisplay = '';
    if (ppb > 1) {
      if (purchasedBoxes > 0 && purchasedPiecesRemainder > 0) {
        purchasedDisplay = `${purchasedBoxes} box${purchasedBoxes !== 1 ? 'es' : ''} + ${purchasedPiecesRemainder} piece${purchasedPiecesRemainder !== 1 ? 's' : ''}`;
      } else if (purchasedBoxes > 0) {
        purchasedDisplay = `${purchasedBoxes} box${purchasedBoxes !== 1 ? 'es' : ''}`;
      } else if (purchasedPiecesRemainder > 0) {
        purchasedDisplay = `${purchasedPiecesRemainder} piece${purchasedPiecesRemainder !== 1 ? 's' : ''}`;
      } else {
        purchasedDisplay = '0';
      }
    } else {
      purchasedDisplay = `${totalPurchasedPieces} piece${totalPurchasedPieces !== 1 ? 's' : ''}`;
    }

    const avgPerPieceC = totalPurchasedPieces > 0 ? Math.round(totalPurchasedValueC / totalPurchasedPieces) : 0;

    // Current stock in pieces → split into boxes + pieces
    const piecesOnHand = Number(product.total_stock || 0);
    const currentBoxes = ppb > 1 ? Math.floor(piecesOnHand / ppb) : 0;
    const currentPieces = ppb > 1 ? (piecesOnHand % ppb) : piecesOnHand;

    // Format current stock display
    let currentStockDisplay = '';
    if (ppb > 1) {
      if (currentBoxes > 0 && currentPieces > 0) {
        currentStockDisplay = `${currentBoxes} box${currentBoxes !== 1 ? 'es' : ''} + ${currentPieces} piece${currentPieces !== 1 ? 's' : ''}`;
      } else if (currentBoxes > 0) {
        currentStockDisplay = `${currentBoxes} box${currentBoxes !== 1 ? 'es' : ''}`;
      } else if (currentPieces > 0) {
        currentStockDisplay = `${currentPieces} piece${currentPieces !== 1 ? 's' : ''}`;
      } else {
        currentStockDisplay = '0';
      }
    } else {
      currentStockDisplay = `${piecesOnHand} piece${piecesOnHand !== 1 ? 's' : ''}`;
    }

    // Cost value: total pieces * average cost per piece
    const currentCostC = piecesOnHand * avgPerPieceC;

    // Retail value from avg selling price per piece (if any)
    let currentRetailC = 0;
    const salesAgg = salesPriceMap.get(productId);
    if (salesAgg && salesAgg.pieces > 0) {
      const avgSellPerPieceC = Math.round(salesAgg.cents / salesAgg.pieces);
      currentRetailC = piecesOnHand * avgSellPerPieceC;
    }

    return {
      id: productId,
      name: product.name,
      category: product.category || 'General',
      unit: (ppb > 1 ? 'box' : 'piece'),
      pieces_per_box: ppb,
      totalPurchasedPieces,
      purchasedBoxes,
      purchasedPiecesRemainder,
      purchasedDisplay,
      totalPurchasedValue: fromCents(totalPurchasedValueC),
      currentBoxes,
      currentPieces,
      currentStockDisplay,
      currentStockValue: fromCents(currentCostC),
      currentStockRetailValue: fromCents(currentRetailC)
    };
  }).filter(x => x.totalPurchasedPieces > 0 || (x.currentBoxes + x.currentPieces) > 0);

  // Totals
  const summaryC = inventoryAnalysis.reduce((acc, it) => {
    acc.totalPurchasedPieces += it.totalPurchasedPieces;
    acc.totalPurchasedBoxes += it.purchasedBoxes;
    acc.totalPurchasedPiecesRemainder += it.purchasedPiecesRemainder;
    acc.totalPurchasedValueC = addCents(acc.totalPurchasedValueC, toCents(it.totalPurchasedValue));
    acc.totalCurrentBoxes += it.currentBoxes;
    acc.totalCurrentPieces += it.currentPieces;
    acc.totalCurrentValueC = addCents(acc.totalCurrentValueC, toCents(it.currentStockValue));
    acc.totalCurrentRetailC = addCents(acc.totalCurrentRetailC, toCents(it.currentStockRetailValue));
    return acc;
  }, { 
    totalPurchasedPieces: 0, 
    totalPurchasedBoxes: 0, 
    totalPurchasedPiecesRemainder: 0, 
    totalPurchasedValueC: 0, 
    totalCurrentBoxes: 0, 
    totalCurrentPieces: 0, 
    totalCurrentValueC: 0, 
    totalCurrentRetailC: 0 
  });

  // Format summary displays
  let totalPurchasedDisplay = '';
  if (summaryC.totalPurchasedBoxes > 0 && summaryC.totalPurchasedPiecesRemainder > 0) {
    totalPurchasedDisplay = `${summaryC.totalPurchasedBoxes} box${summaryC.totalPurchasedBoxes !== 1 ? 'es' : ''} + ${summaryC.totalPurchasedPiecesRemainder} piece${summaryC.totalPurchasedPiecesRemainder !== 1 ? 's' : ''}`;
  } else if (summaryC.totalPurchasedBoxes > 0) {
    totalPurchasedDisplay = `${summaryC.totalPurchasedBoxes} box${summaryC.totalPurchasedBoxes !== 1 ? 'es' : ''}`;
  } else if (summaryC.totalPurchasedPiecesRemainder > 0) {
    totalPurchasedDisplay = `${summaryC.totalPurchasedPiecesRemainder} piece${summaryC.totalPurchasedPiecesRemainder !== 1 ? 's' : ''}`;
  } else {
    totalPurchasedDisplay = '0';
  }

  let totalCurrentDisplay = '';
  if (summaryC.totalCurrentBoxes > 0 && summaryC.totalCurrentPieces > 0) {
    totalCurrentDisplay = `${summaryC.totalCurrentBoxes} box${summaryC.totalCurrentBoxes !== 1 ? 'es' : ''} + ${summaryC.totalCurrentPieces} piece${summaryC.totalCurrentPieces !== 1 ? 's' : ''}`;
  } else if (summaryC.totalCurrentBoxes > 0) {
    totalCurrentDisplay = `${summaryC.totalCurrentBoxes} box${summaryC.totalCurrentBoxes !== 1 ? 'es' : ''}`;
  } else if (summaryC.totalCurrentPieces > 0) {
    totalCurrentDisplay = `${summaryC.totalCurrentPieces} piece${summaryC.totalCurrentPieces !== 1 ? 's' : ''}`;
  } else {
    totalCurrentDisplay = '0';
  }

  updateProgress(100, 'Report ready!');
  return {
    type: 'inventory',
    summary: {
      totalPurchasedPieces: summaryC.totalPurchasedPieces,
      totalPurchasedBoxes: summaryC.totalPurchasedBoxes,
      totalPurchasedPiecesRemainder: summaryC.totalPurchasedPiecesRemainder,
      totalPurchasedDisplay,
      totalPurchasedValue: fromCents(summaryC.totalPurchasedValueC),
      totalCurrentBoxes: summaryC.totalCurrentBoxes,
      totalCurrentPieces: summaryC.totalCurrentPieces,
      totalCurrentDisplay,
      totalCurrentValue: fromCents(summaryC.totalCurrentValueC),
      totalCurrentRetailValue: fromCents(summaryC.totalCurrentRetailC)
    },
    details: { inventoryAnalysis }
  };
}

async function generateSupplierReport(fromDate, toDate) {
  updateProgress(25, 'Fetching suppliers...');
  const suppliers = await window.api.suppliers.list();

  updateProgress(50, 'Fetching purchases...');
  const purchases = await window.api.purchases.list({ fromDate, toDate });

  updateProgress(75, 'Summarizing...');
  const supplierStats = suppliers.map(supplier => {
    const splPurch = (purchases || []).filter(p => Number(p.supplier_id) === Number(supplier.id));
    const totalPurchases = splPurch.length;
    const totalAmountC = splPurch.reduce((sum, p) => addCents(sum, toCents(p.total)), 0);
    const avgOrderValue = totalPurchases ? fromCents(Math.round(totalAmountC / totalPurchases)) : 0;
    return {
      ...supplier,
      totalPurchases,
      totalAmount: fromCents(totalAmountC),
      avgOrderValue,
      lastPurchase: splPurch[0]?.date || 'Never'
    };
  });

  updateProgress(100, 'Ready!');
  return {
    type: 'supplier',
    summary: {
      totalSuppliers: suppliers.length,
      activeSuppliers: supplierStats.filter(s => s.totalPurchases > 0).length,
      totalPurchaseAmount: supplierStats.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0)
    },
    details: supplierStats
  };
}

/**
 * FINANCIAL SUMMARY (REALIZED PROFIT ONLY)
 * - Revenue: sum of sales totals in range (display)
 * - Investment: sum of purchase totals in range (display)
 * - Realized COGS & Profit: computed from sold items using WAC per piece from all purchases up to `toDate`
 * - Excludes sale lines with unknown cost (not dummy-estimated)
 */
async function generateFinancialReport(fromDate, toDate) {
  updateProgress(20, 'Fetching sales, purchases & products...');
  const [salesList, salesWithItems, products, purchasesForCost, purchasesInPeriod] = await Promise.all([
    window.api.sales.list({ fromDate, toDate }),
    window.api.sales.getWithItemsByRange({ fromDate, toDate }),
    window.api.products.listWithStock({ includeInactive: true }),
    window.api.purchases.getWithItems({ fromDate: '1900-01-01', toDate }),
    window.api.purchases.list({ fromDate, toDate })
  ]);

  // WAC per piece from all historical purchases up to `toDate`
  updateProgress(50, 'Building WAC for cost of goods sold...');
  const productMap = new Map(products.map(p => [p.id, p]));
  const wacPerPieceC = new Map();
  const accum = new Map(); // product_id -> { pieces, cents }

  purchasesForCost.forEach(p => {
    (p.items || []).forEach(item => {
      const prod = productMap.get(item.product_id);
      const ppb = Number(item.pieces_per_box || prod?.pieces_per_box || 1) || 1;
      const qty = Number(item.qty || 0);
      const perBoxC = toCents(item.buy_price_box || item.buy_price || 0);
      const a = accum.get(item.product_id) || { pieces: 0, cents: 0 };
      a.pieces += qty * ppb;
      a.cents  += qty * perBoxC;
      accum.set(item.product_id, a);
    });
  });
  accum.forEach((a, pid) => {
    if (a.pieces > 0) wacPerPieceC.set(pid, Math.round(a.cents / a.pieces));
  });

  // Realized COGS & Profit from sales in the period
  updateProgress(70, 'Computing realized COGS & profit...');
  let realizedCOGSC = 0;
  let realizedProfitC = 0;
  let realizedRevenueIncludedC = 0;
  let excludedRevenueC = 0;

  salesWithItems.forEach(sale => {
    (sale.items || []).forEach(it => {
      const prod = productMap.get(it.product_id);
      const ppb = Number(it.pieces_per_box || prod?.pieces_per_box || 1) || 1;
      const qty = Number(it.qty || 0);
      const unitType = it.unit_type || 'piece';
      const sellPriceC = toCents(it.price); // per box if unit === 'box', else per piece
      const lineRevenueC = qty * sellPriceC;

      const perPieceCostC = wacPerPieceC.get(it.product_id);
      if (perPieceCostC && perPieceCostC > 0) {
        const unitCostC = unitType === 'box' ? perPieceCostC * ppb : perPieceCostC;
        const lineCostC = qty * unitCostC;
        realizedCOGSC = addCents(realizedCOGSC, lineCostC);
        realizedRevenueIncludedC = addCents(realizedRevenueIncludedC, lineRevenueC);
        realizedProfitC = addCents(realizedProfitC, (lineRevenueC - lineCostC));
      } else {
        // No cost available → exclude from profit (no dummy calc)
        excludedRevenueC = addCents(excludedRevenueC, lineRevenueC);
      }
    });
  });

  // Display totals
  const totalRevenueC = (salesList || []).reduce((sum, s) => addCents(sum, toCents(s.total)), 0);
  const totalInvestmentC = (purchasesInPeriod || []).reduce((sum, p) => addCents(sum, toCents(p.total)), 0);

  const marginPct = realizedRevenueIncludedC > 0
    ? validateProfitMargin(fromCents(realizedProfitC) / fromCents(realizedRevenueIncludedC) * 100)
    : 0;

  updateProgress(100, 'Report ready!');
  return {
    type: 'financial',
    summary: {
      totalRevenue: fromCents(totalRevenueC),          // display
      totalExpenses: fromCents(totalInvestmentC),      // display ("Investment")
      realizedCOGS: fromCents(realizedCOGSC),          // used for realized profit
      realizedProfit: fromCents(realizedProfitC),      // exact profit made (no dummy)
      netProfit: fromCents(realizedProfitC),           // backward-compat for UI that reads netProfit
      profitExcludedRevenue: fromCents(excludedRevenueC),
      profitMargin: marginPct,
      salesCount: (salesList||[]).length,
      purchaseCount: (purchasesInPeriod||[]).length
    },
    details: { sales: salesList || [], purchases: purchasesInPeriod || [] }
  };
}

async function generatePurchaseReport(fromDate, toDate) {
  updateProgress(10, 'Fetching purchases with items...');
  const purchasesWithItems = await window.api.purchases.getWithItems({ fromDate, toDate });

  updateProgress(20, 'Fetching suppliers...');
  const suppliers = await window.api.suppliers.list();

  updateProgress(40, 'Fetching current inventory...');
  const products = await window.api.products.listWithStock({ includeInactive: false });

  updateProgress(60, 'Organizing by supplier...');
  const filteredPurchases = purchasesWithItems.map(purchase => {
    const supplier = suppliers.find(s => s.id === purchase.supplier_id);
    return { ...purchase, supplier_name: supplier ? supplier.name : 'Unknown Supplier' };
  });

  const supplierGroups = suppliers.map(supplier => {
    const supplierPurchases = filteredPurchases.filter(p => p.supplier_id === supplier.id);
    const totalSpentC = supplierPurchases.reduce((sum, p) => addCents(sum, toCents(p.total)), 0);
    return {
      supplier_id: supplier.id,
      supplier_name: supplier.name,
      supplier_contact: supplier.contact,
      supplier_phone: supplier.phone,
      total_spent: fromCents(totalSpentC),
      total_orders: supplierPurchases.length,
      purchases: supplierPurchases,
      average_order_value: supplierPurchases.length ? fromCents(Math.round(totalSpentC / supplierPurchases.length)) : 0
    };
  }).filter(group => group.total_orders > 0);

  const activeSuppliers = suppliers.filter(s => s.is_active !== false).length;
  const purchaseOrders = filteredPurchases.length;
  const valueOfPurchaseOrdersC = filteredPurchases.reduce((sum, p) => addCents(sum, toCents(p.total)), 0);

  const productCategories = new Set();
  let totalBoxesPurchased = 0;
  filteredPurchases.forEach(p => (p.items||[]).forEach(item => {
    const product = products.find(pr => pr.id === item.product_id || pr.name === item.product_name);
    const category = product ? (product.category || 'General') : 'General';
    productCategories.add(category);
    totalBoxesPurchased += Number(item.qty || 0);
  }));

  updateProgress(100, 'Purchase report ready!');
  return {
    type: 'purchase',
    summary: {
      activeSuppliers,
      purchaseOrders,
      valueOfPurchaseOrders: fromCents(valueOfPurchaseOrdersC),
      totalProductCategories: productCategories.size,
      totalBoxesPurchased
      // No estimated metrics
    },
    details: { purchases: filteredPurchases, supplierGroups }
  };
}

// ---------- REPORT DISPLAY ----------
function displayReport(data, type, fromDate, toDate) {
  const resultsEl = document.getElementById('reportResults');
  const period = (fromDate === toDate) ? fmtDate(fromDate) : `${fmtDate(fromDate)} to ${fmtDate(toDate)}`;
  
  let html = `
    <div class="chart-container">
      <div class="chart-header">
        <h3 class="chart-title">${getReportTitle(type)}</h3>
        <div class="chart-period">${period}</div>
      </div>
  `;
  html += generateSummaryCards(data);

  if (type === 'sales' && data.details.length > 0) {
    const salesRows = [];
    data.details.forEach(sale => {
      if (sale.items && sale.items.length > 0) {
        sale.items.forEach(item => {
          const lineC = mulToCents(item.qty, item.price);
          salesRows.push({
            date: fmtDate(sale.date),
            id: sale.id,
            product_name: item.product_name || 'Unknown Product',
            qty: item.qty,
            unit: item.unit_type || 'piece',
            price: fmtPKR(item.price),
            line_total: fmtPKR(fromCents(lineC))
          });
        });
      } else {
        salesRows.push({
          date: fmtDate(sale.date),
          id: sale.id,
          product_name: '-',
          qty: '-',
          unit: '-',
          price: '-',
          line_total: fmtPKR(sale.total)
        });
      }
    });

    const excl = Number(data.summary.profitExcludedRevenue || 0);
    const exclNote = excl > 0
      ? `<p class="small" style="margin-top:8px;color:#a00"><em>Note:</em> Profit excludes ${fmtPKR(excl)} revenue for items without recorded purchase cost.</p>`
      : '';

    html += `
      <div id="report-section-sales">
        <h4>📋 Sales Analysis — Detailed Transactions</h4>
        <p class="small" style="margin-bottom: 15px; color: #666;">Exact profit uses weighted-average purchase cost per piece.</p>
        <div style="overflow-x: auto;">
          ${table(salesRows, ['date','id','product_name','qty','unit','price','line_total'])}
        </div>
        ${salesRows.length > 50 ? `<p class="small" style="margin-top: 10px; color: #666;"><em>Showing all ${salesRows.length} transaction items</em></p>` : ''}
        ${exclNote}
      </div>
    `;
  } else if (type === 'inventory') {
    const rows = (data.details?.inventoryAnalysis || []).map(p => {
      return {
        name: p.name,
        purchased_products: p.purchasedDisplay,
        purchased_value: fmtPKR(p.totalPurchasedValue),
        current_products: p.currentStockDisplay,
        current_value: fmtPKR(p.currentStockValue),
        inventory_value_with_profit: fmtPKR(p.currentStockRetailValue)
      };
    });
    html += `
      <div id="report-section-inventory">
        <h4>📦 Inventory Report</h4>
        <p class="small" style="margin-bottom: 15px; color: #666;">
          Cost uses average purchase price per box, pro-rated for leftover pieces. “Inventory Value (Retail)” uses average actual selling price per piece (when sales exist).
        </p>
        <div style="overflow-x: auto;">
          ${table(rows, ['name','purchased_products','purchased_value','current_products','current_value','inventory_value_with_profit'])}
        </div>
        ${data.details.inventoryAnalysis.length > 50 ? `<p class="small" style="margin-top: 10px; color: #666;"><em>Showing all ${data.details.inventoryAnalysis.length} products</em></p>` : ''}
      </div>
    `;
  } else if (type === 'financial') {
    const rows = [
      { metric: 'Total Investment Price', value: fmtPKR(data.summary.totalExpenses) },
      { metric: 'Total Sale Price', value: fmtPKR(data.summary.totalRevenue) },
      { metric: 'COGS (Realized)', value: fmtPKR(data.summary.realizedCOGS) },
      { metric: 'Total Profit (Realized)', value: fmtPKR(data.summary.realizedProfit) },
      { metric: 'Profit Margin', value: `${(data.summary.profitMargin || 0).toFixed(2)}%` }
    ];
    const excl = Number(data.summary.profitExcludedRevenue || 0);
    const exclNote = excl > 0
      ? `<p class="small" style="margin-top:8px;color:#a00"><em>Note:</em> Profit excludes ${fmtPKR(excl)} revenue for items without recorded purchase cost.</p>`
      : '';

    html += `
      <div id="report-section-financial">
        <h4>💰 Financial Summary</h4>
        ${table(rows, ['metric','value'])}
        ${exclNote}
      </div>
    `;
  } else if (type === 'purchase') {
    if (data.details.supplierGroups && data.details.supplierGroups.length > 0) {
      html += `<div id="report-section-suppliers"><h4>🏢 Purchases by Supplier</h4>`;
      data.details.supplierGroups.forEach(supplier => {
        const purchaseRows = supplier.purchases.map(p => ({
          date: fmtDate(p.date),
          invoice: p.invoice_no || 'N/A',
          total: fmtPKR(p.total || 0),
          notes: p.notes || '-'
        }));
        html += `
          <div style="margin: 20px 0; padding: 15px; border: 1px solid #ddd; border-radius: 8px;">
            <h5 style="color: #2c3e50; margin-bottom: 10px;">
              ${supplier.supplier_name}
              ${supplier.supplier_contact ? ` (${supplier.supplier_contact})` : ''}
            </h5>
            <div style="display: flex; gap: 20px; margin-bottom: 15px; font-size: 14px;">
              <span><strong>Total Orders:</strong> ${supplier.total_orders}</span>
              <span><strong>Total Spent:</strong> ${fmtPKR(supplier.total_spent)}</span>
              <span><strong>Average Order:</strong> ${fmtPKR(supplier.average_order_value)}</span>
              ${supplier.supplier_phone ? `<span><strong>Phone:</strong> ${supplier.supplier_phone}</span>` : ''}
            </div>
            ${table(purchaseRows, ['date','invoice','total','notes'])}
          </div>
        `;
      });
      html += `</div>`;
    }
  }
  
  html += '</div>';
  document.getElementById('reportResults').innerHTML = html;
}

function generateSummaryCards(data) {
  let cards = '';
  if (data.type === 'sales') {
    cards = `
      <div class="stats-grid" style="margin: 20px 0;">
        <div class="stat-card revenue">
          <div class="stat-number">${fmtPKR(data.summary.totalPurchased)}</div>
          <div class="stat-label">Total Purchased</div>
        </div>
        <div class="stat-card orders">
          <div class="stat-number">${fmtPKR(data.summary.totalSale)}</div>
          <div class="stat-label">Total Sale</div>
        </div>
        <div class="stat-card products">
          <div class="stat-number">${data.summary.totalProductsPurchased || 0}</div>
          <div class="stat-label">Total Products Purchased</div>
        </div>
        <div class="stat-card alerts">
          <div class="stat-number">${data.summary.totalProductsSold || 0}</div>
          <div class="stat-label">Total Products Sold</div>
        </div>
      </div>
      <div class="stats-grid" style="margin: 20px 0;">
        <div class="stat-card revenue">
          <div class="stat-number">${fmtPKR(data.summary.grossProfit || 0)}</div>
          <div class="stat-label">Gross Profit (WAC)</div>
        </div>
      </div>
    `;
  } else if (data.type === 'financial') {
    // Realized-only metrics
    cards = `
      <div class="stats-grid" style="margin: 20px 0;">
        <div class="stat-card revenue">
          <div class="stat-number">${fmtPKR(data.summary.totalExpenses)}</div>
          <div class="stat-label">Total Investment Price</div>
        </div>
        <div class="stat-card orders">
          <div class="stat-number">${fmtPKR(data.summary.totalRevenue)}</div>
          <div class="stat-label">Total Sale Price</div>
        </div>
        <div class="stat-card products">
          <div class="stat-number">${fmtPKR(data.summary.realizedProfit)}</div>
          <div class="stat-label">Total Profit (Realized)</div>
        </div>
      </div>
    `;
  } else if (data.type === 'sales-movement') {
    cards = `
      <div class="stats-grid" style="margin: 20px 0;">
        <div class="stat-card revenue">
          <div class="stat-number">${fmtPKR(data.summary.totalRevenue)}</div>
          <div class="stat-label">Total Revenue</div>
        </div>
        <div class="stat-card orders">
          <div class="stat-number">${fmtPKR(data.summary.totalProfit)}</div>
          <div class="stat-label">Total Profit</div>
        </div>
        <div class="stat-card products">
          <div class="stat-number">${data.summary.overallProfitMargin.toFixed(1)}%</div>
          <div class="stat-label">Profit Margin</div>
        </div>
        <div class="stat-card alerts">
          <div class="stat-number">${data.summary.totalProductsSold}</div>
          <div class="stat-label">Products Sold</div>
        </div>
      </div>
      <div class="stats-grid" style="margin: 20px 0%;">
        <div class="stat-card revenue">
          <div class="stat-number">${data.summary.totalSalesTransactions}</div>
          <div class="stat-label">Sales Transactions</div>
        </div>
        <div class="stat-card orders">
          <div class="stat-number">${data.summary.totalPurchaseTransactions}</div>
          <div class="stat-label">Purchase Transactions</div>
        </div>
        <div class="stat-card products">
          <div class="stat-number">${data.summary.totalProductsPurchased}</div>
          <div class="stat-label">Products Purchased</div>
        </div>
        <div class="stat-card alerts">
          <div class="stat-number">${fmtPKR(data.summary.totalCost)}</div>
          <div class="stat-label">Total Cost</div>
        </div>
      </div>
    `;
  } else if (data.type === 'purchase') {
    cards = `
      <div class="stats-grid" style="margin: 20px 0;">
        <div class="stat-card revenue">
          <div class="stat-number">${data.summary.activeSuppliers || 0}</div>
          <div class="stat-label">Active Suppliers</div>
        </div>
        <div class="stat-card orders">
          <div class="stat-number">${data.summary.purchaseOrders || 0}</div>
          <div class="stat-label">Purchase Orders</div>
        </div>
        <div class="stat-card products">
          <div class="stat-number">${fmtPKR(data.summary.valueOfPurchaseOrders || 0)}</div>
          <div class="stat-label">Value of Purchase Orders</div>
        </div>
        <div class="stat-card alerts">
          <div class="stat-number">${data.summary.totalProductCategories || 0}</div>
          <div class="stat-label">Product Categories</div>
        </div>
      </div>
      <div class="stats-grid" style="margin: 20px 0;">
        <div class="stat-card revenue">
          <div class="stat-number">${data.summary.totalBoxesPurchased || 0}</div>
          <div class="stat-label">Total Boxes Purchased</div>
        </div>
      </div>
    `;
  } else if (data.type === 'inventory') {
    cards = `
      <div class="stats-grid" style="margin: 20px 0;">
        <div class="stat-card revenue">
          <div class="stat-number" style="font-size: 18px;">${data.summary.totalPurchasedDisplay || '0'}</div>
          <div class="stat-label">Total Purchased Products</div>
        </div>
        <div class="stat-card orders">
          <div class="stat-number">${fmtPKR(data.summary.totalPurchasedValue || 0)}</div>
          <div class="stat-label">Value of Purchased Products</div>
        </div>
        <div class="stat-card products">
          <div class="stat-number" style="font-size: 18px;">${data.summary.totalCurrentDisplay || '0'}</div>
          <div class="stat-label">Current Products (Box + Pieces)</div>
        </div>
        <div class="stat-card alerts">
          <div class="stat-number">${fmtPKR(data.summary.totalCurrentValue || 0)}</div>
          <div class="stat-label">Current Inventory Value (Cost)</div>
        </div>
      </div>
      <div class="stats-grid" style="margin: 20px 0;">
        <div class="stat-card revenue">
          <div class="stat-number">${fmtPKR(data.summary.totalCurrentRetailValue || 0)}</div>
          <div class="stat-label">Inventory Value (Retail)</div>
        </div>
      </div>
    `;
  }
  return cards;
}

function getReportTitle(type) {
  const titles = {
    sales: '📈 Sales & Analysis',
    inventory: '📦 Inventory Report',
    financial: '💰 Financial Summary',
    purchase: '📋 Purchases Report'
  };
  return titles[type] || 'Business Report';
}

function showProgress(show) {
  document.getElementById('reportProgress').style.display = show ? 'block' : 'none';
  if (show) updateProgress(0, 'Initializing...');
}
function updateProgress(percent, text) {
  document.getElementById('progressFill').style.width = percent + '%';
  document.getElementById('progressText').textContent = text;
}

// ---------- EXPORT (PDF / EXACT CSV) ----------
async function exportReportAs(format) {
  const resultsEl = document.getElementById('reportResults');
  if (!resultsEl.innerHTML.trim() || !__lastReport) {
    window.showToast('Please generate a report first before exporting.', 'warn');
    return;
  }
  if (format === 'pdf') {
    await generateProfessionalPDF();
  } else if (format === 'excel') {
    exportCurrentReportToCSV();
  }
}

function csvEscape(v) {
  const s = String(v ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replaceAll('"','""')}"`;
  }
  return s;
}

function downloadCSV(content, filename='report.csv') {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 0);
}

function exportCurrentReportToCSV() {
  const { type, data } = __lastReport;
  const title = getReportTitle(type).replace(/[📈📦💰📋]/g,'').trim().toLowerCase().replace(/\s+/g,'_');
  const dateStr = new Date().toISOString().slice(0,10);

  let header = '';
  let rows = [];

  if (type === 'sales') {
    header = ['Date','Sale ID','Product','Qty','Unit','Price','Line Total'].join(',');
    (data.details||[]).forEach(sale => {
      if (sale.items && sale.items.length) {
        sale.items.forEach(it => {
          const lineC = mulToCents(it.qty, it.price);
          rows.push([
            fmtDate(sale.date),
            sale.id,
            it.product_name || '',
            it.qty,
            it.unit_type || 'piece',
            fmtAmount(it.price),
            fmtAmount(fromCents(lineC))
          ].map(csvEscape).join(','));
        });
      } else {
        rows.push([
          fmtDate(sale.date),
          sale.id,
          '',
          '',
          '',
          '',
          fmtAmount(sale.total||0)
        ].map(csvEscape).join(','));
      }
    });
  } else if (type === 'inventory') {
    header = ['Product','Purchased Qty (boxes+pieces)','Purchased Value','Current Stock (boxes+pieces)','Current Value (cost)','Inventory Value (retail)'].join(',');
    (data.details?.inventoryAnalysis||[]).forEach(it => {
      rows.push([
        it.name,
        it.purchasedDisplay,
        fmtAmount(it.totalPurchasedValue),
        it.currentStockDisplay,
        fmtAmount(it.currentStockValue),
        fmtAmount(it.currentStockRetailValue)
      ].map(csvEscape).join(','));
    });
  } else if (type === 'financial') {
    header = ['Type','Date','ID','Total'].join(',');
    const sRows = (data.details?.sales||[]).map(s => ['Sale', fmtDate(s.date), s.id, fmtAmount(s.total||0)].map(csvEscape).join(','));
    const pRows = (data.details?.purchases||[]).map(p => ['Purchase', fmtDate(p.date), p.id || p.invoice_no || '', fmtAmount(p.total||0)].map(csvEscape).join(','));
    rows = [...sRows, ...pRows];
  } else if (type === 'purchase') {
    header = ['Date','Supplier','Invoice','Total','Notes'].join(',');
    (data.details?.purchases||[]).forEach(p => {
      rows.push([
        fmtDate(p.date),
        p.supplier_name || '',
        p.invoice_no || '',
        fmtAmount(p.total||0),
        (p.notes || '').replace(/\s+/g,' ').trim()
      ].map(csvEscape).join(','));
    });
  } else {
    window.showToast('No export available for this report type.', 'warn');
    return;
  }

  const csv = [header, ...rows].join('\n');
  downloadCSV(csv, `${title}_${dateStr}.csv`);
}

// ---------- PDF (EXACT AMOUNTS) ----------
async function generateProfessionalPDF() {
  try {
    const settings = await window.api.settings.get();
    const { type, fromDate, toDate } = __lastReport;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('p', 'mm', 'a4');
    
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;
    let yPosition = margin;
    
    yPosition = addPharmacyHeader(doc, settings, yPosition, pageWidth, margin);
    yPosition = addPharmacyReportTitle(doc, type, fromDate, toDate, yPosition, pageWidth, margin);
    yPosition = await addPharmacyReportContent(doc, type, fromDate, toDate, yPosition, pageWidth, margin);
    addPharmacyFooter(doc, pageWidth, pageHeight, margin);
    
    const reportName = getReportTitle(type).replace(/[📈📦🏢💰]/g, '').trim();
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `${reportName}_${dateStr}_Al_Sadiq_Medical_Store.pdf`;
    
    doc.save(filename);
    window.showToast('PDF report generated successfully.', 'success');
  } catch (error) {
    console.error('PDF generation error:', error);
    window.showToast('Error generating PDF: ' + error.message, 'error');
  }
}

function addPharmacyHeader(doc, settings, yPosition, pageWidth, margin) {
  const storeName = settings?.store_name || 'Al Sadiq Medical Store';
  const address = settings?.address || 'SHOP NO. 05, ARAY WALA CHOWK, MARKET NEAR UBL BANK, HARAPPA';
  const phone = settings?.phone || '03216939589';
  const license = settings?.license || '02-367-0154-124755M';
  
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(storeName, pageWidth / 2, yPosition, { align: 'center' });
  yPosition += 8;
  
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(address, pageWidth / 2, yPosition, { align: 'center' });
  yPosition += 6;
  
  doc.text(`Phone: ${phone}`, margin, yPosition);
  doc.text(`License: ${license}`, pageWidth - margin, yPosition, { align: 'right' });
  yPosition += 10;
  
  doc.setLineWidth(0.5);
  doc.line(margin, yPosition, pageWidth - margin, yPosition);
  
  return yPosition + 8;
}

function addPharmacyReportTitle(doc, reportType, fromDate, toDate, yPosition, pageWidth, margin) {
  const reportTitle = getReportTitle(reportType).replace(/[📈📦🏢💰📋📊]/g, '').trim();
  const period = (fromDate === toDate) ? fmtDate(fromDate) : `${fmtDate(fromDate)} to ${fmtDate(toDate)}`;
  const timestamp = new Date().toLocaleString();
  
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 0, 0);
  doc.text(reportTitle.toUpperCase(), pageWidth / 2, yPosition, { align: 'center' });
  yPosition += 10;
  
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(60, 60, 60);
  doc.text(`Report Period: ${period}`, margin, yPosition);
  doc.text(`Generated: ${timestamp}`, pageWidth - margin, yPosition, { align: 'right' });
  yPosition += 8;
  
  doc.setLineWidth(0.5);
  doc.setDrawColor(0, 0, 0);
  doc.line(margin, yPosition, pageWidth - margin, yPosition);
  
  return yPosition + 8;
}

async function addPharmacyReportContent(doc, reportType, fromDate, toDate, yPosition, pageWidth, margin) {
  // Reuse latest data; ensures consistency with on-screen report
  let reportData = __lastReport?.data;
  if (!reportData || __lastReport.type !== reportType) {
    switch (reportType) {
      case 'sales': reportData = await generateSalesReport(fromDate, toDate); break;
      case 'inventory': reportData = await generateInventoryReport(); break;
      case 'financial': reportData = await generateFinancialReport(fromDate, toDate); break;
      case 'purchase': reportData = await generatePurchaseReport(fromDate, toDate); break;
    }
  }
  yPosition = addPharmacySummarySection(doc, reportData, yPosition, pageWidth, margin);
  yPosition = addPharmacyDetailedTables(doc, reportData, reportType, yPosition, pageWidth, margin);
  return yPosition;
}

function addPharmacySummarySection(doc, data, yPosition, pageWidth, margin) {
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('SUMMARY', margin, yPosition);
  yPosition += 8;
  
  const boxHeight = 20;
  let x = margin;

  if (data.type === 'sales') {
    const w = (pageWidth - 2 * margin - 30) / 4;
    doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('TOTAL PURCHASED', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(fmtPKR(data.summary.totalPurchased), x + 2, yPosition + 14);

    x += w + 10; doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('TOTAL SALE', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(fmtPKR(data.summary.totalSale), x + 2, yPosition + 14);

    x += w + 10; doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('PRODUCTS PURCHASED', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(String(data.summary.totalProductsPurchased || 0), x + 2, yPosition + 14);

    x += w + 10; doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('PRODUCTS SOLD', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(String(data.summary.totalProductsSold || 0), x + 2, yPosition + 14);

    // Gross Profit box on next row
    yPosition += boxHeight + 5; x = margin;
    doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('GROSS PROFIT (WAC)', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(fmtPKR(data.summary.grossProfit || 0), x + 2, yPosition + 14);

  } else if (data.type === 'financial') {
    const w = (pageWidth - 2 * margin - 20) / 3;
    doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('TOTAL INVESTMENT PRICE', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(fmtPKR(data.summary.totalExpenses), x + 2, yPosition + 14);

    x += w + 10; doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('TOTAL SALE PRICE', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(fmtPKR(data.summary.totalRevenue), x + 2, yPosition + 14);

    x += w + 10; doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('TOTAL PROFIT (REALIZED)', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(fmtPKR(data.summary.realizedProfit), x + 2, yPosition + 14);

  } else if (data.type === 'inventory') {
    const w = (pageWidth - 2 * margin - 30) / 4;
    // Show exact box and pieces count
    const boxes = data.summary.totalCurrentBoxes || 0;
    const pieces = data.summary.totalCurrentPieces || 0;
    let displayText = '';
    if (boxes > 0 && pieces > 0) {
      displayText = `${boxes} box${boxes !== 1 ? 'es' : ''} + ${pieces} piece${pieces !== 1 ? 's' : ''}`;
    } else if (boxes > 0) {
      displayText = `${boxes} box${boxes !== 1 ? 'es' : ''}`;
    } else if (pieces > 0) {
      displayText = `${pieces} piece${pieces !== 1 ? 's' : ''}`;
    } else {
      displayText = '0';
    }

    doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('PURCHASED PRODUCTS', x + 2, yPosition + 6);
    doc.setFontSize(9); doc.text(data.summary.totalPurchasedDisplay || '0', x + 2, yPosition + 14);

    x += w + 10; doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('PURCHASE VALUE', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(fmtPKR(data.summary.totalPurchasedValue || 0), x + 2, yPosition + 14);

    x += w + 10; doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('CURRENT PRODUCTS', x + 2, yPosition + 6);
    doc.setFontSize(9); doc.text(data.summary.totalCurrentDisplay || '0', x + 2, yPosition + 14);

    x += w + 10; doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('CURRENT VALUE (COST)', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(fmtPKR(data.summary.totalCurrentValue || 0), x + 2, yPosition + 14);

    yPosition += boxHeight + 5; x = margin;
    const ww = w;
    doc.rect(x, yPosition, ww, boxHeight);
    doc.setFontSize(8); doc.text('INVENTORY VALUE (RETAIL)', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(fmtPKR(data.summary.totalCurrentRetailValue || 0), x + 2, yPosition + 14);

  } else if (data.type === 'purchase') {
    const w = (pageWidth - 2 * margin - 20) / 3;
    doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('ACTIVE SUPPLIERS', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(String(data.summary.activeSuppliers || 0), x + 2, yPosition + 14);

    x += w + 10; doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('PURCHASE ORDERS', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(String(data.summary.purchaseOrders || 0), x + 2, yPosition + 14);

    x += w + 10; doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('VALUE OF ORDERS', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(fmtPKR(data.summary.valueOfPurchaseOrders || 0), x + 2, yPosition + 14);

    yPosition += boxHeight + 5; x = margin;
    doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('PRODUCT CATEGORIES', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(String(data.summary.totalProductCategories || 0), x + 2, yPosition + 14);

    x += w + 10; doc.rect(x, yPosition, w, boxHeight);
    doc.setFontSize(8); doc.text('TOTAL BOXES PURCHASED', x + 2, yPosition + 6);
    doc.setFontSize(11); doc.text(String(data.summary.totalBoxesPurchased || 0), x + 2, yPosition + 14);
  }
  return yPosition + boxHeight + 10;
}

function addPharmacyDetailedTables(doc, data, reportType, yPosition, pageWidth, margin) {
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('DETAILED BREAKDOWN', margin, yPosition);
  yPosition += 8;

  const autoTable = doc.autoTable.bind(doc);

  if (reportType === 'sales' && data.details.length > 0) {
    const tableData = [];
    data.details.forEach(sale => {
      if (sale.items?.length) {
        sale.items.forEach(it => {
          const lineC = mulToCents(it.qty, it.price);
          tableData.push([
            fmtDate(sale.date),
            String(sale.id),
            (it.product_name || '').slice(0, 40),
            String(it.qty),
            it.unit_type || 'piece',
            fmtAmount(it.price),
            fmtAmount(fromCents(lineC))
          ]);
        });
      } else {
        tableData.push([fmtDate(sale.date), String(sale.id), '-', '-', '-', '-', fmtAmount(sale.total||0)]);
      }
    });
    autoTable({
      startY: yPosition,
      head: [['Date','Sale ID','Product','Qty','Unit','Price','Line Total (PKR)']],
      body: tableData,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2, lineColor: [0,0,0], lineWidth: 0.1 },
      headStyles: { fillColor: [240,240,240], textColor: [0,0,0], fontStyle: 'bold', halign: 'center' },
      columnStyles: { 0:{halign:'center'},1:{halign:'center'},3:{halign:'center'},4:{halign:'center'},5:{halign:'right'},6:{halign:'right'} },
      margin: { left: margin, right: margin }
    });

  } else if (reportType === 'inventory' && data.details.inventoryAnalysis.length > 0) {
    // ---- Fit-to-page widths (percent of usable width) ----
    const usable = pageWidth - 2 * margin;
    const pct = (p) => Math.round((usable * p) / 100); // helper
    // 100% total: 4 + 32 + 11 + 13 + 18 + 11 + 11 = 100
    const colWidths = {
      idx: pct(4),
      name: pct(32),
      purchasedQty: pct(11),
      purchasedVal: pct(13),
      currentQty: pct(18),      // “boxes + pieces”
      currentVal: pct(11),
      retailVal: pct(11),
    };

    const tableData = data.details.inventoryAnalysis.map((it, idx) => ([
      String(idx + 1),
      (it.name || '').slice(0, 80),
      it.purchasedDisplay,
      fmtAmount(it.totalPurchasedValue),
      it.currentStockDisplay,
      fmtAmount(it.currentStockValue),
      fmtAmount(it.currentStockRetailValue)
    ]));

    autoTable({
      startY: yPosition,
      head: [['#','Product','Purchased Qty','Purchased Value (PKR)','Current Stock','Current Value (PKR)','Inventory Value (PKR)']],
      body: tableData,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2,
        lineColor: [0,0,0],
        lineWidth: 0.1,
        overflow: 'linebreak',
        valign: 'middle'
      },
      headStyles: { fillColor: [240,240,240], textColor: [0,0,0], fontStyle: 'bold', halign: 'center' },
      columnStyles: {
        0: { halign: 'center', cellWidth: colWidths.idx },
        1: { halign: 'left',   cellWidth: colWidths.name },
        2: { halign: 'center', cellWidth: colWidths.purchasedQty },
        3: { halign: 'right',  cellWidth: colWidths.purchasedVal },
        4: { halign: 'center', cellWidth: colWidths.currentQty },
        5: { halign: 'right',  cellWidth: colWidths.currentVal },
        6: { halign: 'right',  cellWidth: colWidths.retailVal }
      },
      margin: { left: margin, right: margin },
      tableWidth: usable,
      rowPageBreak: 'auto'
    });

  } else if (reportType === 'financial') {
    const summaryData = [
      ['Gross Revenue (PKR)', fmtAmount(data.summary.totalRevenue)],
      ['Total Investment Price (PKR)', fmtAmount(data.summary.totalExpenses)],
      ['COGS (Realized, PKR)', fmtAmount(data.summary.realizedCOGS)],
      ['Net Profit (Realized, PKR)', fmtAmount(data.summary.realizedProfit)],
      ['Profit Margin (%)', (data.summary.profitMargin || 0).toFixed(2)],
      ['Revenue Excluded from Profit (no cost)', fmtAmount(data.summary.profitExcludedRevenue || 0)]
    ];
    autoTable({
      startY: yPosition,
      head: [['Financial Metric','Value']],
      body: summaryData,
      theme: 'grid',
      styles: { fontSize: 9, cellPadding: 3, lineColor: [0,0,0], lineWidth: 0.1 },
      headStyles: { fillColor: [240,240,240], textColor: [0,0,0], fontStyle: 'bold', halign: 'center' },
      columnStyles: { 0:{halign:'left',cellWidth:90}, 1:{halign:'right',cellWidth:'auto'} },
      margin: { left: margin, right: margin }
    });

  } else if (reportType === 'purchase') {
    if (data.details.supplierGroups && data.details.supplierGroups.length > 0) {
      const supplierSummaryData = data.details.supplierGroups.map((s, i) => [
        String(i+1),
        s.supplier_name.slice(0,38),
        String(s.total_orders || 0),
        fmtAmount(s.total_spent || 0),
        fmtAmount(s.average_order_value || 0),
        (s.supplier_contact || 'N/A').slice(0,28)
      ]);
      doc.setFontSize(10); doc.setFont('helvetica','bold'); doc.text('SUPPLIER PERFORMANCE SUMMARY', margin, yPosition); yPosition += 8;
      autoTable({
        startY: yPosition,
        head: [['#','Supplier Name','Orders','Total Spent (PKR)','Avg Order (PKR)','Contact']],
        body: supplierSummaryData,
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 3, lineColor: [0,0,0], lineWidth: 0.1 },
        headStyles: { fillColor: [220,220,220], textColor: [0,0,0], fontStyle: 'bold', halign: 'center' },
        columnStyles: { 0:{halign:'center',cellWidth:8}, 1:{halign:'left',cellWidth:50}, 2:{halign:'center',cellWidth:18}, 3:{halign:'right',cellWidth:28}, 4:{halign:'right',cellWidth:28}, 5:{halign:'left',cellWidth:40} },
        margin: { left: margin, right: margin }
      });
      yPosition = doc.lastAutoTable.finalY + 12;

      doc.setFontSize(10); doc.setFont('helvetica','bold'); doc.text('DETAILED PURCHASE HISTORY BY SUPPLIER', margin, yPosition); yPosition += 8;
      data.details.supplierGroups.forEach((supplier, idx) => {
        if (yPosition > pageHeight - 60) { doc.addPage(); yPosition = margin + 10; }
        doc.setFontSize(9); doc.setFont('helvetica','bold'); doc.setTextColor(60,60,60);
        doc.text(`${idx + 1}. ${supplier.supplier_name}`, margin, yPosition); yPosition += 6;
        doc.setFontSize(8); doc.setFont('helvetica','normal'); doc.setTextColor(80,80,80);
        doc.text(`Orders: ${supplier.total_orders} | Total: PKR ${fmtAmount(supplier.total_spent)} | Avg: PKR ${fmtAmount(supplier.average_order_value)}`, margin + 5, yPosition);
        yPosition += 8;

        const supplierPurchaseData = supplier.purchases.map((p, i2) => [
          String(i2+1),
          fmtDate(p.date),
          p.invoice_no || 'N/A',
          fmtAmount(p.total || 0),
          (p.notes || '-').slice(0, 60)
        ]);
        if (supplierPurchaseData.length) {
          autoTable({
            startY: yPosition,
            head: [['#','Date','Invoice #','Amount (PKR)','Notes']],
            body: supplierPurchaseData,
            theme: 'grid',
            styles: { fontSize: 7, cellPadding: 2, lineColor: [0,0,0], lineWidth: 0.1 },
            headStyles: { fillColor: [245,245,245], textColor: [0,0,0], fontStyle: 'bold', halign: 'center' },
            columnStyles: { 0:{halign:'center',cellWidth:10}, 1:{halign:'center',cellWidth:25}, 2:{halign:'center',cellWidth:30}, 3:{halign:'right',cellWidth:25}, 4:{halign:'left',cellWidth:90} },
            margin: { left: margin + 5, right: margin }
          });
          yPosition = doc.lastAutoTable.finalY + 10;
        }
      });
    } else {
      doc.setFontSize(10);
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(100, 100, 100);
      doc.text('No purchase records found for the selected period.', margin, yPosition);
      yPosition += 15;
    }
  }
  return doc.lastAutoTable ? doc.lastAutoTable.finalY + 15 : yPosition + 15;
}

function addPharmacyFooter(doc, pageWidth, pageHeight, margin) {
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setLineWidth(0.3);
    doc.setDrawColor(0, 0, 0);
    doc.line(margin, pageHeight - 20, pageWidth - margin, pageHeight - 20);
    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(0, 0, 0);
    doc.text('Al Sadiq Medical Store', margin, pageHeight - 12);
    doc.text('Computer Generated Report', margin, pageHeight - 8);
    doc.text(`Page ${i}/${pageCount}`, pageWidth - margin, pageHeight - 12, { align: 'right' });
    doc.text(new Date().toLocaleDateString(), pageWidth - margin, pageHeight - 8, { align: 'right' });
    doc.setTextColor(80, 80, 80);
    doc.text('This is a computer generated report and does not require signature', pageWidth / 2, pageHeight - 4, { align: 'center' });
  }
}
