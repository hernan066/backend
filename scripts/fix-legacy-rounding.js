require('dotenv').config({ path: '../.env' });
const mongoose = require('mongoose');
const { OrderLegacy } = require('../models');

async function fixRoundingAndDebtZero() {
  try {
    const connStr = process.env.MONGODB_CNN_TEST;
    if (!connStr) throw new Error('MONGODB_CNN_TEST not found in .env');
    
    await mongoose.connect(connStr);
    
    const superUser = new mongoose.Types.ObjectId('654974527ae94fa111479ad5');
    console.log('Iniciando saneamiento de redondeo (Total + Cash en deudas 0)...');

    let processedCount = 0;
    let modifiedCount = 0;
    const batchSize = 1000;
    let bulkOps = [];

    const cursor = OrderLegacy.find({ superUser, state: true }).cursor();

    for (let doc = await cursor.next(); doc != null; doc = await cursor.next()) {
      processedCount++;
      
      const originalTotal = doc.total || 0;
      const originalCash = doc.payment?.cash || 0;
      const originalTransfer = doc.payment?.transfer || 0;
      const originalDebt = doc.payment?.debt || 0;
      
      // 1. Redondeo global de campos
      const roundedTotal = parseFloat(originalTotal.toFixed(2));
      const roundedTransfer = parseFloat(originalTransfer.toFixed(2));
      let newCash = parseFloat(originalCash.toFixed(2));
      let newDebt = originalDebt;
      let newPaid = doc.paid;

      // 2. Condición de deuda 0 (si debt es 0, ignoramos lo que diga el historial y forzamos cash)
      if (originalDebt === 0) {
        newCash = parseFloat((roundedTotal - roundedTransfer).toFixed(2));
        newDebt = 0;
        newPaid = true;
      }

      // Solo actualizamos si algo cambió (redondeo o deuda 0)
      if (roundedTotal !== originalTotal || newCash !== originalCash || roundedTransfer !== originalTransfer || newDebt !== originalDebt || newPaid !== doc.paid) {
        bulkOps.push({
          updateOne: {
            filter: { _id: doc._id },
            update: {
              $set: {
                "total": roundedTotal,
                "payment.cash": newCash,
                "payment.transfer": roundedTransfer,
                "payment.debt": newDebt,
                "paid": newPaid
              }
            }
          }
        });
      }

      if (bulkOps.length >= batchSize) {
        const result = await OrderLegacy.bulkWrite(bulkOps);
        modifiedCount += result.modifiedCount;
        bulkOps = [];
        console.log(`Procesadas ${processedCount} órdenes... (Corregidas: ${modifiedCount})`);
      }
    }

    if (bulkOps.length > 0) {
      const result = await OrderLegacy.bulkWrite(bulkOps);
      modifiedCount += result.modifiedCount;
    }

    console.log('--------------------------------------------------');
    console.log('Reporte del saneamiento de precisión:');
    console.log(`- Total procesadas: ${processedCount}`);
    console.log(`- Total corregidas (redondeo o saldo): ${modifiedCount}`);

    process.exit(0);
  } catch (err) {
    console.error('Error durante el saneamiento de precisión:', err);
    process.exit(1);
  }
}

fixRoundingAndDebtZero();
