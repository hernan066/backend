const mongoose = require('mongoose');
require('dotenv').config();

const run = async () => {
    try {
        await mongoose.connect(process.env.MONGODB_CNN_TEST);
        
        const targetAmount = 9000735;
        console.log(`Auditing target amount: ${targetAmount}`);

        // 1. Check Payments
        const p = await mongoose.connection.db.collection('payments').find({ amount: targetAmount }).toArray();
        console.log(`Found ${p.length} payments with this amount.`);
        if (p.length > 0) {
            console.log('Payment Sample:', JSON.stringify(p[0], null, 2));
        }

        // 2. Search OrderLegacy by all relevant numeric fields
        const o = await mongoose.connection.db.collection('order_legacy').find({
            $or: [
                { total: targetAmount },
                { 'payment.transfer': targetAmount },
                { 'payment.cash': targetAmount },
                { 'payment.debt': targetAmount }
            ]
        }).toArray();
        console.log(`Found ${o.length} orders in order_legacy with this amount.`);
        if (o.length > 0) {
            console.log('Order Sample:', JSON.stringify(o[0], null, 2));
        }

        // 3. Search for substrings if legacy data is string-based
        if (o.length === 0) {
            console.log('Searching for orders with IDs or numbers similar to the amount...');
            // Maybe the receiptId was 9000735
            const o2 = await mongoose.connection.db.collection('order_legacy').find({
                $or: [
                    { receiptId: targetAmount.toString() },
                    { orderNumber: targetAmount.toString() }
                ]
            }).toArray();
            console.log(`Found ${o2.length} orders by ID/Number.`);
            if (o2.length > 0) console.log(JSON.stringify(o2[0], null, 2));
        }

        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
};

run();
