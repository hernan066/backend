require('dotenv').config({ path: __dirname + '/../.env' });
const { dbConnection } = require('../database/config');
const { BusinessEntity, ClientSalesSummary, TenantSettings } = require('../models');

const updateBusinessMetrics = async () => {
    console.log('--- Iniciando Actualización de KPIs (Salud y Potencial) ---');

    try {
        await dbConnection();

        // Procesamos todas las entidades (incluso prospectos)
        const entities = await BusinessEntity.find();
        console.log(`Negocios totales a procesar: ${entities.length}`);

        const now = new Date();

        // Obtener configuraciones de KPI (tomar la primera o usar defaults si no existe)
        const settings = await TenantSettings.findOne() || {};
        const kpiConfig = settings.kpiConfig || {};
        
        const healthScoreDays = kpiConfig.healthScoreDays || { excellent: 30, good: 60, fair: 90, poor: 180 };
        const potentialScoreAvgTicket = kpiConfig.potentialScoreAvgTicket || { fiveStars: 250000, fourStars: 100000, threeStars: 50000, twoStars: 20000 };

        let updatedCount = 0;
        let count = 0;

        for (const entity of entities) {
            count++;

            // Porcentaje de progreso visual en consola
            if (count % 25 === 0 || count === entities.length) {
                const percent = ((count / entities.length) * 100).toFixed(2);
                console.log(`Progreso: ${percent}% (${count}/${entities.length})...`);
            }

            try {
                const summary = await ClientSalesSummary.findOne({
                    $or: [
                        { business: entity._id },
                        { client: entity.legacyClientId }
                    ]
                });

                if (summary) {
                    let needsUpdate = false;

                    // 1. Calcular Salud (Health Score) basado en Recencia
                    if (summary.lastSaleAt) {
                        const lastSaleDate = new Date(summary.lastSaleAt);
                        const diffTime = Math.abs(now - lastSaleDate);
                        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

                        let health = 0;
                        if (diffDays <= healthScoreDays.excellent) health = 100;
                        else if (diffDays <= healthScoreDays.good) health = 75;
                        else if (diffDays <= healthScoreDays.fair) health = 50;
                        else if (diffDays <= healthScoreDays.poor) health = 25;
                        else health = 10;

                        entity.healthScore = health;
                        entity.lastInteractionAt = lastSaleDate;
                        needsUpdate = true;
                    }

                    // 2. Calcular Potencial (Estrellas 1-5) basado en Frecuencia
                    if (summary.ordersCount > 0) {
                        let potential = 1;
                        const qty = summary.ordersCount;
                        const amount = summary.totalBuy || 0;

                        const avgTicket = qty > 0 ? (amount / qty) : 0;

                        if (avgTicket >= potentialScoreAvgTicket.fiveStars) potential = 5;
                        else if (avgTicket >= potentialScoreAvgTicket.fourStars) potential = 4;
                        else if (avgTicket >= potentialScoreAvgTicket.threeStars) potential = 3;
                        else if (avgTicket >= potentialScoreAvgTicket.twoStars) potential = 2;
                        else potential = 1;

                        entity.potentialScore = potential;
                        
                        // Si compró, indudablemente es cliente
                        if (entity.lifecycleStage === 'prospect' || entity.lifecycleStage === 'lead') {
                            entity.lifecycleStage = 'client';
                        }
                        
                        // Además, marcar si es cliente explícitamente en booleano
                        entity.isClient = true;

                        needsUpdate = true;
                    }

                    if (needsUpdate) {
                        await entity.save();
                        updatedCount++;
                    }
                }

            } catch (err) {
                console.error(`[ERROR] Procesando la entidad ${entity._id}:`, err.message);
            }
        }

        console.log('\n--- Actualización de Métricas Finalizada ---');
        console.log(`✅ Entidades actualizadas con métricas históricas: ${updatedCount}`);

    } catch (error) {
        console.error('Error general:', error);
    } finally {
        process.exit(0);
    }
};

updateBusinessMetrics();
