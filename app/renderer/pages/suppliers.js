// app/renderer/pages/suppliers.js
let searchTimer = null;

export async function render(root) {
  root.innerHTML = `
    <div class="card" id="editor" style="display:none;"></div>
    
    <div class="card">
      <h2>🏢 Supplier Management</h2>
      <p class="small">Manage pharmaceutical suppliers and distributors</p>

      <div class="row" style="gap:12px;align-items:center; margin-bottom: 15px;">
        <div style="flex: 1;">
          <input id="s_q" placeholder="🔍 Search suppliers by name, contact, or phone..." style="width: 100%;" />
        </div>
        <button class="primary" id="btnNew">➕ Add New Supplier</button>
      </div>

      <div class="alert info" style="margin-bottom: 15px;">
        <strong>💡 Tip:</strong> Maintain accurate supplier information for efficient procurement and communication.
      </div>

      <div id="list" style="margin-top:15px;"></div>
    </div>
  `;

  const q = root.querySelector('#s_q');
  const list = root.querySelector('#list');
  const editor = root.querySelector('#editor');

  root.querySelector('#btnNew').onclick = () => showEditor();

  q.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(load, 300);
  });

  await load();

  async function load() {
    try {
      const rows = (await window.api.suppliers.list()) || [];
      const term = normalize(q.value);
      const filtered = term
        ? rows.filter(r =>
            [r.name, r.contact, r.phone]
              .filter(Boolean)
              .some(v => normalize(v).includes(term))
          )
        : rows;

      list.innerHTML = renderTable(filtered);
      wireList();
    } catch (e) {
      console.error('Suppliers load error:', e);
      list.innerHTML = `<div class="alert danger"><strong>Failed to load suppliers:</strong> ${escapeHtml(e.message || 'Unknown error')}</div>`;
    }
  }

  function renderTable(rows) {
    if (!rows.length) return '<div class="alert info">No suppliers found. <button class="primary" onclick="document.getElementById(\'btnNew\').click()">Add First Supplier</button></div>';
    
    return `
      <table class="table">
        <thead>
          <tr>
            <th>Supplier ID</th>
            <th>Company Name</th>
            <th>Contact Person</th>
            <th>Phone Number</th>
            <th style="width:220px;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(r => `
            <tr data-id="${r.id}">
              <td><strong>#${r.id}</strong></td>
              <td><strong>${escapeHtml(r.name)}</strong></td>
              <td>${escapeHtml(r.contact || 'N/A')}</td>
              <td>${escapeHtml(r.phone || 'N/A')}</td>
              <td>
                <div class="action-stack" data-mode="normal">
                  <div class="row-normal">
                    <button class="edit" title="Edit Supplier">✏️ Edit</button>
                    <button class="del" title="Delete Supplier" style="background: #e74c3c;">🗑️ Delete</button>
                  </div>
                  <div class="row-confirm" style="display:none; gap:6px;">
                    <span class="small" style="font-weight:600;">Confirm delete?</span>
                    <button class="confirm-yes" style="background:#e74c3c;">Yes</button>
                    <button class="confirm-no">No</button>
                  </div>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  function wireList() {
    // Edit
    list.querySelectorAll('.edit').forEach(btn => {
      btn.onclick = (e) => {
        const id = +e.currentTarget.closest('tr').dataset.id;
        const row = grabRow(id);
        if (!row) return;
        showEditor(row);
      };
    });

    // Non-blocking inline delete confirm
    list.querySelectorAll('.del').forEach(btn => {
      btn.onclick = (e) => {
        const stack = e.currentTarget.closest('.action-stack');
        if (!stack) return;
        stack.querySelector('.row-normal').style.display = 'none';
        stack.querySelector('.row-confirm').style.display = 'flex';
      };
    });
    list.querySelectorAll('.confirm-no').forEach(btn => {
      btn.onclick = (e) => {
        const stack = e.currentTarget.closest('.action-stack');
        if (!stack) return;
        stack.querySelector('.row-normal').style.display = 'flex';
        stack.querySelector('.row-confirm').style.display = 'none';
      };
    });
    list.querySelectorAll('.confirm-yes').forEach(btn => {
      btn.onclick = async (e) => {
        const tr = e.currentTarget.closest('tr');
        const id = +tr.dataset.id;
        const supplierName = tr.querySelector('td:nth-child(2) strong')?.textContent || 'this supplier';
        const stack = e.currentTarget.closest('.action-stack');
        try {
          stack.querySelector('.row-confirm').style.opacity = '0.6';
          stack.querySelector('.row-confirm').style.pointerEvents = 'none';

          await window.api.suppliers.delete(id);
          window.showToast?.(`Supplier "${supplierName}" deleted successfully.`, 'success');
          await load();
        } catch (err) {
          console.error('Delete error:', err);
          if (String(err.message || '').includes('used in purchase transactions')) {
            window.showToast?.(`Cannot delete "${supplierName}" due to purchase history. Keep for audit.`, 'warn');
          } else {
            window.showToast?.('Delete failed: ' + err.message, 'error');
          }
          // Reset confirm UI on failure
          stack.querySelector('.row-normal').style.display = 'flex';
          stack.querySelector('.row-confirm').style.display = 'none';
          stack.querySelector('.row-confirm').style.opacity = '1';
          stack.querySelector('.row-confirm').style.pointerEvents = '';
        }
      };
    });
  }

  function grabRow(id) {
    // Pull current values from the table row (avoids extra IPC)
    const tr = list.querySelector(`tr[data-id="${id}"]`);
    if (!tr) return null;
    const tds = tr.querySelectorAll('td');
    return {
      id,
      name: tds[1].textContent.trim(),
      contact: tds[2].textContent.trim(),
      phone: tds[3].textContent.trim()
    };
  }

  function showEditor(s = {}) {
    editor.style.display = 'block';
    const isEdit = !!s.id;
    
    // Scroll to top to show the editor
    window.scrollTo({ top: 0, behavior: 'smooth' });

    editor.innerHTML = `
      <h3>${isEdit ? '✏️ Edit Supplier' : '➕ Add New Supplier'}</h3>
      <p class="small">${isEdit ? 'Update supplier information and contact details' : 'Enter details for the new pharmaceutical supplier'}</p>
      
      <div class="row" style="gap: 20px;">
        <div class="col">
          <label>Company Name *</label>
          <input id="name" placeholder="e.g., Pharmazone Medical Supplies" value="${escapeAttr(s.name || '')}" />
        </div>
        <div class="col">
          <label>Contact Person</label>
          <input id="contact" placeholder="e.g., Ahmed Khan" value="${escapeAttr(s.contact || '')}" />
        </div>
      </div>

      <div class="row" style="gap: 20px;">
        <div class="col">
          <label>Phone Number</label>
          <input id="phone" placeholder="e.g., 042-3456789" value="${escapeAttr(s.phone || '')}" />
          <div class="small">Include country/city code for better contact</div>
        </div>
      </div>

      <div class="row" style="gap:12px; margin-top: 25px;">
        <button class="primary" id="save">${isEdit ? '💾 Update Supplier' : '➕ Add Supplier'}</button>
        <button id="close" style="background: linear-gradient(135deg, #6c757d 0%, #5a6268 100%); color: white; border: none; border-radius: 8px; padding: 12px 15px; cursor: pointer; font-weight: 500;">❌ Cancel</button>
        ${isEdit ? '<button id="createPO" style="background: linear-gradient(135deg, #17a2b8 0%, #138496 100%); color: white; border: none; border-radius: 8px; padding: 12px 15px; cursor: pointer; font-weight: 500;">📋 Create Purchase Order</button>' : ''}
      </div>
    `;

    // Focus first input for faster entry
    setTimeout(() => editor.querySelector('#name')?.focus(), 0);

    editor.querySelector('#close').onclick = () => {
      editor.style.display = 'none';
      editor.innerHTML = '';
    };

    editor.querySelector('#save').onclick = async () => {
      const payload = {
        id: s.id,
        name: (val('#name') || '').trim(),
        contact: (val('#contact') || '').trim(),
        phone: (val('#phone') || '').trim()
      };

      // Validation (no blocking dialogs)
      if (!payload.name) { window.showToast?.('Company name is required.', 'warn'); return; }
      if (payload.phone && !isPhone(payload.phone)) { window.showToast?.('Please enter a valid phone number.', 'warn'); return; }

      try {
        await window.api.suppliers.save(payload);
        editor.style.display = 'none';
        editor.innerHTML = '';
        await load();
        
        window.showToast?.(`Supplier "${payload.name}" ${isEdit ? 'updated' : 'added'} successfully.`, 'success');
      } catch (err) {
        window.showToast?.('Save failed: ' + err.message, 'error');
      }
    };

    // Create PO button handler
    if (isEdit) {
      const createPOBtn = editor.querySelector('#createPO');
      if (createPOBtn) {
        createPOBtn.onclick = () => { window.location.hash = '#/purchases'; };
      }
    }
  }
}

export async function destroy() {
  if (searchTimer) clearTimeout(searchTimer);
}

// ---------- utils ----------
function val(sel) { return document.querySelector(sel)?.value?.trim() || ''; }
function normalize(s=''){ return String(s).toLowerCase().replace(/\s+/g,' ').trim(); }
function escapeHtml(s=''){
  return String(s)
    .replaceAll('&','&amp;')
    .replaceAll('<','&lt;')
    .replaceAll('>','&gt;')
    .replaceAll('"','&quot;')
    .replaceAll("'",'&#39;');
}
function escapeAttr(s=''){ return escapeHtml(s).replaceAll('`','&#96;'); }
// allow digits, +, (), -, spaces; min 5 chars; at least one digit
function isPhone(p){ return /^(?=.*\d)[0-9+()\-\s]{5,}$/.test(String(p || '')); }
