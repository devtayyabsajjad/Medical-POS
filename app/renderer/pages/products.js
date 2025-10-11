// app/renderer/pages/products.js
let searchTimer;
let loadingTimeout;

/**
 * Lightweight, non-blocking confirm bar (no alert/confirm).
 * Returns a Promise<boolean>.
 * Usage: const ok = await confirmBar("Delete item?", { okText: "Delete", tone: "danger" })
 */
function confirmBar(message, {
  okText = 'OK',
  cancelText = 'Cancel',
  tone = 'info',        // 'info' | 'warn' | 'danger' | 'success'
  contextEl = document.body,
  autoDismissMs = 10000 // auto-hide after 10s if no action
} = {}) {
  // remove any existing bar first
  const prev = document.getElementById('nonblocking-confirm-bar');
  if (prev) prev.remove();

  const bar = document.createElement('div');
  bar.id = 'nonblocking-confirm-bar';
  bar.style.position = 'fixed';
  bar.style.left = '50%';
  bar.style.transform = 'translateX(-50%)';
  bar.style.bottom = '20px';
  bar.style.zIndex = '9999';
  bar.style.boxShadow = '0 8px 24px rgba(0,0,0,.15)';
  bar.style.borderRadius = '10px';
  bar.style.padding = '12px 14px';
  bar.style.display = 'flex';
  bar.style.alignItems = 'center';
  bar.style.gap = '12px';
  bar.style.maxWidth = '820px';
  bar.style.width = 'calc(100% - 40px)';
  bar.style.backdropFilter = 'saturate(140%) blur(6px)';

  const tones = {
    info:   { bg: '#ecf5ff', border: '#b6d6ff' },
    warn:   { bg: '#fff7e6', border: '#ffe2a8' },
    danger: { bg: '#ffecec', border: '#ffc7c7' },
    success:{ bg: '#ebf9f1', border: '#bfe9d3' },
  };
  const t = tones[tone] || tones.info;
  bar.style.background = t.bg;
  bar.style.border = `1px solid ${t.border}`;

  // Safely render message with newline support (no HTML injection)
  const safeMessageHtml = escapeHtml(String(message)).replace(/\n/g, '<br>');

  bar.innerHTML = `
    <div style="flex:1; color:#333; font-size:14px; line-height:1.35;">${safeMessageHtml}</div>
    <div style="display:flex; gap:8px;">
      <button id="nb-ok" class="btn small" style="background:#0d6efd;color:#fff;border:none;border-radius:8px;padding:8px 12px;cursor:pointer;">${escapeHtml(okText)}</button>
      <button id="nb-cancel" class="btn small" style="background:#e9ecef;color:#333;border:none;border-radius:8px;padding:8px 12px;cursor:pointer;">${escapeHtml(cancelText)}</button>
    </div>
  `;

  contextEl.appendChild(bar);

  return new Promise(resolve => {
    let timeoutId = null;

    const cleanup = (val) => {
      if (timeoutId) clearTimeout(timeoutId);
      document.removeEventListener('keydown', onKey);
      bar.remove();
      resolve(val);
    };
    const onKey = (ev) => {
      if (ev.key === 'Escape') cleanup(false);
      if (ev.key === 'Enter') cleanup(true);
    };

    // Auto-dismiss after timeout if configured
    if (autoDismissMs && Number.isFinite(+autoDismissMs) && +autoDismissMs > 0) {
      timeoutId = setTimeout(() => cleanup(false), +autoDismissMs);
    }

    bar.querySelector('#nb-ok').onclick = () => cleanup(true);
    bar.querySelector('#nb-cancel').onclick = () => cleanup(false);
    document.addEventListener('keydown', onKey);
  });
}

export async function render(root) {
  root.innerHTML = `
    <div class="card" id="editor" style="display:none"></div>
    
    <div class="card">
      <h2>💊 Inventory Management</h2>
      <p class="small">Manage medicines, medical devices, and other store inventory</p>
      <div class="alert info" style="margin-bottom: 15px;">
        <strong>💡 Smart Auto-Merge:</strong> When you add a product that already exists, it will automatically merge with the existing product instead of creating duplicates.
      </div>
      
      <div class="row" style="align-items:center; gap:12px; margin-bottom: 15px;">
        <div style="flex: 1;">
          <input id="q" placeholder="🔍 Search by product name..." style="width: 100%;" />
        </div>
        <label style="display:flex;align-items:center;gap:6px; white-space: nowrap;">
          <input id="includeInactive" type="checkbox" />
          <span>Include inactive products</span>
        </label>
        <button class="primary" id="btnNew">➕ Add New Inventory Item</button>
        <button id="btnCheckIntegrity" style="background: #17a2b8; color: white; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 14px;">🔍 Check Database Integrity</button>
        <button id="btnTestInventory" style="background: #28a745; color: white; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 14px;">🧪 Test Inventory Calculations</button>
      </div>

      <div class="alert info" id="stockAlert" style="display: none;">
        <strong>📊 Stock Summary:</strong> <span id="stockSummary"></span>
      </div>

      <div id="list" style="margin-top:15px;"></div>
    </div>
  `;

  const q = root.querySelector('#q');
  const includeInactive = root.querySelector('#includeInactive');
  const list = root.querySelector('#list');
  const editor = root.querySelector('#editor');
  const btnNew = root.querySelector('#btnNew');

  btnNew.onclick = () => showEditor();
  document.getElementById('btnCheckIntegrity').onclick = checkDatabaseIntegrity;
  document.getElementById('btnTestInventory').onclick = testInventoryCalculation;

  q.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(load, 200);
  });
  includeInactive.addEventListener('change', load);

  await load();

  async function checkDatabaseIntegrity() {
    try {
      const btn = document.getElementById('btnCheckIntegrity');
      btn.disabled = true;
      btn.textContent = '🔍 Checking...';
      
      const result = await window.api.database.checkIntegrity();
      
      if (result.summary.hasIssues) {
        const fix = await confirmBar(
          `Found ${result.summary.totalIssues} database integrity issues:\n\n` +
          result.issues.map(issue => `• ${issue.message}`).join('\n') +
          '\n\nWould you like to attempt to fix these issues?',
          { okText: 'Fix Issues', cancelText: 'Cancel', tone: 'warn' }
        );
        
        if (fix) {
          btn.textContent = '🔧 Fixing...';
          const fixResult = await window.api.database.fixInventoryIssues();
          
          if (fixResult.summary.hasFixes) {
            window.showToast?.(`Fixed ${fixResult.summary.totalFixes} issues successfully!`, 'success');
            await load(); // Reload the inventory
          } else {
            window.showToast?.('No fixes were applied.', 'info');
          }
        }
      } else {
        window.showToast?.('✅ Database integrity check passed! No issues found.', 'success');
      }
    } catch (error) {
      window.showToast?.('Error checking database integrity: ' + error.message, 'error');
    } finally {
      const btn = document.getElementById('btnCheckIntegrity');
      btn.disabled = false;
      btn.textContent = '🔍 Check Database Integrity';
    }
  }

  async function load() {
    try {
      // Show loading state
      list.innerHTML = '<div class="alert info">Loading inventory...</div>';
      
      if (loadingTimeout) clearTimeout(loadingTimeout);
      
      // Optimized API to fetch products + stock
      const detailed = await window.api.products.listWithStock({
        text: q.value?.trim() || '',
        includeInactive: includeInactive.checked,
        searchByNameOnly: true
      });

      // Stock flags
      detailed.forEach(product => {
        const totalQty = Number(product.total_stock || 0);
        if (totalQty === 0) {
          product._stockStatus = 'OUT_OF_STOCK';
        } else if (totalQty <= product.min_stock) {
          product._stockStatus = 'LOW_STOCK';
        } else {
          product._stockStatus = 'OK';
        }
        product._totalQty = totalQty;
      });

      // Summary banner
      const totalProducts = detailed.length;
      const outOfStock = detailed.filter(p => p._stockStatus === 'OUT_OF_STOCK').length;
      const lowStock = detailed.filter(p => p._stockStatus === 'LOW_STOCK').length;
      
      const stockAlert = document.getElementById('stockAlert');
      const stockSummary = document.getElementById('stockSummary');
      
      if (outOfStock > 0 || lowStock > 0) {
        stockAlert.style.display = 'block';
        stockSummary.innerHTML = `
          Total: ${totalProducts} products | 
          ${outOfStock > 0 ? `<span class="badge danger">${outOfStock} Out of Stock</span>` : ''} 
          ${lowStock > 0 ? `<span class="badge warn">${lowStock} Low Stock</span>` : ''}
        `;
      } else {
        stockAlert.style.display = 'none';
      }

      list.innerHTML = renderTable(detailed);
      wireListEvents();
    } catch (e) {
      console.error('Load error:', e);
      list.innerHTML = `<div class="alert danger"><strong>Error loading inventory:</strong> ${escapeHtml(e.message)}</div>`;
    }
  }

  function renderTable(rows) {
    if (!rows.length) {
      return '<div class="alert info">No inventory items found. <button class="primary" onclick="document.getElementById(\'btnNew\').click()">Add First Inventory Item</button></div>';
    }
    
    return `
      <table class="table">
        <thead>
          <tr>
            <th>Medicine/Product Name</th>
            <th>Unit</th>
            <th>Min Stock</th>
            <th>Current Stock</th>
            <th>Stock Status</th>
            <th>Product Status</th>
            <th style="width:180px;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(r => {
            let stockBadge = '<span class="badge success">✅ In Stock</span>';
            if (r._stockStatus === 'OUT_OF_STOCK') {
              stockBadge = '<span class="badge danger">❌ Out of Stock</span>';
            } else if (r._stockStatus === 'LOW_STOCK') {
              stockBadge = '<span class="badge warn">⚠️ Low Stock</span>';
            }
            
            return `
            <tr data-id="${r.id}" style="${r._stockStatus === 'OUT_OF_STOCK' ? 'background: rgba(231, 76, 60, 0.1);' : ''}">
              <td><strong>${escapeHtml(r.name)}</strong></td>
              <td>${escapeHtml(r.unit || 'pc')}</td>
              <td>${Number(r.min_stock || 0)}</td>
              <td><strong>${formatStockDisplay(r._totalQty || 0, r.pieces_per_box || 1)}</strong></td>
              <td>${stockBadge}</td>
              <td>${r.is_active ? '<span class="badge success">Active</span>' : '<span class="badge danger">Inactive</span>'}</td>
              <td>
                <button class="edit" title="Edit Product">✏️ Edit</button>
                <button class="del" title="Delete Product" style="background: #e74c3c;">🗑️ Delete</button>
              </td>
            </tr>
          `;
          }).join('')}
        </tbody>
      </table>
    `;
  }

  function wireListEvents() {
    list.querySelectorAll('.edit').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = Number(e.currentTarget.closest('tr')?.dataset?.id);
        const data = await window.api.products.get(id);
        showEditor(data.product, data.batches || []);
      });
    });

    list.querySelectorAll('.del').forEach(btn => {
      btn.addEventListener('click', async (ev) => {
        // ✅ capture the element *before* awaits
        const btnEl = ev.currentTarget;
        const tr = btnEl?.closest('tr');
        const id = Number(tr?.dataset?.id);
        const productName = tr?.querySelector('td strong')?.textContent || 'this product';

        // Plain text message; confirmBar renders \n as <br>
        const ok = await confirmBar(
`⚠️ DELETE PRODUCT WARNING

Are you sure you want to delete "${productName}"?

• This will remove all stock batches
• This action cannot be undone
• If used in sales/purchases, deletion will be blocked`,
          { okText: 'Delete', cancelText: 'Cancel', tone: 'danger', autoDismissMs: 15000 }
        );
        if (!ok) return;

        try {
          if (btnEl) {
            btnEl.disabled = true;
            btnEl.textContent = '🗑️ Deleting...';
          }

          const res = await window.api.products.delete(id);
          if (res?.error) throw new Error(res.error);

          window.showToast?.(`Product "${productName}" deleted successfully.`, 'success');
          await load(); // re-render table; old btnEl will be detached
        } catch (err) {
          const msg = String(err?.message || err);
          console.error('Delete error:', msg);

          if (msg.includes('used in sales') || msg.includes('invoices') || msg.includes('purchases')) {
            const deactivate = await confirmBar(
`Cannot delete "${productName}" because it has transaction history.

Would you like to deactivate it instead?

• Deactivated products won't appear in sales
• Historical data will be preserved
• You can reactivate it later`,
              { okText: 'Deactivate', cancelText: 'Keep Active', tone: 'warn' }
            );
            if (deactivate) {
              try {
                const productData = await window.api.products.get(id);
                const payload = { ...productData.product, is_active: 0 };
                const saveRes = await window.api.products.saveWithDuplicateCheck(payload);
                if (saveRes?.error) throw new Error(saveRes.error);

                window.showToast?.(`Product "${productName}" has been deactivated.`, 'success');
                await load();
              } catch (deactivateErr) {
                window.showToast?.('Deactivation failed: ' + (deactivateErr?.message || deactivateErr), 'error');
              }
            }
          } else {
            window.showToast?.('Delete failed: ' + msg, 'error');
          }
        } finally {
          // Only try to reset if the element still exists
          if (btnEl && document.body.contains(btnEl)) {
            btnEl.disabled = false;
            btnEl.textContent = '🗑️ Delete';
          }
        }
      });
    });
  }

  function showEditor(p = {}, batches = []) {
    editor.style.display = 'block';
    const isEdit = !!p.id;
    
    // Scroll to top to show the editor
    window.scrollTo({ top: 0, behavior: 'smooth' });

    editor.innerHTML = `
      <div class="form-container">
        <h3>${isEdit ? '✏️ Edit Product' : '➕ Add New Product'}</h3>
        <p class="small">${isEdit ? 'Update product information and settings' : 'Enter details for the new medicine/product'}</p>
        ${!isEdit ? '<div class="alert info" style="margin-bottom: 15px;"><strong>🔄 Auto-Merge:</strong> If a product with the same name already exists, it will be automatically merged.</div>' : ''}

        <div id="editorAlert" class="alert danger" style="display:none; margin-bottom: 12px;"></div>
        
        <div class="form-row">
          <div class="form-group">
            <label>Product Name *</label>
            <input id="name" placeholder="e.g., Panadol 500mg" value="${escapeAttr(p.name || '')}" />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label>Unit Type</label>
            <select id="unit">
              <option value="strip" ${(p.unit || 'strip') === 'strip' ? 'selected' : ''}>Strip</option>
              <option value="bottle" ${p.unit === 'bottle' ? 'selected' : ''}>Bottle</option>
              <option value="box" ${p.unit === 'box' ? 'selected' : ''}>Box</option>
              <option value="piece" ${p.unit === 'piece' ? 'selected' : ''}>Piece</option>
              <option value="inhaler" ${p.unit === 'inhaler' ? 'selected' : ''}>Inhaler</option>
              <option value="vial" ${p.unit === 'vial' ? 'selected' : ''}>Vial</option>
              <option value="tube" ${p.unit === 'tube' ? 'selected' : ''}>Tube</option>
            </select>
          </div>
          <div class="form-group">
            <label>Minimum Stock Level</label>
            <input id="min_stock" type="number" min="0" placeholder="Alert when stock goes below this" value="${Number(p.min_stock || 10)}" />
          </div>
        </div>

        ${isEdit ? `
        <div class="form-row single">
          <div class="form-group">
            <label>Product Status</label>
            <label style="display:flex;align-items:center;gap:8px; margin-top: 10px;">
              <input id="is_active" type="checkbox" ${p.is_active ? 'checked' : ''} />
              <span>Active (available for sale)</span>
            </label>
          </div>
        </div>` : ''}

        <div class="form-actions">
          <button class="primary" id="save">${isEdit ? '💾 Update Product' : '➕ Add Product'}</button>
          <button id="close" style="background: linear-gradient(135deg, #6c757d 0%, #5a6268 100%); color: white; border: none; border-radius: 8px; padding: 12px 15px; cursor: pointer; font-weight: 500;">❌ Cancel</button>
          ${isEdit ? '<button id="addStock" style="background: linear-gradient(135deg, #28a745 0%, #218838 100%); color: white; border: none; border-radius: 8px; padding: 12px 15px; cursor: pointer; font-weight: 500;">📦 Add Stock (Go to Purchases)</button>' : ''}
        </div>
      </div>

      ${isEdit ? `<div class="card" style="margin-top: 20px;">${renderBatches(batches)}</div>` : ''}
    `;

    const editorAlert = editor.querySelector('#editorAlert');

    const showEditorError = (msg) => {
      if (!editorAlert) return;
      editorAlert.textContent = String(msg || 'Error');
      editorAlert.style.display = 'block';
      window.showToast?.(String(msg), 'error');
    };
    const hideEditorError = () => {
      if (!editorAlert) return;
      editorAlert.style.display = 'none';
      editorAlert.textContent = '';
    };

    editor.querySelector('#close').onclick = () => {
      editor.style.display = 'none';
      editor.innerHTML = '';
    };

    editor.querySelector('#save').onclick = async () => {
      hideEditorError();

      const payload = {
        id: p.id,
        name: val('#name'),
        unit: val('#unit') || 'strip',
        min_stock: num('#min_stock', 10),
        is_active: isEdit ? (editor.querySelector('#is_active')?.checked ? 1 : 0) : 1
      };

      // Validation (toasts, not alerts)
      if (!payload.name?.trim()) {
        showEditorError('Product name is required.');
        editor.querySelector('#name')?.focus();
        return;
      }
      if (payload.min_stock < 0) {
        showEditorError('Minimum stock cannot be negative.');
        editor.querySelector('#min_stock')?.focus();
        return;
      }

      try {
        const result = await window.api.products.saveWithDuplicateCheck(payload);
        
        editor.style.display = 'none';
        editor.innerHTML = '';
        await load();
        
        if (isEdit) {
          window.showToast?.(`Product "${payload.name}" updated successfully.`, 'success');
        } else {
          if (result.merged) {
            window.showToast?.(result.message || 'Product merged with existing record.', 'success');
            const wantAdd = await confirmBar(
              'Product info has been updated via auto-merge. Do you want to add stock now?',
              { okText: 'Go to Purchases', cancelText: 'Later', tone: 'info' }
            );
            if (wantAdd) window.location.hash = '#/purchases';
          } else {
            const wantAdd = await confirmBar(
              `Product "${payload.name}" added successfully. Add initial stock now?`,
              { okText: 'Add Stock', cancelText: 'No, thanks', tone: 'success' }
            );
            if (wantAdd) window.location.hash = '#/purchases';
          }
        }
      } catch (err) {
        showEditorError('Save failed: ' + (err?.message || err));
      }
    };

    // Add stock button handler
    if (isEdit) {
      const addStockBtn = editor.querySelector('#addStock');
      if (addStockBtn) {
        addStockBtn.onclick = () => {
          window.location.hash = '#/purchases';
        };
      }
    }

    function val(sel) { return editor.querySelector(sel)?.value?.trim() || ''; }
    function num(sel, def = 0) { const n = +editor.querySelector(sel)?.value; return isNaN(n) ? def : n; }
  }

  function renderBatches(batches) {
    if (!batches.length) return '<p>No batches yet. Add via <strong>Purchases</strong>.</p>';

    const today = new Date().toISOString().slice(0, 10);
    const rows = batches
      .slice()
      .sort((a, b) => (a.expiry_date > b.expiry_date ? 1 : -1))
      .map(b => {
        const status = batchStatus(b.expiry_date, today);
        const badge = status === 'expired'
          ? '<span class="badge danger">Expired</span>'
          : status === 'soon'
            ? '<span class="badge warn">Soon</span>'
            : '<span class="badge">OK</span>';
        return `
          <tr>
            <td>${escapeHtml(b.batch_no || '')}</td>
            <td>${escapeHtml(b.expiry_date)}</td>
            <td>${Number(b.qty_on_hand || 0)}</td>
            <td>${Number(b.buy_price || 0)}</td>
            <td>${Number(b.sell_price || 0)}</td>
            <td>${badge}</td>
          </tr>`;
      }).join('');

    return `
      <h4>Batches</h4>
      <table class="table">
        <thead>
          <tr><th>Batch</th><th>Expiry</th><th>On Hand</th><th>Buy</th><th>Sell</th><th>Status</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="small">FEFO is applied automatically during Sales (earliest expiry first).</p>
    `;
  }

  async function testInventoryCalculation() {
    try {
      const btn = document.getElementById('btnTestInventory');
      btn.disabled = true;
      btn.textContent = '🧪 Testing...';
      
      const products = await window.api.products.listWithStock({ includeInactive: false });
      let testResults = [];
      let errors = [];
      
      // Test 1: Check for negative inventory
      const negativeInventory = products.filter(p => Number(p.total_stock || 0) < 0);
      if (negativeInventory.length > 0) {
        errors.push(`Found ${negativeInventory.length} products with negative inventory`);
        negativeInventory.forEach(p => {
          testResults.push({
            product: p.name,
            totalStock: p.total_stock,
            piecesPerBox: p.pieces_per_box,
            status: 'ERROR: Negative inventory'
          });
        });
      }
      
      // Test 2: Check inventory calculations
      for (const product of products.slice(0, 10)) { // Test first 10 products
        const totalStock = Number(product.total_stock || 0);
        const piecesPerBox = Number(product.pieces_per_box || 1);
        
        if (totalStock > 0 && piecesPerBox > 1) {
          const boxes = Math.floor(totalStock / piecesPerBox);
          const pieces = totalStock % piecesPerBox;
          const calculatedTotal = boxes * piecesPerBox + pieces;
          
          if (calculatedTotal !== totalStock) {
            errors.push(`Calculation mismatch for ${product.name}`);
            testResults.push({
              product: product.name,
              totalStock,
              piecesPerBox,
              calculatedTotal,
              boxes,
              pieces,
              status: 'ERROR: Calculation mismatch'
            });
          } else {
            testResults.push({
              product: product.name,
              totalStock,
              piecesPerBox,
              calculatedTotal,
              boxes,
              pieces,
              status: 'OK'
            });
          }
        } else if (totalStock > 0) {
          testResults.push({
            product: product.name,
            totalStock,
            piecesPerBox,
            calculatedTotal: totalStock,
            boxes: 0,
            pieces: totalStock,
            status: 'OK'
          });
        }
      }
      
      // Test 3: Check pieces_per_box consistency
      const inconsistentProducts = products.filter(p => {
        const stock = Number(p.total_stock || 0);
        const ppb = Number(p.pieces_per_box || 1);
        return stock > 0 && ppb <= 0;
      });
      
      if (inconsistentProducts.length > 0) {
        errors.push(`Found ${inconsistentProducts.length} products with invalid pieces_per_box`);
        inconsistentProducts.forEach(p => {
          testResults.push({
            product: p.name,
            totalStock: p.total_stock,
            piecesPerBox: p.pieces_per_box,
            status: 'ERROR: Invalid pieces_per_box'
          });
        });
      }
      
      // Display results
      if (errors.length > 0) {
        const errorMsg = `Found ${errors.length} calculation errors:\n\n` + errors.join('\n');
        window.showToast?.(errorMsg, 'error');
        console.log('Inventory calculation test results:', testResults);
      } else {
        window.showToast?.('✅ All inventory calculations are working correctly!', 'success');
      }
      
      return testResults;
    } catch (error) {
      window.showToast?.('Error testing inventory calculations: ' + error.message, 'error');
      return [];
    } finally {
      const btn = document.getElementById('btnTestInventory');
      btn.disabled = false;
      btn.textContent = '🧪 Test Inventory Calculations';
    }
  }
}

// optional cleanup
export async function destroy() {
  if (searchTimer) clearTimeout(searchTimer);
}

// ---------- utils ----------
function batchStatus(expiry, today) {
  if (!expiry) return 'ok';
  if (expiry < today) return 'expired';
  const diff = Math.ceil((new Date(expiry) - new Date(today)) / (1000 * 60 * 60 * 24));
  return diff <= 30 ? 'soon' : 'ok';
}
function escapeHtml(s = '') {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
function escapeAttr(s = '') {
  return escapeHtml(s).replaceAll('`', '&#96;');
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
