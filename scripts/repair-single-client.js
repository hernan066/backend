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

const TARGET_CLIENT_ID = "643ecba06d82b8d7fa815a8a"; // jonatan romanos

const repairClient = async () => {
    console.log(`--- Iniciando REPARACIÓN QUIRÚRGICA para cliente: ${TARGET_CLIENT_ID} ---`);

    try {
        await dbConnection();

        // 0. Buscar BusinessEntity del cliente
        const businessEntity = await BusinessEntity.findOne({ legacyClientId: TARGET_CLIENT_ID });
        if (!businessEntity) {
            console.error('ERROR: No se encontró BusinessEntity para el cliente legacy ID:', TARGET_CLIENT_ID);
            process.exit(1);
        }
        console.log(`Cliente identificado: ${businessEntity.legalName} (${businessEntity._id})`);

        // 1. Limpieza Selectiva
        console.log('Limpiando registros previos del cliente...');
        
        // Borrar transacciones de legado de este cliente
        const deletedTransactions = await Transaction.deleteMany({ 
            business: businessEntity._id, 
            'metadata.legacyOrderId': { $exists: true } 
        });
        console.log(`- ${deletedTransactions.deletedCount} Transacciones eliminadas.`);

        // Borrar pagos de legado de este cliente
        const deletedPayments = await Payment.deleteMany({ 
            customer: businessEntity._id, 
            flowType: 'ORDER_PAYMENT' 
        });
        console.log(`- ${deletedPayments.deletedCount} Pagos eliminados.`);

        // Borrar resumen actual para recalcularlo
        await ClientSalesSummary.deleteMany({ business: businessEntity._id });
        console.log('- Resumen (ClientSalesSummary) eliminado.');

        // 2. Obtener órdenes del cliente
        const orders = await OrderLegacy.find({ 
            client: TARGET_CLIENT_ID,
            state: true, 
            status: "Entregado" 
        });
        console.log(`\nProcesando ${orders.length} órdenes...`);

        const defaultUsersCache = {};
        let successCount = 0;

        for (let order of orders) {
            try {
                // --- SANEAMIENTO DE DATOS MEJORADO (TRUST DEBT) ---
                const originalTotal = order.total || 0;
                const originalCash = order.payment?.cash || 0;
                const originalTransfer = order.payment?.transfer || 0;
                const originalDebt = order.payment?.debt || 0;

                const roundedTotal = parseFloat(originalTotal.toFixed(2));
                const finalTotal = roundedTotal;
                
                // REGLA DE ORO ACTUALIZADA: Ningún componente de pago puede ser negativo
                let finalDebt = Math.max(0, parseFloat((order.payment?.debt || 0).toFixed(2)));
                let finalTransfer = Math.max(0, parseFloat((order.payment?.transfer || 0).toFixed(2)));
                let finalCash = Math.max(0, parseFloat((order.payment?.cash || 0).toFixed(2)));

                // El "Monto Real Pagado" es la diferencia entre el total y la deuda reparada (nunca excede el total)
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

                // Persistimos en OrderLegacy
                await OrderLegacy.updateOne(
                    { _id: order._id },
                    { $set: { "total": roundedTotal, "payment.cash": finalCash, "payment.transfer": finalTransfer, "payment.debt": finalDebt, "paid": finalPaid } }
                );
                // --- FIN SANEAMIENTO ---

                // 3. Crear Transacción
                await new Transaction({
                    business: businessEntity._id,
                    amount: finalTotal,
                    type: 'sale',
                    occurredAt: order.createdAt || new Date(),
                    superUser: order.superUser,
                    metadata: { legacyOrderId: order._id, numberOfItems: order.numberOfItems || 0 },
                }).save();

                // 4. Determinar receptor del pago (validUserId)
                let validUserId = null;
                if (order.userCashier && mongoose.Types.ObjectId.isValid(order.userCashier)) {
                    validUserId = order.userCashier;
                } else {
                    if (!defaultUsersCache[order.superUser]) {
                        const anyUser = await User.findOne({ superUser: order.superUser });
                        if (anyUser) defaultUsersCache[order.superUser] = anyUser._id.toString();
                    }
                    validUserId = defaultUsersCache[order.superUser];
                }

                // 5. Crear Pagos
                const paymentDate = order.deliveryDate || order.createdAt || new Date();
                if (finalCash > 0) {
                    await new Payment({
                        amount: finalCash, method: 'CASH', flowType: 'ORDER_PAYMENT',
                        customer: businessEntity._id, receivedBy: validUserId,
                        date: paymentDate, superUser: order.superUser,
                    }).save();
                }
                if (finalTransfer > 0) {
                    await new Payment({
                        amount: finalTransfer, method: 'TRANSFER', flowType: 'ORDER_PAYMENT',
                        customer: businessEntity._id, receivedBy: validUserId,
                        date: paymentDate, superUser: order.superUser,
                    }).save();
                }

                // 6. Calcular Resumen - Acumular en memoria o actualizar DB
                let summary = await ClientSalesSummary.findOne({ business: businessEntity._id });
                if (!summary) {
                    summary = new ClientSalesSummary({
                        superUser: order.superUser, business: businessEntity._id, client: order.client,
                        totalBuy: 0, totalCost: 0, totalProfits: 0, ordersCount: 0,
                        payment: { cash: 0, transfer: 0, debt: 0 },
                        firstSaleAt: order.createdAt || new Date()
                    });
                }

                // Cálculo de costos (opcional, pero incluido para ser fiel a migrateOrders)
                let orderTotalCost = 0;
                if (order.orderItems) {
                    order.orderItems.forEach(item => {
                        if (item.unitCost && item.totalQuantity) orderTotalCost += (item.unitCost * item.totalQuantity);
                    });
                }
                const orderProfit = finalTotal - orderTotalCost;

                summary.totalBuy += finalTotal;
                summary.totalCost += orderTotalCost;
                summary.totalProfits += orderProfit;
                summary.ordersCount += 1;
                summary.payment.cash += finalCash;
                summary.payment.transfer += finalTransfer;
                summary.payment.debt += finalDebt;
                summary.lastSaleAt = order.createdAt || new Date();
                summary.active = businessEntity.state;
                await summary.save();

                successCount++;
                if (successCount % 10 === 0) console.log(`Procesadas ${successCount}...`);

            } catch (err) {
                console.error(`Error en orden ${order._id}:`, err.message);
            }
        }

        console.log('\n--- Reparación Finalizada ---');
        console.log(`Exito: ${successCount}`);

    } catch (error) {
        console.error('Error fatal:', error);
    } finally {
        process.exit(0);
    }
};

repairClient();
