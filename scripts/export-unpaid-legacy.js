require('dotenv').config({ path: '../.env' });
const mongoose = require('mongoose');
const fs = require('fs');
const { OrderLegacy } = require('../models');

async function exportUnpaidToJson() {
  try {
    const connStr = process.env.MONGODB_CNN_TEST;
    if (!connStr) throw new Error('MONGODB_CNN_TEST not found in .env');
    
    await mongoose.connect(connStr);
    
    const superUser = new mongoose.Types.ObjectId('654974527ae94fa111479ad5');

    console.log('Consultando base de datos...');
    
    const unpaidOrders = await OrderLegacy.aggregate([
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
          code: 1,
          total: 1,
          cash: { $ifNull: ["$payment.cash", 0] },
          transfer: { $ifNull: ["$payment.transfer", 0] },
          debt: { $ifNull: ["$payment.debt", 0] },
          pagadoReal: { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] },
          diferencia: { 
            $subtract: [
                "$total", 
                { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] }
            ] 
          }
        }
      }
    ]);

    const fileName = 'ordenes_impagas_legadas.json';
    fs.writeFileSync(fileName, JSON.stringify(unpaidOrders, null, 2));

    console.log(`Exportación completada: ${unpaidOrders.length} registros guardados en ${fileName}`);

    process.exit(0);
  } catch (err) {
    console.error('Error durante la exportación:', err);
    process.exit(1);
  }
}

exportUnpaidToJson();
