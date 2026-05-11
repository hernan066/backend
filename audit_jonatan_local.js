const mongoose = require('mongoose');
require('dotenv').config();

const run = async () => {
    try {
        await mongoose.connect(process.env.MONGODB_CNN_TEST);
        
        // Jonatan Romanos (BusinessEntity ID based on payment found earlier)
        const bizId = '69c2ddf5fc9a29b34309847e';
        const biz = await mongoose.connection.db.collection('business_entities').findOne({
            _id: new mongoose.Types.ObjectId(bizId)
        });
        
        if (!biz) {
            console.log('Business not found');
            process.exit(1);
        }

        const legacyId = biz.legacyClientId;
        console.log(`Searching orders for legacyId: ${legacyId}`);

        const startDate = new Date('2024-11-25T00:00:00Z');
        const endDate = new Date('2024-11-27T23:59:59Z');

        const orders = await mongoose.connection.db.collection('order_legacy').find({
            client: legacyId,
            createdAt: { $gte: startDate, $lte: endDate }
        }).toArray();

        console.log('--- Orders Found ---');
        console.log(JSON.stringify(orders, null, 2));

        const payments = await mongoose.connection.db.collection('payments').find({
            customer: new mongoose.Types.ObjectId(bizId),
            date: { $gte: startDate, $lte: endDate }
        }).toArray();

        console.log('--- Payments Found (New Collection) ---');
        console.log(JSON.stringify(payments, null, 2));

        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
};

run();
