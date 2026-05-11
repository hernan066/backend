const { BusinessEntity, ClientSalesSummary, TenantSettings, Sale } = require('../models');

/**
 * Función que actualiza masivamente los KPIs (Health Score & Potential Stars)
 * para todos los clientes de un superUser (inquilino) determinado.
 * @param {ObjectId|string} superUserId 
 */
const updateTenantKpis = async (superUserId) => {
    try {
        console.log(`[KPI Worker] Iniciando recalificación de clientes para tenant: ${superUserId}`);
        
        // 1. Obtener configuraciones de KPI del tenant (o usar defaults si no existe)
        const settings = await TenantSettings.findOne({ superUser: superUserId }) || {};
        const kpiConfig = settings.kpiConfig || {};
        
        const healthScoreDays = kpiConfig.healthScoreDays || { excellent: 30, good: 60, fair: 90, poor: 180 };
        const potentialScoreAvgTicket = kpiConfig.potentialScoreAvgTicket || { fiveStars: 250000, fourStars: 100000, threeStars: 50000, twoStars: 20000 };

        // 2. Obtener todas las entidades asignadas a ese SuperUsuario (Clientes o con chance a serlo)
        const entities = await BusinessEntity.find({ superUser: superUserId });
        if (!entities || entities.length === 0) {
            console.log(`[KPI Worker] No hay entidades para procesar en el tenant ${superUserId}`);
            return;
        }

        const now = new Date();
        let updatedCount = 0;

        // 3. Iterar entidades y aplicar matemática (Background Processing)
        for (const entity of entities) {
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

                    // 2. Calcular Potencial (Estrellas 1-5) basado en Ticket Promedio
                    if (summary.ordersCount > 0) {
                        let potential = 1;
                        const qty = summary.ordersCount;
                        const amount = summary.totalBuy || 0;

                        // Se utiliza el ticket medio para clasificar al cliente
                        const avgTicket = qty > 0 ? (amount / qty) : 0;

                        if (avgTicket >= potentialScoreAvgTicket.fiveStars) potential = 5;
                        else if (avgTicket >= potentialScoreAvgTicket.fourStars) potential = 4;
                        else if (avgTicket >= potentialScoreAvgTicket.threeStars) potential = 3;
                        else if (avgTicket >= potentialScoreAvgTicket.twoStars) potential = 2;
                        else potential = 1;

                        entity.potentialScore = potential;
                        
                        // Validar etapa vital
                        if (entity.lifecycleStage === 'prospect' || entity.lifecycleStage === 'lead') {
                            entity.lifecycleStage = 'client';
                        }
                        
                        entity.isClient = true;
                        needsUpdate = true;
                    }

                    if (needsUpdate) {
                        await entity.save();
                        updatedCount++;
                    }
                }
            } catch (err) {
                console.error(`[KPI Worker ERROR] Procesando la entidad ${entity._id}:`, err.message);
            }
        }

        console.log(`[KPI Worker SUCCESS] Finalizado tenant ${superUserId}. Entidades actualizadas: ${updatedCount}`);

        // Segundo Paso: Agregación masiva de Mix de Compras (Top Products)
        await updateTenantTopProducts(superUserId);

    } catch (error) {
        console.error(`[KPI Worker FATAL] Error general para el tenant ${superUserId}:`, error);
    }
};

/**
 * Agrega e inyecta el Mix de Compras (Top 10 productos comprados históricamente)
 */
const updateTenantTopProducts = async (superUserId) => {
    console.log(`[Ranking Worker] Generando Top Products para tenant ${superUserId}...`);
    try {
        console.log(`[Ranking Worker] 1. Agregando Ventas Update 2.0...`);
        // 1. Agrupar items de Ventas Nuevas (Sale)
        const salesAgg = await Sale.aggregate([
            { $match: { superUser: superUserId, business: { $exists: true, $ne: null } } },
            { $unwind: "$items" },
            { 
                $group: { 
                    _id: { business: "$business", product: "$items.product" }, 
                    name: { $first: "$items.name" },
                    quantity: { $sum: "$items.quantity" },
                    amount: { $sum: "$items.total" } 
                }
            },
            { $sort: { "_id.business": 1, amount: -1 } },
            { 
                $group: {
                    _id: "$_id.business",
                    topProducts: {
                        $push: {
                            productId: "$_id.product",
                            name: "$name",
                            quantity: "$quantity",
                            amount: "$amount"
                        }
                    }
                }
            }
        ]);
        console.log(`[Ranking Worker] ✔ Encontrados ${salesAgg.length} clientes con historial nuevo.`);

        // 2. Legacy was already migrated to Sale flow
        
        const summaries = await ClientSalesSummary.find({ superUser: superUserId });
        console.log(`[Ranking Worker] ✔ Evaluando ${summaries.length} Perfiles de Clientes...`);

        let updatedCount = 0;
        let countConsole = 0;

        for (const summary of summaries) {
            countConsole++;
            if (countConsole % 200 === 0) {
                console.log(`[Ranking Worker] Progreso de Fusión: ${countConsole} / ${summaries.length}`);
            }

            let combinedProductsMap = {}; 

            // Buscar en Sale Agg (Time O(1))
            const businessIdStr = summary.business ? summary.business.toString() : null;
            const newSalesTop = businessIdStr ? salesMap[businessIdStr] : null;

            if (newSalesTop) {
                for (const p of newSalesTop) {
                    const strId = p.productId ? p.productId.toString() : 'unknown';
                    combinedProductsMap[strId] = {
                        productId: p.productId,
                        name: p.name || 'Desconocido',
                        quantity: p.quantity,
                        amount: p.amount
                    };
                }
            }

            // Transformar map a array, ordenar por 'amount' (Dinero Invertido) y cortar en Top 5
            const finalTopProducts = Object.values(combinedProductsMap)
                .sort((a, b) => b.amount - a.amount)
                .slice(0, 5); // Reducimos a top 5 para ser más limpios

            // Guardar en la base de datos
            if (finalTopProducts.length > 0) {
                summary.topProducts = finalTopProducts;
                await summary.save();
                updatedCount++;
            }
        }

        console.log(`[Ranking Worker SUCCESS] Terminado. Mix de Productos inyectados en ${updatedCount} clientes.`);

    } catch (err) {
        console.error(`[Ranking Worker ERROR] Falla al generar Top Products para ${superUserId}:`, err);
    }
}

module.exports = {
    updateTenantKpis,
    updateTenantTopProducts
};
