// app/renderer/pages/purchases.js
let _items = [];
let _suppliers = [];
let _products = [];
let currentSuggestionIndex = -1;

export async function render(root) {
  root.innerHTML = `
    <div class="card">
      <div class="form-container">
        <h2>📋 New Purchase Order</h2>
        <p class="small">Record purchases from suppliers to add stock to inventory</p>
        
        <div class="form-row">
          <div class="form-group">
            <label>Select Supplier *</label>
            <select id="supplier_id" required>
              <option value="">-- Select Supplier --</option>
            </select>
          </div>
          <div class="form-group">
            <label>Supplier Invoice #</label>
            <input id="invoice_no" placeholder="e.g., INV-2024-001" />
          </div>
          <div class="form-group">
            <label>Purchase Date</label>
            <input id="date" type="date" required />
          </div>
        </div>
      </div>

      <div class="card">
        <h3>📦 Purchase Items</h3>
        <div class="form-row three-cols" style="margin-bottom: 15px;">
          <div class="form-group">
            <label>Product Name *</label>
            <div style="position: relative;">
              <input id="product_search" type="text" placeholder="Search product name..." required style="width: 100%;" />
              <div id="product_suggestions" class="suggestions-dropdown" style="display: none; position: absolute; top: 100%; left: 0; right: 0; z-index: 1000; background: white; border: 1px solid #ddd; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.15); max-height: 300px; overflow-y: auto;"></div>
            </div>
            <input id="product_id" type="hidden" required />
          </div>
          <div class="form-group">
            <label>Company/Manufacturer</label>
            <input id="company" placeholder="e.g., Pfizer, GSK, etc." />
          </div>
          <div class="form-group">
            <label>Batch Number</label>
            <input id="batch_no" placeholder="e.g., BATCH001" />
          </div>
        </div>
        
        <div class="form-row">
          <div class="form-group">
            <label>Expiry Date *</label>
            <input id="expiry" type="date" required />
          </div>
          <div class="form-group">
            <label>Quantity (Boxes) *</label>
            <input id="qty" type="number" step="1" min="1" placeholder="Number of boxes" required />
          </div>
          <div class="form-group">
            <label>Pieces per Box *</label>
            <input id="pieces_per_box" type="number" step="1" min="1" placeholder="e.g., 10" value="10" required />
          </div>
        </div>
        
        <div class="form-row">
          <div class="form-group">
            <label>Buy Price per Box (PKR) *</label>
            <input id="buy_price_box" type="number" step="0.01" min="0" placeholder="0.00" required />
          </div>
          <div class="form-group">
            <label>Sell Price per Box (PKR) *</label>
            <input id="sell_price_box" type="number" step="0.01" min="0" placeholder="0.00" required />
          </div>
        </div>
        
        <div class="form-row">
          <div class="form-group">
            <label>Buy Price per Piece (PKR)</label>
            <input id="buy_price_piece" type="number" step="0.01" min="0" placeholder="Auto-calculated" readonly style="background: #f8f9fa;" />
          </div>
          <div class="form-group">
            <label>Sell Price per Piece (PKR)</label>
            <input id="sell_price_piece" type="number" step="0.01" min="0" placeholder="Auto-calculated" readonly style="background: #f8f9fa;" />
          </div>
        </div>
        
        <div class="form-actions">
          <button id="addItem" class="primary">➕ Add Item</button>
        </div>
        
        <div id="items" style="margin-top:15px;"></div>
        <div id="items_total" class="small" style="margin-top:8px; font-weight:600;"></div>
      </div>

      <div class="form-actions">
        <button class="primary" id="save">💾 Save Purchase Order</button>
        <button id="clear" style="background: linear-gradient(135deg, #6c757d 0%, #5a6268 100%); color: white; border: none; border-radius: 8px; padding: 12px 15px; cursor: pointer; font-weight: 500;">🗑️ Clear Form</button>
      </div>
    </div>

    <div class="card">
      <h2>📋 Recent Purchase Orders</h2>
      <div id="recent"></div>
    </div>
  `;

  // Defaults
  document.getElementById('date').value = today();
  document.getElementById('expiry').value = addMonths(today(), 12); // Default expiry 1 year from now

  // Load data
  await loadSuppliers();
  await loadProducts();

  // Wire UI
  document.getElementById('addItem').onclick = onAddItem;
  document.getElementById('save').onclick = onSave;
  document.getElementById('clear').onclick = onClear;

  // Auto-calculate piece prices when box prices or pieces per box change
  function calculatePiecePrices() {
    const piecesPerBox = parseFloat(document.getElementById('pieces_per_box').value) || 1;
    const buyPriceBox = parseFloat(document.getElementById('buy_price_box').value) || 0;
    const sellPriceBox = parseFloat(document.getElementById('sell_price_box').value) || 0;
    
    if (piecesPerBox > 0) {
      document.getElementById('buy_price_piece').value = buyPriceBox > 0 ? (buyPriceBox / piecesPerBox).toFixed(2) : '';
      document.getElementById('sell_price_piece').value = sellPriceBox > 0 ? (sellPriceBox / piecesPerBox).toFixed(2) : '';
    }
  }
  
  // Only calculate piece prices when box prices change (no auto-markup)
  document.getElementById('buy_price_box').addEventListener('input', calculatePiecePrices);
  
  document.getElementById('sell_price_box').addEventListener('input', calculatePiecePrices);
  document.getElementById('pieces_per_box').addEventListener('input', calculatePiecePrices);
  
  // Allow manual editing of piece prices
  document.getElementById('buy_price_piece').addEventListener('focus', function() {
    this.readOnly = false;
    this.style.background = '#fff';
  });
  
  document.getElementById('sell_price_piece').addEventListener('focus', function() {
    this.readOnly = false;
    this.style.background = '#fff';
  });
  
  // Reverse calculate box prices when piece prices are manually edited
  document.getElementById('buy_price_piece').addEventListener('input', function() {
    const piecesPerBox = parseFloat(document.getElementById('pieces_per_box').value) || 1;
    const buyPricePiece = parseFloat(this.value) || 0;
    if (buyPricePiece > 0 && piecesPerBox > 0) {
      document.getElementById('buy_price_box').value = (buyPricePiece * piecesPerBox).toFixed(2);
    }
  });
  
  document.getElementById('sell_price_piece').addEventListener('input', function() {
    const piecesPerBox = parseFloat(document.getElementById('pieces_per_box').value) || 1;
    const sellPricePiece = parseFloat(this.value) || 0;
    if (sellPricePiece > 0 && piecesPerBox > 0) {
      document.getElementById('sell_price_box').value = (sellPricePiece * piecesPerBox).toFixed(2);
    }
  });

  // Product search functionality
  const productSearchInput = document.getElementById('product_search');
  const productSuggestionsDiv = document.getElementById('product_suggestions');
  
  productSearchInput.addEventListener('input', (e) => {
    showProductSuggestions(e.target.value);
  });
  
  productSearchInput.addEventListener('focus', (e) => {
    if (e.target.value.trim()) {
      showProductSuggestions(e.target.value);
    }
  });
  
  productSearchInput.addEventListener('blur', () => {
    // Delay hiding to allow clicking on suggestions
    setTimeout(hideProductSuggestions, 200);
  });
  
  // Handle suggestion clicks
  productSuggestionsDiv.addEventListener('click', (e) => {
    const suggestionItem = e.target.closest('.suggestion-item');
    if (suggestionItem) {
      const productId = suggestionItem.dataset.productId;
      const productName = suggestionItem.dataset.productName;
      selectProduct(productId, productName);
    }
  });

  // Handle keyboard navigation
  productSearchInput.addEventListener('keydown', (e) => {
    const suggestions = productSuggestionsDiv.querySelectorAll('.suggestion-item');
    if (!suggestions.length) return;

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        currentSuggestionIndex = Math.min(currentSuggestionIndex + 1, suggestions.length - 1);
        updateSuggestionHighlight(suggestions, currentSuggestionIndex);
        break;
      case 'ArrowUp':
        e.preventDefault();
        currentSuggestionIndex = Math.max(currentSuggestionIndex - 1, -1);
        updateSuggestionHighlight(suggestions, currentSuggestionIndex);
        break;
      case 'Enter':
        e.preventDefault();
        if (currentSuggestionIndex >= 0 && suggestions[currentSuggestionIndex]) {
          const item = suggestions[currentSuggestionIndex];
          const productId = item.dataset.productId;
          const productName = item.dataset.productName;
          selectProduct(productId, productName);
        }
        break;
      case 'Escape':
        hideProductSuggestions();
        currentSuggestionIndex = -1;
        break;
    }
  });

  function updateSuggestionHighlight(suggestions, index) {
    suggestions.forEach((item, idx) => {
      if (idx === index) {
        item.style.background = '#e9f5ff';
      } else {
        item.style.background = '';
      }
    });
  }

  renderItems();
  loadRecent();
}

async function loadSuppliers() {
  try {
    _suppliers = await window.api.suppliers.list() || [];
    const supplierSelect = document.getElementById('supplier_id');
    
    // Clear existing options except the first one
    supplierSelect.innerHTML = '<option value="">-- Select Supplier --</option>';
    
    // Add supplier options
    _suppliers.forEach(supplier => {
      const option = document.createElement('option');
      option.value = supplier.id;
      option.textContent = `${supplier.name}${supplier.contact ? ` (${supplier.contact})` : ''}`;
      supplierSelect.appendChild(option);
    });
  } catch (error) {
    console.error('Error loading suppliers:', error);
  }
}

async function loadProducts() {
  try {
    _products = await window.api.products.listWithStock({ includeInactive: false }) || [];
  } catch (error) {
    console.error('Error loading products:', error);
  }
}

function showProductSuggestions(searchTerm) {
  const suggestionsDiv = document.getElementById('product_suggestions');
  const searchInput = document.getElementById('product_search');

  if (!searchTerm.trim()) {
    suggestionsDiv.style.display = 'none';
    return;
  }

  const filtered = _products.filter(product =>
    product.name.toLowerCase().includes(searchTerm.toLowerCase())
  ).slice(0, 8); // Limit to 8 suggestions

  if (filtered.length === 0) {
    suggestionsDiv.style.display = 'none';
    return;
  }

  // Reset keyboard navigation index
  currentSuggestionIndex = -1;

  suggestionsDiv.innerHTML = filtered.map(product => {
    const stockDisplay = formatStockDisplay(product.total_stock || 0, product.pieces_per_box || 1);
    const stockStatus = (product.total_stock || 0) === 0 ? '❌' : (product.total_stock || 0) <= (product.min_stock || 10) ? '⚠️' : '✅';

    return `
      <div class="suggestion-item" data-product-id="${product.id}" data-product-name="${product.name}" style="padding: 10px 12px; cursor: pointer; border-bottom: 1px solid #eee; display: flex; justify-content: space-between; align-items: center;">
        <div style="flex: 1;">
          <div style="font-weight: bold; color: #2c3e50;">${escapeHtml(product.name)}</div>
          <div style="font-size: 0.8em; color: #666; margin-top: 2px;">
            Current Stock: ${stockDisplay}
          </div>
        </div>
        <span style="font-size: 1.2em;">${stockStatus}</span>
      </div>
    `;
  }).join('');

  suggestionsDiv.style.display = 'block';
}

function hideProductSuggestions() {
  document.getElementById('product_suggestions').style.display = 'none';
}

function selectProduct(productId, productName) {
  document.getElementById('product_id').value = productId;
  document.getElementById('product_search').value = productName;
  hideProductSuggestions();

  // Focus on next field (company) for better UX
  document.getElementById('company').focus();
}

async function onAddItem() {
  const supplier_id = val('#supplier_id');
  const product_id = val('#product_id');
  const company = val('#company');
  const batch_no = val('#batch_no');
  const expiry_date = val('#expiry');
  const qty = +val('#qty');
  const pieces_per_box = +val('#pieces_per_box');
  const buy_price_box = +val('#buy_price_box');
  const sell_price_box = +val('#sell_price_box');
  const buy_price_piece = +val('#buy_price_piece');
  const sell_price_piece = +val('#sell_price_piece');

  // Validations
  if (!supplier_id) return alert('Please select a supplier.');
  if (!product_id) return alert('Please select a product.');
  if (!expiry_date) return alert('Expiry date is required.');
  if (!isValidDate(expiry_date)) return alert('Expiry date is invalid.');
  if (qty <= 0 || !Number.isFinite(qty)) return alert('Quantity must be a positive number.');
  if (pieces_per_box <= 0 || !Number.isFinite(pieces_per_box)) return alert('Pieces per box must be a positive number.');
  if (!(buy_price_box >= 0)) return alert('Buy price per box must be valid.');
  if (!(sell_price_box >= 0)) return alert('Sell price per box must be valid.');

  // Get product name for display
  const product = _products.find(p => p.id == product_id);
  const productName = product ? product.name : `Product ID ${product_id}`;

  // Calculate total pieces
  const totalPieces = qty * pieces_per_box;

  _items.push({ 
    product_id, 
    product_name: productName,
    company,
    batch_no, 
    expiry_date, 
    qty, 
    pieces_per_box,
    total_pieces: totalPieces,
    buy_price_box,
    sell_price_box,
    buy_price_piece,
    sell_price_piece,
    // Legacy fields for backward compatibility
    buy_price: buy_price_box,
    sell_price: sell_price_box
  });
  
  renderItems();
  clearItemInputs();
}

async function onSave() {
  if (_items.length === 0) return alert('Add at least one item.');

  const supplier_id = val('#supplier_id');
  if (!supplier_id) return alert('Please select a supplier.');

  const payload = {
    supplier_id: +supplier_id,
    invoice_no: val('#invoice_no'),
    date: val('#date') || today(),
    items: _items.slice()
  };

  try {
    const res = await window.api.purchases.create(payload);
    alert(`✅ Purchase Order #${res.id} saved successfully!\nTotal: ${fmtMoney(res.total)}`);
    _items = [];
    renderItems();
    clearHeaderInputs();
    loadRecent();
  } catch (e) {
    alert('❌ Save failed: ' + e.message);
  }
}

function onClear() {
  const yes = confirm('Clear the purchase form (items will be removed)?');
  if (!yes) return;
  _items = [];
  renderItems();
  clearHeaderInputs();
  clearItemInputs();
}

function renderItems() {
  const mount = document.getElementById('items');
  const totalsEl = document.getElementById('items_total');

  if (!_items.length) {
    mount.innerHTML = '<p class="alert info">No items added yet. Add items to create purchase order.</p>';
    totalsEl.textContent = '';
    return;
  }

     const rows = _items.map((i, idx) => {
     const lineTotal = Number(i.qty) * Number(i.buy_price_box || i.buy_price);
     const totalPieces = i.total_pieces || (i.qty * (i.pieces_per_box || 1));
     return `
       <tr data-idx="${idx}">
         <td><strong>${escapeHtml(i.product_name)}</strong></td>
         <td>${escapeHtml(i.company || 'N/A')}</td>
         <td>${escapeHtml(i.batch_no || 'N/A')}</td>
         <td>${escapeHtml(i.expiry_date)}</td>
         <td style="text-align:right;">${i.qty} boxes</td>
         <td style="text-align:right;">${i.pieces_per_box || 1}</td>
         <td style="text-align:right;">${totalPieces} pieces</td>
         <td style="text-align:right;">${Number(i.buy_price_box || i.buy_price).toFixed(2)}</td>
         <td style="text-align:right;">${Number(i.sell_price_box || i.sell_price).toFixed(2)}</td>
         <td style="text-align:right;"><strong>${lineTotal.toFixed(2)}</strong></td>
         <td><button class="remove" style="background: #e74c3c; color: white; border: none; padding: 4px 8px; border-radius: 4px; cursor: pointer;">🗑️</button></td>
       </tr>
     `;
   }).join('');

  const grand = _items.reduce((s, i) => s + Number(i.qty) * Number(i.buy_price_box || i.buy_price), 0);

     mount.innerHTML = `
     <table class="table">
       <thead>
         <tr>
           <th>Product Name</th>
           <th>Company</th>
           <th>Batch #</th>
           <th>Expiry Date</th>
           <th style="text-align:right;">Qty (Boxes)</th>
           <th style="text-align:right;">Pieces/Box</th>
           <th style="text-align:right;">Total Pieces</th>
           <th style="text-align:right;">Buy Price/Box</th>
           <th style="text-align:right;">Sell Price/Box</th>
           <th style="text-align:right;">Line Total</th>
           <th></th>
         </tr>
       </thead>
       <tbody>${rows}</tbody>
     </table>
   `;

  totalsEl.innerHTML = `
    <div style="background: #f8f9fa; padding: 10px; border-radius: 8px; margin-top: 10px;">
      <strong>Purchase Summary:</strong> ${_items.length} items • Total: <strong>${fmtMoney(grand)}</strong>
    </div>
  `;

  mount.querySelectorAll('.remove').forEach(btn => {
    btn.onclick = (e) => {
      const idx = +e.currentTarget.closest('tr')?.dataset?.idx;
      _items.splice(idx, 1);
      renderItems();
    };
  });
}

async function loadRecent() {
  try {
    const rows = await window.api.purchases.list();
    if (rows.length === 0) {
      document.getElementById('recent').innerHTML = '<p class="alert info">No purchase orders found. Create your first purchase order!</p>';
      return;
    }
    
    const recentHTML = rows.map(r => {
      const supplier = _suppliers.find(s => s.id == r.supplier_id);
      const supplierName = supplier ? supplier.name : `Supplier ID ${r.supplier_id}`;
      
      return `
        <div style="border: 1px solid #dee2e6; border-radius: 8px; padding: 15px; margin-bottom: 10px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div>
              <strong>Purchase #${r.id}</strong>
              <div style="color: #6c757d; font-size: 0.9em;">
                ${supplierName} • ${escapeHtml(r.date)} • Invoice: ${escapeHtml(r.invoice_no || 'N/A')}
              </div>
            </div>
            <div style="text-align: right;">
              <strong>${fmtMoney(r.total)}</strong>
            </div>
          </div>
        </div>
      `;
    }).join('');
    
    document.getElementById('recent').innerHTML = recentHTML;
  } catch (e) {
    document.getElementById('recent').innerHTML = `<div class="alert danger">Error loading recent purchases: ${escapeHtml(e.message)}</div>`;
  }
}

// optional (no timers used)
export async function destroy() {}

function today() {
  return new Date().toISOString().slice(0, 10);
}
function addMonths(date, months) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}
function val(sel) {
  return document.querySelector(sel)?.value?.trim() || '';
}
function num(sel, def = 0) {
  const n = +document.querySelector(sel)?.value;
  return Number.isFinite(n) ? n : def;
}
function isValidDate(s) {
  if (!s) return false;
  const d = new Date(s);
  return !isNaN(d.getTime());
}
function fmtMoney(n) {
  const num = Number(n || 0);
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'PKR' }).format(num);
}
function escapeHtml(s = '') {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
function formatStockDisplay(totalPieces, piecesPerBox = 1) {
  if (!totalPieces || totalPieces === 0) return '0';
  if (piecesPerBox <= 1) return String(totalPieces);
  const boxes = Math.floor(totalPieces / piecesPerBox);
  const pieces = totalPieces % piecesPerBox;
  if (boxes === 0) return `${pieces}pc`;
  if (pieces === 0) return `${boxes}box`;
  return `${boxes}box + ${pieces}pc`;
}
function clearItemInputs() {
  ['#product_id','#company','#batch_no','#expiry','#qty','#pieces_per_box','#buy_price_box','#sell_price_box','#buy_price_piece','#sell_price_piece'].forEach(id => {
    const el = document.querySelector(id); if (el) el.value = '';
  });
  document.getElementById('product_search').value = ''; // Clear search input
  document.getElementById('product_id').value = ''; // Reset product selection
  document.getElementById('pieces_per_box').value = '10'; // Reset to default
  document.getElementById('expiry').value = addMonths(today(), 12); // Reset expiry to default
  
  // Reset piece price fields to readonly
  document.getElementById('buy_price_piece').readOnly = true;
  document.getElementById('sell_price_piece').readOnly = true;
  document.getElementById('buy_price_piece').style.background = '#f8f9fa';
  document.getElementById('sell_price_piece').style.background = '#f8f9fa';
  
  hideProductSuggestions(); // Hide suggestions
}
function clearHeaderInputs() {
  ['#supplier_id','#invoice_no'].forEach(id => {
    const el = document.querySelector(id); if (el) el.value = '';
  });
  document.getElementById('date').value = today();
}