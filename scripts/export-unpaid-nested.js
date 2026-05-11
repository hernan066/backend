require('dotenv').config({ path: '../.env' });
const mongoose = require('mongoose');
const fs = require('fs');
const { OrderLegacy } = require('../models');

async function exportNested() {
  try {
    const connStr = process.env.MONGODB_CNN_TEST;
    if (!connStr) throw new Error('MONGODB_CNN_TEST not found in .env');
    
    await mongoose.connect(connStr);
    
    const superUser = new mongoose.Types.ObjectId('654974527ae94fa111479ad5');
    console.log('Generando reporte anidado con fechas (UTC-3)...');

    // Desplazamiento de -3 horas en milisegundos
    const utcOffset = -3 * 60 * 60 * 1000;

    const nestedData = await OrderLegacy.aggregate([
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
        $group: {
          _id: "$client",
          nombreReferencia: { $first: "$shippingAddress.name" },
          apellidoReferencia: { $first: "$shippingAddress.lastName" },
          totalDiferenciaCliente: { 
            $sum: { $subtract: ["$total", { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] }] } 
          },
          ordenes: {
            $push: {
              _id: "$_id",
              code: "$code",
              total: "$total",
              cash: { $ifNull: ["$payment.cash", 0] },
              transfer: { $ifNull: ["$payment.transfer", 0] },
              debt: { $ifNull: ["$payment.debt", 0] },
              pagadoReal: { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] },
              diferencia: { $subtract: ["$total", { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] }] },
              creada: { $add: ["$createdAt", utcOffset] },
              modificada: { $add: ["$updatedAt", utcOffset] }
            }
          }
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
          totalDiferenciaCliente: 1,
          cantidadOrdenes: { $size: "$ordenes" },
          ordenes: 1
        }
      },
      { $sort: { totalDiferenciaCliente: -1 } }
    ]);

    const fileName = 'reporte_deuda_anidado.json';
    fs.writeFileSync(fileName, JSON.stringify(nestedData, null, 2));

    console.log(`Reporte generado: ${nestedData.length} clientes procesados.`);
    console.log(`Archivo: ${fileName}`);

    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

exportNested();
