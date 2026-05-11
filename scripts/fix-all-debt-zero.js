require('dotenv').config({ path: '../.env' });
const mongoose = require('mongoose');
const { OrderLegacy } = require('../models');

async function fixAllDebtZero() {
  try {
    const connStr = process.env.MONGODB_CNN_TEST;
    if (!connStr) throw new Error('MONGODB_CNN_TEST not found in .env');
    
    await mongoose.connect(connStr);
    
    const superUser = new mongoose.Types.ObjectId('654974527ae94fa111479ad5');
    console.log('Iniciando saneamiento masivo: Órdenes con Deuda = 0 e inconsistencias...');

    // Buscamos todas las órdenes con debt: 0 y que no cuadren
    const ordersToFix = await OrderLegacy.aggregate([
      {
        $match: {
          superUser,
          state: true,
          'payment.debt': 0,
          $expr: {
            $ne: [
              { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] },
              "$total"
            ]
          }
        }
      },
      {
        $project: {
          _id: 1,
          total: 1,
          cash: { $ifNull: ["$payment.cash", 0] },
          transfer: { $ifNull: ["$payment.transfer", 0] }
        }
      }
    ]);

    console.log(`Se identificaron ${ordersToFix.length} órdenes con deuda 0 que requieren ajuste.`);

    if (ordersToFix.length === 0) {
      console.log('No hay órdenes que requieran saneamiento.');
      process.exit(0);
    }

    const bulkOps = ordersToFix.map(order => {
      // Ajustamos el efectivo para que la suma sea exacta al total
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

    console.log('Ejecutando actualizaciones masivas...');
    const result = await OrderLegacy.bulkWrite(bulkOps);
    
    console.log(`Reporte final del saneamiento:`);
    console.log(`- Total encontradas: ${ordersToFix.length}`);
    console.log(`- Total corregidas: ${result.modifiedCount}`);

    process.exit(0);
  } catch (err) {
    console.error('Error durante el saneamiento masivo:', err);
    process.exit(1);
  }
}

fixAllDebtZero();
