require('dotenv').config({ path: '../.env' });
const mongoose = require('mongoose');
const { OrderLegacy } = require('../models');

async function getStats() {
  try {
    const connStr = process.env.MONGODB_CNN_TEST;
    await mongoose.connect(connStr);
    
    const superUser = new mongoose.Types.ObjectId('654974527ae94fa111479ad5');
    
    const stats = await OrderLegacy.aggregate([
      { 
        $match: { 
          superUser, 
          state: true, 
          $or: [ 
            { paid: false }, 
            { $expr: { $lt: [ { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] }, "$total" ] } } 
          ] 
        } 
      },
      { 
        $project: { 
          diferencia: { 
            $subtract: [
                "$total", 
                { $add: [{ $ifNull: ["$payment.cash", 0] }, { $ifNull: ["$payment.transfer", 0] }] }
            ] 
          } 
        } 
      },
      { 
        $group: { 
          _id: null, 
          totalCount: { $sum: 1 }, 
          lessThan1000: { 
            $sum: { $cond: [{ $lte: ["$diferencia", 1000] }, 1, 0] } 
          }, 
          moreThan1000: { 
            $sum: { $cond: [{ $gt: ["$diferencia", 1000] }, 1, 0] } 
          } 
        } 
      }
    ]);

    console.log(JSON.stringify(stats[0], null, 2));
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

getStats();
