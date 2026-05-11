require('dotenv').config({ path: '../.env' });
const mongoose = require('mongoose');
const { OrderLegacy } = require('../models');

async function getCount() {
  try {
    const connStr = process.env.MONGODB_CNN_TEST;
    await mongoose.connect(connStr);
    
    const superUser = new mongoose.Types.ObjectId('654974527ae94fa111479ad5');
    
    const count = await OrderLegacy.countDocuments({
      superUser,
      state: true,
      'payment.debt': 0,
      $expr: {
        $ne: [
          { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] },
          "$total"
        ]
      }
    });

    console.log('Ordenes con debt 0 e inconsistencia:', count);
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

getCount();
