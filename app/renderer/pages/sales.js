// app/renderer/pages/sales.js
let cart = [];
let searchTimer;
let _products = [];

// ---------- helpers ----------
function toast(msg, type = 'info') {
  if (typeof window.showToast === 'function') {
    window.showToast(msg, type);
    return;
  }
  // fallback inline banner near totals
  const host = document.getElementById('totals')?.parentElement || document.body;
  const box = document.createElement('div');
  box.className = `alert ${type === 'error' ? 'danger' : type}`;
  box.style.margin = '10px 0';
  box.innerHTML = `<strong>${escapeHtml(msg)}</strong>`;
  host.prepend(box);
  setTimeout(() => box.remove(), 3500);
}
const safeNum = (n, def = 0) => {
  const v = Number(n);
  return Number.isFinite(v) ? v : def;
};
const clamp = (n, min, max) => {
  const v = safeNum(n, min);
  if (v < min) return min;
  if (v > max) return max;
  return v;
};
// Local YYYY-MM-DD (avoids UTC shift so "today" matches your local day)
function localYMD(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Stock verification function to ensure consistency
async function verifyStockConsistency(productId) {
  try {
    const detail = await window.api.products.get(productId);
    const batches = detail.batches || [];

    let calculatedStock = 0;
    const today = new Date().toISOString().slice(0,10);

    for (const batch of batches) {
      if (batch.expiry_date >= today) {
        calculatedStock += safeNum(batch.qty_on_hand, 0);
      }
    }

    return calculatedStock;
  } catch (e) {
    console.error('Error verifying stock consistency:', e);
    return 0;
  }
}

export async function render(root) {
  root.innerHTML = `
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; min-height: 100vh; overflow: visible;">
      <!-- LEFT PANEL: Product Entry & Cart -->
      <div style="display: flex; flex-direction: column; min-height: 100vh;">
        <!-- Product Entry Form -->
        <div class="card" style="flex-shrink: 0; margin-bottom: 15px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
            <h2 style="margin: 0; font-size: 1.3em;">🛒 Quick POS Entry</h2>
            <button id="newSaleHeader" style="background: #17a2b8; color: white; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 14px;">
              🆕 NEW SALE
            </button>
          </div>
          
          <div style="display: grid; grid-template-columns: 2fr 1fr 1fr 1.2fr 1fr auto; gap: 10px; align-items: end; margin-bottom: 15px;">
            <div style="position: relative;">
              <label class="small" style="font-weight: 600; margin-bottom: 5px; display: block;">Product Search</label>
              <input id="search" placeholder="Search product..." style="width: 100%; height: 40px; padding: 8px 12px; font-size: 14px; border: 2px solid #e0e0e0; border-radius: 6px;" />
              <div id="productSuggestions" style="display:none; position:absolute; top:100%; left:0; right:0; background:white; border:1px solid #ccc; border-radius:4px; max-height:200px; overflow-y:auto; z-index:1000;"></div>
            </div>
            <div>
              <label class="small" style="font-weight: 600; margin-bottom: 5px; display: block;">ID</label>
              <input id="product_id" type="number" placeholder="ID" style="width: 100%; height: 40px; padding: 8px 12px; font-size: 14px; border: 2px solid #e0e0e0; border-radius: 6px; text-align: center;" />
            </div>
            <div>
              <label class="small" style="font-weight: 600; margin-bottom: 5px; display: block;">Unit Type</label>
              <select id="unit_type" style="width: 100%; height: 40px; padding: 8px 12px; font-size: 14px; border: 2px solid #e0e0e0; border-radius: 6px;">
                <option value="piece" selected>Piece</option>
                <option value="box">Box</option>
              </select>
            </div>
            <div>
              <label class="small" style="font-weight: 600; margin-bottom: 5px; display: block;">Price (PKR)</label>
              <input id="price" type="number" step="0.01" placeholder="0.00" style="width: 100%; height: 40px; padding: 8px 12px; font-size: 14px; border: 2px solid #e0e0e0; border-radius: 6px; text-align: right;" />
            </div>
            <div>
              <label class="small" style="font-weight: 600; margin-bottom: 5px; display: block;">Qty</label>
              <input id="qty" type="number" step="1" min="1" value="1" style="width: 100%; height: 40px; padding: 8px 12px; font-size: 14px; border: 2px solid #e0e0e0; border-radius: 6px; text-align: center;" />
            </div>
            <button id="add" style="background: #28a745; color: white; border: none; padding: 12px 16px; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 14px; height: 40px; margin-top: 23px;">ADD</button>
          </div>
          
          <div id="found" class="small" style="color:#666; min-height: 18px;"></div>
        </div>

        <!-- Shopping Cart -->
        <div class="card" style="flex: 1; display: flex; flex-direction: column; min-height: 0; border-radius: 10px; box-shadow: 0 4px 8px rgba(0,0,0,0.1);">
          <h3 style="margin: 0 0 10px 0; display: flex; justify-content: space-between; align-items: center; padding-bottom: 10px; border-bottom: 2px solid #f0f0f0;">
            🛍️ Shopping Cart
            <button id="clear" style="background: #dc3545; color: white; border: none; padding: 6px 12px; border-radius: 6px; font-size: 0.85em; cursor: pointer; font-weight: 600;">CLEAR ALL</button>
          </h3>
          <div id="cart" style="flex: 1; overflow-y: auto; min-height: 200px; border: 2px solid #e9ecef; border-radius: 8px; padding: 12px; background: #fafafa;"></div>
        </div>
      </div>

      <!-- RIGHT PANEL: Payment & Checkout -->
      <div style="display: flex; flex-direction: column; min-height: 100vh;">
        <!-- Payment Section -->
        <div class="card" style="flex-shrink: 0; margin-bottom: 15px;">
          <h3 style="margin: 0 0 15px 0; font-size: 1.3em;">💳 Payment & Totals</h3>
          
          <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 12px;">
            <div>
              <label class="small" style="font-weight: 600;">Discount</label>
              <input id="discount" type="number" step="0.01" min="0" value="0" style="width: 100%;" />
            </div>
            <div>
              <label class="small" style="font-weight: 600;">Payment</label>
              <select id="payMethod" style="width: 100%;">
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="bank">Bank</option>
              </select>
            </div>
            <div>
              <label class="small" style="font-weight: 600;">Cash Received</label>
              <input id="cash" type="number" step="0.01" min="0" placeholder="0" style="width: 100%;" />
            </div>
          </div>

          <div id="totals" style="background: #f8f9fa; padding: 15px; border-radius: 8px; margin-bottom: 15px; font-weight: 600; border: 2px solid #007bff;"></div>
          
          <button id="checkout" style="width: 100%; background: linear-gradient(135deg, #007bff 0%, #0056b3 100%); color: white; border: none; padding: 15px; border-radius: 8px; font-size: 1.1em; font-weight: 600; cursor: pointer; margin-bottom: 8px;">
            🏁 PROCESS CHECKOUT
          </button>
        </div>

        <!-- Bill Display Area -->
        <div class="card" style="flex: 1; display: flex; flex-direction: column; min-height: 0; border-radius: 10px; box-shadow: 0 4px 8px rgba(0,0,0,0.1);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; padding-bottom: 10px; border-bottom: 2px solid #f0f0f0;">
            <h3 style="margin: 0;">🧾 Transaction Receipt</h3>
            <button id="printBillHeader" style="background: #28a745; color: white; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 13px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);" disabled>
              🖨️ PRINT
            </button>
          </div>
          <div id="billDisplay" style="flex: 1; overflow-y: auto; overflow-x: hidden; border: 1px dashed #bbb; border-radius: 8px; padding: 12px; background: #fff; font-family: monospace; font-size: 0.86em; min-height: 300px; line-height: 1.35;"></div>
        </div>
      </div>
    </div>

    <!-- Hidden Recent Sales (accessible via menu) -->
    <div id="recent" style="display: none;"></div>
  `;

  // Initialize
  await loadProducts();
  
  // DOM refs
  const billDisplayEl = document.getElementById('billDisplay');
  const suggestionsDiv = document.getElementById('productSuggestions');
  const searchInput = document.getElementById('search');
  
  // Suggestions keyboard state
  let currentSuggestions = [];
  let suggestionIndex = -1; // -1 = none highlighted

  let currentBill = null;
  let invoiceIdForPrint = null;
  let storeSettings = null;

  // Initialize bill display
  billDisplayEl.innerHTML = '<div style="display: flex; justify-content: center; align-items: center; height: 100%; color: #666; font-size: 16px;">Complete a sale to view receipt</div>';

  // Wire UI
  document.getElementById('add').onclick = onAddLine;
  document.getElementById('checkout').onclick = onCheckout;
  document.getElementById('clear').onclick = onClear;

  document.getElementById('newSaleHeader').onclick = onNewSale;
  document.getElementById('printBillHeader').onclick = onPrintBill;

  ['discount','cash'].forEach(id => {
    document.getElementById(id).addEventListener('input', () => renderCart());
  });

  // ---- Search with suggestions + keyboard navigation ----
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      suggestionIndex = -1;     // reset highlight on new input
      onSearchInput();
    }, 200);
  });

  // Keyboard navigation: ArrowDown/Up/Enter/Escape
  searchInput.addEventListener('keydown', (e) => {
    const visible = suggestionsDiv.style.display !== 'none' && currentSuggestions.length > 0;

    if (e.key === 'ArrowDown') {
      if (!visible) { onSearchInput(); } // open if closed
      if (currentSuggestions.length) {
        suggestionIndex = (suggestionIndex + 1) % currentSuggestions.length;
        updateSuggestionHighlight();
      }
      e.preventDefault();
    } else if (e.key === 'ArrowUp') {
      if (visible && currentSuggestions.length) {
        suggestionIndex = (suggestionIndex - 1 + currentSuggestions.length) % currentSuggestions.length;
        updateSuggestionHighlight();
      }
      e.preventDefault();
    } else if (e.key === 'Enter') {
      if (visible && currentSuggestions.length) {
        const pick = currentSuggestions[Math.max(0, suggestionIndex)];
        if (pick) {
          selectProduct(pick.id);
          hideSuggestions();
          e.preventDefault();
        }
      } else {
        onFind();
      }
    } else if (e.key === 'Escape') {
      hideSuggestions();
    }
  });

  // Unit type change handler for auto price detection
  document.getElementById('unit_type').addEventListener('change', onUnitTypeChange);

  // Cash received / discount change handler
  document.getElementById('cash').addEventListener('input', renderCart);
  document.getElementById('discount').addEventListener('input', renderCart);

  // Hide suggestions when clicking outside
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#search') && !e.target.closest('#productSuggestions')) {
      hideSuggestions();
    }
  });

  // Load store settings for receipt header
  try { storeSettings = await window.api.settings.get(); } catch {}

  renderCart();
  loadRecent();

  async function loadProducts(forceRefresh = false) {
    try {
      _products = await window.api.products.listWithStock({
        includeInactive: false,
        forceRefresh: forceRefresh // Add force refresh parameter if API supports it
      }) || [];

      // Load detailed batch information for each product to show prices
      for (let product of _products) {
        try {
          const detail = await window.api.products.get(product.id);
          product.batches = detail.batches || [];

          // Calculate accurate available stock (excluding expired batches)
          let availableStock = 0;
          const today = new Date().toISOString().slice(0,10);

          for (const batch of product.batches) {
            if (batch.expiry_date >= today) {
              availableStock += safeNum(batch.qty_on_hand, 0);
            }
          }

          // Update the product's total_stock to reflect only available stock
          product.available_stock = availableStock;
          product.total_stock = availableStock; // Override with accurate calculation

        } catch (e) {
          product.batches = [];
          product.available_stock = 0;
        }
      }
    } catch (error) {
      console.error('Error loading products:', error);
    }
  }

  function onSearchInput() {
    const search = searchInput.value.trim();
    if (!search) {
      hideSuggestions();
      return;
    }

    const suggestions = _products.filter(product => 
      product.name.toLowerCase().includes(search.toLowerCase())
    ).slice(0, 10);

    showSuggestions(suggestions);
  }

  function showSuggestions(products) {
    if (!products || products.length === 0) {
      hideSuggestions();
      return;
    }

    currentSuggestions = products.slice();
    suggestionIndex = -1;

    suggestionsDiv.innerHTML = currentSuggestions.map((product, idx) => {
      const stockStatus = getStockStatus(product);
      const stockClass = stockStatus === 'OUT_OF_STOCK' ? 'danger' : 
                         stockStatus === 'LOW_STOCK' ? 'warn' : 'success';
      const bg = idx === suggestionIndex ? 'background:#e9f5ff;' : '';

      // Get buy price for display (from latest batch) - default to piece pricing
      let buyPriceDisplay = 'N/A';
      let sellPriceDisplay = 'N/A';

      try {
        if (product.batches && product.batches.length > 0) {
          const latestBatch = product.batches.sort((a, b) => new Date(b.expiry_date) - new Date(a.expiry_date))[0];
          if (latestBatch) {
            // Show piece prices by default in suggestions
            const buyPiece = latestBatch.buy_price_piece || latestBatch.buy_price;
            const sellPiece = latestBatch.sell_price_piece || latestBatch.sell_price;

            buyPriceDisplay = buyPiece ? fmtMoney(buyPiece) + '/pc' : 'N/A';
            sellPriceDisplay = sellPiece ? fmtMoney(sellPiece) + '/pc' : 'N/A';
          }
        }
      } catch (e) {
        // Ignore errors in price display
      }

      return `
        <div class="suggestion-item" data-idx="${idx}" data-product-id="${product.id}" style="padding: 8px 12px; cursor: pointer; border-bottom: 1px solid #eee; display: flex; justify-content: space-between; align-items: center; ${bg}">
          <div style="flex: 1;">
            <div style="font-weight: bold;">${escapeHtml(product.name)}</div>
            <div style="font-size: 0.8em; color: #666;">
              Stock: ${safeNum(product.total_stock, 0)} ${product.unit || 'pc'}
            </div>
            <div style="font-size: 0.75em; color: #888; margin-top: 2px;">
              Buy: ${buyPriceDisplay} | Sell: ${sellPriceDisplay}
            </div>
          </div>
          <span class="badge ${stockClass}" style="font-size: 0.7em;">
            ${stockStatus === 'OUT_OF_STOCK' ? '❌' : stockStatus === 'LOW_STOCK' ? '⚠️' : '✅'}
          </span>
        </div>
      `;
    }).join('');

    // Mouse interactions: hover to highlight, click to select
    suggestionsDiv.querySelectorAll('.suggestion-item').forEach(el => {
      el.addEventListener('mouseenter', () => {
        suggestionIndex = Number(el.dataset.idx) || 0;
        updateSuggestionHighlight();
      });
      el.addEventListener('click', () => {
        const productId = el.dataset.productId;
        selectProduct(productId);
        hideSuggestions();
      });
    });

    suggestionsDiv.style.display = 'block';
  }

  function updateSuggestionHighlight() {
    const children = suggestionsDiv.querySelectorAll('.suggestion-item');
    children.forEach((child, i) => {
      child.style.background = i === suggestionIndex ? '#e9f5ff' : '';
    });
    const active = children[suggestionIndex];
    if (active) active.scrollIntoView({ block: 'nearest' });
  }

  function hideSuggestions() {
    suggestionsDiv.style.display = 'none';
    currentSuggestions = [];
    suggestionIndex = -1;
  }

  function getStockStatus(product) {
    const stock = safeNum(product.total_stock, 0);
    if (stock === 0) return 'OUT_OF_STOCK';
    if (stock <= safeNum(product.min_stock, 0)) return 'LOW_STOCK';
    return 'IN_STOCK';
  }

  async function onUnitTypeChange() {
    const productId = val('#product_id');
    const unitType = val('#unit_type');
    if (!productId) return;
    
    try {
      const detail = await window.api.products.get(productId);
      const batches = detail.batches || [];
      if (batches.length > 0) {
        const batch = batches.slice().sort((a,b) => a.expiry_date > b.expiry_date ? 1 : -1)[0];
        let price = 0;
        if (unitType === 'box') {
          if (batch.sell_price_box && batch.sell_price_box > 0) price = batch.sell_price_box;
          else if (batch.sell_price_piece && batch.pieces_per_box) price = batch.sell_price_piece * batch.pieces_per_box;
          else if (batch.sell_price && batch.pieces_per_box) price = batch.sell_price * batch.pieces_per_box;
        } else {
          if (batch.sell_price_piece && batch.sell_price_piece > 0) price = batch.sell_price_piece;
          else if (batch.sell_price_box && batch.pieces_per_box) price = batch.sell_price_box / batch.pieces_per_box;
          else if (batch.sell_price) price = batch.sell_price;
        }
        if (price > 0) document.getElementById('price').value = safeNum(price, 0).toFixed(2);
      }
    } catch (error) {
      console.error('Error updating price for unit type:', error);
    }
  }

  async function selectProduct(productId) {
    const product = _products.find(p => p.id == productId);
    if (!product) return;

    // Set fields
    document.getElementById('search').value = product.name;
    document.getElementById('product_id').value = product.id;
    
    // Default unit to piece
    const unitTypeSelect = document.getElementById('unit_type');
    if (unitTypeSelect) unitTypeSelect.value = 'piece';
    
    hideSuggestions();

    try {
      const detail = await window.api.products.get(product.id);
      const batches = detail.batches || [];
      
      if (batches.length) {
        const batch = batches.slice().sort((a,b)=>a.expiry_date>b.expiry_date?1:-1)[0];
        
        const unitType = unitTypeSelect.value;
        let price = 0;
        if (unitType === 'box') {
          if (batch.sell_price_box && batch.sell_price_box > 0) price = batch.sell_price_box;
          else if (batch.sell_price_piece && batch.pieces_per_box) price = batch.sell_price_piece * batch.pieces_per_box;
          else if (batch.sell_price && batch.pieces_per_box) price = batch.sell_price * batch.pieces_per_box;
        } else {
          if (batch.sell_price_piece && batch.sell_price_piece > 0) price = batch.sell_price_piece;
          else if (batch.sell_price_box && batch.pieces_per_box) price = batch.sell_price_box / batch.pieces_per_box;
          else if (batch.sell_price) price = batch.sell_price;
        }
        if (price > 0) document.getElementById('price').value = safeNum(price, 0).toFixed(2);
        
        const today = new Date().toISOString().slice(0,10);
        if (batch.expiry_date < today) {
          document.getElementById('found').innerHTML = `Selected: <strong>${escapeHtml(product.name)}</strong> — <span class="badge danger">⚠️ EXPIRED BATCH - DO NOT SELL</span>`;
        } else {
          const diff = Math.ceil((new Date(batch.expiry_date) - new Date(today)) / (1000*60*60*24));
          if (diff <= 7) {
            document.getElementById('found').innerHTML = `Selected: <strong>${escapeHtml(product.name)}</strong> — <span class="badge danger">🕐 Expires in ${diff} day(s) - CRITICAL</span>`;
          } else if (diff <= 30) {
            document.getElementById('found').innerHTML = `Selected: <strong>${escapeHtml(product.name)}</strong> — <span class="badge warn">⏰ Expires in ${diff} day(s)</span>`;
          } else {
            document.getElementById('found').innerHTML = `Selected: <strong>${escapeHtml(product.name)}</strong> — <span class="badge success">✅ Expires in ${diff} day(s)</span>`;
          }
        }
      } else {
        document.getElementById('found').innerHTML = `Selected: <strong>${escapeHtml(product.name)}</strong> — <span class="badge danger">❌ OUT OF STOCK</span>`;
      }
    } catch (e) {
      document.getElementById('found').innerHTML = `Selected: <strong>${escapeHtml(product.name)}</strong> — <span class="badge danger">Error loading details</span>`;
    }
  }

  async function onFind() {
    const search = (document.getElementById('search').value || '').trim();
    const found = document.getElementById('found');
    const pidEl = document.getElementById('product_id');
    const priceEl = document.getElementById('price');

    if (!search) { found.textContent = ''; return; }

    try {
      found.textContent = 'Searching…';
      const rows = await window.api.products.list({ text: search });
      if (!rows?.length) { found.textContent = 'No match'; return; }
      const p = rows[0];
      pidEl.value = p.id;
      
      const unitTypeSelect = document.getElementById('unit_type');
      if (unitTypeSelect) unitTypeSelect.value = 'piece'; // default

      const detail = await window.api.products.get(p.id);
      const batches = detail.batches || [];
      if (batches.length) {
        const batch = batches.slice().sort((a,b)=>a.expiry_date>b.expiry_date?1:-1)[0];
        const unitType = unitTypeSelect.value;
        let price = 0;
        if (unitType === 'box') {
          if (batch.sell_price_box && batch.sell_price_box > 0) price = batch.sell_price_box;
          else if (batch.sell_price_piece && batch.pieces_per_box) price = batch.sell_price_piece * batch.pieces_per_box;
          else if (batch.sell_price && batch.pieces_per_box) price = batch.sell_price * batch.pieces_per_box;
        } else {
          if (batch.sell_price_piece && batch.sell_price_piece > 0) price = batch.sell_price_piece;
          else if (batch.sell_price_box && batch.pieces_per_box) price = batch.sell_price_box / batch.pieces_per_box;
          else if (batch.sell_price) price = batch.sell_price;
        }
        if (price > 0) priceEl.value = safeNum(price, 0).toFixed(2);
        
        const today = new Date().toISOString().slice(0,10);
        if (batch.expiry_date < today) {
          found.innerHTML = `Selected: <strong>${escapeHtml(p.name)}</strong> — <span class="badge danger">⚠️ EXPIRED BATCH - DO NOT SELL</span>`;
        } else {
          const diff = Math.ceil((new Date(batch.expiry_date) - new Date(today)) / (1000*60*60*24));
          if (diff <= 7) {
            found.innerHTML = `Selected: <strong>${escapeHtml(p.name)}</strong> — <span class="badge danger">🕐 Expires in ${diff} day(s) - CRITICAL</span>`;
          } else if (diff <= 30) {
            found.innerHTML = `Selected: <strong>${escapeHtml(p.name)}</strong> — <span class="badge warn">⏰ Expires in ${diff} day(s)</span>`;
          } else {
            found.innerHTML = `Selected: <strong>${escapeHtml(p.name)}</strong> — <span class="badge success">✅ Expires in ${diff} day(s)</span>`;
          }
        }
      } else {
        found.innerHTML = `Selected: <strong>${escapeHtml(p.name)}</strong> — <span class="badge danger">❌ OUT OF STOCK</span>`;
      }
    } catch (e) {
      found.innerHTML = `<span class="badge danger">Error</span> ${escapeHtml(e.message)}`;
    }
  }

  async function onAddLine() {
    let product = null;
    const pid = safeNum(val('#product_id'), 0);
    const search = val('#search');

    if (pid) {
      const list = await window.api.products.list({ text: '' });
      product = list.find(r => r.id === pid);
    } else if (search) {
      const rows = await window.api.products.list({ text: search });
      product = rows[0];
    }

    const price = safeNum(val('#price'), 0);
    const qty = clamp(val('#qty'), 1, 1e9);
    const unitType = val('#unit_type') || 'piece';
    if (!product || !(price > 0) || !(qty > 0)) {
      toast('Select a product and enter valid price/qty.', 'warn');
      return;
    }

    // Safety: expiry & stock validation
    try {
      const detail = await window.api.products.get(product.id);
      const batches = detail.batches || [];

      if (!batches.length) {
        toast('No stock batches available for this product.', 'warn');
        return;
      }

      // Calculate available stock based on unit type
      let availableStock = 0;
        const today = new Date().toISOString().slice(0,10);

      for (const batch of batches) {
        // Skip expired batches
        if (batch.expiry_date < today) continue;

        const batchQty = safeNum(batch.qty_on_hand, 0);
        const piecesPerBox = safeNum(batch.pieces_per_box, 1);

        if (unitType === 'box') {
          // For box sales, calculate how many full boxes we have
          availableStock += Math.floor(batchQty / piecesPerBox);
        } else {
          // For piece sales, use total pieces
          availableStock += batchQty;
        }
      }

      // Check if we have enough stock
      if (availableStock < qty) {
        const unitLabel = unitType === 'box' ? 'boxes' : 'pieces';
        toast(`Insufficient stock: Only ${availableStock} ${unitLabel} available, requested ${qty} ${unitLabel}.`, 'warn');
        return;
      }

      // Check expiry of the earliest batch we're likely to use
      const validBatches = batches.filter(b => b.expiry_date >= today);
      if (validBatches.length > 0) {
        const earliestBatch = validBatches.sort((a,b)=>a.expiry_date>b.expiry_date?1:-1)[0];
        const diff = Math.ceil((new Date(earliestBatch.expiry_date) - new Date(today)) / (1000*60*60*24));
          if (diff <= 7) toast(`Urgent: This medicine expires in ${diff} day(s).`, 'warn');
          else if (diff <= 30) toast(`Notice: This medicine expires in ${diff} day(s).`, 'info');
        }

    } catch (error) {
      console.error('Stock validation error:', error);
      toast('Error validating stock availability.', 'error');
      return;
      }

    // add/merge line (consider unit type for merging)
    const existing = cart.find(i => i.product_id === product.id && i.price === price && i.unit_type === unitType);
    if (existing) existing.qty = safeNum(existing.qty, 1) + qty;
    else cart.push({ product_id: product.id, name: product.name, price, qty, unit_type: unitType });

    // reset inputs; default unit type = piece
    setVal('#search',''); setVal('#product_id',''); setVal('#price',''); setVal('#qty','1'); setVal('#unit_type','piece');
    document.getElementById('found').innerHTML = '';
    hideSuggestions();
    renderCart();
  }

  async function renderCart() {
    const mount = document.getElementById('cart');
    if (!cart.length) {
      mount.innerHTML = '<p>Cart empty</p>';
      document.getElementById('totals').innerHTML = '';
      return;
    }

    // Get buy prices for admin review
    const cartWithBuyPrices = await Promise.all(cart.map(async (item) => {
      let buyPrice = 0;
      let profit = 0;
      let profitMargin = 0;
      let piecesPerBox = 1;

      try {
        const productDetail = await window.api.products.get(item.product_id);
        if (productDetail.batches && productDetail.batches.length > 0) {
          const latestBatch = productDetail.batches.sort((a, b) => new Date(b.expiry_date) - new Date(a.expiry_date))[0];
          if (latestBatch) {
            piecesPerBox = safeNum(latestBatch.pieces_per_box, 1);

            // Get buy price based on unit type
            if (item.unit_type === 'box') {
              // For box sales, use box buy price or calculate from piece price
              if (latestBatch.buy_price_box && latestBatch.buy_price_box > 0) {
                buyPrice = safeNum(latestBatch.buy_price_box, 0);
              } else if (latestBatch.buy_price_piece && piecesPerBox > 0) {
                buyPrice = safeNum(latestBatch.buy_price_piece, 0) * piecesPerBox;
              } else if (latestBatch.buy_price && piecesPerBox > 0) {
                buyPrice = safeNum(latestBatch.buy_price, 0) * piecesPerBox;
              }
            } else {
              // For piece sales, use piece buy price
              if (latestBatch.buy_price_piece && latestBatch.buy_price_piece > 0) {
                buyPrice = safeNum(latestBatch.buy_price_piece, 0);
              } else if (latestBatch.buy_price_box && piecesPerBox > 0) {
                buyPrice = safeNum(latestBatch.buy_price_box, 0) / piecesPerBox;
              } else if (latestBatch.buy_price) {
                buyPrice = safeNum(latestBatch.buy_price, 0);
              }
            }
          }
        }
      } catch (e) {
        // Ignore errors
      }

      profit = safeNum(item.price, 0) - buyPrice;
      profitMargin = buyPrice > 0 ? ((profit / buyPrice) * 100) : 0;

      return { ...item, buyPrice, profit, profitMargin, piecesPerBox };
    }));

    const rows = cartWithBuyPrices.map((i, idx) => {
      const qty = clamp(i.qty, 1, 1e9);
      const price = Math.max(0, safeNum(i.price, 0));
      cart[idx].qty = qty; cart[idx].price = price; // normalize
      const line = qty * price;
      const unitType = i.unit_type || 'piece';

      const buyLine = qty * i.buyPrice;
      const profitLine = line - buyLine;

      return `
        <tr data-idx="${idx}">
          <td><strong>${escapeHtml(i.name)}</strong></td>
          <td><input class="qty" type="number" min="1" step="1" value="${qty}" style="width:60px; padding:5px; font-size:13px; text-align:center; border:1px solid #ddd; border-radius:4px;"></td>
          <td><input class="price" type="number" step="0.01" min="0" value="${price.toFixed(2)}" style="width:90px; padding:5px; font-size:13px; text-align:right; border:1px solid #ddd; border-radius:4px;"></td>
          <td><select class="unit_type" style="width:75px; padding:5px; font-size:13px; border:1px solid #ddd; border-radius:4px;">
            <option value="piece" ${unitType === 'piece' ? 'selected' : ''}>Piece</option>
            <option value="box" ${unitType === 'box' ? 'selected' : ''}>Box</option>
          </select></td>
          <td style="text-align:right; font-weight:bold; color:#28a745;">${fmtMoney(line)}</td>
          <td style="text-align:right; font-size:11px; color:#666;">
            <div>Buy: ${fmtMoney(i.buyPrice)}${i.unit_type === 'box' ? '/box' : '/pc'}</div>
            <div style="color:${i.profit >= 0 ? '#28a745' : '#dc3545'};">Profit: ${fmtMoney(i.profit)}${i.unit_type === 'box' ? '/box' : '/pc'}</div>
          </td>
          <td><button class="remove" style="background:#dc3545; color:white; border:none; padding:4px 8px; border-radius:4px; cursor:pointer; font-size:12px;">Remove</button></td>
        </tr>
      `;
    }).join('');

    const subtotal = cart.reduce((sum, i) => sum + clamp(i.qty, 1, 1e9) * Math.max(0, safeNum(i.price, 0)), 0);
    const totalCost = cartWithBuyPrices.reduce((sum, i) => {
      const qty = clamp(i.qty, 1, 1e9);
      return sum + (qty * i.buyPrice);
    }, 0);
    const totalProfit = subtotal - totalCost;
    const discountRaw = Math.max(0, safeNum(val('#discount'), 0));
    const discount = Math.min(discountRaw, subtotal); // clamp
    const total = Math.max(0, subtotal - discount);   // never negative

    mount.innerHTML = `
      <table class="table">
        <thead>
          <tr>
            <th>Product</th>
            <th>Qty</th>
            <th>Sell Price</th>
            <th>Unit Type</th>
            <th style="text-align:right;">Line Total</th>
            <th style="text-align:right;">Cost Info</th>
            <th></th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;

    const cashReceived = Math.max(0, safeNum(val('#cash'), 0));
    const change = cashReceived - total;
    
    document.getElementById('totals').innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid #e0e0e0;">
        <span style="font-weight: 600;">Subtotal:</span>
        <span style="font-size: 16px; font-weight: bold;">${fmtMoney(subtotal)}</span>
      </div>
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid #e0e0e0;">
        <span style="font-weight: 600;">Total Cost:</span>
        <span style="font-size: 14px; color: #666;">${fmtMoney(totalCost)}</span>
      </div>
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid #e0e0e0;">
        <span style="font-weight: 600;">Gross Profit:</span>
        <span style="font-size: 14px; font-weight: bold; color: ${totalProfit >= 0 ? '#28a745' : '#dc3545'};">${fmtMoney(totalProfit)}</span>
      </div>
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid #e0e0e0;">
        <span style="font-weight: 600;">Discount:</span>
        <span style="font-size: 16px; font-weight: bold; color: #dc3545;">-${fmtMoney(discount)}</span>
      </div>
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 0; background: linear-gradient(135deg, #007bff 0%, #0056b3 100%); margin: 8px -15px 0 -15px; padding: 12px 15px; color: white; border-radius: 8px 8px 0 0;">
        <span style="font-size: 18px; font-weight: bold;">NET TOTAL:</span>
        <span style="font-size: 22px; font-weight: bold;">${fmtMoney(total)}</span>
      </div>
      ${cashReceived > 0 ? `
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 0; background: linear-gradient(135deg, #28a745 0%, #198754 100%); margin: 0 -15px -15px -15px; padding: 12px 15px; color: white; border-radius: 0 0 8px 8px; border-top: 2px solid white;">
        <span style="font-size: 16px; font-weight: bold;">CHANGE TO GIVE:</span>
        <span style="font-size: 20px; font-weight: bold;">${change >= 0 ? fmtMoney(change) : fmtMoney(Math.abs(change)) + ' (Short)'}</span>
      </div>` : ''}
    `;

    // Wire cart events
    mount.querySelectorAll('.qty').forEach((input, idx) => {
      input.addEventListener('input', () => {
        cart[idx].qty = clamp(input.value, 1, 1e9);
        renderCart();
      });
    });
    mount.querySelectorAll('.price').forEach((input, idx) => {
      input.addEventListener('input', () => {
        cart[idx].price = Math.max(0, safeNum(input.value, 0));
        renderCart();
      });
    });
    mount.querySelectorAll('.unit_type').forEach((select, idx) => {
      select.addEventListener('change', async () => {
        const cartItem = cart[idx];
        const newUnitType = select.value;
        cartItem.unit_type = newUnitType;
        try {
          const detail = await window.api.products.get(cartItem.product_id);
          const batches = detail.batches || [];
          if (batches.length > 0) {
            const batch = batches.slice().sort((a,b) => a.expiry_date > b.expiry_date ? 1 : -1)[0];
            let newPrice = cartItem.price;
            if (newUnitType === 'box') {
              if (batch.sell_price_box && batch.sell_price_box > 0) newPrice = batch.sell_price_box;
              else if (batch.sell_price_piece && batch.pieces_per_box) newPrice = batch.sell_price_piece * batch.pieces_per_box;
              else if (batch.sell_price && batch.pieces_per_box) newPrice = batch.sell_price * batch.pieces_per_box;
            } else {
              if (batch.sell_price_piece && batch.sell_price_piece > 0) newPrice = batch.sell_price_piece;
              else if (batch.sell_price_box && batch.pieces_per_box) newPrice = batch.sell_price_box / batch.pieces_per_box;
              else if (batch.sell_price) newPrice = batch.sell_price;
            }
            if (newPrice > 0) cartItem.price = Math.max(0, safeNum(newPrice, 0));
          }
        } catch (error) {
          console.error('Error updating price for unit type change:', error);
        }
        // Re-render cart to update buy prices based on new unit type
        renderCart();
      });
    });
    mount.querySelectorAll('.remove').forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        cart.splice(idx, 1);
        renderCart();
      });
    });
  }

  // ===== RECEIPT BUILDER (deterministic, width-safe) =====
  function generateBill(saleData) {
    const WIDTH = 48;
    const COL_NAME = 26, GAP1 = 1, COL_QTY = 4, GAP2 = 1, COL_PRICE = 7, GAP3 = 1, COL_TOTAL = 8;

    const s = storeSettings || { 
      store_name: 'Al Sadiq Medical Store', 
      address: 'SHOP NO. 05, ARAY WALA CHOWK, MARKET NEAR UBL BANK, HARAPPA', 
      phone: '03216939589', 
      license: '02-367-0154-124755M' 
    };

    const now = new Date();
    const billNumber = String(saleData.id || Math.floor(Math.random() * 1e12)).padStart(12, '0');
    const saleId = saleData.sale_id || saleData.id || billNumber;
    const dateStr = now.toLocaleDateString('en-US', { month: 'numeric', day: '2-digit', year: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-US', { hour12: true, hour: 'numeric', minute: '2-digit', second: '2-digit' });

    const center = (t) => { const text = String(t ?? ''); const pad = Math.max(0, Math.floor((WIDTH - text.length) / 2)); return ' '.repeat(pad) + text; };
    const centerBold = (t) => `<strong>${center(t)}</strong>`;
    const line = (ch='─') => ch.repeat(WIDTH);
    const r = (v, w) => String(v ?? '').toString().slice(0, w).padStart(w, ' ');
    const l = (v, w) => { let s = String(v ?? ''); if (s.length > w) s = s.slice(0, w); return s.padEnd(w, ' '); };
    const money = (n) => (Number(n || 0)).toFixed(2);
    const namePretty = (s) => { const str = String(s || ''); return str.length <= COL_NAME ? str : (str.slice(0, COL_NAME - 1) + '…'); };
    const pair = (label, amount, bold=false) => { const plain = String(label); const atxt = money(amount); const space = Math.max(1, WIDTH - plain.length - atxt.length); const ltxt = bold ? `<strong>${plain}</strong>` : plain; return ltxt + ' '.repeat(space) + atxt; };
    const wrapCenter = (txt) => { const words = String(txt || '').split(/\s+/).filter(Boolean); const out = []; let lineStr = ''; for (const w of words) { const cand = lineStr ? lineStr + ' ' + w : w; if (cand.length <= WIDTH) lineStr = cand; else { out.push(center(lineStr)); lineStr = w; } } if (lineStr) out.push(center(lineStr)); return out.join('\n'); };

    const header = [
      centerBold(s.store_name || ''),
      wrapCenter(s.address || ''),
      center(`Phone # ${s.phone || ''}`),
      center(`Lic # ${s.license || ''}`),
      ''
    ].join('\n');

    const meta = [
      `No. ${billNumber}${' '.repeat(Math.max(1, WIDTH - 5 - billNumber.length - (dateStr.length + 1 + timeStr.length)))}${dateStr} ${timeStr}`,
      `Sale ID: ${saleId}`,
      'M/s: CASH SALES-WALKING CUSTOMER'
    ].join('\n');

    const itemsHeader = `<strong>` +
      l('Item Name', COL_NAME) + ' '.repeat(GAP1) +
      r('Qty', COL_QTY) + ' '.repeat(GAP2) +
      r('Price', COL_PRICE) + ' '.repeat(GAP3) +
      r('Total', COL_TOTAL) +
    `</strong>`;

    const itemRows = saleData.items.map(it => {
      const qty = clamp(it.qty, 1, 1e9);
      const price = Math.max(0, safeNum(it.price, 0));
      const total = qty * price;
      return (
        l(namePretty(it.name), COL_NAME) + ' '.repeat(GAP1) +
        r(qty, COL_QTY) + ' '.repeat(GAP2) +
        r(money(price), COL_PRICE) + ' '.repeat(GAP3) +
        r(money(total), COL_TOTAL)
      );
    }).join('\n');

    const totalItems = saleData.items.reduce((s, i) => s + clamp(i.qty, 1, 1e9), 0);
    const subtotal = Math.max(0, safeNum(saleData.subtotal, 0));
    const discount = Math.min(Math.max(0, safeNum(saleData.discount, 0)), subtotal);
    const total = Math.max(0, subtotal - discount);

    const totals = [
      `Total Items: ${totalItems}`,
      '',
      pair('Gross Total:', subtotal, true),
      ...(discount > 0 ? [pair('Discount:', -discount, true)] : []),
      pair('Net Total:', total, true),
      ...(saleData.payMethod === 'cash' && saleData.cash ? [
        pair('Cash Received:', Math.max(0, safeNum(saleData.cash, 0)), true),
        pair('Change:', Math.max(0, Math.max(0, safeNum(saleData.cash, 0)) - total), true)
      ] : [])
    ].join('\n');

    const footer = [
      line(),
      '',
      center('Returns and Refunds are according to'),
      center('company Terms and policy'),
      '',
      center('(Computer Software developed by Al Sadiq Medical Store)'),
      center(`Ph ${s.phone || ''}`)
    ].join('\n');

    return [
      header,
      meta,
      '',
      line(),
      '',
      itemsHeader,
      itemRows,
      '',
      totals,
      '',
      footer
    ].join('\n');
  }

  function onPrintBill() {
    if (invoiceIdForPrint) {
      try { window.api.invoices.print(invoiceIdForPrint, { paperSize: '80mm' }); } catch {}
      return;
    }
    if (currentBill) {
      toast('Invoice not generated; printing preview only.', 'info');
    }
  }

  function onNewSale() {
    cart = [];
    currentBill = null;
    
    setVal('#search','');
    setVal('#product_id','');
    setVal('#price','');
    setVal('#qty','1');
    setVal('#unit_type','piece'); // default PIECE
    setVal('#discount','0');
    setVal('#cash','');
    setVal('#payMethod','cash');
    
    document.getElementById('found').innerHTML = '';
    renderCart();
    billDisplayEl.innerHTML = '<div style="display: flex; justify-content: center; align-items: center; height: 100%; color: #666; font-size: 16px;">Complete a sale to view receipt</div>';
    
    document.getElementById('printBillHeader').disabled = true;
    document.getElementById('checkout').disabled = false;
    
    hideSuggestions();
    document.getElementById('search').focus();
  }

  async function onCheckout() {
    if (!cart.length) { toast('Cart is empty.', 'warn'); return; }

    // **CRITICAL: Stock validation before checkout**
    try {
      for (const item of cart) {
        const detail = await window.api.products.get(item.product_id);
        const batches = detail.batches || [];

        if (!batches.length) {
          toast(`No stock available for "${item.name}". Checkout cancelled.`, 'error');
          return;
        }

        // Calculate available stock based on unit type (same logic as inventory display)
        let availableStock = 0;
        const today = new Date().toISOString().slice(0,10);

        for (const batch of batches) {
          // Skip expired batches
          if (batch.expiry_date < today) continue;

          const batchQty = safeNum(batch.qty_on_hand, 0);
          const piecesPerBox = safeNum(batch.pieces_per_box, 1);

          if (item.unit_type === 'box') {
            // For box sales, calculate how many full boxes we have
            availableStock += Math.floor(batchQty / piecesPerBox);
          } else {
            // For piece sales, use total pieces
            availableStock += batchQty;
          }
        }

        // Check if we have enough stock
        if (availableStock < item.qty) {
          const unitLabel = item.unit_type === 'box' ? 'boxes' : 'pieces';
          toast(`Insufficient stock for "${item.name}": Only ${availableStock} ${unitLabel} available, requested ${item.qty} ${unitLabel}.`, 'error');

          // Debug info for troubleshooting
          console.log(`Stock validation for "${item.name}":`);
          console.log(`- Requested: ${item.qty} ${unitLabel}`);
          console.log(`- Available: ${availableStock} ${unitLabel}`);
          console.log(`- Unit type: ${item.unit_type}`);
          console.log(`- Batches:`, batches.map(b => ({
            batch_no: b.batch_no,
            qty_on_hand: b.qty_on_hand,
            expiry_date: b.expiry_date,
            pieces_per_box: b.pieces_per_box
          })));

          return;
        }
      }
    } catch (error) {
      console.error('Checkout stock validation error:', error);
      toast('Error validating stock during checkout. Please try again.', 'error');
      return;
    }

    // Double-check stock after successful validation (belt and suspenders approach)
    try {
      // Refresh product data to ensure we have the latest stock info
      await loadProducts(true); // Force refresh if supported
    } catch (e) {
      console.log('Could not refresh product data:', e);
    }

    const payMethod = val('#payMethod');
    const cash = Math.max(0, safeNum(val('#cash'), 0));

    const subtotal = cart.reduce((sum, i) => sum + clamp(i.qty, 1, 1e9) * Math.max(0, safeNum(i.price, 0)), 0);
    const discountInput = Math.max(0, safeNum(val('#discount'), 0));
    const discount = Math.min(discountInput, subtotal); // clamp to subtotal
    const total = Math.max(0, subtotal - discount);     // never negative

    if (payMethod === 'cash' && cash < total) {
      toast(`Cash received (${fmtMoney(cash)}) is less than total (${fmtMoney(total)}).`, 'warn');
      return;
    }

    try {
      // **USE LOCAL DATE** so today's revenue counts for your timezone
      const res = await window.api.sales.create({
        date: localYMD(new Date()),
        items: cart.map(i => ({ 
          product_id: i.product_id, 
          qty: clamp(i.qty, 1, 1e9), 
          price: Math.max(0, safeNum(i.price, 0)),
          unit_type: i.unit_type || 'piece'
        })),
        discount: discount,
        notes: `Payment: ${payMethod}${cash ? `, Cash: ${fmtMoney(cash)}` : ''}${discount ? `, Discount: ${fmtMoney(discount)}` : ''}`
      });

      currentBill = {
        id: res.id,
        sale_id: res.id,
        items: cart.map(i => ({ 
          name: i.name, 
          qty: clamp(i.qty, 1, 1e9), 
          price: Math.max(0, safeNum(i.price, 0)),
          unit_type: i.unit_type || 'piece'
        })),
        subtotal,
        discount,
        total,
        payMethod,
        cash
      };

      try {
        const invItems = currentBill.items.map(it => ({
          product_id: null,
          batch_id: null,
          name: it.name,
          qty: clamp(it.qty, 1, 1e9),
          unit_price: Math.max(0, safeNum(it.price, 0)),
          line_total: clamp(it.qty, 1, 1e9) * Math.max(0, safeNum(it.price, 0))
        }));
        const inv = await window.api.invoices.create({
          items: invItems,
          discount: Math.max(0, safeNum(currentBill.discount, 0)),
          payment_method: payMethod,
          cash_received: Math.max(0, safeNum(cash, 0)),
          notes: `Sale #${res.id}`
        });
        invoiceIdForPrint = inv.invoice_id || inv.id;
      } catch {}

      billDisplayEl.innerHTML = `
        <div style="display:flex;justify-content:center;align-items:flex-start;min-height:100%;padding:10px;">
          <div style="border:1px dashed #bbb;border-radius:8px;padding:14px;background:#fff;max-width:420px;min-width:360px;">
            <pre style="margin:0;white-space:pre-wrap;line-height:1.35;font-size:13px;font-family:'Courier New',monospace;letter-spacing:0;">${generateBill(currentBill)}</pre>
          </div>
        </div>
      `;
      
      document.getElementById('printBillHeader').disabled = false;
      document.getElementById('checkout').disabled = true;

      // 🔵 Dashboard live hook: inform dashboard about sale so it updates Daily Revenue instantly
      try {
        // NOTE: dashboard listens for 'sale:completed' with { detail: { total } }
        window.dispatchEvent(new CustomEvent('sale:completed', { detail: { total: Number(total), saleId: res.id } }));
      } catch {}

      toast(`Sale #${res.id} completed! Total: ${fmtMoney(total)}`, 'success');
      
    } catch (e) {
      toast('Checkout failed: ' + e.message, 'error');
    }
  }

  async function onClear() {
    cart = [];
    
    setVal('#search','');
    setVal('#product_id','');
    setVal('#price','');
    setVal('#qty','1');
    setVal('#unit_type','piece'); // default PIECE
    setVal('#discount','0');
    setVal('#cash','');
    setVal('#payMethod','cash');
    
    document.getElementById('found').innerHTML = '';
    document.getElementById('billDisplay').innerHTML = '<div style="display: flex; justify-content: center; align-items: center; height: 100%; color: #666; font-size: 16px;">Complete a sale to view receipt</div>';
    
    try { document.getElementById('printBill').disabled = true; } catch {}
    document.getElementById('printBillHeader').disabled = true;
    try { document.getElementById('newSale').disabled = true; } catch {}
    
    renderCart();
    hideSuggestions();
    
    toast('Cart cleared and form reset', 'info');
  }

  async function loadRecent() {
    try {
      const rows = await window.api.sales.list();
      if (rows.length === 0) {
        document.getElementById('recent').innerHTML = '<p class="alert info">No recent sales found.</p>';
        return;
      }
      
      const recentHTML = rows.map(r => `
        <div style="border: 1px solid #dee2e6; border-radius: 8px; padding: 15px; margin-bottom: 10px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div>
              <strong>Sale #${r.id}</strong>
              <div style="color: #6c757d; font-size: 0.9em;">
                ${escapeHtml(r.date)} • ${escapeHtml(r.notes || 'No notes')}
              </div>
            </div>
            <div style="text-align: right;">
              <strong>${fmtMoney(safeNum(r.total, 0))}</strong>
            </div>
          </div>
        </div>
      `).join('');
      
      document.getElementById('recent').innerHTML = recentHTML;
    } catch (e) {
      document.getElementById('recent').innerHTML = `<div class="alert danger">Error loading recent sales: ${escapeHtml(e.message)}</div>`;
    }
  }
}

// optional (no timers used)
export async function destroy() {
  if (searchTimer) clearTimeout(searchTimer);
  cart = [];
  _products = [];
  const suggestionsDiv = document.getElementById('productSuggestions');
  if (suggestionsDiv) suggestionsDiv.style.display = 'none';
  console.log('Sales page destroyed - state cleared');
}

function val(sel) {
  return document.querySelector(sel)?.value?.trim() || '';
}
function setVal(sel, v) {
  const el = document.querySelector(sel);
  if (el) el.value = v;
}
function fmtMoney(n) {
  const num = safeNum(n, 0);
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
