require('dotenv').config({ path: __dirname + '/../.env' });
const { dbConnection } = require('../database/config');
const { BusinessEntity, ClientSalesSummary, ClientAccount } = require('../models');

const updateStatusBySales = async () => {
    console.log('--- Iniciando Evaluación de Actividad por Ventas (30 Días) ---');

    try {
        await dbConnection();

        // Evaluamos esto para todos los que sean clientes
        const entities = await BusinessEntity.find({ isClient: true });
        console.log(`Negocios totales a procesar: ${entities.length}`);

        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        let activeCount = 0;
        let inactiveCount = 0;
        let errorCount = 0;
        let count = 0;

        for (const entity of entities) {
            count++;

            // Porcentaje de progreso
            if (count % 25 === 0 || count === entities.length) {
                const percent = ((count / entities.length) * 100).toFixed(2);
                console.log(`Progreso: ${percent}% (${count}/${entities.length}) procesados...`);
            }

            try {
                // Buscamos su sumario de ventas (por ID nuevo o legado por las dudas)
                const summary = await ClientSalesSummary.findOne({
                    $or: [
                        { business: entity._id },
                        { client: entity.legacyClientId }
                    ]
                });
                
                let isActive = false;

                // Chequeamos si hubo alguna venta que caiga en los últimos 30 días
                if (summary && summary.lastSaleAt) {
                    const lastSaleDate = new Date(summary.lastSaleAt);
                    if (lastSaleDate >= thirtyDaysAgo) {
                        isActive = true;
                    }
                }

                // 1. Actualizar Datos en BusinessEntity
                entity.state = isActive;
                entity.lifecycleStage = isActive ? 'client' : 'inactive';
                await entity.save();

                // 2. Actualizar Datos en ClientAccount
                const account = await ClientAccount.findOne({ business: entity._id });
                if (account) {
                    account.status = isActive ? 'active' : 'closed';
                    account.lifecycleStage = isActive ? 'active_client' : 'inactive_client';
                    await account.save();
                }

                // Contadores y logueos
                if (isActive) {
                    activeCount++;
                } else {
                    inactiveCount++;
                }

            } catch (err) {
                console.error(`[ERROR] Procesando entidad ${entity._id}:`, err.message);
                errorCount++;
            }
        }

        console.log('\n--- Evaluación Finalizada ---');
        console.log(`✅ Clientes considerados ACTIVOS (compras recientes): ${activeCount}`);
        console.log(`❌ Clientes marcados como INACTIVOS (sin compras en 30 días): ${inactiveCount}`);
        console.log(`⚠️ Errores: ${errorCount}`);

    } catch (error) {
        console.error('Error general de conexión:', error);
    } finally {
        process.exit(0);
    }
};

updateStatusBySales();
