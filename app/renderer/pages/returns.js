// app/renderer/pages/returns.js
let _returnItems = [];
let _sales = [];
let _saleItems = [];

export async function render(root) {
  root.innerHTML = `
    <div class="card">
      <div class="form-container">
        <h2>Product Returns</h2>
        
        <div class="form-row">
          <div class="form-group">
            <label>Return Type</label>
            <select id="returnType">
              <option value="defective">Defective Product</option>
              <option value="expired">Expired</option>
              <option value="customer">Customer Return</option>
              <option value="overstock">Overstock</option>
            </select>
          </div>
          <div class="form-group">
            <label>Return Date</label>
            <input id="return_date" type="date" />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label>Sale Number</label>
            <input id="sale_number" type="number" placeholder="Enter Sale ID for return" />
          </div>
          <div class="form-group">
            <label>Return Reason</label>
            <select id="return_reason">
              <option value="defective">Defective Product</option>
              <option value="expired">Expired Medicine</option>
              <option value="customer_request">Customer Request</option>
              <option value="wrong_item">Wrong Item Sold</option>
              <option value="damaged">Damaged in Transit</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>
      </div>

      <!-- Sale Details Section -->
      <div id="sale_details" class="card" style="display: none; margin-top: 15px;">
        <h3>Sale Details</h3>
        <div id="sale_info"></div>
      </div>

      <!-- Sale Items Selection -->
      <div id="sale_items" class="card" style="display: none; margin-top: 15px;">
        <h3>Select Items to Return</h3>
        <div id="items_list"></div>
      </div>

      <!-- Return Summary -->
      <div id="return_summary" class="card" style="display: none; margin-top: 15px;">
        <h3>Return Summary</h3>
        <div id="return_items"></div>
        <div id="return_total" style="text-align: right; margin-top: 15px; padding: 15px; background: #f8f9fa; border-radius: 8px; font-weight: 600;"></div>
        
        <div class="form-actions" style="margin-top: 20px;">
          <button id="process_return" class="primary" style="display: none;">Process Return</button>
          <button id="clear_return" style="background: linear-gradient(135deg, #6c757d 0%, #5a6268 100%); color: white; border: none; border-radius: 8px; padding: 12px 15px; cursor: pointer; font-weight: 500;">Clear All</button>
        </div>
      </div>
    </div>

    <div class="card">
      <h2>Recent Returns</h2>
      <div id="recent_returns"></div>
    </div>
  `;

  // Set default date
  document.getElementById('return_date').value = new Date().toISOString().slice(0, 10);

  // Wire UI
  document.getElementById('sale_number').addEventListener('input', onSaleNumberChange);
  document.getElementById('process_return').onclick = onProcessReturn;
  document.getElementById('clear_return').onclick = onClearReturn;

  loadRecentReturns();
}

async function onSaleNumberChange() {
  const saleNumber = document.getElementById('sale_number').value;
  const saleDetails = document.getElementById('sale_details');
  const saleItems = document.getElementById('sale_items');
  const returnSummary = document.getElementById('return_summary');
  const processReturnBtn = document.getElementById('process_return');

  if (!saleNumber) {
    saleDetails.style.display = 'none';
    saleItems.style.display = 'none';
    returnSummary.style.display = 'none';
    processReturnBtn.style.display = 'none';
    return;
  }

  try {
    // Load sale details
    const sale = await window.api.sales.get(+saleNumber);
    if (!sale) {
      alert('Sale not found. Please check the sale number.');
      return;
    }

    // Display sale details
    document.getElementById('sale_info').innerHTML = `
      Sale #${sale.id} • Date: ${sale.date} • Total: ${fmtMoney(sale.total)}
    `;
    saleDetails.style.display = 'block';

    // Load sale items
    const items = await window.api.sales.getItems(+saleNumber);
    _saleItems = items;
    
    // Display items for selection
    const itemsList = document.getElementById('items_list');
    itemsList.innerHTML = items.map(item => `
      <div class="return-item" data-item-id="${item.id}">
        <div style="display: flex; align-items: center; gap: 10px; padding: 10px; border: 1px solid #dee2e6; border-radius: 8px; margin-bottom: 8px;">
          <input type="checkbox" id="item_${item.id}" onchange="toggleReturnItem(${item.id})" />
          <div style="flex: 1;">
            <strong>${escapeHtml(item.product_name)}</strong>
            <div style="color: #6c757d; font-size: 0.9em;">
              Qty Sold: ${item.qty} • Price: ${fmtMoney(item.price)} • Total: ${fmtMoney(item.qty * item.price)}
            </div>
          </div>
          <div>
            <label class="small">Return Qty:</label>
            <input type="number" min="1" max="${item.qty}" value="1" 
                   id="return_qty_${item.id}" 
                   onchange="updateReturnQty(${item.id})" 
                   style="width: 80px;" />
          </div>
        </div>
      </div>
    `).join('');

    saleItems.style.display = 'block';
    returnSummary.style.display = 'block';
    updateReturnSummary();

  } catch (error) {
    console.error('Error loading sale:', error);
    alert('Error loading sale details: ' + error.message);
  }
}

function toggleReturnItem(itemId) {
  const checkbox = document.getElementById(`item_${itemId}`);
  const qtyInput = document.getElementById(`return_qty_${itemId}`);
  
  if (checkbox.checked) {
    qtyInput.disabled = false;
    qtyInput.style.opacity = '1';
    } else {
    qtyInput.disabled = true;
    qtyInput.style.opacity = '0.5';
  }
  
  updateReturnSummary();
}

function updateReturnQty(itemId) {
  updateReturnSummary();
}

function updateReturnSummary() {
  const returnItems = document.getElementById('return_items');
  const returnTotal = document.getElementById('return_total');
  
  _returnItems = [];
  let totalRefund = 0;
  
  _saleItems.forEach(item => {
    const checkbox = document.getElementById(`item_${item.id}`);
    if (checkbox && checkbox.checked) {
      const returnQty = parseInt(document.getElementById(`return_qty_${item.id}`).value) || 0;
      if (returnQty > 0 && returnQty <= item.qty) {
        const refundAmount = returnQty * item.price;
        _returnItems.push({
          sale_item_id: item.id,
          product_id: item.product_id,
          product_name: item.product_name,
          qty_to_return: returnQty,
          price: item.price,
          refund_amount: refundAmount
        });
        totalRefund += refundAmount;
      }
    }
  });
  
  if (_returnItems.length > 0) {
    returnItems.innerHTML = `
      <table class="table">
        <thead>
          <tr>
            <th>Product</th>
            <th>Qty to Return</th>
            <th>Price</th>
            <th>Refund Amount</th>
          </tr>
        </thead>
        <tbody>
          ${_returnItems.map(item => `
            <tr>
              <td><strong>${escapeHtml(item.product_name)}</strong></td>
              <td>${item.qty_to_return}</td>
              <td>${fmtMoney(item.price)}</td>
              <td><strong>${fmtMoney(item.refund_amount)}</strong></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
    
    returnTotal.innerHTML = `
      <strong>Total Refund: ${fmtMoney(totalRefund)}</strong>
    `;
    
    document.getElementById('process_return').style.display = 'inline-block';
  } else {
    returnItems.innerHTML = '<p class="alert info">No items selected for return</p>';
    returnTotal.innerHTML = '';
    document.getElementById('process_return').style.display = 'none';
  }
  }

  async function onProcessReturn() {
  const saleNumber = document.getElementById('sale_number').value;
  const returnDate = document.getElementById('return_date').value;
  const returnReason = document.getElementById('return_reason').value;

  if (!saleNumber) return alert('Please enter a sale number.');
  if (!returnDate) return alert('Please select a return date.');
  if (!returnReason) return alert('Please select a return reason.');
  if (_returnItems.length === 0) return alert('Please select items to return.');

  const confirmMsg = `Confirm Return Processing:\n\n` +
    `Sale #${saleNumber}\n` +
    `Items: ${_returnItems.length}\n` +
    `Total Refund: ${fmtMoney(_returnItems.reduce((sum, item) => sum + item.refund_amount, 0))}\n\n` +
    `This will:\n` +
    `• Add returned items back to inventory\n` +
    `• Create a return record\n` +
    `• Process the refund\n\n` +
    `Proceed?`;

  if (!confirm(confirmMsg)) return;

  try {
    const payload = {
      sale_id: +saleNumber,
      return_date: returnDate,
      reason: returnReason,
      items: _returnItems.map(item => ({
        sale_item_id: item.sale_item_id,
        qty_to_return: item.qty_to_return
      }))
    };

    const result = await window.api.returns.create(payload);
    
    alert(`✅ Return processed successfully!\n\nReturn #${result.id}\nTotal Refund: ${fmtMoney(result.total_refund)}`);
    
    // Clear form
    onClearReturn();
    loadRecentReturns();
    
  } catch (error) {
    console.error('Return processing error:', error);
    alert('❌ Return processing failed: ' + error.message);
  }
}

function onClearReturn() {
  document.getElementById('sale_number').value = '';
  document.getElementById('return_date').value = new Date().toISOString().slice(0, 10);
  document.getElementById('return_reason').value = '';
  
  document.getElementById('sale_details').style.display = 'none';
  document.getElementById('sale_items').style.display = 'none';
  document.getElementById('return_summary').style.display = 'none';
  document.getElementById('process_return').style.display = 'none';
  
    _returnItems = [];
  _saleItems = [];
}

async function loadRecentReturns() {
  try {
    const returns = await window.api.returns.list();
    const recentReturns = document.getElementById('recent_returns');
    
    if (!returns || returns.length === 0) {
      recentReturns.innerHTML = '<p class="alert info">No recent returns found.</p>';
      return;
    }
    
    recentReturns.innerHTML = returns.map(ret => `
      <div style="border: 1px solid #dee2e6; border-radius: 8px; padding: 15px; margin-bottom: 10px;">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div>
            <strong>Return #${ret.id}</strong>
            <div style="color: #6c757d; font-size: 0.9em;">
              Sale #${ret.sale_id} • ${ret.return_date} • ${escapeHtml(ret.reason || 'No reason')}
            </div>
          </div>
          <div style="text-align: right;">
            <strong>${fmtMoney(ret.total_refund)}</strong>
          </div>
        </div>
      </div>
    `).join('');
    
  } catch (error) {
    console.error('Error loading recent returns:', error);
    document.getElementById('recent_returns').innerHTML = 
      `<div class="alert danger">Error loading recent returns: ${escapeHtml(error.message)}</div>`;
  }
}

// Helper functions
function val(sel) {
  return document.querySelector(sel)?.value?.trim() || '';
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

// Export functions for global access
window.toggleReturnItem = toggleReturnItem;
window.updateReturnQty = updateReturnQty;

export async function destroy() {}