const { Payment, Order } = require('../models');
const mongoose = require('mongoose');
const cashierService = require('./cashierSessionService');

class PaymentService {
	static async registerPayment(
		{
			amount,
			method,
			flowType,
			orderId,
			saleId,
			customerId,
			receivedBy,
			cashierSession,
			notes,
			adjustmentReason,
			superUser,
		},
		externalSession = null
	) {
		const session = externalSession || (await mongoose.startSession());
		if (!externalSession) session.startTransaction();

		try {
			// 1. Validar reglas de negocio

			// 1.1 Auto-Assign Cashier Session if not provided
			let finalCashierSession = cashierSession;
			if (!cashierSession && receivedBy) {
				try {
					// Use internal lookup to avoid overhead or recursive weirdness
					// But we can use the service safely
					const activeSession = await cashierService.getActiveSession(
						receivedBy
					);
					if (activeSession) {
						finalCashierSession = activeSession._id;
					}
				} catch (err) {
					console.warn('Could not auto-link cashier session:', err.message);
				}
			}

			// 2. Crear Pago
			const payment = await Payment.create(
				[
					{
						amount,
						method,
						flowType,
						order: orderId,
						sale: saleId,
						customer: customerId,
						receivedBy,
						cashierSession: finalCashierSession,
						notes,
						adjustmentReason,
						superUser,
					},
				],
				{ session }
			);

			// 3. Si es pago de orden o deuda, actualizar estado
			if (
				orderId &&
				(flowType === 'ORDER_PAYMENT' || flowType === 'DEBT_PAYMENT')
			) {
				const order = await Order.findById(orderId).session(session);
				if (!order) throw new Error('Orden no encontrada');

				// Calcular total pagado para esta orden
				const allPayments = await Payment.find({
					order: orderId,
					superUser,
				}).session(session);

				const totalPaid = allPayments.reduce((acc, p) => acc + p.amount, 0);

				let newStatus = 'PENDING';
				if (totalPaid >= order.totals.amount) {
					newStatus = 'PAID';
				} else if (totalPaid > 0) {
					newStatus = 'PARTIAL';
				}

				if (order.paymentStatus !== newStatus) {
					order.paymentStatus = newStatus;
					await order.save({ session });
				}
			}

			// 4. ACTUALIZAR RESUMEN DE VENTAS (Métrica central de deuda)
			if (customerId && (flowType === 'DEBT_PAYMENT' || flowType === 'ORDER_PAYMENT')) {
				const ClientSalesSummary = require('../models/clientSalesSummary');
				let paymentField;
				if (method === 'TRANSFER') {
					paymentField = 'payment.transfer';
				} else if (method === 'ADJUSTMENT') {
					paymentField = 'payment.adjustment';
				} else if (method === 'UNCOLLECTIBLE_DEBT') {
					paymentField = 'payment.uncollectibleDebt';
				} else {
					paymentField = 'payment.cash';
				}

				await ClientSalesSummary.updateOne(
					{ business: customerId, superUser },
					{
						$inc: {
							[paymentField]: amount,
							'payment.debt': -amount,
						},
						$set: { updatedAt: new Date() },
					},
					{ session }
				);
			}

			if (!externalSession) await session.commitTransaction();
			return payment[0];
		} catch (error) {
			if (!externalSession) await session.abortTransaction();
			throw error;
		} finally {
			if (!externalSession) session.endSession();
		}
	}
}

module.exports = PaymentService;
