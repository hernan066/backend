require('dotenv').config({ path: __dirname + '/../.env' });
const mongoose = require('mongoose');
const { dbConnection } = require('../database/config');
const {
	OrderLegacy,
	BusinessEntity,
	Transaction,
	Payment,
	ClientSalesSummary,
	User,
} = require('../models');

const migrateOrders = async () => {
    const isReset = process.argv.includes('--reset');
    console.log(`--- Iniciando Migración ${isReset ? 'TOTAL' : 'INCREMENTAL'} de Módulo Financiero ---`);

    try {
        await dbConnection();

        if (isReset) {
            console.log('Limpiando colecciones (ClientSalesSummary y migraciones parciales de Transaction/Payment)...');
            await ClientSalesSummary.deleteMany({});
            await Transaction.deleteMany({ 'metadata.legacyOrderId': { $exists: true } });
            await Payment.deleteMany({ flowType: 'ORDER_PAYMENT' }); 
            console.log('Limpieza inicial completada. Todo en blanco.');
        } else {
            console.log('Modo incremental activado. Saltando órdenes ya migradas.');
        }

        // Obtener IDs de órdenes ya migradas para evitar duplicados
        const migratedOrderIds = new Set();
        if (!isReset) {
            const existingTransactions = await Transaction.find({ 'metadata.legacyOrderId': { $exists: true } }, 'metadata.legacyOrderId');
            existingTransactions.forEach(t => migratedOrderIds.add(t.metadata.legacyOrderId.toString()));
            console.log(`Órdenes ya migradas anteriormente: ${migratedOrderIds.size}`);
        }

        // Encontramos todas las órdenes antiguas que estén activas y entregadas
        const orders = await OrderLegacy.find({ 
            state: true, 
            status: "Entregado" 
        });
        const totalOrders = orders.length;

        console.log(`Órdenes totales en base legacy: ${totalOrders}`);

        if (totalOrders === 0) {
            console.log('No hay órdenes para procesar. Saliendo...');
            process.exit(0);
        }

        let successCount = 0;
        let skipCount = 0;
        let errorCount = 0;

        // Caché de usuarios por superUser para evitar muchísimas consultas redundantes
        const defaultUsersCache = {};

        for (let i = 0; i < totalOrders; i++) {
            const order = orders[i];

            // 0. Saltar si ya fue migrada (modo incremental)
            if (!isReset && migratedOrderIds.has(order._id.toString())) {
                continue;
            }

            // Porcentaje de progreso
            if (i % 25 === 0 || i === totalOrders - 1) {
                const percent = ((i / totalOrders) * 100).toFixed(2);
                console.log(`Progreso: ${percent}% (${i}/${totalOrders}) procesadas...`);
            }

            try {
                // --- SANEAMIENTO DE DATOS MEJORADO (TRUST DEBT) ---
                const originalTotal = order.total || 0;
                const originalCash = order.payment?.cash || 0;
                const originalTransfer = order.payment?.transfer || 0;
                const originalDebt = order.payment?.debt || 0;

                const roundedTotal = parseFloat(originalTotal.toFixed(2));
                const finalTotal = roundedTotal;
                
                // REGLA DE ORO FINAL: Ningún componente de pago puede ser negativo
                let finalDebt = Math.max(0, parseFloat((originalDebt || 0).toFixed(2)));
                let finalTransfer = Math.max(0, parseFloat((originalTransfer || 0).toFixed(2)));
                let finalCash = Math.max(0, parseFloat((originalCash || 0).toFixed(2)));

                // El "Monto Real Pagado" es la diferencia entre el total y la deuda reparada
                const totalTargetAPagar = parseFloat((roundedTotal - finalDebt).toFixed(2));

                // Re-distribuimos cash y transfer para que sumen exactamente totalTargetAPagar
                if (parseFloat((finalCash + finalTransfer).toFixed(2)) !== totalTargetAPagar) {
                    // Prioridad a Transferencia (más auditable)
                    if (finalTransfer > totalTargetAPagar) {
                        finalTransfer = totalTargetAPagar;
                        finalCash = 0;
                    } else {
                        // El resto va a efectivo (siempre que no supere lo que falta para llegar al objetivo)
                        finalCash = parseFloat((totalTargetAPagar - finalTransfer).toFixed(2));
                    }
                }

                const finalPaid = finalDebt <= 0;

                // Persistimos el saneamiento en la colección OrderLegacy para que sea permanente
                if (originalTotal !== roundedTotal || originalCash !== finalCash || originalTransfer !== finalTransfer || originalDebt !== finalDebt || order.paid !== finalPaid) {
                    await OrderLegacy.updateOne(
                        { _id: order._id },
                        { $set: { "total": roundedTotal, "payment.cash": finalCash, "payment.transfer": finalTransfer, "payment.debt": finalDebt, "paid": finalPaid } }
                    );
                }
                // --- FIN SANEAMIENTO ---

                // 1. Verificar si hay un cliente vinculado
                if (!order.client) {
                    skipCount++;
                    continue; // Órdenes antiguas sin cliente no impactan en el resumen de cartera
                }

                // 2. Buscar al BusinessEntity correspondiente usando el ID legado
                const businessEntity = await BusinessEntity.findOne({ legacyClientId: order.client });
                if (!businessEntity) {
                    // Si no mapeó el local, tampoco podemos asentarlo correctamente en la nueva estructura
                    skipCount++;
                    continue;
                }

                // 3. Crear el evento de transacción contable
                const transaction = new Transaction({
                    business: businessEntity._id,
                    amount: finalTotal, // Usar valor saneado
                    type: 'sale',
                    occurredAt: order.createdAt || new Date(),
                    superUser: order.superUser,
                    metadata: {
                        legacyOrderId: order._id,
                        numberOfItems: order.numberOfItems || 0,
                    },
                });
                await transaction.save();

                // 4. Procesar el responsable de recibir los pagos
                let validUserId = null;
                // Intentamos buscar un User ID que sea válido para Mongoose
                if (order.userCashier && mongoose.Types.ObjectId.isValid(order.userCashier)) {
                    validUserId = order.userCashier;
                } else if (order.userSeller && mongoose.Types.ObjectId.isValid(order.userSeller)) {
                    validUserId = order.userSeller;
                }
                
                // Si no hay ninguno, buscamos un usuario de la tenant (superUser)
                if (!validUserId) {
                    if (defaultUsersCache[order.superUser]) {
                        validUserId = defaultUsersCache[order.superUser];
                    } else {
                        const anyUser = await User.findOne({ superUser: order.superUser });
                        if (anyUser) {
                            validUserId = anyUser._id.toString();
                            defaultUsersCache[order.superUser] = validUserId;
                        }
                    }
                }

                // 5. Crear los registros de Pagos Reales (Efectivo o Transferencia)
                if (order.payment) {
                    const paymentDate = order.deliveryDate || order.createdAt || new Date();

                    if (finalCash > 0) { // Usar valor saneado
                        await new Payment({
                            amount: finalCash,
                            method: 'CASH',
                            flowType: 'ORDER_PAYMENT',
                            customer: businessEntity._id,
                            receivedBy: validUserId, // Obligatorio en el schema
                            date: paymentDate,
                            superUser: order.superUser,
                        }).save();
                    }

                    if (finalTransfer > 0) { // Usar valor saneado
                        await new Payment({
                            amount: finalTransfer,
                            method: 'TRANSFER',
                            flowType: 'ORDER_PAYMENT',
                            customer: businessEntity._id,
                            receivedBy: validUserId,
                            date: paymentDate,
                            superUser: order.superUser,
                        }).save();
                    }
                }

                // 6. Calcular Costos y Ganancias para el Resumen
                let orderTotalCost = 0;
                if (order.orderItems && order.orderItems.length > 0) {
                    for (const item of order.orderItems) {
                        if (item.unitCost && item.totalQuantity) {
                            orderTotalCost += (item.unitCost * item.totalQuantity);
                        }
                    }
                }
                const orderProfit = (order.total || 0) - orderTotalCost;

                // 7. Consolidar la información en ClientSalesSummary
                let summary = await ClientSalesSummary.findOne({ superUser: order.superUser, client: order.client });
                
                if (!summary) {
                    summary = await ClientSalesSummary.findOne({ superUser: order.superUser, business: businessEntity._id });
                }

                if (!summary) {
                    summary = new ClientSalesSummary({
                        superUser: order.superUser,
                        business: businessEntity._id,
                        client: order.client, // Viejos esquemas requieren client
                        totalBuy: 0,
                        totalCost: 0,
                        totalProfits: 0,
                        ordersCount: 0,
                        payment: { cash: 0, transfer: 0, debt: 0 },
                        firstSaleAt: order.createdAt || new Date()
                    });
                } else {
                    // Si encontramos el resumen viejo aseguramos que se enlace con el nuevo BusinessEntity
                    if (!summary.business || summary.business.toString() !== businessEntity._id.toString()) {
                        summary.business = businessEntity._id;
                    }
                }

                // Asegurar inicialización de objeto payment
                if (!summary.payment) {
                    summary.payment = { cash: 0, transfer: 0, debt: 0 };
                }

                // Incrementos
                summary.totalBuy = (summary.totalBuy || 0) + finalTotal;
                summary.totalCost = (summary.totalCost || 0) + orderTotalCost;
                summary.totalProfits = (summary.totalProfits || 0) + orderProfit;
                summary.ordersCount = (summary.ordersCount || 0) + 1;
                
                summary.payment.cash = (summary.payment.cash || 0) + finalCash;
                summary.payment.transfer = (summary.payment.transfer || 0) + finalTransfer;
                summary.payment.debt = (summary.payment.debt || 0) + finalDebt;

                summary.active = businessEntity.state;
                summary.lastSaleAt = order.createdAt || new Date();
                summary.updatedAt = new Date();

                await summary.save();

                successCount++;

            } catch (err) {
                console.error(`[ERROR] Procesando la orden ${order._id}:`, err.message);
                errorCount++;
            }
        }

        console.log('\n--- Migración Finalizada ---');
        console.log(`Total procesadas con éxito: ${successCount}`);
        console.log(`Órdenes saltadas (sin cliente identificable): ${skipCount}`);
        console.log(`Errores: ${errorCount}`);

    } catch (error) {
        console.error('Error al iniciar la migración:', error);
    } finally {
        process.exit(0);
    }
};

migrateOrders();
