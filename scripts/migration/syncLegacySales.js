require('dotenv').config({ path: __dirname + '/../../.env' });
const mongoose = require('mongoose');
const { dbConnection } = require('../../database/config');
const {
	OrderLegacy,
	BusinessEntity,
	Transaction,
	Payment,
	ClientSalesSummary,
	Sale,
	User,
	Role,
} = require('../../models');

const syncLegacySales = async () => {
    const isReset = process.argv.includes('--reset');
    const clientIdx = process.argv.indexOf('--client');
    const specificClientId = clientIdx !== -1 ? process.argv[clientIdx + 1] : null;

    console.log(`--- Iniciando Sincronización PROFUNDA de Módulo Financiero ---`);
    if (isReset) console.log('MODO: RESET TOTAL (Limpiando datos previos)');
    if (specificClientId) console.log(`FILTRO: Solo cliente ${specificClientId}`);

    try {
        await dbConnection();

        if (isReset) {
            console.log('Limpiando colecciones de destino...');
            await Sale.deleteMany({});
            await Transaction.deleteMany({ 'metadata.legacySource': 'migration_v2' });
            await Payment.deleteMany({ flowType: 'ORDER_PAYMENT' });
            await ClientSalesSummary.deleteMany({});
            console.log('Limpieza completada.');
        }

        // Obtención de roles para filtrado
        const clientRole = await Role.findOne({ role: 'CLIENT_ROLE' });
        const clientRoleId = clientRole ? clientRole._id : null;
        if (clientRoleId) console.log(`ID de CLIENT_ROLE detectado: ${clientRoleId}`);

        // Obtener IDs ya procesados para modo incremental
        const processedOrderIds = new Set();
        if (!isReset) {
            const existingSales = await Sale.find({}, 'legacyOrderId');
            existingSales.forEach(s => processedOrderIds.add(s.legacyOrderId.toString()));
            console.log(`Órdenes ya sincronizadas: ${processedOrderIds.size}`);
        }

        // Resolución de ID de cliente (puede ser el nuevo ID o el legacy)
        let legacyIdToFilter = specificClientId;
        if (specificClientId) {
            const entity = await BusinessEntity.findById(specificClientId);
            if (entity && entity.legacyClientId) {
                legacyIdToFilter = entity.legacyClientId;
                console.log(`ID detectado como BusinessEntity. Usando legacyClientId: ${legacyIdToFilter}`);
            }
        }

        // Filtro de órdenes
        const orderQuery = { state: true };
        if (legacyIdToFilter) {
            orderQuery.client = legacyIdToFilter;
        }

        const orders = await OrderLegacy.find(orderQuery);
        const totalOrders = orders.length;
        console.log(`Órdenes a procesar en OrderLegacy: ${totalOrders}`);

        let successCount = 0;
        let skipCount = 0;
        let errorCount = 0;

        const defaultUsersCache = {};

        for (let i = 0; i < totalOrders; i++) {
            const order = orders[i];

            // Saltar si ya fue procesada
            if (!isReset && processedOrderIds.has(order._id.toString())) {
                continue;
            }

            if (i % 50 === 0 || i === totalOrders - 1) {
                console.log(`Progreso: ${((i / totalOrders) * 100).toFixed(2)}% (${i}/${totalOrders})`);
            }

            try {
                // 1. SANEAMIENTO DE DATOS (REGLAS DE NEGOCIO)
                const rawTotal = order.total || 0;
                const rawCash = order.payment?.cash || 0;
                const rawTransfer = order.payment?.transfer || 0;
                const rawDebt = order.payment?.debt || 0;

                // Forzar a entero (Math.round) para limpiar errores de JS
                const finalTotal = Math.round(rawTotal);
                let finalCash = Math.round(rawCash);
                let finalTransfer = Math.round(rawTransfer);
                let finalDebt = Math.round(rawDebt);

                // REPARACIÓN DE ERRORES DE TIPE (Pagos mayores al total)
                if (finalTransfer > finalTotal) finalTransfer = finalTotal;
                if (finalCash > finalTotal) finalCash = finalTotal;

                if (finalCash + finalTransfer > finalTotal) {
                    // Priorizamos transferencias por sobre efectivo si la suma supera el total
                    finalCash = Math.max(0, finalTotal - finalTransfer);
                }

                if (order.paid) {
                    finalDebt = 0;
                    // cash + transfer = total
                    if ((finalCash + finalTransfer) !== finalTotal) {
                        finalCash = finalTotal - finalTransfer;
                    }
                } else {
                    // cash + transfer + debt = total
                    if ((finalCash + finalTransfer + finalDebt) !== finalTotal) {
                        // Ajustamos cash para que la ecuación cierre
                        finalCash = finalTotal - finalTransfer - finalDebt;
                    }
                }

                // Asegurar que cash no sea negativo después del ajuste (si da negativo, ajustamos deuda)
                if (finalCash < 0) {
                    finalDebt += finalCash;
                    finalCash = 0;
                }

                // 2. Vinculación de Entidades
                if (!order.client) {
                    skipCount++;
                    continue;
                }

                const businessEntity = await BusinessEntity.findOne({ legacyClientId: order.client });
                if (!businessEntity) {
                    skipCount++;
                    continue;
                }

                // 3. User Resolution
                let validUserId = null;
                if (order.userCashier && mongoose.Types.ObjectId.isValid(order.userCashier)) {
                    validUserId = order.userCashier;
                } else if (order.userSeller && mongoose.Types.ObjectId.isValid(order.userSeller)) {
                    validUserId = order.userSeller;
                }

                if (!validUserId) {
                    if (defaultUsersCache[order.superUser]) {
                        validUserId = defaultUsersCache[order.superUser];
                    } else {
                        // Buscar cualquier usuario que NO sea cliente (priorizar Admin/Employee)
                        const userQuery = { superUser: order.superUser };
                        if (clientRoleId) {
                            userQuery.role = { $ne: clientRoleId };
                        }
                        
                        const anyStaff = await User.findOne(userQuery).sort({ role: 1 }); // El sort puede ayudar a que ADMIN_ROLE (si tiene ID menor) aparezca primero, o simplemente confiar en el $ne
                        if (anyStaff) {
                            validUserId = anyStaff._id.toString();
                            defaultUsersCache[order.superUser] = validUserId;
                        }
                    }
                }

                if (!validUserId) {
                    console.error(`[ERROR] No se encontró usuario para superUser ${order.superUser}`);
                    errorCount++;
                    continue;
                }

                // 4. Mapeo de Items y Costos
                let totalCost = 0;
                const saleItems = (order.orderItems || []).map(item => {
                    const quantity = item.totalQuantity || 0;
                    const uCost = Math.round(item.unitCost || 0);
                    const uPrice = Math.round(item.unitPrice || 0);
                    const itemTotal = Math.round(uPrice * quantity);
                    const itemTotalCost = Math.round(uCost * quantity);
                    
                    totalCost += itemTotalCost;

                    return {
                        product: item.productId,
                        name: item.name,
                        img: item.img,
                        quantity: quantity,
                        unitPrice: uPrice,
                        unitCost: uCost,
                        total: itemTotal,
                        totalCost: itemTotalCost
                    };
                });

                const totalProfit = finalTotal - totalCost;

                // 5. Crear la VENTA (Sale) - Nueva Fuente de Verdad
                const newSale = new Sale({
                    legacyOrderId: order._id,
                    legacySource: 'migration_v2',
                    code: order.receiptId || `MIG-${order._id.toString().slice(-6)}`,
                    user: validUserId,
                    business: businessEntity._id,
                    customer: businessEntity._id,
                    items: saleItems,
                    totals: {
                        quantity: order.numberOfItems || 0,
                        amount: finalTotal,
                        cost: totalCost,
                        profit: totalProfit
                    },
                    payment: {
                        cash: finalCash,
                        transfer: finalTransfer,
                        debt: finalDebt
                    },
                    paid: order.paid || (finalDebt <= 0),
                    saleDate: order.createdAt || new Date(),
                    superUser: order.superUser
                });
                await newSale.save();

                // 6. Crear Transacción Contable
                await new Transaction({
                    business: businessEntity._id,
                    amount: finalTotal,
                    type: 'sale',
                    occurredAt: order.createdAt || new Date(),
                    superUser: order.superUser,
                    metadata: {
                        legacySource: 'migration_v2', // Para poder borrarlos en el reset
                        legacyOrderId: order._id,
                        saleId: newSale._id
                    }
                }).save();

                // 7. Crear Pagos
                const paymentDate = order.deliveryDate || order.createdAt || new Date();
                if (finalCash > 0) {
                    await new Payment({
                        amount: finalCash,
                        method: 'CASH',
                        flowType: 'ORDER_PAYMENT',
                        customer: businessEntity._id,
                        receivedBy: validUserId,
                        date: paymentDate,
                        superUser: order.superUser,
                        metadata: { saleId: newSale._id }
                    }).save();
                }
                if (finalTransfer > 0) {
                    await new Payment({
                        amount: finalTransfer,
                        method: 'TRANSFER',
                        flowType: 'ORDER_PAYMENT',
                        customer: businessEntity._id,
                        receivedBy: validUserId,
                        date: paymentDate,
                        superUser: order.superUser,
                        metadata: { saleId: newSale._id }
                    }).save();
                }

                // 8. Actualizar Resumen (ClientSalesSummary)
                let summary = await ClientSalesSummary.findOne({ business: businessEntity._id });
                if (!summary) {
                    summary = new ClientSalesSummary({
                        superUser: order.superUser,
                        business: businessEntity._id,
                        client: order.client,
                        totalBuy: 0,
                        totalCost: 0,
                        totalProfits: 0,
                        ordersCount: 0,
                        payment: { cash: 0, transfer: 0, debt: 0 },
                        firstSaleAt: order.createdAt || new Date()
                    });
                }

                summary.totalBuy += finalTotal;
                summary.totalCost += totalCost;
                summary.totalProfits += totalProfit;
                summary.ordersCount += 1;
                summary.payment.cash += finalCash;
                summary.payment.transfer += finalTransfer;
                summary.payment.debt += finalDebt;
                summary.lastSaleAt = order.createdAt || new Date();
                summary.updatedAt = new Date();

                await summary.save();

                successCount++;

            } catch (err) {
                console.error(`[ERROR] Procesando orden ${order._id}:`, err.message);
                errorCount++;
            }
        }

        console.log('\n--- Sincronización Finalizada ---');
        console.log(`Exitosas: ${successCount}`);
        console.log(`Saltadas: ${skipCount}`);
        console.log(`Errores: ${errorCount}`);

    } catch (error) {
        console.error('Error crítico:', error);
    } finally {
        mongoose.disconnect();
        process.exit(0);
    }
};

syncLegacySales();
