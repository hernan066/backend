require('dotenv').config({ path: __dirname + '/../.env' });
const { dbConnection } = require('../database/config');
const { updateTenantTopProducts } = require('../services/kpiService');
const { SuperUser } = require('../models');

const run = async () => {
    try {
        await dbConnection();
        const users = await SuperUser.find();
        for (const u of users) {
            await updateTenantTopProducts(u._id);
        }
        console.log("Top Products actualizados exitosamente en histórico.");
    } catch (e) {
        console.error(e);
    } finally {
        process.exit(0);
    }
}

run();
