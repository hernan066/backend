require('dotenv').config({ path: '../.env' });
const mongoose = require('mongoose');
const fs = require('fs');
const { OrderLegacy } = require('../models');

async function exportByClient() {
  try {
    const connStr = process.env.MONGODB_CNN_TEST;
    if (!connStr) throw new Error('MONGODB_CNN_TEST not found in .env');
    
    await mongoose.connect(connStr);
    
    const superUser = new mongoose.Types.ObjectId('654974527ae94fa111479ad5');
    console.log('Agrupando órdenes por cliente...');

    const groupedClients = await OrderLegacy.aggregate([
      {
        $match: {
          superUser,
          state: true,
          $or: [
            { paid: false },
            { 
              $expr: { 
                $lt: [
                  { 
                    $add: [
                      { $ifNull: ["$payment.cash", 0] }, 
                      { $ifNull: ["$payment.transfer", 0] }
                    ] 
                  }, 
                  "$total"
                ] 
              } 
            }
          ]
        }
      },
      {
        $group: {
          _id: "$client",
          nombreReferencia: { $first: "$shippingAddress.name" },
          apellidoReferencia: { $first: "$shippingAddress.lastName" },
          cantidadDeOrdenes: { $sum: 1 },
          deudaTotalFacturada: { $sum: "$total" },
          pagadoTotal: { 
            $sum: { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] } 
          },
          deudaRegistradaTotal: { $sum: { $ifNull: ["$payment.debt", 0] } }
        }
      },
      {
        $project: {
          _id: 1,
          cliente: { 
            $trim: { 
              input: { 
                $concat: [
                  { $ifNull: ["$nombreReferencia", "S/N"] }, 
                  " ", 
                  { $ifNull: ["$apellidoReferencia", ""] }
                ] 
              } 
            } 
          },
          cantidadDeOrdenes: 1,
          deudaTotalFacturada: 1,
          pagadoTotal: 1,
          deudaRegistradaTotal: 1,
          diferenciaReal: { $subtract: ["$deudaTotalFacturada", "$pagadoTotal"] }
        }
      },
      { $sort: { diferenciaReal: -1 } }
    ]);

    const fileName = 'deuda_legada_por_cliente.json';
    fs.writeFileSync(fileName, JSON.stringify(groupedClients, null, 2));

    console.log(`Exportación completada: ${groupedClients.length} clientes con saldos pendientes.`);
    console.log(`Archivo generado: ${fileName}`);

    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

exportByClient();
