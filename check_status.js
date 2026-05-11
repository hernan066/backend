const mongoose = require('mongoose');
require('dotenv').config({ path: __dirname + '/.env' });
const { dbConnection } = require('./database/config');
const { OrderLegacy, Transaction } = require('./models');

const checkStatus = async () => {
    try {
        await dbConnection();
        
        const latestLegacyOrder = await OrderLegacy.findOne({ state: true, status: "Entregado" }).sort({ createdAt: -1 });
        console.log('Latest OrderLegacy (Delivered) createdAt:', latestLegacyOrder ? latestLegacyOrder.createdAt : 'None');
        
        const latestTransaction = await Transaction.findOne({ 'metadata.legacyOrderId': { $exists: true } }).sort({ occurredAt: -1 });
        console.log('Latest Transaction (legacy) occurredAt:', latestTransaction ? latestTransaction.occurredAt : 'None');
        
        const countLegacy = await OrderLegacy.countDocuments({ state: true, status: "Entregado" });
        const countMigrated = await Transaction.countDocuments({ 'metadata.legacyOrderId': { $exists: true } });
        
        console.log(`Total legacy orders (delivered): ${countLegacy}`);
        console.log(`Total migrated transactions: ${countMigrated}`);
        
    } catch (error) {
        console.error('Error during check:', error);
    } finally {
        process.exit(0);
    }
};

checkStatus();
