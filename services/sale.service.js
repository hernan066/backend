const { Sale, Order, Payment } = require('../models');
const mongoose = require('mongoose');
const StockFifoService = require('./stockFifo.service');
const { generateDocumentCode } = require('./documentNumber.service');

class SaleService {
	/**
	 * Genera un documento de Venta (Factura Interna) desde una Orden.
	 * Ejecuta la baja de stock Real (FIFO).
	 */
	static async generateSaleFromOrder(
		orderId,
		superUser,
		userId,
		externalSession = null
	) {
		const session = externalSession || (await mongoose.startSession());
		if (!externalSession) session.startTransaction();

		try {
			// 1. Validar Orden
			const order = await Order.findOne({ _id: orderId, superUser })
				.populate('items.product')
				.session(session);
			if (!order) throw new Error('Orden no encontrada');

			// Validaciones de estado (Ejemplo: Solo si está entregada)
			if (order.status === 'CANCELLED')
				throw new Error('No se puede generar venta de una orden cancelada');

			// Verificar si ya existe venta para esta orden
			const existingSale = await Sale.findOne({ order: orderId }).session(
				session
			);
			if (existingSale)
				throw new Error('La venta ya fue generada para esta orden');

			// 2. Procesar Items y Consumir FIFO
			const saleItems = [];
			let totalCost = 0;

			for (const item of order.items) {
				const productDoc = item.product;
				const productId = productDoc._id; // Populated

				console.log(
					`DEBUG SaleService: order.status=${order.status}, isReserved=${
						order.status !== 'OPEN'
					}`
				);
				const consumption = await StockFifoService.consumeFIFO(
					{
						productId,
						quantity: item.quantity,
						reason: 'SALE',
						reference: order._id, // Linking movement to Order
						code: `SALE-${Date.now()}-${productId}`, // Unique batch code
						superUser,
						isReserved: order.status !== 'OPEN', // If it was confirmed/preparing/ready, it was reserved
					},
					session
				);

				let itemTotalCost = consumption.totalCost || 0;
				let itemUnitCost =
					item.quantity > 0 ? itemTotalCost / item.quantity : 0;

				// FALLBACK: Si el costo FIFO es 0 (ej: carga inicial sin costo), usar costo del producto maestro
				if (itemTotalCost === 0 && productDoc.cost > 0) {
					itemUnitCost = productDoc.cost;
					itemTotalCost = itemUnitCost * item.quantity;
				}

				totalCost += itemTotalCost;

				saleItems.push({
					product: productId,
					name: item.name,
					img: item.img,
					quantity: item.quantity,
					unitPrice: item.unitPrice,
					unitCost: itemUnitCost,
					total: item.total,
					totalCost: itemTotalCost,
				});
			}

			// 3. Consolidar Pagos
			const payments = await Payment.find({ order: orderId }).session(session);
			const paymentSummary = {
				cash: 0,
				transfer: 0,
				debt: 0,
			};

			// Sumar pagos
			payments.forEach((p) => {
				const key = p.method === 'CASH' ? 'cash' : 'transfer'; // Simplified mapping
				if (paymentSummary[key] !== undefined) {
					paymentSummary[key] += p.amount;
				} else {
					paymentSummary.transfer += p.amount;
				}
			});

			// Calcular deuda remanente (si se permite fiado/cta cte)
			// Si pagado < total, la diferencia es DEBT
			const paidTotal = paymentSummary.cash + paymentSummary.transfer;
			if (paidTotal < order.totals.amount) {
				paymentSummary.debt = order.totals.amount - paidTotal;
			}

			// 4. Crear Sale
			const code = await generateDocumentCode({
				tenantId: superUser,
				prefix: 'VTA',
			});

			const sale = await Sale.create(
				[
					{
						code,
						order: order._id,
						user: userId,
						customer: order.customer,
						business: order.business,
						items: saleItems,
						totals: {
							quantity: order.totals.quantity,
							amount: order.totals.amount,
							cost: totalCost,
							profit: order.totals.amount - totalCost,
						},
						payment: paymentSummary,
						paid: order.paymentStatus === 'PAID',
						saleDate: new Date(),
						superUser,
					},
				],
				{ session }
			);

			// 5. Update Order status to COMPLETED
			order.status = 'COMPLETED';
			await order.save({ session });

			if (!externalSession) await session.commitTransaction();
			return sale[0];
		} catch (error) {
			if (!externalSession) await session.abortTransaction();
			throw error;
		} finally {
			if (!externalSession) session.endSession();
		}
	}
}

module.exports = SaleService;
