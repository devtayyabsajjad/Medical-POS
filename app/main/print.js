const { BrowserWindow } = require('electron');
const { getDb } = require('./db');

function getInvoice(invoice_id) {
  const db = getDb();
  const inv = db.prepare(`SELECT * FROM invoices WHERE id=?`).get(invoice_id);
  if (!inv) throw new Error('Invoice not found');
  const items = db.prepare(`SELECT * FROM invoice_items WHERE invoice_id=?`).all(invoice_id);
  return { inv, items };
}

// Fetch a purchase with items and supplier (for printing Purchase Order/Receipt)
function getPurchase(purchase_id) {
  const db = getDb();
  const pur = db.prepare(`
    SELECT p.*, s.name AS supplier_name
    FROM purchases p
    LEFT JOIN suppliers s ON s.id = p.supplier_id
    WHERE p.id=?
  `).get(purchase_id);
  if (!pur) throw new Error('Purchase not found');
  const items = db.prepare(`
    SELECT pi.*, pr.name AS product_name
    FROM purchase_items pi
    JOIN products pr ON pr.id = pi.product_id
    WHERE pi.purchase_id=?
    ORDER BY pi.id
  `).all(purchase_id);
  return { pur, items };
}

function receiptHTML({ inv, items }, { store }) {
  // store comes from Settings (fallback hard-coded)
  const s = store || {
    store_name: 'Al Sadiq Medical Store',
    address: 'SHOP NO. 05, ARAY WALA CHOWK, MARKET NEAR UBL BANK, HARAPPA',
    phone: '03216939589',
    license: '02-367-0154-124755M'
  };

  const styles80 = `
    <style>
      *{font-family: 'Courier New', Courier, monospace; margin:0; padding:0;}
      body{ margin:0; padding:10px; font-size:11px; line-height:1.35; background:#fff; }
      .ticket{ border:1px dashed #bbb; border-radius:8px; padding:12px; }
      .center{ text-align:center; }
      .left{ text-align:left; }
      .right{ text-align:right; }
      .bold{ font-weight:bold; }
      .large{ font-size:16px; letter-spacing:0.5px; }
      .small{ font-size:10px; }
      .muted{ color:#555; }
      .row{ display:flex; justify-content:space-between; gap:8px; }
      .sep{ border-top:1px dashed #bbb; margin:8px 0; }
      .items{ width:100%; border-collapse:collapse; table-layout:fixed; }
      .items thead th{
        font-size:10px; text-align:left; padding:4px 2px; border-bottom:1px solid #bbb; font-weight:bold;
      }
      .items tbody td{ font-size:10px; padding:4px 2px; border-bottom:1px dotted #ddd; }
      .items thead th:nth-child(1){ width:55%; }
      .items thead th:nth-child(2){ width:15%; text-align:center; }
      .items thead th:nth-child(3){ width:15%; text-align:right; }
      .items thead th:nth-child(4){ width:15%; text-align:right; }
      .items tbody td:nth-child(2){ text-align:center; }
      .items tbody td:nth-child(3),
      .items tbody td:nth-child(4){ text-align:right; }
      .totals{ margin-top:6px; }
      .totals-row{ display:flex; justify-content:space-between; padding:2px 0; }
      .mt8{ margin-top:8px; }
      .footer{ margin-top:10px; padding-top:6px; border-top:1px dashed #bbb; }
      .note{ margin-top:8px; font-size:10px; text-align:center; }
    </style>
  `;

  function formatMoney(n){
    try { return Number(n || 0).toLocaleString('en-PK', { minimumFractionDigits:2, maximumFractionDigits:2 }); }
    catch { return (Number(n||0)).toFixed(2); }
  }

  const rows = items.map(i => `
    <tr>
      <td class="left">${i.name}</td>
      <td class="center">${i.qty}</td>
      <td class="right">${formatMoney(i.unit_price)}</td>
      <td class="right">${formatMoney(i.line_total)}</td>
    </tr>
  `).join('');

  // Date/ID info
  const invDate = inv.datetime ? new Date(inv.datetime) : new Date();
  const dateStr = invDate.toLocaleDateString('en-GB');
  const timeStr = invDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const invoiceNumber = (function(){
    if (inv.invoice_no) return String(inv.invoice_no).replace(/[^0-9]/g,'');
    return String(inv.id || '').padStart(10, '0');
  })();
  // Extract Sale ID (we add "Sale #<id>" to invoice notes when creating)
  const saleIdMatch = /Sale\s*#(\d+)/i.exec(inv.notes || '');
  const saleId = saleIdMatch ? saleIdMatch[1] : null;

  // Totals + cash details
  const subtotal = Number(inv.subtotal || 0);
  const discount = Number(inv.discount || 0);
  const total = Number(inv.total || (subtotal - discount));
  const cash = Number(inv.cash_received || 0);
  const showCash = cash > 0;
  const change = showCash ? Math.max(0, cash - total) : 0;

  // Total items = SUM of quantities (not just lines)
  const totalItemsQty = items.reduce((acc, it) => acc + Number(it.qty || 0), 0);

  return `
  <html>
  <head>
    <meta charset="utf-8"/>
    ${styles80}
  </head>
  <body>
    <div class="ticket">
      <!-- Header -->
      <div class="center bold large">${s.store_name}</div>
      <div class="center small muted">${s.address}</div>
      <div class="center small muted">Phone # ${s.phone}</div>
      ${s.license ? `<div class="center small muted">Lic # ${s.license}</div>` : ''}

      <!-- Meta -->
      <div class="row small" style="margin-top:6px;">
        <div><span class="bold">No.</span> ${invoiceNumber}</div>
        <div>${dateStr} ${timeStr}</div>
      </div>
      ${saleId ? `<div class="small"><span class="bold">Sale ID:</span> ${saleId}</div>` : ''}
      <div class="small"><span class="bold">M/s:</span> CASH SALES-WALKING CUSTOMER</div>

      <div class="sep"></div>

      <!-- Items -->
      <table class="items">
        <thead>
          <tr>
            <th>Item Name</th>
            <th>Qty</th>
            <th>Price</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>

      <div class="mt8 small"><span class="bold">Total Items:</span> ${totalItemsQty}</div>

      <!-- Totals -->
      <div class="totals">
        <div class="totals-row small"><span class="bold">Gross Total:</span><span class="bold">${formatMoney(subtotal)}</span></div>
        ${discount > 0 ? `<div class="totals-row small"><span>Discount:</span><span>${formatMoney(discount)}</span></div>` : ''}
        <div class="totals-row small"><span class="bold">Net Total:</span><span class="bold">${formatMoney(total)}</span></div>
        ${showCash ? `
          <div class="totals-row small"><span class="bold">Cash Received:</span><span class="bold">${formatMoney(cash)}</span></div>
          <div class="totals-row small"><span class="bold">Change:</span><span class="bold">${formatMoney(change)}</span></div>
        ` : ''}
      </div>

      <!-- Footer -->
      <div class="footer">
        <div class="center small">Returns and Refunds are according to</div>
        <div class="center small">company Terms and policy</div>
        <div class="note">(Computer Software developed by Al Sadiq Medical Store)</div>
        <div class="center small">Ph ${s.phone}</div>
      </div>
    </div>
  </body>
  </html>`;
}

async function printInvoiceById(invoice_id, { printerName=null, silent=false, paperSize='80mm' } = {}) {
  const data = getInvoice(invoice_id);
  
  // Get store settings for the receipt
  let store = null;
  try {
    const db = getDb();
    store = db.prepare('SELECT * FROM settings WHERE id=1').get();
  } catch (e) {
    console.warn('Could not load store settings:', e.message);
  }

  const win = new BrowserWindow({
    show: false,
    webPreferences: { offscreen: true }
  });

  const html = receiptHTML(data, { store });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));

  return new Promise((resolve, reject) => {
    win.webContents.on('did-finish-load', () => {
      // Choose page size (thermal/A4)
      const opts = {
        silent,
        printBackground: true,
        deviceName: printerName || undefined,
        margins: { marginType: 'none' }
      };
      if (paperSize === '80mm') {
        // Let printer driver handle width; content is narrow.
      }
      win.webContents.print(opts, (success, failureReason) => {
        try { win.close(); } catch {}
        if (!success) return reject(new Error(failureReason || 'Print failed'));
        resolve({ ok: true });
      });
    });
  });
}

module.exports = { printInvoiceById };

// -------- Purchase print (Purchase Order / Goods Received) --------
function purchaseHTML({ pur, items }, { store }) {
  const s = store || {
    store_name: 'Al Sadiq Medical Store',
    address: 'SHOP NO. 05, ARAY WALA CHOWK, MARKET NEAR UBL BANK, HARAPPA',
    phone: '03216939589',
    license: '02-367-0154-124755M'
  };

  const styles = `
    <style>
      *{font-family:'Courier New',Courier,monospace;margin:0;padding:0}
      body{margin:0;padding:10px;font-size:11px;line-height:1.35;background:#fff}
      .ticket{border:1px dashed #bbb;border-radius:8px;padding:12px}
      .center{text-align:center}.small{font-size:10px}.bold{font-weight:bold}
      .sep{border-top:1px dashed #bbb;margin:8px 0}
      table{width:100%;border-collapse:collapse}
      thead th{font-size:10px;text-align:left;padding:4px 2px;border-bottom:1px solid #bbb;font-weight:bold}
      tbody td{font-size:10px;padding:4px 2px;border-bottom:1px dotted #ddd}
      .row{display:flex;justify-content:space-between}
      .totals{margin-top:6px}
      .trow{display:flex;justify-content:space-between;padding:2px 0}
    </style>
  `;

  function money(n){ try{return Number(n||0).toFixed(2)}catch{return (n||0)+''} }
  const rows = items.map(i=>`
    <tr>
      <td>${i.product_name}</td>
      <td class="right">${i.qty}</td>
      <td class="right">${money(i.buy_price)}</td>
      <td class="right">${money(i.qty * i.buy_price)}</td>
    </tr>
  `).join('');

  return `
  <html><head><meta charset="utf-8"/>${styles}</head><body>
    <div class="ticket">
      <div class="center bold">${s.store_name}</div>
      <div class="center small">${s.address}</div>
      <div class="center small">Phone # ${s.phone}</div>
      <div class="sep"></div>
      <div class="small"><span class="bold">Purchase #${pur.id}</span> • ${pur.date || ''}</div>
      <div class="small"><span class="bold">Supplier:</span> ${pur.supplier_name || 'N/A'}</div>
      <div class="sep"></div>
      <table>
        <thead><tr><th>Item</th><th class="right">Qty</th><th class="right">Buy</th><th class="right">Total</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="totals">
        <div class="trow small"><span class="bold">Total:</span><span class="bold">${money(pur.total)}</span></div>
      </div>
    </div>
  </body></html>`;
}

async function printPurchaseById(purchase_id, { printerName=null, silent=false, paperSize='80mm' } = {}) {
  const dbData = getPurchase(purchase_id);
  let store = null;
  try { store = getDb().prepare('SELECT * FROM settings WHERE id=1').get(); } catch {}

  const win = new BrowserWindow({ show:false, webPreferences:{offscreen:true} });
  const html = purchaseHTML(dbData, { store });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  return new Promise((resolve, reject) => {
    win.webContents.on('did-finish-load', () => {
      const opts = { silent, printBackground:true, deviceName: printerName || undefined, margins:{ marginType:'none' } };
      win.webContents.print(opts, (success, failureReason) => {
        try { win.close(); } catch {}
        if (!success) return reject(new Error(failureReason || 'Print failed'));
        resolve({ ok:true });
      });
    });
  });
}

module.exports.printPurchaseById = printPurchaseById;
