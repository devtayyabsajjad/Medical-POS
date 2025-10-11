// app/renderer/pages/settings.js
export async function render(root) {
  const s = await window.api.settings.get();

  root.innerHTML = `
    <div class="card">
      <div class="form-container">
        <h2>🏪 Medical Store Settings</h2>
        <p style="color: #666; margin-bottom: 20px;">Configure your store information for receipts and system settings.</p>

        <div class="form-row">
          <div class="form-group">
            <label>Store Name *</label>
            <input id="store_name" placeholder="Al Sadiq Medical Store" value="${escapeAttr(s?.store_name || 'Al Sadiq Medical Store')}" />
          </div>
          <div class="form-group">
            <label>Phone Number</label>
            <input id="phone" placeholder="03216939589" value="${escapeAttr(s?.phone || '03216939589')}" />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label>Complete Address</label>
            <textarea id="address" placeholder="SHOP NO. 05, ARAY WALA CHOWK, MARKET NEAR UBL BANK, HARAPPA" rows="3">${escapeAttr(s?.address || 'SHOP NO. 05, ARAY WALA CHOWK, MARKET NEAR UBL BANK, HARAPPA')}</textarea>
          </div>
          <div class="form-group">
            <label>License Number</label>
            <input id="license" placeholder="02-367-0154-124755M" value="${escapeAttr(s?.license || '02-367-0154-124755M')}" />
          </div>
        </div>

        <div class="form-actions">
          <button class="primary" id="save">💾 Save Settings</button>
          <span id="save_state" style="color:#666; margin-left: 15px;"></span>
        </div>
      </div>
    </div>

    <div class="card" style="background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%); border: 2px dashed #007bff;">
      <h3 style="display: flex; align-items: center; gap: 8px; margin-bottom: 15px;">
        🖨️ Receipt Preview
        <span style="font-size: 0.8em; background: #007bff; color: white; padding: 3px 8px; border-radius: 12px;">Live Preview</span>
      </h3>
      <div id="receipt_preview" style="font-family: monospace; font-size: 12px; background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); border: 1px solid #dee2e6;">
        <div style="text-align: center; font-weight: bold; font-size: 14px; border-bottom: 1px solid #ccc; padding-bottom: 5px;">${escapeAttr(s?.store_name || 'Al Sadiq Medical Store')}</div>
        <div style="text-align: center; font-size: 11px; margin-top: 5px;">${escapeAttr(s?.address || 'SHOP NO. 05, ARAY WALA CHOWK, MARKET NEAR UBL BANK, HARAPPA')}</div>
        <div style="text-align: center; font-size: 11px;">Phone # ${escapeAttr(s?.phone || '03216939589')}</div>
        <div style="text-align: center; font-size: 11px;">Lic # ${escapeAttr(s?.license || '02-367-0154-124755M')}</div>
        <div style="text-align: center; font-size: 10px; margin-top: 10px; color: #666; border-top: 1px solid #ccc; padding-top: 5px;">This is how your store info will appear on receipts</div>
      </div>
    </div>
  `;

  // Live preview update
  function updatePreview() {
    const preview = document.getElementById('receipt_preview');
    const storeName = get('#store_name') || 'Al Sadiq Medical Store';
    const address = get('#address') || 'SHOP NO. 05, ARAY WALA CHOWK, MARKET NEAR UBL BANK, HARAPPA';
    const phone = get('#phone') || '03216939589';
    const license = get('#license') || '02-367-0154-124755M';
    
    preview.innerHTML = `
      <div style="text-align: center; font-weight: bold; font-size: 14px; border-bottom: 1px solid #ccc; padding-bottom: 5px;">${escapeAttr(storeName)}</div>
      <div style="text-align: center; font-size: 11px; margin-top: 5px;">${escapeAttr(address)}</div>
      <div style="text-align: center; font-size: 11px;">Phone # ${escapeAttr(phone)}</div>
      <div style="text-align: center; font-size: 11px;">Lic # ${escapeAttr(license)}</div>
      <div style="text-align: center; font-size: 10px; margin-top: 10px; color: #666; border-top: 1px solid #ccc; padding-top: 5px;">This is how your store info will appear on receipts</div>
    `;
  }

  // Add live preview updates
  ['store_name', 'address', 'phone', 'license'].forEach(id => {
    document.getElementById(id).addEventListener('input', updatePreview);
  });

  document.getElementById('save').onclick = async () => {
    const btn = document.getElementById('save');
    const state = document.getElementById('save_state');

    const store_name = get('#store_name').trim();
    const address = get('#address').trim();
    const phone = get('#phone').trim();
    const license = get('#license').trim();
    const currency = 'PKR'; // Always PKR

    if (!store_name) {
      alert('Store name is required.');
      return;
    }

    const payload = { store_name, address, phone, currency, license };

    try {
      btn.disabled = true;
      state.textContent = 'Saving…';
      await window.api.settings.save(payload);
      state.innerHTML = '<span style="color: #27ae60;">✅ Settings saved successfully!</span>';
      setTimeout(() => (state.textContent = ''), 3000);
    } catch (e) {
      state.innerHTML = '';
      alert('Save failed: ' + e.message);
    } finally {
      btn.disabled = false;
    }
  };
}

export async function destroy() { /* no timers */ }

// ---- helpers ----
function get(sel){ return document.querySelector(sel)?.value ?? ''; }
function escapeAttr(s=''){
  return String(s)
    .replaceAll('&','&amp;')
    .replaceAll('<','&lt;')
    .replaceAll('>','&gt;')
    .replaceAll('"','&quot;')
    .replaceAll("'", '&#39;');
}