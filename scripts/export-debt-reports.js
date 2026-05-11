require('dotenv').config({ path: '../.env' });
const mongoose = require('mongoose');
const fs = require('fs');
const { OrderLegacy } = require('../models');

async function exportReports() {
  try {
    const connStr = process.env.MONGODB_CNN_TEST;
    if (!connStr) throw new Error('MONGODB_CNN_TEST not found in .env');
    
    await mongoose.connect(connStr);
    
    const superUser = new mongoose.Types.ObjectId('654974527ae94fa111479ad5');
    console.log('Generando reportes de deuda legada (CSV y JSON)...');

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
          nombreRef: { $first: "$shippingAddress.name" },
          apellidoRef: { $first: "$shippingAddress.lastName" },
          cantidadOrdenes: { $sum: 1 },
          deudaTotalFacturada: { $sum: "$total" },
          pagadoTotal: { 
            $sum: { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] } 
          },
          deudaRegistradaTotal: { $sum: { $ifNull: ["$payment.debt", 0] } }
        }
      },
      {
        $project: {
          cliente: { $trim: { input: { $concat: [{ $ifNull: ["$nombreRef", "S/N"] }, " ", { $ifNull: ["$apellidoRef", ""] }] } } },
          cantidadOrdenes: 1,
          deudaTotalFacturada: { $round: ["$deudaTotalFacturada", 2] },
          pagadoTotal: { $round: ["$pagadoTotal", 2] },
          diferenciaReal: { $round: [{ $subtract: ["$deudaTotalFacturada", "$pagadoTotal"] }, 2] },
          deudaSistemaViejo: { $round: ["$deudaRegistradaTotal", 2] }
        }
      },
      { $sort: { diferenciaReal: -1 } }
    ]);

    // 1. Exportación JSON resumida
    const jsonFileName = 'resumen_deuda_clientes.json';
    fs.writeFileSync(jsonFileName, JSON.stringify(groupedClients, null, 2));

    // 2. Exportación CSV (Excel)
    // Usamos punto y coma (;) para compatibilidad directa con Excel en español
    const header = "Cliente;Ordenes;Total Facturado;Total Pagado;Diferencia Real (Saldo);Deuda Sistema Viejo\n";
    const csvContent = groupedClients.map(c => 
      `${c.cliente};${c.cantidadOrdenes};${c.deudaTotalFacturada.toFixed(2)};${c.pagadoTotal.toFixed(2)};${c.diferenciaReal.toFixed(2)};${c.deudaSistemaViejo.toFixed(2)}`
    ).join("\n");

    const csvFileName = 'planilla_deudas_legadas.csv';
    fs.writeFileSync(csvFileName, "\ufeff" + header + csvContent); // Con BOM para UTF-8

    console.log(`Reportes generados con éxito:`);
    console.log(`- JSON: ${jsonFileName}`);
    console.log(`- CSV: ${csvFileName}`);

    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

exportReports();
