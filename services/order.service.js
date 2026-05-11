const { Order, Product, Stock, StockMovement } = require('../models');
const mongoose = require('mongoose');
const { generateDocumentCode } = require('./documentNumber.service');

class OrderService {
	/**
	 * Crea una orden en estado OPEN (Draft)
	 * Valida existencia de productos y congela precios.
	 */
	static async createOrder(
		{
			items,
			customer,
			business,
			orderType,
			orderGenerationType,
			user,
			superUser,
			shippingAddress,
			deliveryZone,
			originalMessage,
			status,
			logisticStatus,
			deliveryTruck,
			notes,
		},
		session = null
	) {
		// 1. Validar productos y calcular totales
		let totalAmount = 0;
		let totalQuantity = 0;
		const orderItems = [];

		for (const item of items) {
			const product = await Product.findById(item.product)
				.session(session)
				.lean();
			if (!product) {
				throw new Error(`Producto ${item.product} no encontrado`);
			}

			// Snapshot de precios (Price Freeze)
			const unitPrice = item.unitPrice ?? product.price ?? 0;

			if (unitPrice <= 0) {
				throw new Error(`El precio para ${product.name} debe ser mayor a 0`);
			}

			// Validar Límite de Precio (+20%)
			// Solo si el producto tiene precio base
			if (product.price > 0 && unitPrice > product.price * 1.2) {
				throw new Error(
					`El precio de ${product.name} (${unitPrice}) excede el límite permitido del 20% sobre el precio de lista (${product.price}).`
				);
			}

			// Validar Precio Mínimo (Costo)
			// Intentar estimar costo FIFO, fallback a costo maestro
			let estimatedUnitCost = 0;
			if (product.cost > 0) estimatedUnitCost = product.cost;

			// TODO: En el futuro, podríamos usar StockFifoService.getEstimatedCostFIFO
			// pero eso requiere validación de stock disponible que se hace al confirmar.
			// Por ahora, usamos el costo maestro para evitar bloqueos en draft si no hay stock aun.

			if (estimatedUnitCost > 0 && unitPrice < estimatedUnitCost) {
				throw new Error(
					`El precio de ${product.name} (${unitPrice}) es menor al costo (${estimatedUnitCost}). No se permite venta bajo costo.`
				);
			}

			const total = unitPrice * item.quantity;

			totalAmount += total;
			totalQuantity += item.quantity;

			orderItems.push({
				product: product._id,
				name: product.name,
				img: product.img,
				quantity: item.quantity,
				unitPrice: unitPrice,
				total: total,
			});
		}

		const code = await generateDocumentCode({
			tenantId: superUser,
			prefix: 'ORD',
		});

		// 2. Crear la orden
		const orderData = {
			code,
			user,
			customer,
			business,
			orderType,
			orderGenerationType,
			superUser,
			shippingAddress: orderType === 'DELIVERY' ? shippingAddress : null,
			deliveryZone: orderType === 'DELIVERY' ? deliveryZone : null,
			deliveryTruck: orderType === 'DELIVERY' ? deliveryTruck : null,
			originalMessage,
			status: status || 'OPEN',
			logisticStatus: logisticStatus || 'UNASSIGNED',
			notes,
			items: orderItems,
			totals: {
				quantity: totalQuantity,
				amount: totalAmount,
			},

			paymentStatus: 'PENDING',
			history: [
				{
					user,
					action: 'CREATED',
					details: 'Orden creada',
					timestamp: new Date(),
				},
			],
		};

		const [order] = await Order.create([orderData], { session });

		// 3. Reservar Stock si la orden ya viene CONFIRMED (ej: TPV/Quick Sale)
		if (order.status === 'CONFIRMED') {
			await this.reserveStock(order._id, superUser, session);
		}

		return order;
	}

	/**
	 * Actualiza una orden existente (Solo si estÃ¡ OPEN)
	 */
	static async updateOrder(
		orderId,
		{
			items,
			customer,
			business,
			orderType,
			shippingAddress,
			deliveryZone,
			deliveryTruck, // Enable direct truck assignment
			notes,
		},
		superUser,
		userId,
		session = null
	) {
		const order = await Order.findOne({ _id: orderId, superUser }).session(
			session
		);
		if (!order) throw new Error('Orden no encontrada');
		if (order.status !== 'OPEN')
			throw new Error('Solo se pueden modificar órdenes en estado OPEN');

		// 1. Validar productos y calcular totales (Igual que createOrder)
		let totalAmount = 0;
		let totalQuantity = 0;
		const orderItems = [];

		for (const item of items) {
			const product = await Product.findById(item.product)
				.session(session)
				.lean();
			if (!product) {
				throw new Error(`Producto ${item.product} no encontrado`);
			}

			// Snapshot de precios (Price Freeze) - Permitimos override si viene en item
			const unitPrice = item.unitPrice ?? product.price ?? 0;

			if (unitPrice <= 0) {
				throw new Error(`El precio para ${product.name} debe ser mayor a 0`);
			}

			// Validar Límite de Precio (+20%)
			if (product.price > 0 && unitPrice > product.price * 1.2) {
				throw new Error(
					`El precio de ${product.name} (${unitPrice}) excede el límite permitido del 20% sobre el precio de lista (${product.price}).`
				);
			}

			// Validar Precio Mínimo (Costo)
			let estimatedUnitCost = 0;
			if (product.cost > 0) estimatedUnitCost = product.cost;

			if (estimatedUnitCost > 0 && unitPrice < estimatedUnitCost) {
				throw new Error(
					`El precio de ${product.name} (${unitPrice}) es menor al costo (${estimatedUnitCost}). No se permite venta bajo costo.`
				);
			}

			const total = unitPrice * item.quantity;

			totalAmount += total;
			totalQuantity += item.quantity;

			orderItems.push({
				product: product._id,
				name: product.name,
				img: product.img,
				quantity: item.quantity,
				unitPrice: unitPrice,
				total: total,
			});
		}

		// 2. Actualizar la orden
		order.items = orderItems;
		order.totals = {
			quantity: totalQuantity,
			amount: totalAmount,
		};
		order.customer = customer;
		order.business = business;
		order.orderType = orderType;
		if (orderType === 'DELIVERY') {
			order.shippingAddress = shippingAddress;
			order.deliveryZone = deliveryZone;
			if (deliveryTruck) {
				order.deliveryTruck = deliveryTruck;
				order.logisticStatus = 'ASSIGNED'; // Auto-assign if truck is provided
			}
		} else {
			order.shippingAddress = null;
			order.deliveryZone = null;
			order.deliveryTruck = null;
			order.logisticStatus = 'UNASSIGNED';
		}
		if (notes !== undefined) order.notes = notes;

		// History
		if (userId) {
			order.history.push({
				user: userId,
				action: 'UPDATED',
				details: 'Orden modificada',
				timestamp: new Date(),
			});
		}

		await order.save({ session });

		return order;
	}

	/**
	 * Confirma la orden tras validar stock LOGICO.
	 * NO mueve stock físico.
	 */
	static async confirmOrder(
		orderId,
		superUser,
		userId,
		externalSession = null
	) {
		const session = externalSession || (await mongoose.startSession());
		if (!externalSession) session.startTransaction();

		try {
			const order = await Order.findOne({ _id: orderId, superUser }).session(
				session
			);
			if (!order) throw new Error('Orden no encontrada');
			if (order.status !== 'OPEN')
				throw new Error('Solo órdenes OPEN pueden confirmarse');

			// Validar Stock Disponible (Sin consumir)
			for (const item of order.items) {
				let stock = await Stock.findOne({
					product: item.product,
					superUser,
				}).session(session);

				// --- MECANISMO DE AUTO-CURACIÓN ---
				// Si no existe el registro de Stock, lo creamos a partir del Producto (Legacy fallback)
				if (!stock) {
					const product = await Product.findById(item.product).session(session);
					if (!product)
						throw new Error(`Producto ${item.product} no encontrado`);

					stock = new Stock({
						product: item.product,
						superUser,
						quantityAvailable: product.stockAvailable || 0,
						quantityReserved: 0,
					});
					await stock.save({ session });

					// Log para auditoría interna
					console.log(
						`[Self-Healing] Registro de Stock creado para producto ${product.name} con ${stock.quantityAvailable} unidades.`
					);
				}

				const available = stock?.quantityAvailable ?? 0;
				if (available < item.quantity) {
					throw new Error(
						`Stock insuficiente para ${item.name}. Requerido: ${item.quantity}, Disponible: ${available}`
					);
				}
			}

			order.status = 'CONFIRMED';
			order.confirmedAt = new Date();
			order.confirmedBy = superUser;

			if (userId) {
				order.history.push({
					user: userId,
					action: 'CONFIRMED',
					details: 'Orden confirmada',
					timestamp: new Date(),
				});
			}

			await order.save({ session });

			// 3. Reservar Stock (Mueve available -> reserved)
			await this.reserveStock(order._id, superUser, session);

			if (!externalSession) await session.commitTransaction();
			return order;
		} catch (error) {
			if (!externalSession) await session.abortTransaction();
			throw error;
		} finally {
			if (!externalSession) session.endSession();
		}
	}

	static async markAsPreparing(orderId, superUser, userId) {
		return await Order.findOneAndUpdate(
			{ _id: orderId, superUser, status: 'CONFIRMED' },
			{
				status: 'PREPARING',
				$push: {
					history: {
						user: userId,
						action: 'PREPARING',
						details: 'Orden en preparación',
						timestamp: new Date(),
					},
				},
			},
			{ new: true }
		);
	}

	static async markAsReady(orderId, superUser, userId) {
		return await Order.findOneAndUpdate(
			{ _id: orderId, superUser, status: 'PREPARING' },
			{
				status: 'READY',
				$push: {
					history: {
						user: userId,
						action: 'READY',
						details: 'Orden lista para entrega',
						timestamp: new Date(),
					},
				},
			},
			{ new: true }
		);
	}

	static async startDelivery(orderId, superUser, userId) {
		return await Order.findOneAndUpdate(
			{ _id: orderId, superUser, status: 'READY' },
			{
				status: 'ON_ROUTE',
				logisticStatus: 'ON_ROUTE',
				$push: {
					history: {
						user: userId,
						action: 'ON_ROUTE',
						details: 'Orden en ruta de entrega',
						timestamp: new Date(),
					},
				},
			},
			{ new: true }
		);
	}

	static async completeDelivery(
		orderId,
		{ payments = [], comment = '' },
		superUser,
		userId
	) {
		const session = await mongoose.startSession();
		session.startTransaction();

		try {
			const order = await Order.findOne({ _id: orderId, superUser }).session(
				session
			);
			if (!order) throw new Error('Orden no encontrada');

			// 1. Registrar Pagos si los hay
			const PaymentService = require('./payment.service');
			for (const p of payments) {
				await PaymentService.registerPayment(
					{
						amount: p.amount,
						method: p.method,
						flowType: 'ORDER_PAYMENT',
						orderId: order._id,
						customerId: order.customer,
						receivedBy: userId,
						superUser,
					},
					session
				);
			}

			// 2. Guardar comentario si existe
			if (comment) {
				order.notes = order.notes ? `${order.notes}\n${comment}` : comment;
			}

			order.logisticStatus = 'DELIVERED';
			// order.active = false; // DEPRECATED: Keep active until Shift Close for Cash reconciliation

			order.history.push({
				user: userId,
				action: 'COMPLETED',
				details: 'Orden entregada y completada',
				timestamp: new Date(),
			});

			await order.save({ session });

			// 3. Generar Venta (Esto también marca la orden como COMPLETED)
			const SaleService = require('./sale.service');
			const sale = await SaleService.generateSaleFromOrder(
				orderId,
				superUser,
				userId,
				session
			);

			await session.commitTransaction();
			return { order, sale };
		} catch (error) {
			await session.abortTransaction();
			throw error;
		} finally {
			session.endSession();
		}
	}

	static async rejectDelivery(orderId, { comment }, superUser, userId) {
		const session = await mongoose.startSession();
		session.startTransaction();

		try {
			const order = await Order.findOne({ _id: orderId, superUser }).session(
				session
			);
			if (!order) throw new Error('Orden no encontrada');

			const oldStatus = order.status;

			order.status = 'CANCELLED';
			order.logisticStatus = 'FAILED';
			order.active = false; // Archivar orden al rechazar
			if (comment) {
				order.notes = order.notes ? `${order.notes}\n${comment}` : comment;
			}

			if (userId) {
				order.history.push({
					user: userId,
					action: 'REJECTED',
					details: comment || 'Entrega rechazada',
					timestamp: new Date(),
				});
			}

			await order.save({ session });

			// Si estaba en un estado reservado, liberamos stock
			const reservedStatuses = ['CONFIRMED', 'PREPARING', 'READY', 'ON_ROUTE'];
			if (reservedStatuses.includes(oldStatus)) {
				await this.releaseStock(order._id, superUser, session);
			}

			await session.commitTransaction();
			return order;
		} catch (error) {
			await session.abortTransaction();
			throw error;
		} finally {
			session.endSession();
		}
	}

	static async assignOrder(
		orderId,
		{ deliveryTruckId, employeeId },
		superUser,
		userId,
		session = null
	) {
		return await Order.findOneAndUpdate(
			{ _id: orderId, superUser },
			{
				deliveryTruck: deliveryTruckId,
				employee: employeeId,
				logisticStatus: 'ASSIGNED',
				$push: {
					history: {
						user: userId,
						action: 'ASSIGNED',
						details: 'Repartidor asignado',
						timestamp: new Date(),
					},
				},
			},
			{ new: true, session }
		);
	}

	static async cancelOrder(orderId, superUser, userId, reason = '') {
		const session = await mongoose.startSession();
		session.startTransaction();

		try {
			const order = await Order.findOne({ _id: orderId, superUser }).session(
				session
			);
			if (!order) throw new Error('Orden no encontrada');

			const oldStatus = order.status;

			order.status = 'CANCELLED';
			order.logisticStatus = 'FAILED';
			order.active = false; // Archivar orden al cancelar

			if (userId) {
				order.history.push({
					user: userId,
					action: 'CANCELLED',
					details: reason || 'Orden cancelada',
					timestamp: new Date(),
				});
			}

			await order.save({ session });

			// Si estaba en un estado reservado, liberamos stock
			const reservedStatuses = ['CONFIRMED', 'PREPARING', 'READY'];
			if (reservedStatuses.includes(oldStatus)) {
				await this.releaseStock(order._id, superUser, session);
			}

			await session.commitTransaction();
			return order;
		} catch (error) {
			await session.abortTransaction();
			throw error;
		} finally {
			session.endSession();
		}
	}

	/**
	 * Mueve stock de quantityAvailable a quantityReserved
	 */
	static async reserveStock(orderId, superUser, session) {
		const order = await Order.findById(orderId).session(session);
		if (!order) throw new Error('Orden no encontrada para reserva');

		for (const item of order.items) {
			// 1. Snapshot Stock
			let stock = await Stock.findOne({
				product: item.product,
				superUser,
			}).session(session);

			if (!stock) {
				// Fallback auto-healing
				const product = await Product.findById(item.product).session(session);
				stock = new Stock({
					product: item.product,
					superUser,
					quantityAvailable: product?.stockAvailable || 0,
					quantityReserved: 0,
				});
			}

			if (stock.quantityAvailable < item.quantity) {
				throw new Error(`Stock insuficiente para reservar ${item.name}`);
			}

			// 2. Update Stock Snapshot
			stock.quantityAvailable -= item.quantity;
			stock.quantityReserved += item.quantity;
			await stock.save({ session });

			// 3. Sync Product legacy
			await Product.findByIdAndUpdate(
				item.product,
				{ stockAvailable: stock.quantityAvailable },
				{ session }
			);

			// 4. Record Movement
			const code = await generateDocumentCode({
				tenantId: superUser,
				prefix: 'STK',
			});

			await StockMovement.create(
				[
					{
						code,
						product: item.product,
						quantity: item.quantity,
						type: 'RESERVED',
						reason: 'ORDER',
						reference: order._id,
						superUser,
						meta: { orderCode: order.code },
					},
				],
				{ session }
			);
		}
	}

	/**
	 * Mueve stock de quantityReserved a quantityAvailable (al cancelar)
	 */
	static async releaseStock(orderId, superUser, session) {
		const order = await Order.findById(orderId).session(session);
		if (!order) throw new Error('Orden no encontrada para liberación');

		for (const item of order.items) {
			const stock = await Stock.findOne({
				product: item.product,
				superUser,
			}).session(session);

			if (stock && stock.quantityReserved >= item.quantity) {
				stock.quantityReserved -= item.quantity;
				stock.quantityAvailable += item.quantity;
				await stock.save({ session });

				// Sync Product legacy
				await Product.findByIdAndUpdate(
					item.product,
					{ stockAvailable: stock.quantityAvailable },
					{ session }
				);

				// Record Movement
				const code = await generateDocumentCode({
					tenantId: superUser,
					prefix: 'STK',
				});

				await StockMovement.create(
					[
						{
							code,
							product: item.product,
							quantity: item.quantity,
							type: 'RELEASED',
							reason: 'ORDER',
							reference: order._id,
							superUser,
							meta: { orderCode: order.code, note: 'Cancelación de orden' },
						},
					],
					{ session }
				);
			}
		}
	}
}

module.exports = OrderService;
