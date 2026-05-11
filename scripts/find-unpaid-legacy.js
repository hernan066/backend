require('dotenv').config({ path: '../.env' });
const mongoose = require('mongoose');
const { OrderLegacy } = require('../models');

async function findUnpaid() {
  try {
    const connStr = process.env.MONGODB_CNN_TEST;
    if (!connStr) throw new Error('MONGODB_CNN_TEST not found in .env');
    
    await mongoose.connect(connStr);
    
    const superUser = new mongoose.Types.ObjectId('654974527ae94fa111479ad5');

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
          pagadoReal: { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] }
        }
      }
    ]);

    console.log(`Se encontraron ${unpaidOrders.length} órdenes con saldo pendiente.`);
    console.log("------------------------------------------------------------");
    
    // Mostramos solo las primeras 50 para no inundar la consola, o guardamos en un log
    const sample = unpaidOrders.slice(0, 50);
    sample.forEach(o => {
      console.log(`ID: ${o._id} | Total: ${o.total} | Pagado: ${o.pagadoReal.toFixed(2)} | Deuda Registrada: ${o.debt.toFixed(2)}`);
    });

    if (unpaidOrders.length > 50) {
      console.log("...");
      console.log(`(Se omitieron ${unpaidOrders.length - 50} registros adicionales)`);
    }

    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

findUnpaid();
