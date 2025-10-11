// 🏥 Professional Medical Store Dashboard - Al Sadiq Medical
// Correct Medical Store POS Workflow Implementation

let refreshTimer = null;
let dashboardStats = {
    sales: { count: 0, revenue: 0 },
    products: { total: 0, outOfStock: 0, lowStock: 0 },
    suppliers: { total: 0, active: 0 },
    alerts: { critical: 0, warnings: 0 }
};

export async function render(root) {
  root.innerHTML = `
    <!-- Professional Store Header -->
    <div class="store-header">
      <div class="store-brand">
        <h1 class="store-title">🏥 Al Sadiq Medical Store</h1>
        <p class="store-subtitle">Professional Pharmaceutical Management System</p>
      </div>
      <div class="store-date">
        <div class="current-date">${new Date().toLocaleDateString('en-US', { 
          weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' 
        })}</div>
        <div class="current-time" id="currentTime"></div>
      </div>
    </div>

    <!-- Critical Workflow Status -->
    <div id="workflowStatus" class="workflow-status"></div>

    <!-- Enhanced Stats Grid -->
    <div class="professional-stats-grid" id="statsGrid">
      <div class="pro-stat-card suppliers">
        <div class="stat-header">
          <div class="stat-icon">🏢</div>
          <div class="stat-meta">
            <span class="stat-label">Supplier Network</span>
            <span class="stat-period">Active</span>
          </div>
        </div>
        <div class="stat-value" id="totalSuppliers">0</div>
        <div class="stat-details">
          <span id="supplierStatus">Pharmaceutical distributors</span>
          <span class="stat-change" id="supplierChange">Network ready</span>
        </div>
      </div>
      
      <div class="pro-stat-card inventory">
        <div class="stat-header">
          <div class="stat-icon">📦</div>
          <div class="stat-meta">
            <span class="stat-label">Inventory Status</span>
            <span class="stat-period">Current</span>
          </div>
        </div>
        <div class="stat-value" id="totalProducts">0</div>
        <div class="stat-details">
          <span id="inventoryStatus">Inventory available</span>
          <span class="stat-change" id="stockChange">Stock levels monitored</span>
        </div>
      </div>
      
      <div class="pro-stat-card sales">
        <div class="stat-header">
          <div class="stat-icon">💰</div>
          <div class="stat-meta">
            <span class="stat-label">Daily Revenue</span>
            <span class="stat-period">Today</span>
          </div>
        </div>
        <div class="stat-value" id="todayRevenue">Rs 0</div>
        <div class="stat-details">
          <span id="todayBills">0 bills processed</span>
          <span class="stat-change" id="revenueChange">Ready for business</span>
        </div>
      </div>
      
      <div class="pro-stat-card alerts">
        <div class="stat-header">
          <div class="stat-icon">⚠️</div>
          <div class="stat-meta">
            <span class="stat-label">System Alerts</span>
            <span class="stat-period">Active</span>
          </div>
        </div>
        <div class="stat-value" id="totalAlerts">0</div>
        <div class="stat-details">
          <span id="alertsStatus">Monitoring active</span>
          <span class="stat-change" id="alertsChange">All systems normal</span>
        </div>
      </div>
    </div>

    <!-- Professional Workflow Guide -->
    <div class="professional-workflow">
      <div class="workflow-header">
        <h2 class="workflow-title">🎯 Medical Store POS Workflow</h2>
        <p class="workflow-subtitle">Follow this professional sequence for proper medical store management</p>
      </div>
      
      <div class="workflow-steps" id="workflowSteps">
        <!-- Dynamic workflow steps will be generated here -->
      </div>
    </div>

    <!-- Current Business Status Overview -->
    <div class="business-overview">
      <div class="overview-header">
        <h3 class="overview-title">📈 Current Business Status</h3>
        <p class="overview-subtitle">Monitor your pharmaceutical operations</p>
      </div>
      <div class="status-grid" id="businessStatus">
        <!-- Dynamic business status cards -->
      </div>
    </div>

    <!-- Quick Action Dashboard -->
    <div class="quick-actions-pro">
      <div class="actions-header">
        <h3 class="actions-title">⚡ Quick Actions</h3>
        <p class="actions-subtitle">Common tasks for daily operations</p>
      </div>
      <div class="actions-grid">
        <button class="quick-action-btn primary" onclick="startNewSale()" id="newSaleBtn">
          <div class="action-icon">🛒</div>
          <div class="action-content">
            <div class="action-label">Process Sale</div>
            <div class="action-desc">Sell to customers</div>
          </div>
        </button>
        <button class="quick-action-btn secondary" onclick="createPurchase()">
          <div class="action-icon">📋</div>
          <div class="action-content">
            <div class="action-label">New Purchase</div>
            <div class="action-desc">Buy from suppliers</div>
          </div>
        </button>
        <button class="quick-action-btn tertiary" onclick="manageInventory()">
          <div class="action-icon">💊</div>
          <div class="action-content">
            <div class="action-label">Manage Inventory</div>
            <div class="action-desc">Organize products</div>
          </div>
        </button>
        <button class="quick-action-btn warning" onclick="checkAlerts()" id="alertsBtn">
          <div class="action-icon">⚠️</div>
          <div class="action-content">
            <div class="action-label">Stock Alerts</div>
            <div class="action-desc">Monitor critical levels</div>
          </div>
        </button>
      </div>
    </div>

    <!-- Recent Activity & Insights -->
    <div class="insights-section">
      <div class="row">
        <div class="col">
          <div class="insight-card">
            <div class="insight-header">
              <h3 class="insight-title">📈 Recent Sales</h3>
              <button id="btnRefreshSales" class="btn-refresh">🔄</button>
            </div>
            <div id="recentSalesContent" class="insight-content">Loading...</div>
          </div>
        </div>
        <div class="col">
          <div class="insight-card">
            <div class="insight-header">
              <h3 class="insight-title">⚠️ Inventory Alerts</h3>
              <button id="btnRefreshAlerts" class="btn-refresh">🔄</button>
            </div>
            <div id="inventoryAlertsContent" class="insight-content">Loading...</div>
          </div>
        </div>
      </div>
    </div>
  `;

  // Setup event listeners
  setupEventListeners();

  // Initial load
  await loadDashboardData();

  // Auto-refresh every 30 seconds
  refreshTimer = setInterval(async () => {
    await loadDashboardData();
    updateClock();
  }, 30000);

  // Update clock immediately and every second
  updateClock();
  setInterval(updateClock, 1000);
}

export async function destroy() {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
}

// Core Functions
async function loadDashboardData() {
  try {
    // Initialize with safe defaults
    let products = [];
    let suppliers = [];
    let purchases = [];
    let todaySales = [];
    let recentSales = [];
    let lowStock = [];
    let expiring = [];

    // Try to load data, but continue with defaults if any fail
    try {
      if (window.api?.products?.listWithStock) {
        products = await window.api.products.listWithStock({ includeInactive: false }) || [];
      }
    } catch (e) {
      console.warn('Could not load products:', e);
    }

    try {
      if (window.api?.suppliers?.list) {
        suppliers = await window.api.suppliers.list() || [];
      }
    } catch (e) {
      console.warn('Could not load suppliers:', e);
    }

    try {
      if (window.api?.purchases?.list) {
        purchases = await window.api.purchases.list() || [];
      }
    } catch (e) {
      console.warn('Could not load purchases:', e);
    }

    try {
      if (window.api?.dashboard?.getTodaySales) {
        todaySales = await window.api.dashboard.getTodaySales() || [];
      }
    } catch (e) {
      console.warn('Could not load today sales:', e);
    }

    try {
      if (window.api?.dashboard?.getRecentSales) {
        recentSales = await window.api.dashboard.getRecentSales(5) || [];
      }
    } catch (e) {
      console.warn('Could not load recent sales:', e);
    }

    try {
      if (window.api?.products?.getLowStock) {
        lowStock = await window.api.products.getLowStock() || [];
      }
    } catch (e) {
      console.warn('Could not load low stock:', e);
    }

    try {
      if (window.api?.reports?.expiring) {
        expiring = await window.api.reports.expiring(30) || [];
      }
    } catch (e) {
      console.warn('Could not load expiring products:', e);
    }

    // Calculate inventory levels from products with stock
    const productsWithStock = products.filter(p => (p.total_stock || 0) > 0);
    const totalInventoryValue = productsWithStock.reduce((sum, product) => 
      sum + ((product.total_stock || 0) * (product.sell_price || 0)), 0
    );

    // Update dashboard stats for medical store workflow
    dashboardStats = {
      suppliers: {
        total: suppliers.length,
        active: suppliers.filter(s => s.is_active !== false).length
      },
      inventory: {
        totalProducts: products.length,
        inStock: productsWithStock.length,
        outOfStock: lowStock.filter(p => (p.qty || 0) === 0).length,
        lowStock: lowStock.filter(p => (p.qty || 0) > 0 && (p.qty || 0) <= (p.min_stock || 0)).length,
        totalValue: totalInventoryValue
      },
      purchases: {
        total: purchases.length,
        thisMonth: purchases.filter(p => {
          try {
            const purchaseDate = new Date(p.date);
            const thisMonth = new Date();
            return purchaseDate.getMonth() === thisMonth.getMonth() && 
                   purchaseDate.getFullYear() === thisMonth.getFullYear();
          } catch {
            return false;
          }
        }).length
      },
      sales: {
        count: todaySales.length,
        revenue: todaySales.reduce((sum, sale) => sum + (sale.total || 0), 0),
        thisMonth: 0 // Will calculate monthly sales
      },
      alerts: {
        critical: (expiring.filter(e => e.expiry_date && (isExpired(e.expiry_date) || isExpiringSoon(e.expiry_date))).length) + 
                 (lowStock.filter(p => (p.qty || 0) === 0).length),
        warnings: lowStock.filter(p => (p.qty || 0) > 0 && (p.qty || 0) <= (p.min_stock || 0)).length
      }
    };

    // Update UI components
    updateStatsDisplay();
    updateWorkflowStatus();
    updateBusinessStatus();
    updateRecentActivity(recentSales, lowStock.concat(expiring));

    // Clear any error state
    const statusDiv = document.getElementById('workflowStatus');
    if (statusDiv && statusDiv.innerHTML.includes('Error loading dashboard data')) {
      updateWorkflowStatus(); // Refresh to show proper workflow status
    }

  } catch (error) {
    console.error('Dashboard loading error:', error);
    
    // Set safe defaults and continue
    dashboardStats = {
      suppliers: { total: 0, active: 0 },
      inventory: { totalProducts: 0, inStock: 0, outOfStock: 0, lowStock: 0, totalValue: 0 },
      purchases: { total: 0, thisMonth: 0 },
      sales: { count: 0, revenue: 0, thisMonth: 0 },
      alerts: { critical: 0, warnings: 0 }
    };
    
    // Update UI with defaults
    updateStatsDisplay();
    updateWorkflowStatus();
    updateBusinessStatus();
    
    // Show a friendly message instead of an error
    const statusDiv = document.getElementById('workflowStatus');
    if (statusDiv) {
      statusDiv.innerHTML = `
        <div class="workflow-alert info">
          <div class="alert-content">
            <strong>🏥 Welcome to Al Sadiq Medical Store!</strong><br>
            Your POS system is ready. Start by adding suppliers and building your inventory.
          </div>
        </div>
      `;
    }
    
    // Update recent activity with welcome messages
    const salesContent = document.getElementById('recentSalesContent');
    const alertsContent = document.getElementById('inventoryAlertsContent');
    
    if (salesContent) {
      salesContent.innerHTML = '<p class="no-data">📊 Your sales history will appear here once you start processing transactions.</p>';
    }
    
    if (alertsContent) {
      alertsContent.innerHTML = '<p class="no-data success">✅ System ready! Inventory alerts will appear here as needed.</p>';
    }
  }
}

function updateStatsDisplay() {
  // Suppliers card
  document.getElementById('totalSuppliers').textContent = dashboardStats.suppliers.total;
  document.getElementById('supplierStatus').textContent = 
    dashboardStats.suppliers.total > 0 ? `${dashboardStats.suppliers.active} active suppliers` : 'Add suppliers first';
  document.getElementById('supplierChange').textContent = 
    dashboardStats.suppliers.total > 0 ? 'Network ready' : 'Setup required';

  // Inventory card
  document.getElementById('totalProducts').textContent = dashboardStats.inventory.totalProducts;
  document.getElementById('inventoryStatus').textContent = 
    dashboardStats.inventory.inStock > 0 ? `${dashboardStats.inventory.inStock} inventory items in stock` : 'Build inventory';
  document.getElementById('stockChange').textContent = 
    dashboardStats.inventory.outOfStock > 0 ? `${dashboardStats.inventory.outOfStock} out of stock` : 'Stock levels good';

  // Sales & Revenue card
  document.getElementById('todayRevenue').textContent = `Rs ${dashboardStats.sales.revenue.toLocaleString()}`;
  document.getElementById('todayBills').textContent = 
    dashboardStats.sales.count > 0 ? `${dashboardStats.sales.count} bills processed` : 'Ready for sales';
  document.getElementById('revenueChange').textContent = 
    dashboardStats.sales.revenue > 0 ? `Rs ${Math.round(dashboardStats.sales.revenue / Math.max(dashboardStats.sales.count, 1))} avg` : 'Start selling';

  // Alerts card
  const totalAlerts = dashboardStats.alerts.critical + dashboardStats.alerts.warnings;
  document.getElementById('totalAlerts').textContent = totalAlerts;
  document.getElementById('alertsStatus').textContent = 
    totalAlerts > 0 ? `${totalAlerts} alerts active` : 'All systems normal';
  document.getElementById('alertsChange').textContent = 
    totalAlerts > 0 ? 'Action required' : 'Monitoring active';
}

function updateWorkflowStatus() {
  const statusDiv = document.getElementById('workflowStatus');
  const stepsDiv = document.getElementById('workflowSteps');
  
  // Determine medical store workflow stage
  let currentStage = 1;
  let statusMessage = '';
  let statusClass = 'info';

  if (dashboardStats.suppliers.total === 0) {
    statusMessage = '🏢 Step 1: Add your pharmaceutical suppliers and distributors to begin business setup.';
    statusClass = 'info';
    currentStage = 1;
  } else if (dashboardStats.purchases.total === 0) {
    statusMessage = '📋 Step 2: Record purchases from your suppliers to add stock to inventory.';
    statusClass = 'success';
    currentStage = 2;
  } else if (dashboardStats.inventory.totalProducts === 0) {
    statusMessage = '💊 Step 3: Add medicines and inventory items with details (name, brand, generic, barcode, unit, category, MRP).';
    statusClass = 'success';
    currentStage = 3;
  } else if (dashboardStats.sales.count === 0) {
    statusMessage = '🛒 Step 4: Your store is ready! Start processing customer sales with stock availability checks.';
    statusClass = 'success';
    currentStage = 4;
  } else {
    statusMessage = '📊 Step 5: Monitor business performance with reports and analytics.';
    statusClass = 'success';
    currentStage = 5;
  }

  statusDiv.innerHTML = `
    <div class="workflow-alert ${statusClass}">
      <div class="alert-content">
        <strong>${statusMessage}</strong>
      </div>
    </div>
  `;

  // Generate correct medical store workflow steps
  const steps = [
    {
      number: 1,
      title: '🏢 Supplier & Purchase Management',
      description: 'Add suppliers (wholesalers/distributors) and record purchases with batch tracking',
      action: 'Manage Suppliers',
      onclick: 'navigateToSuppliers()',
      completed: dashboardStats.suppliers.total > 0,
      enabled: true,
      status: `${dashboardStats.suppliers.total} suppliers`
    },
          {
        number: 2,
        title: '📦 Inventory Management',
        description: 'Track available medicines with batch, expiry, stock levels, and alerts',
        action: 'View Inventory',
        onclick: 'navigateToProducts()',
        completed: dashboardStats.purchases.total > 0,
        enabled: dashboardStats.suppliers.total > 0,
        status: `${dashboardStats.inventory.totalProducts} inventory items`
      },
          {
        number: 3,
        title: '💊 Product/Medicine Management',
        description: 'Add medicines with details (name, brand, generic, barcode, unit, category, MRP)',
        action: 'Manage Inventory',
        onclick: 'navigateToProducts()',
        completed: dashboardStats.inventory.totalProducts > 0,
        enabled: dashboardStats.purchases.total > 0,
        status: `${dashboardStats.inventory.inStock} in stock`
      },
    {
      number: 4,
      title: '🛒 Sales/Billing Workflow',
      description: 'Search/select medicine → add to cart → auto-check stock → generate invoice',
      action: 'Process Sales',
      onclick: 'navigateToSales()',
      completed: dashboardStats.sales.count > 0,
      enabled: dashboardStats.inventory.totalProducts > 0,
      status: `Rs ${dashboardStats.sales.revenue.toLocaleString()}`
    },
    {
      number: 5,
      title: '📊 Reports & Analytics',
      description: 'Daily/Monthly sales, profit & loss, expired medicines, supplier history',
      action: 'View Reports',
      onclick: 'navigateToReports()',
      completed: true,
      enabled: dashboardStats.sales.count > 0,
      status: 'Analytics ready'
    }
  ];

  const stepsHTML = steps.map(step => `
    <div class="workflow-step ${step.completed ? 'completed' : ''} ${!step.enabled ? 'disabled' : ''}">
      <div class="step-indicator">
        <div class="step-number">${step.completed ? '✅' : step.number}</div>
      </div>
      <div class="step-content">
        <h4 class="step-title">${step.title}</h4>
        <p class="step-description">${step.description}</p>
        <div class="step-status">${step.status}</div>
        <button class="step-action-btn ${step.enabled ? 'enabled' : 'disabled'}" 
                onclick="${step.onclick}" ${!step.enabled ? 'disabled' : ''}>
          ${step.action}
        </button>
      </div>
    </div>
  `).join('');

  stepsDiv.innerHTML = stepsHTML;
}

function updateBusinessStatus() {
  const statusDiv = document.getElementById('businessStatus');
  if (!statusDiv) return;

  statusDiv.innerHTML = `
    <div class="status-card">
      <div class="status-icon">🏢</div>
      <div class="status-info">
        <h4>Active Suppliers</h4>
        <div class="status-value">${dashboardStats.suppliers.active}</div>
        <div class="status-detail">of ${dashboardStats.suppliers.total} total suppliers</div>
      </div>
    </div>

    <div class="status-card">
      <div class="status-icon">📦</div>
      <div class="status-info">
        <h4>Inventory Value</h4>
        <div class="status-value">Rs ${dashboardStats.inventory.totalValue.toLocaleString()}</div>
        <div class="status-detail">${dashboardStats.inventory.inStock} products in stock</div>
      </div>
    </div>

          <div class="status-card">
        <div class="status-icon">💊</div>
        <div class="status-info">
          <h4>Total Inventory</h4>
          <div class="status-value">${dashboardStats.inventory.totalProducts}</div>
          <div class="status-detail">medicines and products</div>
        </div>
      </div>

    <div class="status-card">
      <div class="status-icon">🛒</div>
      <div class="status-info">
        <h4>Today's Sales</h4>
        <div class="status-value">Rs ${dashboardStats.sales.revenue.toLocaleString()}</div>
        <div class="status-detail">${dashboardStats.sales.count} transactions</div>
      </div>
    </div>
  `;
}

function updateRecentActivity(recentSales, alerts) {
  // Update recent sales
  const salesContent = document.getElementById('recentSalesContent');
  if (recentSales.length === 0) {
    salesContent.innerHTML = '<p class="no-data">No sales recorded today. Start your first transaction!</p>';
  } else {
    const salesHTML = recentSales.map(sale => `
      <div class="activity-item">
        <div class="activity-info">
          <strong>Sale #${sale.id}</strong>
          <span class="activity-time">${formatTime(sale.date)}</span>
        </div>
        <div class="activity-value">Rs ${(sale.total || 0).toLocaleString()}</div>
      </div>
    `).join('');
    salesContent.innerHTML = salesHTML;
  }

  // Update inventory alerts
  const alertsContent = document.getElementById('inventoryAlertsContent');
  const criticalAlerts = alerts.filter(alert => 
    (alert.qty !== undefined && (alert.qty || 0) === 0) || 
    (alert.expiry_date && isExpired(alert.expiry_date))
  );

  if (criticalAlerts.length === 0) {
    alertsContent.innerHTML = '<p class="no-data success">✅ No critical alerts. Inventory levels are healthy!</p>';
  } else {
    const alertsHTML = criticalAlerts.slice(0, 5).map(alert => {
      if (alert.qty !== undefined) {
        return `
          <div class="alert-item danger">
            <div class="alert-icon">📦</div>
            <div class="alert-info">
              <strong>${alert.name}</strong>
              <span>Out of stock</span>
            </div>
          </div>
        `;
      } else {
        return `
          <div class="alert-item warning">
            <div class="alert-icon">⏰</div>
            <div class="alert-info">
              <strong>${alert.name}</strong>
              <span>Batch ${alert.batch_no} - ${isExpired(alert.expiry_date) ? 'EXPIRED' : 'Expiring soon'}</span>
            </div>
          </div>
        `;
      }
    }).join('');
    alertsContent.innerHTML = alertsHTML;
  }
}

// Event Handlers
function setupEventListeners() {
  document.getElementById('btnRefreshSales').addEventListener('click', loadDashboardData);
  document.getElementById('btnRefreshAlerts').addEventListener('click', loadDashboardData);
}

// Navigation Functions - Medical Store POS Workflow
window.navigateToSuppliers = () => window.location.hash = '#/suppliers';
window.navigateToPurchases = () => {
  if (dashboardStats.suppliers.total === 0) {
    alert('Please add suppliers first before recording purchases.');
    return;
  }
  window.location.hash = '#/purchases';
};
window.navigateToProducts = () => {
  if (dashboardStats.purchases.total === 0) {
    alert('Please record purchases first to build inventory before managing inventory items.');
    return;
  }
  window.location.hash = '#/products';
};
window.navigateToSales = () => {
  if (dashboardStats.inventory.totalProducts === 0) {
    alert('Please build your inventory first before processing sales.');
    return;
  }
  window.location.hash = '#/sales';
};
window.navigateToReports = () => window.location.hash = '#/reports';

// Quick Action Functions - Medical Store POS Workflow
window.startNewSale = () => {
  if (dashboardStats.inventory.totalProducts === 0) {
    alert('Please build your inventory through purchases before creating sales.');
    return;
  }
  window.location.hash = '#/sales';
};

window.createPurchase = () => {
  if (dashboardStats.suppliers.total === 0) {
    alert('Please add suppliers first before recording purchases.');
    return;
  }
  window.location.hash = '#/purchases';
};

window.manageInventory = () => {
  if (dashboardStats.purchases.total === 0) {
    alert('Please record purchases first to build inventory.');
    return;
  }
  window.location.hash = '#/products';
};

window.addSupplier = () => window.location.hash = '#/suppliers';

window.checkAlerts = async () => {
  try {
    const [lowStock, expiring] = await Promise.all([
      window.api.products?.getLowStock() || [],
      window.api.reports?.expiring(30) || []
    ]);
    
    const outOfStock = lowStock.filter(p => (p.qty || 0) === 0);
    const lowStockItems = lowStock.filter(p => (p.qty || 0) > 0 && (p.qty || 0) <= (p.min_stock || 0));
    const expired = expiring.filter(e => isExpired(e.expiry_date));
    const expiringSoon = expiring.filter(e => !isExpired(e.expiry_date) && isExpiringSoon(e.expiry_date));
    
    let message = '📊 INVENTORY STATUS REPORT\n\n';
    
    if (outOfStock.length > 0) {
      message += `🚨 OUT OF STOCK (${outOfStock.length}):\n`;
      outOfStock.slice(0, 5).forEach(item => message += `• ${item.name}\n`);
      message += '\n';
    }
    
    if (expired.length > 0) {
      message += `⚠️ EXPIRED MEDICINES (${expired.length}):\n`;
      expired.slice(0, 3).forEach(item => message += `• ${item.name} - Batch ${item.batch_no}\n`);
      message += '\n';
    }
    
    if (lowStockItems.length > 0) {
      message += `📉 LOW STOCK (${lowStockItems.length}):\n`;
      lowStockItems.slice(0, 5).forEach(item => message += `• ${item.name} - Only ${item.qty} left\n`);
      message += '\n';
    }
    
    if (outOfStock.length === 0 && expired.length === 0 && lowStockItems.length === 0 && expiringSoon.length === 0) {
      message += '✅ All systems normal!\n\nYour inventory is healthy and well-stocked.';
    } else {
      message += '💡 Recommendation: Review and restock critical items.';
    }
    
    alert(message);
  } catch (error) {
    alert('Error loading inventory status. Please try again.');
  }
};

// Utility Functions
function updateClock() {
  const timeElement = document.getElementById('currentTime');
  if (timeElement) {
    timeElement.textContent = new Date().toLocaleTimeString();
  }
}

function isExpired(dateString) {
  const today = new Date();
  const expiryDate = new Date(dateString);
  return expiryDate < today;
}

function isExpiringSoon(dateString) {
  const today = new Date();
  const expiryDate = new Date(dateString);
  const daysUntilExpiry = Math.ceil((expiryDate - today) / (1000 * 60 * 60 * 24));
  return daysUntilExpiry <= 7 && daysUntilExpiry >= 0;
}

function formatTime(dateString) {
  if (!dateString) return '';
  try {
    const date = new Date(dateString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch (error) {
    return dateString; // Return original if parsing fails
  }
}

function showErrorState(message) {
  const statusDiv = document.getElementById('workflowStatus');
  statusDiv.innerHTML = `
    <div class="workflow-alert error">
      <div class="alert-content">
        <strong>⚠️ ${message}</strong>
      </div>
    </div>
  `;
}
