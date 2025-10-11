// app/main/ipc.js
const { ipcMain } = require('electron');
const { getDb } = require('./db');
const { formatISO, addDays } = require('date-fns');

// If you added printing support, keep this; otherwise remove the next line + the three invoice handlers.
let printInvoiceById;
try { ({ printInvoiceById } = require('./print')); } catch { /* optional */ }

const db = () => getDb();

// Utility functions for consistent unit conversion
function calculateTotalPieces(qty, unitType, piecesPerBox) {
  const ppb = Number(piecesPerBox) || 1;
  return unitType === 'box' ? qty * ppb : qty;
}

function calculateUnitPrice(totalPrice, qty, unitType, piecesPerBox) {
  if (totalPrice <= 0 || qty <= 0) return 0;
  return totalPrice / qty; // Price per unit (box or piece depending on unitType)
}

function getPiecesPerBoxFromBatch(d, batchId) {
  const batch = d.prepare('SELECT pieces_per_box FROM product_batches WHERE id = ?').get(batchId);
  return Number(batch?.pieces_per_box) || 1;
}

function getPiecesPerBoxFromProduct(d, productId) {
  const product = d.prepare(`
    SELECT COALESCE(pb.pieces_per_box, 1) as pieces_per_box
    FROM products p
    LEFT JOIN product_batches pb ON p.id = pb.product_id AND pb.qty_on_hand > 0
    WHERE p.id = ?
    ORDER BY pb.qty_on_hand DESC
    LIMIT 1
  `).get(productId);
  return Number(product?.pieces_per_box) || 1;
}

// Stock change logging functions
function logStockChange(d, batchId, productId, changeType, quantityChanged, referenceId = null, referenceType = null, notes = null) {
  try {
    // Get current stock before change
    const batch = d.prepare('SELECT qty_on_hand FROM product_batches WHERE id = ?').get(batchId);
    if (!batch) {
      console.error(`[STOCK_LOG] Batch ${batchId} not found for logging`);
      return;
    }

    const previousStock = batch.qty_on_hand;
    const newStock = previousStock + quantityChanged;

    // Log the change
    d.prepare(`
      INSERT INTO stock_changes (
        batch_id, product_id, change_type, quantity_changed,
        previous_stock, new_stock, reference_id, reference_type,
        notes, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      batchId, productId, changeType, quantityChanged,
      previousStock, newStock, referenceId, referenceType,
      notes, 'system'
    );

    console.log(`[STOCK_LOG] ${changeType}: batch ${batchId}, ${quantityChanged > 0 ? '+' : ''}${quantityChanged} (${previousStock} → ${newStock})`);

  } catch (err) {
    console.error(`[STOCK_LOG] Failed to log stock change: ${err.message}`);
  }
}

/* =======================
   Daily metrics helpers (LEGACY - kept for manual reset functionality only)
   Note: Dashboard now calculates revenue directly from sales/returns tables
   ======================= */
function ensureDailyRow(d) {
  d.prepare(`
    INSERT OR IGNORE INTO daily_metrics (id, revenue, refunds, last_reset)
    VALUES (1, 0, 0, NULL)
  `).run();
}
function resetDailyMetrics(d) {
  ensureDailyRow(d);
  d.prepare(`
    UPDATE daily_metrics
    SET revenue = 0, refunds = 0, last_reset = DATE('now')
    WHERE id = 1
  `).run();
}

ipcMain.handle('ping', () => 'pong');

/* =======================
   PRODUCTS
   ======================= */
ipcMain.handle('products:list', (e, query = {}) => {
  try {
    const { text = '', includeInactive = false, searchByNameOnly = false } = query;
    const q = `%${text}%`;
    
    if (searchByNameOnly) {
      return db().prepare(
        `SELECT * FROM products
         WHERE name LIKE ?
           AND (is_active = 1 OR ?)`
      ).all(q, includeInactive ? 1 : 0);
    } else {
      return db().prepare(
        `SELECT * FROM products
         WHERE (name LIKE ? OR generic_name LIKE ? OR barcode LIKE ?)
           AND (is_active = 1 OR ?)`
      ).all(q, q, q, includeInactive ? 1 : 0);
    }
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('products:get', (e, id) => {
  try {
    const d = db();
    const result = d.transaction(() => {
      const product = d.prepare('SELECT * FROM products WHERE id = ?').get(id);
      if (!product) return { error: 'Product not found' };
      const batches = d.prepare(
        'SELECT * FROM product_batches WHERE product_id = ? ORDER BY expiry_date ASC'
      ).all(id);
      return { product, batches };
    })();
    return result;
  } catch (err) { return { error: err.message }; }
});

// Bulk products with stock info for better performance
ipcMain.handle('products:listWithStock', (e, query = {}) => {
  try {
    const { text = '', includeInactive = false, searchByNameOnly = false } = query;
    const q = `%${text}%`;

    const d = db();
    
    let whereClause;
    let params;
    
    if (searchByNameOnly) {
      whereClause = 'WHERE p.name LIKE ? AND (p.is_active = 1 OR ?)';
      params = [q, includeInactive ? 1 : 0];
    } else {
      whereClause = 'WHERE (p.name LIKE ? OR p.generic_name LIKE ? OR p.barcode LIKE ?) AND (p.is_active = 1 OR ?)';
      params = [q, q, q, includeInactive ? 1 : 0];
    }

    const products = d.prepare(`
      SELECT 
        p.*,
        COALESCE(SUM(pb.qty_on_hand), 0) as total_stock,
        COALESCE(pb_consistent.pieces_per_box, 1) as pieces_per_box
      FROM products p
      LEFT JOIN product_batches pb ON p.id = pb.product_id
      LEFT JOIN (
        SELECT 
          product_id,
          pieces_per_box
        FROM product_batches 
        WHERE qty_on_hand > 0 
        ORDER BY expiry_date ASC 
        LIMIT 1
      ) pb_consistent ON p.id = pb_consistent.product_id
      ${whereClause}
      GROUP BY p.id
      ORDER BY p.name
    `).all(...params);

    return products;
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('products:save', (e, payload) => {
  try {
    const { id, ...p } = payload;
    if (id) {
      db().prepare(
        `UPDATE products SET name=?, unit=?, min_stock=?, is_active=? WHERE id=?`
      ).run(p.name, p.unit, p.min_stock ?? 0, p.is_active ?? 1, id);
      return { id };
    } else {
      const info = db().prepare(
        `INSERT INTO products (name, unit, min_stock, is_active)
         VALUES (?, ?, ?, ?)`
      ).run(p.name, p.unit, p.min_stock ?? 0, 1);
      return { id: info.lastInsertRowid };
    }
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('products:delete', (e, id) => {
  try {
    const d = db();
    const tx = d.transaction(() => {
      const usedInSales = d.prepare('SELECT COUNT(*) as count FROM sale_items WHERE product_id = ?').get(id);
      const usedInPurchases = d.prepare('SELECT COUNT(*) as count FROM purchase_items WHERE product_id = ?').get(id);
      const usedInInvoices = d.prepare('SELECT COUNT(*) as count FROM invoice_items WHERE product_id = ?').get(id);

      if (usedInSales.count > 0 || usedInPurchases.count > 0 || usedInInvoices.count > 0) {
        throw new Error('Cannot delete product: It has been used in sales, purchases, or invoices. Consider marking it as inactive instead.');
      }
      d.prepare('DELETE FROM product_batches WHERE product_id = ?').run(id);
      d.prepare('DELETE FROM products WHERE id = ?').run(id);
    });
    tx();
    return { ok: true };
  } catch (err) { return { error: err.message }; }
});

// Enhanced save with automatic merge for duplicates (generic name logic removed)
ipcMain.handle('products:saveWithDuplicateCheck', (e, payload) => {
  try {
    const { id, ...p } = payload;
    const d = db();

    if (id) {
      db().prepare(
        `UPDATE products SET name=?, unit=?, min_stock=?, is_active=? WHERE id=?`
      ).run(p.name, p.unit, p.min_stock ?? 0, p.is_active ?? 1, id);
      return { id };
    } else {
      const existingByName = d.prepare(
        'SELECT id, name, unit, min_stock FROM products WHERE name = ? AND is_active = 1'
      ).get(p.name);

      if (existingByName) {
        const updatedMinStock = Math.max(existingByName.min_stock || 0, p.min_stock || 0);
        const updatedUnit = p.unit || existingByName.unit || 'pc';

        d.prepare(
          `UPDATE products SET unit=?, min_stock=? WHERE id=?`
        ).run(updatedUnit, updatedMinStock, existingByName.id);

        return { 
          id: existingByName.id,
          merged: true,
          message: `Product "${p.name}" already exists. Updated existing product (ID: ${existingByName.id})`
        };
      }

      const info = d.prepare(
        `INSERT INTO products (name, unit, min_stock, is_active)
         VALUES (?, ?, ?, ?)`
      ).run(p.name, p.unit, p.min_stock ?? 0, 1);
      return { id: info.lastInsertRowid };
    }
  } catch (err) { return { error: err.message }; }
});

/* =======================
   SUPPLIERS
   ======================= */
ipcMain.handle('suppliers:list', () => {
  try {
    return db().prepare('SELECT * FROM suppliers ORDER BY name').all();
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('suppliers:save', (e, payload) => {
  try {
    const { id, ...s } = payload;
    if (id) {
      db().prepare(
        'UPDATE suppliers SET name=?, contact=?, phone=? WHERE id=?'
      ).run(s.name, s.contact, s.phone, id);
      return { id };
    } else {
      const info = db().prepare(
        'INSERT INTO suppliers (name, contact, phone) VALUES (?, ?, ?)'
      ).run(s.name, s.contact, s.phone);
      return { id: info.lastInsertRowid };
    }
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('suppliers:delete', (e, id) => {
  try {
    const d = db();
    const tx = d.transaction(() => {
      const usedInPurchases = d.prepare('SELECT COUNT(*) as count FROM purchases WHERE supplier_id = ?').get(id);
      if (usedInPurchases.count > 0) {
        throw new Error('Cannot delete supplier: It has been used in purchase transactions. Historical data must be preserved.');
      }
      d.prepare('DELETE FROM suppliers WHERE id = ?').run(id);
    });
    tx();
    return { ok: true };
  } catch (err) { return { error: err.message }; }
});

/* =======================
   PURCHASES
   ======================= */
ipcMain.handle('purchases:create', (e, payload) => {
  try {
    const { supplier_id, invoice_no, date, items = [], notes } = payload;
    const d = db();

    // Log the purchase attempt for debugging
    console.log(`[PURCHASES] Creating purchase with ${items.length} items for supplier ${supplier_id}`);

    const t = d.transaction(() => {
      const total = items.reduce((sum, it) => {
        const qty = Number(it.qty) || 0;
        const unitPrice = Number(it.buy_price_box) || Number(it.buy_price) || 0;
        return sum + (qty * unitPrice);
      }, 0);
      const purchaseId = d.prepare(
        `INSERT INTO purchases (supplier_id, invoice_no, date, total, notes)
         VALUES (?, ?, ?, ?, ?)`
      ).run(
        supplier_id || null,
        invoice_no || null,
        date || formatISO(new Date(), { representation: 'date' }),
        total,
        notes || null
      ).lastInsertRowid;

      console.log(`[PURCHASES] Created purchase record with ID: ${purchaseId}, total: ${total}`);

      for (const it of items) {
        let batch = d.prepare(
          'SELECT id FROM product_batches WHERE product_id=? AND batch_no=? AND company=? AND expiry_date=?'
        ).get(it.product_id, it.batch_no || null, it.company || null, it.expiry_date);

        if (!batch) {
          const info = d.prepare(
            `INSERT INTO product_batches (product_id, batch_no, company, expiry_date, qty_on_hand, buy_price, mrp, sell_price, pieces_per_box, buy_price_box, sell_price_box, buy_price_piece, sell_price_piece)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
          ).run(
            it.product_id, 
            it.batch_no || null, 
            it.company || null, 
            it.expiry_date,
            0, 
            Number(it.buy_price_box) || Number(it.buy_price) || 0, 
            it.mrp || null, 
            Number(it.sell_price_box) || Number(it.sell_price) || Number(it.buy_price_box) || 0,
            Number(it.pieces_per_box) || 1, 
            Number(it.buy_price_box) || null, 
            Number(it.sell_price_box) || null, 
            Number(it.buy_price_piece) || null, 
            Number(it.sell_price_piece) || null
          );
          batch = { id: info.lastInsertRowid };
        }

        const piecesToAdd = calculateTotalPieces(it.qty, 'piece', it.pieces_per_box || 1); // Purchases always add pieces
        console.log(`[PURCHASES] Adding ${piecesToAdd} pieces to batch ${batch.id} for product ${it.product_id}`);

        const updateResult = d.prepare('UPDATE product_batches SET qty_on_hand = qty_on_hand + ? WHERE id = ?')
          .run(piecesToAdd, batch.id);

        if (updateResult.changes === 0) {
          console.error(`[PURCHASES] Failed to update stock for batch ${batch.id}`);
          throw new Error(`Failed to update inventory for batch ${batch.id}`);
        }

        // Log the stock change
        logStockChange(d, batch.id, it.product_id, 'purchase', piecesToAdd, purchaseId, 'purchase', `Purchase ${purchaseId}`);

        d.prepare(
          `INSERT INTO purchase_items (purchase_id, product_id, batch_id, qty, buy_price, sell_price, pieces_per_box, buy_price_box, sell_price_box, buy_price_piece, sell_price_piece)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`
        ).run(
          purchaseId, 
          it.product_id, 
          batch.id, 
          Number(it.qty) || 0,
          Number(it.buy_price_box) || Number(it.buy_price) || 0,
          Number(it.sell_price_box) || Number(it.sell_price) || 0,
          Number(it.pieces_per_box) || 1,
          Number(it.buy_price_box) || null,
          Number(it.sell_price_box) || null,
          Number(it.buy_price_piece) || null,
          Number(it.sell_price_piece) || null
        );
      }

      console.log(`[PURCHASES] Purchase ${purchaseId} completed successfully`);
      return { id: purchaseId, total };
    });

    const result = t();
    console.log(`[PURCHASES] Purchase transaction completed: ${JSON.stringify(result)}`);
    return result;

  } catch (err) {
    console.error(`[PURCHASES] Purchase creation failed: ${err.message}`);
    return { error: err.message };
  }
});

ipcMain.handle('purchases:list', (e, range) => {
  try {
    if (range && range.fromDate && range.toDate) {
      return db().prepare(`
        SELECT * FROM purchases 
        WHERE DATE(date) BETWEEN DATE(?) AND DATE(?)
        ORDER BY date ASC
      `).all(range.fromDate, range.toDate);
    }
    return db().prepare('SELECT * FROM purchases ORDER BY date DESC LIMIT 200').all();
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('purchases:getWithItems', (e, range) => {
  try {
    const d = db();
    let purchases;

    if (range && range.fromDate && range.toDate) {
      purchases = d.prepare(`
        SELECT * FROM purchases 
        WHERE DATE(date) BETWEEN DATE(?) AND DATE(?)
        ORDER BY date ASC
      `).all(range.fromDate, range.toDate);
    } else {
      purchases = d.prepare('SELECT * FROM purchases ORDER BY date DESC LIMIT 200').all();
    }

    const purchasesWithItems = purchases.map(purchase => {
      const items = d.prepare(`
        SELECT pi.*, p.name as product_name, p.generic_name, p.unit
        FROM purchase_items pi
        JOIN products p ON p.id = pi.product_id
        WHERE pi.purchase_id = ?
        ORDER BY pi.id
      `).all(purchase.id);

      return { ...purchase, items };
    });

    return purchasesWithItems;
  } catch (err) { return { error: err.message }; }
});

/* =======================
   SALES (FEFO)
   ======================= */
ipcMain.handle('sales:create', (e, payload) => {
  try {
    const { date, items = [], notes, discount = 0 } = payload;
    const d = db();

    // Log the sale attempt for debugging
    console.log(`[SALES] Creating sale with ${items.length} items, discount: ${discount}`);

    const t = d.transaction(() => {
      let subtotal = 0;

      const saleId = d.prepare(
        'INSERT INTO sales (date, subtotal, tax, discount, total, notes) VALUES (?,?,?,?,?,?)'
      ).run(
        date || formatISO(new Date(), { representation: 'date' }),
        0, 0, 0, 0, notes || null
      ).lastInsertRowid;

      console.log(`[SALES] Created sale record with ID: ${saleId}`);

      for (const it of items) {
        const price = +it.price;
        if (!price || !it.qty) throw new Error('Price/Qty required for sale item');
        subtotal += price * it.qty;

        const unitType = it.unit_type || 'piece';

        // Get available batches for this product
        const batches = d.prepare(
          'SELECT * FROM product_batches WHERE product_id=? AND qty_on_hand>0 ORDER BY expiry_date ASC'
        ).all(it.product_id);

        if (batches.length === 0) {
          console.error(`[SALES] No stock available for product ${it.product_id}`);
          throw new Error(`Insufficient stock for product ${it.product_id}`);
        }

        // Calculate total pieces needed using consistent utility function
        const piecesPerBox = getPiecesPerBoxFromBatch(d, batches[0].id);
        const qtyInPieces = calculateTotalPieces(it.qty, unitType, piecesPerBox);
        let remainingPieces = qtyInPieces;
        let saleQtyRemaining = it.qty; // Original sale quantity in requested units

        console.log(`[SALES] Processing product ${it.product_id}: need ${qtyInPieces} pieces (${unitType})`);

        for (const b of batches) {
          if (remainingPieces <= 0) break;

          const take = Math.min(remainingPieces, b.qty_on_hand);

          if (take > 0) {
            console.log(`[SALES] Taking ${take} pieces from batch ${b.id} (had ${b.qty_on_hand})`);

            // Update inventory (always in pieces)
            const updateResult = d.prepare('UPDATE product_batches SET qty_on_hand = qty_on_hand - ? WHERE id = ?')
              .run(take, b.id);

            if (updateResult.changes === 0) {
              console.error(`[SALES] Failed to update stock for batch ${b.id}`);
              throw new Error(`Failed to update inventory for batch ${b.id}`);
            }

            // Log the stock change
            logStockChange(d, b.id, it.product_id, 'sale', -take, saleId, 'sale', `Sale ${saleId} - ${unitType}`);

            // Calculate how much to record in sale_items using consistent logic
            let saleQtyToRecord;
            if (unitType === 'box') {
              // Selling boxes: convert pieces taken back to boxes for this batch
              const batchPiecesPerBox = getPiecesPerBoxFromBatch(d, b.id);
              const boxesTaken = take / batchPiecesPerBox;
              saleQtyToRecord = Math.min(saleQtyRemaining, boxesTaken);
            } else {
              // Selling pieces: record the pieces taken
              saleQtyToRecord = Math.min(saleQtyRemaining, take);
            }

            // Record the sale item
            const insertResult = d.prepare(
              'INSERT INTO sale_items (sale_id, product_id, batch_id, qty, price, unit_type, unit_price) VALUES (?,?,?,?,?,?,?)'
            ).run(saleId, it.product_id, b.id, saleQtyToRecord, price, unitType, it.unit_price || price);

            if (!insertResult.lastInsertRowid) {
              console.error(`[SALES] Failed to insert sale item for product ${it.product_id}`);
              throw new Error(`Failed to record sale item for product ${it.product_id}`);
            }

            remainingPieces -= take;
            saleQtyRemaining -= saleQtyToRecord;
          }
        }

        if (remainingPieces > 0) {
          console.error(`[SALES] Insufficient stock for product ${it.product_id}, still need ${remainingPieces} pieces`);
          throw new Error(`Insufficient stock for product ${it.product_id}`);
        }
      }

      const discountAmount = Number(discount) || 0;
      const total = Math.max(0, subtotal - discountAmount);

      console.log(`[SALES] Sale ${saleId} subtotal: ${subtotal}, discount: ${discountAmount}, total: ${total}`);

      d.prepare('UPDATE sales SET subtotal=?, tax=?, discount=?, total=? WHERE id=?')
        .run(subtotal, 0, discountAmount, total, saleId);

      // Note: Dashboard now calculates revenue directly from sales table, no need for daily_metrics updates

      // Log successful sale
      console.log(`[SALES] Sale ${saleId} completed successfully`);

      return { id: saleId, subtotal, tax: 0, discount: discountAmount, total };
    });

    const result = t();
    console.log(`[SALES] Sale transaction completed: ${JSON.stringify(result)}`);
    return result;

  } catch (err) {
    console.error(`[SALES] Sale creation failed: ${err.message}`);
    return { error: err.message };
  }
});

ipcMain.handle('sales:list', (e, range) => {
  try {
    if (range && range.fromDate && range.toDate) {
      return db().prepare(`
        SELECT * FROM sales 
        WHERE DATE(date) BETWEEN DATE(?) AND DATE(?)
        ORDER BY date ASC
      `).all(range.fromDate, range.toDate);
    }
    return db().prepare('SELECT * FROM sales ORDER BY date DESC LIMIT 200').all();
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('sales:get', (e, id) => {
  try {
    return db().prepare('SELECT * FROM sales WHERE id = ?').get(id);
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('sales:getItems', (e, saleId) => {
  try {
    return db().prepare(`
      SELECT si.*, p.name as product_name 
      FROM sale_items si
      JOIN products p ON p.id = si.product_id
      WHERE si.sale_id = ?
      ORDER BY si.id
    `).all(saleId);
  } catch (err) { return { error: err.message }; }
});

/* =======================
   RETURNS
   ======================= */
ipcMain.handle('returns:create', (e, payload) => {
  try {
    const { sale_id, items = [], date, reason, restock = true } = payload;
    const d = db();

    // Log the return attempt for debugging
    console.log(`[RETURNS] Creating return for sale ${sale_id} with ${items.length} items, restock: ${restock}`);

    const t = d.transaction(() => {
      const existingReturn = d.prepare('SELECT id FROM returns WHERE sale_id = ?').get(sale_id);
      if (existingReturn) {
        console.error(`[RETURNS] Sale ${sale_id} already returned as ${existingReturn.id}`);
        throw new Error(`Sale #${sale_id} has already been returned (Return #${existingReturn.id}). Multiple returns for the same sale are not allowed.`);
      }

      let total_refund = 0;
      const returnId = d.prepare(
        'INSERT INTO returns (sale_id, date, total_refund, reason) VALUES (?,?,?,?)'
      ).run(
        sale_id,
        date || formatISO(new Date(), { representation: 'date' }),
        0,
        reason || null
      ).lastInsertRowid;

      console.log(`[RETURNS] Created return record with ID: ${returnId}`);

      for (const it of items) {
        const saleItem = d.prepare('SELECT * FROM sale_items WHERE id=?').get(it.sale_item_id);
        if (!saleItem) throw new Error('Sale item not found');
        const qty = Math.min(it.qty_to_return, saleItem.qty);
        total_refund += qty * saleItem.price;

        if (restock) {
          if (!saleItem.batch_id) {
            throw new Error(`Sale item ${saleItem.id} has no batch_id. Cannot restock inventory.`);
          }

          const batch = d.prepare('SELECT pieces_per_box FROM product_batches WHERE id=?').get(saleItem.batch_id);
          if (!batch) {
            throw new Error(`Batch ${saleItem.batch_id} not found. Cannot restock inventory.`);
          }

          const piecesPerBox = getPiecesPerBoxFromBatch(d, saleItem.batch_id);

          const piecesToRestock = calculateTotalPieces(qty, saleItem.unit_type, piecesPerBox);

          console.log(`[RETURNS] Restocking ${piecesToRestock} pieces to batch ${saleItem.batch_id} for sale item ${saleItem.id}`);

          const updateResult = d.prepare('UPDATE product_batches SET qty_on_hand = qty_on_hand + ? WHERE id = ?')
            .run(piecesToRestock, saleItem.batch_id);

          if (updateResult.changes === 0) {
            console.error(`[RETURNS] Failed to update inventory for batch ${saleItem.batch_id}`);
            throw new Error(`Failed to update inventory for batch ${saleItem.batch_id}. Batch may not exist.`);
          }

          // Log the stock change
          logStockChange(d, saleItem.batch_id, saleItem.product_id, 'return', piecesToRestock, returnId, 'return', `Return ${returnId}`);
        }
        d.prepare(
          'INSERT INTO return_items (return_id, sale_item_id, qty, refund_amount) VALUES (?,?,?,?)'
        ).run(returnId, saleItem.id, qty, qty * saleItem.price);
      }

      console.log(`[RETURNS] Return ${returnId} total refund: ${total_refund}`);

      d.prepare('UPDATE returns SET total_refund=? WHERE id=?').run(total_refund, returnId);

      // Note: Dashboard now calculates refunds directly from returns table, no need for daily_metrics updates

      console.log(`[RETURNS] Return ${returnId} completed successfully`);
      return { id: returnId, total_refund };
    });

    const result = t();
    console.log(`[RETURNS] Return transaction completed: ${JSON.stringify(result)}`);
    return result;

  } catch (err) {
    console.error(`[RETURNS] Return creation failed: ${err.message}`);
    return { error: err.message };
  }
});

ipcMain.handle('returns:list', () => {
  try {
    return db().prepare('SELECT * FROM returns ORDER BY date DESC LIMIT 200').all();
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('returns:checkSaleReturned', (e, saleId) => {
  try {
    const existingReturn = db().prepare('SELECT * FROM returns WHERE sale_id = ?').get(saleId);
    return existingReturn || null;
  } catch (err) { return { error: err.message }; }
});

/* =======================
   REPORTS
   ======================= */
ipcMain.handle('reports:expiring', (e, days = 30) => {
  try {
    const limitDate = formatISO(addDays(new Date(), days), { representation: 'date' });
    return db().prepare(
      `SELECT p.name, b.batch_no, b.company, b.expiry_date, b.qty_on_hand
       FROM product_batches b
       JOIN products p ON p.id = b.product_id
       WHERE b.expiry_date <= ? AND b.qty_on_hand > 0
       ORDER BY b.expiry_date ASC`
    ).all(limitDate);
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('reports:lowStock', () => {
  try {
    return db().prepare(
      `SELECT p.id, p.name, p.min_stock, IFNULL(SUM(b.qty_on_hand),0) AS qty
       FROM products p
       LEFT JOIN product_batches b ON b.product_id = p.id
       GROUP BY p.id
       HAVING qty <= p.min_stock`
    ).all();
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('reports:salesSummary', () => {
  try {
    return db().prepare(
      `SELECT date, COUNT(*) AS invoices, SUM(total) AS revenue
       FROM sales
       GROUP BY date
       ORDER BY date DESC
       LIMIT 30`
    ).all();
  } catch (err) { return { error: err.message }; }
});

/* =======================
   SETTINGS
   ======================= */
ipcMain.handle('settings:get', () => {
  try {
    return db().prepare('SELECT * FROM settings WHERE id=1').get();
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('settings:save', (e, payload) => {
  try {
    const s = Object.assign({ id: 1 }, payload);
    db().prepare(
      'UPDATE settings SET store_name=?, address=?, phone=?, license=?, currency=? WHERE id=1'
    ).run(s.store_name, s.address, s.phone, s.license, s.currency);
    return { ok: true };
  } catch (err) { return { error: err.message }; }
});

// (Optional legacy) Reset metrics via settings namespace
ipcMain.handle('settings:resetDailyMetrics', () => {
  try {
    const d = db();
    const tx = d.transaction(() => resetDailyMetrics(d));
    tx();
    return { ok: true };
  } catch (err) {
    return { error: err.message };
  }
});

/* Exposed for Settings page (preferred) */
ipcMain.handle('dashboard:resetTodayRevenueDisplay', () => {
  try {
    const d = db();
    const tx = d.transaction(() => resetDailyMetrics(d));
    tx();
    return { ok: true };
  } catch (err) {
    return { error: err.message };
  }
});

/* =======================
   INVOICES (optional printing)
   ======================= */
ipcMain.handle('invoice:create', (e, payload) => {
  try {
    const d = db();

    function genInvoiceNo() {
      const dNow = new Date();
      const ymd = `${dNow.getFullYear()}${String(dNow.getMonth()+1).padStart(2,'0')}${String(dNow.getDate()).padStart(2,'0')}`;
      const seq = d.prepare(`SELECT COALESCE(MAX(id),0)+1 AS n FROM invoices`).get().n;
      return `INV-${ymd}-${String(seq).padStart(4,'0')}`;
    }

    const { items = [], discount = 0, payment_method = 'cash', cash_received = 0, notes = '' } = payload;
    const subtotal = items.reduce((a,i)=>a + (+i.unit_price * +i.qty), 0);
    const tax = 0; // No tax applied
    const total = +(subtotal - discount);
    const change_due = +(cash_received - total);
    const invoice_no = genInvoiceNo();
    const datetime = new Date().toISOString();

    const tx = d.transaction(() => {
      const invId = d.prepare(
        `INSERT INTO invoices (invoice_no, datetime, subtotal, discount, tax, total, cash_received, change_due, payment_method, notes)
         VALUES (?,?,?,?,?,?,?,?,?,?)`
      ).run(invoice_no, datetime, subtotal, discount, tax, total, cash_received, change_due, payment_method, notes).lastInsertRowid;

      const insItem = d.prepare(
        `INSERT INTO invoice_items (invoice_id, product_id, batch_id, name, qty, unit_price, line_total)
         VALUES (?,?,?,?,?,?,?)`
      );
      for (const it of items) {
        insItem.run(invId, it.product_id, it.batch_id ?? null, it.name, +it.qty, +it.unit_price, +(it.qty * it.unit_price));
      }
      return { invoice_id: invId, invoice_no, subtotal, tax, total, cash_received, change_due };
    });

    return tx();
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('invoice:get', (e, { invoice_id }) => {
  try {
    const d = db();
    const inv = d.prepare('SELECT * FROM invoices WHERE id=?').get(invoice_id);
    const items = d.prepare('SELECT * FROM invoice_items WHERE invoice_id=?').all(invoice_id);
    return { inv, items };
  } catch (err) { return { error: err.message }; }
});

ipcMain.handle('invoice:print', async (e, { invoice_id, printerName=null, silent=false, paperSize='80mm' }) => {
  try {
    if (!printInvoiceById) throw new Error('Printing not configured');
    return await printInvoiceById(invoice_id, { printerName, silent, paperSize });
  } catch (err) { return { error: err.message }; }
});

/* =======================
   DASHBOARD
   ======================= */
ipcMain.handle('dashboard:getStats', () => {
  try {
    const d = db();
    const today = new Date().toISOString().split('T')[0];

    // Count of today's sales from sales table
    const countRow = d.prepare(`
      SELECT COUNT(*) as count
      FROM sales
      WHERE DATE(date) = ?
    `).get(today);

    // Calculate today's revenue directly from sales table (auto-resets daily)
    const revenueRow = d.prepare(`
      SELECT COALESCE(SUM(total), 0) AS revenue, COALESCE(SUM(discount), 0) AS discounts
      FROM sales
      WHERE DATE(date) = ?
    `).get(today);

    const returnsRow = d.prepare(`
      SELECT COALESCE(SUM(total_refund), 0) AS refunds
      FROM returns
      WHERE DATE(date) = ?
    `).get(today);

    const salesStats = {
      count: countRow?.count || 0,
      revenue: Math.max(0, Number(revenueRow?.revenue || 0) - Number(returnsRow?.refunds || 0))
    };

    const supplierStats = d.prepare(`
      SELECT 
        COUNT(*) as total,
        COUNT(*) as active
      FROM suppliers
    `).get();

    const purchaseStats = d.prepare(`
      SELECT 
        COUNT(*) as total,
        COALESCE(SUM(total), 0) as totalValue
      FROM purchases
    `).get();

    const monthlyPurchases = d.prepare(`
      SELECT COUNT(*) as thisMonth
      FROM purchases
      WHERE strftime('%Y-%m', date) = strftime('%Y-%m', 'now')
    `).get();

    const productStats = d.prepare(`
      SELECT 
        COUNT(*) as total,
        COUNT(CASE WHEN is_active = 1 THEN 1 END) as active
      FROM products
    `).get();

    const stockStats = d.prepare(`
      SELECT 
        COUNT(CASE WHEN total_quantity = 0 THEN 1 END) as outOfStock,
        COUNT(CASE WHEN total_quantity > 0 AND total_quantity <= min_stock THEN 1 END) as lowStock
      FROM (
        SELECT 
          p.id,
          p.min_stock,
          COALESCE(SUM(pb.qty_on_hand), 0) as total_quantity
        FROM products p
        LEFT JOIN product_batches pb ON p.id = pb.product_id
        WHERE p.is_active = 1
        GROUP BY p.id, p.min_stock
      )
    `).get();

    return {
      suppliers: supplierStats,
      purchases: {
        ...purchaseStats,
        thisMonth: monthlyPurchases.thisMonth
      },
      inventory: {
        totalProducts: productStats.total,
        inStock: productStats.active - (stockStats.outOfStock || 0),
        outOfStock: stockStats.outOfStock || 0,
        lowStock: stockStats.lowStock || 0
      },
      sales: salesStats,
      alerts: {
        critical: (stockStats.outOfStock || 0),
        warnings: (stockStats.lowStock || 0)
      }
    };
  } catch (err) { 
    return { error: err.message }; 
  }
});

ipcMain.handle('dashboard:getTodaySales', () => {
  try {
    const today = new Date().toISOString().split('T')[0];
    return db().prepare(`
      SELECT 
        id, 
        total, 
        date,
        notes
      FROM sales 
      WHERE DATE(date) = ?
      ORDER BY date DESC
    `).all(today);
  } catch (err) { 
    return { error: err.message }; 
  }
});

ipcMain.handle('dashboard:getRecentSales', (e, limit = 5) => {
  try {
    return db().prepare(`
      SELECT 
        id, 
        total, 
        date,
        notes
      FROM sales 
      ORDER BY date DESC
      LIMIT ?
    `).all(limit);
  } catch (err) { 
    return { error: err.message }; 
  }
});

// Daily totals for dashboard (persistent until manual reset)
ipcMain.handle('dashboard:getDailyTotals', () => {
  try {
    const d = db();
    ensureDailyRow(d);
    const row = d.prepare(`SELECT revenue, refunds FROM daily_metrics WHERE id = 1`).get();
    return { revenue: +(row?.revenue || 0), refund: +(row?.refunds || 0) };
  } catch (err) {
    return { error: err.message };
  }
});

// Database integrity check for inventory issues
ipcMain.handle('database:checkIntegrity', () => {
  try {
    const d = db();
    const issues = [];

    // Check for negative inventory
    const negativeInventory = d.prepare(`
      SELECT 
        p.id,
        p.name,
        pb.id as batch_id,
        pb.qty_on_hand,
        pb.batch_no
      FROM products p
      JOIN product_batches pb ON p.id = pb.product_id
      WHERE pb.qty_on_hand < 0
    `).all();

    if (negativeInventory.length > 0) {
      issues.push({
        type: 'negative_inventory',
        message: `${negativeInventory.length} batches have negative inventory`,
        details: negativeInventory
      });
    }

    // Check for products with inconsistent pieces_per_box across batches
    const inconsistentProducts = d.prepare(`
      SELECT 
        p.id,
        p.name,
        COUNT(DISTINCT pb.pieces_per_box) as different_ppb_count,
        GROUP_CONCAT(DISTINCT pb.pieces_per_box) as ppb_values
      FROM products p
      JOIN product_batches pb ON p.id = pb.product_id
      WHERE pb.qty_on_hand > 0
      GROUP BY p.id, p.name
      HAVING COUNT(DISTINCT pb.pieces_per_box) > 1
    `).all();

    if (inconsistentProducts.length > 0) {
      issues.push({
        type: 'inconsistent_pieces_per_box',
        message: `${inconsistentProducts.length} products have inconsistent pieces_per_box values across batches`,
        details: inconsistentProducts
      });
    }

    // Check for orphaned sale_items without corresponding batches
    const orphanedSaleItems = d.prepare(`
      SELECT 
        si.id,
        si.sale_id,
        si.product_id,
        si.batch_id,
        p.name as product_name
      FROM sale_items si
      JOIN products p ON si.product_id = p.id
      LEFT JOIN product_batches pb ON si.batch_id = pb.id
      WHERE pb.id IS NULL
    `).all();

    if (orphanedSaleItems.length > 0) {
      issues.push({
        type: 'orphaned_sale_items',
        message: `${orphanedSaleItems.length} sale items reference non-existent batches`,
        details: orphanedSaleItems
      });
    }

    // Check for inventory calculation inconsistencies
    const inventoryCheck = d.prepare(`
      SELECT
        p.id,
        p.name,
        COALESCE(SUM(pb.qty_on_hand), 0) as calculated_stock,
        COUNT(pb.id) as batch_count
      FROM products p
      LEFT JOIN product_batches pb ON p.id = pb.product_id
      WHERE p.is_active = 1
      GROUP BY p.id, p.name
      HAVING calculated_stock < 0
    `).all();

    if (inventoryCheck.length > 0) {
      issues.push({
        type: 'inventory_calculation_error',
        message: `${inventoryCheck.length} products have calculation errors in total stock`,
        details: inventoryCheck
      });
    }

    // Check for products with missing pieces_per_box consistency
    const ppbConsistencyCheck = d.prepare(`
      SELECT
        p.id,
        p.name,
        COUNT(DISTINCT pb.pieces_per_box) as distinct_ppb,
        GROUP_CONCAT(DISTINCT pb.pieces_per_box) as ppb_values
      FROM products p
      JOIN product_batches pb ON p.id = pb.product_id
      WHERE pb.qty_on_hand > 0 AND pb.pieces_per_box IS NOT NULL
      GROUP BY p.id, p.name
      HAVING COUNT(DISTINCT pb.pieces_per_box) > 1
    `).all();

    if (ppbConsistencyCheck.length > 0) {
      issues.push({
        type: 'pieces_per_box_inconsistency',
        message: `${ppbConsistencyCheck.length} products have inconsistent pieces_per_box values across batches`,
        details: ppbConsistencyCheck
      });
    }

    // Check for sales items without valid batches
    const invalidSaleItems = d.prepare(`
      SELECT
        si.id as sale_item_id,
        si.sale_id,
        si.product_id,
        p.name as product_name,
        si.batch_id
      FROM sale_items si
      JOIN products p ON si.product_id = p.id
      LEFT JOIN product_batches pb ON si.batch_id = pb.id
      WHERE pb.id IS NULL
    `).all();

    if (invalidSaleItems.length > 0) {
      issues.push({
        type: 'invalid_sale_items',
        message: `${invalidSaleItems.length} sale items reference non-existent batches`,
        details: invalidSaleItems
      });
    }

    // Check for purchase items without valid batches
    const invalidPurchaseItems = d.prepare(`
      SELECT
        pi.id as purchase_item_id,
        pi.purchase_id,
        pi.product_id,
        p.name as product_name,
        pi.batch_id
      FROM purchase_items pi
      JOIN products p ON pi.product_id = p.id
      LEFT JOIN product_batches pb ON pi.batch_id = pb.id
      WHERE pb.id IS NULL
    `).all();

    if (invalidPurchaseItems.length > 0) {
      issues.push({
        type: 'invalid_purchase_items',
        message: `${invalidPurchaseItems.length} purchase items reference non-existent batches`,
        details: invalidPurchaseItems
      });
    }

    // Check for sales with zero or negative totals
    const invalidSales = d.prepare(`
      SELECT
        s.id,
        s.total,
        s.discount,
        s.subtotal,
        s.date
      FROM sales s
      WHERE s.total <= 0 OR s.subtotal < 0 OR s.discount < 0
    `).all();

    if (invalidSales.length > 0) {
      issues.push({
        type: 'invalid_sales',
        message: `${invalidSales.length} sales have invalid totals (zero, negative, or inconsistent)`,
        details: invalidSales
      });
    }

    return {
      issues,
      summary: {
        totalIssues: issues.length,
        hasIssues: issues.length > 0
      }
    };
  } catch (err) {
    return { error: err.message };
  }
});

// Database integrity fix for inventory issues
ipcMain.handle('database:fixInventoryIssues', () => {
  try {
    const d = db();
    const fixes = [];
    let totalFixes = 0;

    d.transaction(() => {
      // Fix negative inventory by setting to 0
      const negativeBatches = d.prepare(`
        SELECT pb.id, pb.qty_on_hand, p.name as product_name
        FROM product_batches pb
        JOIN products p ON pb.product_id = p.id
        WHERE pb.qty_on_hand < 0
      `).all();

      for (const batch of negativeBatches) {
        console.log(`[FIX] Setting negative inventory for batch ${batch.id} (${batch.product_name}) from ${batch.qty_on_hand} to 0`);
        d.prepare('UPDATE product_batches SET qty_on_hand = 0 WHERE id = ?').run(batch.id);
        totalFixes++;
        fixes.push({
          type: 'negative_inventory_fixed',
          description: `Set batch ${batch.id} (${batch.product_name}) stock from ${batch.qty_on_hand} to 0`
        });
      }

      // Fix inconsistent pieces_per_box by using the most common value
      const inconsistentProducts = d.prepare(`
        SELECT
          p.id,
          p.name,
          GROUP_CONCAT(pb.id) as batch_ids,
          GROUP_CONCAT(pb.pieces_per_box) as ppb_values
        FROM products p
        JOIN product_batches pb ON p.id = pb.product_id
        WHERE pb.qty_on_hand > 0
        GROUP BY p.id, p.name
        HAVING COUNT(DISTINCT pb.pieces_per_box) > 1
      `).all();

      for (const product of inconsistentProducts) {
        const batchIds = product.batch_ids.split(',');
        const ppbValues = product.ppb_values.split(',').map(v => parseInt(v) || 1);

        // Use the most frequent pieces_per_box value
        const ppbCount = {};
        ppbValues.forEach(ppb => {
          ppbCount[ppb] = (ppbCount[ppb] || 0) + 1;
        });
        const mostCommonPpb = Object.keys(ppbCount).reduce((a, b) =>
          ppbCount[a] > ppbCount[b] ? a : b
        );

        console.log(`[FIX] Standardizing pieces_per_box for ${product.name} to ${mostCommonPpb}`);
        for (const batchId of batchIds) {
          d.prepare('UPDATE product_batches SET pieces_per_box = ? WHERE id = ?')
            .run(mostCommonPpb, batchId);
          totalFixes++;
        }

        fixes.push({
          type: 'pieces_per_box_standardized',
          description: `Standardized pieces_per_box for ${product.name} to ${mostCommonPpb}`
        });
      }

      // Remove orphaned sale_items (those with invalid batch references)
      const orphanedSaleItems = d.prepare(`
        SELECT si.id, si.sale_id, p.name as product_name
        FROM sale_items si
        JOIN products p ON si.product_id = p.id
        LEFT JOIN product_batches pb ON si.batch_id = pb.id
        WHERE pb.id IS NULL
      `).all();

      for (const item of orphanedSaleItems) {
        console.log(`[FIX] Removing orphaned sale item ${item.id} for ${item.product_name} (sale ${item.sale_id})`);
        d.prepare('DELETE FROM sale_items WHERE id = ?').run(item.id);
        totalFixes++;
        fixes.push({
          type: 'orphaned_sale_item_removed',
          description: `Removed orphaned sale item ${item.id} for ${item.product_name}`
        });
      }

      // Fix invalid sales totals
      const invalidSales = d.prepare(`
        SELECT s.id, s.subtotal, s.discount, s.total
        FROM sales s
        WHERE s.total != (s.subtotal - s.discount) OR s.total <= 0
      `).all();

      for (const sale of invalidSales) {
        const correctedTotal = Math.max(0, (sale.subtotal || 0) - (sale.discount || 0));
        console.log(`[FIX] Correcting sale ${sale.id} total from ${sale.total} to ${correctedTotal}`);
        d.prepare('UPDATE sales SET total = ? WHERE id = ?').run(correctedTotal, sale.id);
        totalFixes++;
        fixes.push({
          type: 'sale_total_corrected',
          description: `Corrected sale ${sale.id} total to ${correctedTotal}`
        });
      }
    })();

    console.log(`[FIX] Completed ${totalFixes} database fixes`);
    return {
      fixes,
      summary: {
        totalFixes,
        hasFixes: totalFixes > 0
      }
    };
  } catch (err) {
    console.error(`[FIX] Database fix failed: ${err.message}`);
    return { error: err.message };
  }
});

// Stock change log handler
ipcMain.handle('stockChanges:get', (e, options = {}) => {
  try {
    const { limit = 100, productId = null, batchId = null, changeType = null, fromDate = null, toDate = null } = options;
    const d = db();

    let query = `
      SELECT
        sc.*,
        p.name as product_name,
        pb.batch_no,
        pb.expiry_date
      FROM stock_changes sc
      JOIN products p ON sc.product_id = p.id
      LEFT JOIN product_batches pb ON sc.batch_id = pb.id
    `;

    const params = [];
    const conditions = [];

    if (productId) {
      conditions.push('sc.product_id = ?');
      params.push(productId);
    }

    if (batchId) {
      conditions.push('sc.batch_id = ?');
      params.push(batchId);
    }

    if (changeType) {
      conditions.push('sc.change_type = ?');
      params.push(changeType);
    }

    if (fromDate) {
      conditions.push('DATE(sc.created_at) >= DATE(?)');
      params.push(fromDate);
    }

    if (toDate) {
      conditions.push('DATE(sc.created_at) <= DATE(?)');
      params.push(toDate);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' ORDER BY sc.created_at DESC LIMIT ?';
    params.push(limit);

    const changes = d.prepare(query).all(...params);
    return changes;

  } catch (err) {
    console.error(`[STOCK_CHANGES] Failed to get stock changes: ${err.message}`);
    return { error: err.message };
  }
});




/* =======================
   PRODUCTS/SUPPLIERS quick stats
   ======================= */
ipcMain.handle('suppliers:getStats', () => {
  try {
    const stats = db().prepare(`
      SELECT 
        COUNT(*) as total,
        COUNT(*) as active
      FROM suppliers
    `).get();
    return stats;
  } catch (err) { 
    return { error: err.message }; 
  }
});

ipcMain.handle('products:getStats', () => {
  try {
    const d = db();

    const basicStats = d.prepare(`
      SELECT 
        COUNT(*) as total,
        COUNT(CASE WHEN is_active = 1 THEN 1 END) as active
      FROM products
    `).get();

    const stockStats = d.prepare(`
      SELECT 
        COUNT(CASE WHEN total_quantity = 0 THEN 1 END) as outOfStock,
        COUNT(CASE WHEN total_quantity > 0 AND total_quantity <= min_stock THEN 1 END) as lowStock
      FROM (
        SELECT 
          p.id,
          p.min_stock,
          COALESCE(SUM(pb.qty_on_hand), 0) as total_quantity
        FROM products p
        LEFT JOIN product_batches pb ON p.id = pb.product_id
        WHERE p.is_active = 1
        GROUP BY p.id, p.min_stock
      )
    `).get();

    return { ...basicStats, ...stockStats };
  } catch (err) { 
    return { error: err.message }; 
  }
});

// Enhanced low stock with better info
ipcMain.handle('products:getLowStock', () => {
  try {
    return db().prepare(`
      SELECT
        p.id,
        p.name,
        p.min_stock,
        COALESCE(SUM(pb.qty_on_hand), 0) as qty
      FROM products p
      LEFT JOIN product_batches pb ON p.id = pb.product_id
      WHERE p.is_active = 1
      GROUP BY p.id, p.name, p.min_stock
      HAVING qty <= p.min_stock
      ORDER BY
        CASE WHEN qty = 0 THEN 0 ELSE 1 END,
        qty ASC
    `).all();
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle('products:getPurchaseTotals', () => {
  try {
    return db().prepare(`
      SELECT
        p.id as product_id,
        p.name,
        COALESCE(SUM(pi.qty * COALESCE(pi.pieces_per_box, 1)), 0) as total_purchased_pieces,
        COUNT(DISTINCT pur.id) as purchase_count,
        MAX(pur.date) as last_purchase_date
      FROM products p
      LEFT JOIN purchase_items pi ON p.id = pi.product_id
      LEFT JOIN purchases pur ON pi.purchase_id = pur.id
      WHERE p.is_active = 1
      GROUP BY p.id, p.name
      ORDER BY p.name
    `).all();
  } catch (err) {
    return { error: err.message };
  }
});

/* =======================
   SALES (extra queries)
   ======================= */
ipcMain.handle('sales:getByDate', (e, date) => {
  try {
    return db().prepare(`
      SELECT 
        id, 
        total, 
        date,
        notes
      FROM sales 
      WHERE DATE(date) = ?
      ORDER BY date DESC
    `).all(date);
  } catch (err) { 
    return { error: err.message }; 
  }
});

ipcMain.handle('sales:getWithItemsByRange', (e, range) => {
  try {
    const d = db();
    let sales;

    if (range && range.fromDate && range.toDate) {
      sales = d.prepare(`
        SELECT * FROM sales 
        WHERE DATE(date) BETWEEN DATE(?) AND DATE(?)
        ORDER BY date ASC
      `).all(range.fromDate, range.toDate);
    } else {
      sales = d.prepare('SELECT * FROM sales ORDER BY date DESC LIMIT 200').all();
    }

    const salesWithItems = sales.map(sale => {
      const items = d.prepare(`
        SELECT si.*, p.name as product_name, p.generic_name, p.unit
        FROM sale_items si
        JOIN products p ON p.id = si.product_id
        WHERE si.sale_id = ?
        ORDER BY si.id
      `).all(sale.id);

      return { ...sale, items };
    });

    return salesWithItems;
  } catch (err) { return { error: err.message }; }
});
