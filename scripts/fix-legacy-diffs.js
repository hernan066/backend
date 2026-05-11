require('dotenv').config({ path: '../.env' });
const mongoose = require('mongoose');
const { OrderLegacy } = require('../models');

async function fixLegacyDiffs() {
  try {
    const connStr = process.env.MONGODB_CNN_TEST;
    if (!connStr) throw new Error('MONGODB_CNN_TEST not found in .env');
    
    await mongoose.connect(connStr);
    
    const superUser = new mongoose.Types.ObjectId('654974527ae94fa111479ad5');
    console.log('Iniciando saneamiento de deudas legadas (diferencia <= 1000)...');

    // Buscamos todas las órdenes que califiquen primero para procesarlas en JS
    // Es más seguro que un $addFields directo en el update si queremos precisión decimal
    const ordersToFix = await OrderLegacy.aggregate([
      {
        $match: {
          superUser,
          state: true,
          $or: [
            { paid: false },
            { 
              $expr: { 
                $lt: [
                  { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] }, 
                  "$total"
                ] 
              } 
            }
          ]
        }
      },
      {
        $project: {
          _id: 1,
          total: 1,
          cash: { $ifNull: ["$payment.cash", 0] },
          transfer: { $ifNull: ["$payment.transfer", 0] },
          diferenciaAbs: { 
            $abs: { 
                $subtract: [
                    "$total", 
                    { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] }
                ] 
            } 
          }
        }
      },
      { $match: { diferenciaAbs: { $lte: 1001 } } } // Un margen de un peso por si acaso
    ]);

    console.log(`Se identificaron ${ordersToFix.length} órdenes para corregir.`);

    if (ordersToFix.length === 0) {
      console.log('No hay órdenes que requieran saneamiento.');
      process.exit(0);
    }

    const bulkOps = ordersToFix.map(order => {
      const newCash = parseFloat((order.total - order.transfer).toFixed(2));
      return {
        updateOne: {
          filter: { _id: order._id },
          update: {
            $set: {
              "payment.cash": newCash,
              "payment.debt": 0,
              "paid": true
            }
          }
        }
      };
    });

    const result = await OrderLegacy.bulkWrite(bulkOps);
    console.log(`Reporte de ejecución:`);
    console.log(`- Matched: ${result.matchedCount}`);
    console.log(`- Modified: ${result.modifiedCount}`);

    process.exit(0);
  } catch (err) {
    console.error('Error durante el saneamiento:', err);
    process.exit(1);
  }
}

fixLegacyDiffs();
