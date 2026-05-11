require('dotenv').config();
const mongoose = require('mongoose');
const { Sale, OrderLegacy, ClientSalesSummary } = require('./models');

async function audit() {
  try {
    const connStr = process.env.MONGODB_CNN_TEST;
    if (!connStr) throw new Error('MONGODB_CNN_TEST not found in .env');
    
    await mongoose.connect(connStr);
    const superUser = new mongoose.Types.ObjectId('654974527ae94fa111479ad5');

    const legacyDebt = await OrderLegacy.aggregate([
      { $match: { superUser, state: true } },
      { $group: { _id: null, total: { $sum: '$payment.debt' } } }
    ]);

    const newFlowDebt = await Sale.aggregate([
      { $match: { superUser, state: true } },
      { $group: { _id: null, total: { $sum: '$payment.debt' } } }
    ]);

    const summaryDebt = await ClientSalesSummary.aggregate([
      { $match: { superUser } },
      { $group: { _id: null, total: { $sum: '$payment.debt' } } }
    ]);

    // Buscar posibles ventas de "test" con deuda muy grande o sospechosa
    const suspiciousSales = await Sale.find({ 
      superUser, 
      state: true, 
      $or: [
        { 'payment.debt': { $gt: 100000 } },
        { code: /test/i }
      ]
    }).sort({ 'payment.debt': -1 }).limit(20).lean();

    console.log(JSON.stringify({
      legacyDebt: legacyDebt[0]?.total || 0,
      newFlowDebt: newFlowDebt[0]?.total || 0,
      totalCombined: (legacyDebt[0]?.total || 0) + (newFlowDebt[0]?.total || 0),
      summaryDebt: summaryDebt[0]?.total || 0,
      suspiciousSalesCount: suspiciousSales.length,
      suspiciousSales: suspiciousSales.map(s => ({ code: s.code, debt: s.payment.debt, date: s.saleDate }))
    }, null, 2));

    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

audit();
