const { response } = require('express');
const { Order, Stock, Notification, Payment } = require('../models');

const { logger, controllerLogger } = require('../helpers/logger');
const {
	updateStockFunction,
	calculateAverageUnityCost,

	adjustStock,
	mergeArrays,
} = require('../helpers/adjustStock');

const getOrders = async (req, res = response) => {
	try {
		const { limit = 10000000, from = 0, active, delivery = '' } = req.query;

		const query = { state: true, superUser: req.tenant._id };

		const [total, orders] = await Promise.all([
			Order.countDocuments(query),
			Order.find(query)
				.skip(Number(from))
				.limit(Number(limit))
				.populate({
					path: 'deliveryTruck',
					populate: {
						path: 'user',
						model: 'User',
					},
				})
				.populate('deliveryZone')
				.populate('customer')
				.populate('business')
				.populate('history.user')
				.sort({ createdAt: -1 }),
		]);

		if (delivery && delivery !== '' && active === 'true') {
			const ordersActives = await Order.find({
				active: true,
				deliveryTruck: delivery,
				state: true,
				superUser: req.tenant._id,
			})
				.populate({
					path: 'deliveryTruck',
					populate: {
						path: 'user',
						model: 'User',
					},
				})
				.populate('deliveryZone')
				.populate('customer')
				.populate('business')
				.populate('history.user');

			return res.status(200).json({
				ok: true,
				status: 200,
				total: ordersActives.length,
				data: {
					orders: ordersActives,
				},
			});
		}

		res.status(200).json({
			ok: true,
			status: 200,
			total,
			data: {
				orders,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const getOrdersPaginate = async (req, res = response) => {
	try {
		const {
			limit = 10,
			page = 1,
			active,
			status,
			source,
			business,
			customer,
			paid,
		} = req.query;

		const query = { state: true, superUser: req.tenant._id };

		if (active === 'true') query.active = true;
		if (active === 'false') query.active = false;
		if (status) {
			if (
				Array.isArray(status) ||
				(typeof status === 'string' && status.includes(','))
			) {
				const statusArray = Array.isArray(status)
					? status
					: status.split(',').map((s) => s.trim());
				query.status = { $in: statusArray };
			} else {
				query.status = status;
			}
		}
		if (source) query.orderGenerationType = source;
		if (business) query.business = business;
		if (customer) query.customer = customer;
		if (paid === 'true') query.paid = true;
		if (paid === 'true') query.paid = true;
		if (paid === 'false') query.paid = false;

		// New Filters
		if (req.query.logisticStatus)
			query.logisticStatus = req.query.logisticStatus;

		if (req.query.startDate && req.query.endDate) {
			const [sYear, sMonth, sDay] = req.query.startDate.split('-');
			const [eYear, eMonth, eDay] = req.query.endDate.split('-');

			// Create dates in local time
			const start = new Date(sYear, sMonth - 1, sDay);
			const end = new Date(eYear, eMonth - 1, eDay);
			end.setHours(23, 59, 59, 999);

			// Validate dates
			if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
				query.createdAt = {
					$gte: start,
					$lte: end,
				};
			}
		}

		const [total, orders] = await Promise.all([
			Order.countDocuments(query),
			Order.find(query)
				.skip(Number((page - 1) * limit))
				.limit(Number(limit))
				.populate({
					path: 'deliveryTruck',
					populate: {
						path: 'user',
						model: 'User',
					},
				})
				.populate('deliveryZone')
				.populate({
					path: 'business',
					populate: {
						path: 'deliveryZone',
						model: 'DeliveryZone',
						select: 'name',
					},
				})
				.populate({
					path: 'history.user',
					model: 'User',
					select: 'name email',
				})
				.sort({ createdAt: -1 }),
		]);

		res.status(200).json({
			ok: true,
			status: 200,
			total,
			page: Number(page),
			totalPages: Math.ceil(total / limit),
			data: {
				orders,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const getOrder = async (req, res = response) => {
	try {
		const { id } = req.params;
		const { stock } = req.query;

		if (+stock === 1) {
			const order = await Order.findById(id)
				.populate('deliveryTruck')
				.populate('deliveryZone')
				.populate({
					path: 'business',
					populate: {
						path: 'deliveryZone',
						model: 'DeliveryZone',
						select: 'name',
					},
				})
				.populate('customer')
				.populate('user')
				.populate('history.user');

			const availableStock = [];
			const modifyStock = [];

			const items = order.items || [];

			for (let i = 0; i < items.length; i++) {
				const stock = await Stock.find({
					state: true,
					product: items[i].product,
					stock: {
						$gt: 0,
					},
				});
				availableStock.push({
					product: items[i].product,
					stock,
					modifyStock,
				});
			}

			const payments = await Payment.find({ order: id, state: true });

			return res.status(200).json({
				ok: true,
				status: 200,
				data: {
					order: {
						...order.toObject(),
						payments,
					},
					stock: availableStock,
				},
			});
		}
		const order = await Order.findById(id)
			.populate({
				path: 'deliveryTruck',
				populate: {
					path: 'user',
					model: 'User',
				},
			})
			.populate('deliveryZone')
			.populate({
				path: 'business',
				populate: {
					path: 'deliveryZone',
					model: 'DeliveryZone',
					select: 'name',
				},
			})
			.populate('customer')
			.populate('user')
			.populate('history.user');

		const payments = await Payment.find({ order: id, state: true });

		res.status(200).json({
			ok: true,
			status: 200,
			data: {
				order: {
					...order.toObject(),
					payments,
				},
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};
// ✔
const postOrder = async (req, res = response) => {
	try {
		const { state, paid, subTotal, client, orderItems, ...body } = req.body;

		// 1. Restar stock

		const orderItemsEdit = [];
		for (let i = 0; i < orderItems.length; i++) {
			// 1-1 Buscar stock de cada producto
			const stock = await Stock.find(
				{
					state: true,
					stock: {
						$gt: 0,
					},
					product: orderItems[i].productId,
				},
				{
					_id: 1,
					product: 1,
					quantity: 1,
					cost: 1,
					unityCost: 1,
					stock: 1,
					createdAt: 1,
				}
			).sort({ createdAt: 1 });

			const stockAvailable = [...stock];

			// 1-2 Ajusto el stock en forma de pila descendente por fecha de creación
			const actualStock = await updateStockFunction(
				stockAvailable,
				orderItems[i].totalQuantity
			);

			// 1-3 Modifico en Bd de Stock

			for (let x = 0; x < actualStock.length; x++) {
				const stockId = actualStock[x]._id;
				const newStock = actualStock[x].stock;

				await Stock.findByIdAndUpdate(stockId, { stock: newStock });
			}

			// 1-4 Genero el stockData

			const stockData = actualStock.map((item) => ({
				stockId: item._id,
				quantityOriginal: item.quantity,
				quantityNew: item.stock,
				quantityModify: item.modify,
				unitCost: item.unityCost,
				dateStock: item.createdAt,
			}));

			// 1-5 Regenero el ordenItem y calculo el costo

			orderItemsEdit.push({
				...orderItems[i],
				stockData,
				unitCost: calculateAverageUnityCost(actualStock),
			});
		}

		// 2. Guardar la orden en DB
		const data = {
			...body,
			orderItems: orderItemsEdit,
			paid,
			subTotal,
			client,
			superUser: req.tenant._id,
			history: [
				{
					user: req.user._id,
					action: 'CREATED',
					details: 'Orden creada manualmente',
					timestamp: new Date(),
				},
			],
		};

		const order = new Order(data);
		await order.save();

		// Crear notificación automática
		try {
			const notification = new Notification({
				superUser: req.tenant._id,
				recipient: req.user._id,
				title: 'Nueva Orden Creada',
				message: `La orden #${
					order.orderCode || order._id
				} ha sido creada exitosamente.`,
				type: 'success',
				relatedResource: {
					model: 'Order',
					id: order._id,
				},
			});
			await notification.save();
		} catch (error) {
			console.log('Error al crear notificación de orden:', error);
		}

		res.status(200).json({
			ok: true,
			status: 200,
			data: {
				order,
			},
		});

		// Notify Driver via Socket
		if (order.deliveryTruck && req.io) {
			const truckRoom = `truck-${order.deliveryTruck}`;
			req.io.to(truckRoom).emit('server:order-assigned', {
				message: 'Nueva orden asignada',
				orderId: order._id,
			});
		}
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const putOrder = async (req, res = response) => {
	try {
		const { id } = req.params;
		const { state, ...data } = req.body;

		controllerLogger.info(
			`>>>>>>>>>>>>>>>>>> Orden Id: ${id} <<<<<<<<<<<<<<<<<<<<<`
		);

		// 1. Si hay cambios en los productos
		if (data?.orderItems) {
			const orderItemsUpdate = [];

			const oldOrder = await Order.findById(id);
			const modifyOrder = {
				...data,
			};

			// 1.1 Recorrer todos los orderItems modificados
			for (let i = 0; i < modifyOrder.orderItems.length; i++) {
				// 1.1.1 Buscar stock de cada producto
				const stock = await Stock.find(
					{
						state: true,
						stock: {
							$gt: 0,
						},
						product: modifyOrder.orderItems[i].productId,
					},
					{
						_id: 1,
						product: 1,
						quantity: 1,
						cost: 1,
						unityCost: 1,
						stock: 1,
						createdAt: 1,
					}
				).sort({ createdAt: 1 });

				// 1.1.2 Obtener los datos para ver si debo re-calcular el stock
				const stockAvailable = stock.map((item) => ({
					dateStock: item.createdAt,
					quantity: item.quantity,
					stock: item.stock,
					stockId: item._id.toString(),
					unitCost: item.unityCost,
				}));

				const oldOrderItem = oldOrder.orderItems.find(
					(product) =>
						product.productId.toString() ===
						modifyOrder.orderItems[i].productId.toString()
				);

				const originalTotalQuantity = oldOrderItem.totalQuantity;
				const newTotalQuantity = modifyOrder.orderItems[i].totalQuantity;
				const originalUnitCost = oldOrderItem.unitCost;

				// 1.1.3 Si se modifico la cantidad de prod. modifico el stock
				if (originalTotalQuantity !== newTotalQuantity) {
					// 1.1.3.1 Obtengo stockData
					const stockData = oldOrderItem.stockData.map((item) => ({
						dateStock: item.dateStock,
						quantity: item.quantityOriginal,
						stock:
							stockAvailable.find(
								(stockAvailable) =>
									stockAvailable.stockId.toString() === item.stockId.toString()
							)?.stock || 0, // solo compara con stock existentes, si no lo encuentra es 0
						stockId: item.stockId.toString(), // lo convierto a string para evitar problemas en adjustStock
						unitCost: item.unitCost,
						modify: item.quantityModify || 0,
					}));

					// 1.1.3.2 Aplicamos el algoritmo de ajuste
					const adjustStockData = adjustStock(
						originalTotalQuantity,
						newTotalQuantity,
						stockAvailable,
						stockData,
						originalUnitCost
					);

					// 1.1.3.3 Obtenemos el stock modificado
					const allStockData =
						originalTotalQuantity > newTotalQuantity
							? adjustStockData.modifyStock
							: mergeArrays(
									adjustStockData.modifyStock,
									adjustStockData.availableStock
							  );

					orderItemsUpdate.push({
						...modifyOrder.orderItems[i],
						unitCost: adjustStockData.unitCost,
						stockData: allStockData
							.filter((item) => item.modify && item.modify > 0)
							.map((stock) => ({
								stockId: stock.stockId,
								unitCost: stock.unitCost,
								quantityOriginal: stock.quantity,
								quantityNew: stock.stock,
								quantityModify: stock.modify,
								dateStock: stock.dateStock,
							})),
					});

					controllerLogger.info(
						`------------------- Producto ${i + 1} -------------------`
					);
					controllerLogger.info({
						id: modifyOrder.orderItems[i].productId,
						product: modifyOrder.orderItems[i].productId,
						newQuantity: newTotalQuantity,
						oldQuantity: originalTotalQuantity,
						stockData,
						adjustStockData,
						allStockData,
					});

					// 1.1.3.4 Actualizar stock en DB
					for (let x = 0; x < allStockData.length; x++) {
						const stockData = allStockData[x];
						controllerLogger.info(
							`----------------Stock Modificado ${x + 1} ---------------`
						);
						controllerLogger.info({
							stockId: stockData.stockId,
							newValue: stockData.stock,
						});

						await Stock.findByIdAndUpdate(stockData.stockId, {
							stock: stockData.stock,
						});
					}
				}

				// 1.1.3 Si NO se modifico la cantidad de prod. NO modifico el stock
				if (originalTotalQuantity === newTotalQuantity) {
					orderItemsUpdate.push({
						...modifyOrder.orderItems[i],
					});
				}
			}
			// 2 Actualizo la orden en DB

			const dataUpdate = {
				...data,
				orderItems: orderItemsUpdate.filter((item) => item.totalQuantity > 0), // Borro los productos con cantidad comprada en 0
			};

			const order = await Order.findByIdAndUpdate(
				id,
				{
					$set: dataUpdate,
					$push: {
						history: {
							user: req.user._id,
							action: 'UPDATED',
							details: 'Orden modificada con cambios de stock',
							timestamp: new Date(),
						},
					},
				},
				{
					new: true,
				}
			);

			return res.status(200).json({
				ok: true,
				status: 200,
				data: {
					order,
				},
			});

			// Notify Driver via Socket
			if (order.deliveryTruck && req.io) {
				const truckRoom = `truck-${order.deliveryTruck}`;
				req.io.to(truckRoom).emit('server:order-assigned', {
					message: 'Orden actualizada',
					orderId: order._id,
				});
			}

			// Notify Driver via Socket
			if (order.deliveryTruck && req.io) {
				const truckRoom = `truck-${order.deliveryTruck}`;
				req.io.to(truckRoom).emit('server:order-assigned', {
					message: 'Orden actualizada',
					orderId: order._id,
				});
			}
		}

		// --------------------------------------------------------------------
		// 2. Si no hay cambio en los productos
		const order = await Order.findByIdAndUpdate(
			id,
			{
				$set: data,
				$push: {
					history: {
						user: req.user._id,
						action: 'UPDATED',
						details: 'Orden modificada sin cambios de stock',
						timestamp: new Date(),
					},
				},
			},
			{ new: true }
		);

		return res.status(200).json({
			ok: true,
			status: 200,
			data: {
				order,
			},
		});

		// Notify Driver via Socket
		if (order.deliveryTruck && req.io) {
			const truckRoom = `truck-${order.deliveryTruck}`;
			req.io.to(truckRoom).emit('server:order-assigned', {
				message: 'Orden actualizada',
				orderId: order._id,
			});
		}
	} catch (error) {
		console.log(error);
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

// ✔
const deleteOrder = async (req, res = response) => {
	try {
		const { id } = req.params;
		const { hard } = req.query;

		// 1. Borrado Físico (TPV Rollback)
		if (hard === 'true') {
			await Order.findByIdAndDelete(id);
			return res.status(200).json({
				ok: true,
				status: 200,
				msg: 'Orden eliminada físicamente (Rollback)',
			});
		}

		// 2. Borrado Lógico (Legacy/Manual)
		const order = await Order.findByIdAndUpdate(
			id,
			{
				$set: { state: false },
				$push: {
					history: {
						user: req.user._id,
						action: 'CANCELLED',
						details: 'Orden eliminada (Borrado Lógico)',
						timestamp: new Date(),
					},
				},
			},
			{ new: true }
		);

		const orderItems = order?.orderItems;

		controllerLogger.info(
			`|||||||||||||||||||||||| DELETE Orden Id: ${id} |||||||||||||||||||||||||||||`
		);
		controllerLogger.info(`OrderItems`, orderItems);

		// 2. Devolvemos el stock de todos los productos
		for (let i = 0; i < orderItems.length; i++) {
			controllerLogger.info(`----------------Product ${i}------------------`);
			if (orderItems[i].stockData) {
				for (let x = 0; x < orderItems[i].stockData.length; x++) {
					if (orderItems[i].stockData[x].quantityModify) {
						const stockId = orderItems[i].stockData[x].stockId;

						const stock = await Stock.findById(stockId);

						const newStock =
							stock?.stock + orderItems[i]?.stockData[x]?.quantityModify;

						controllerLogger.info(
							`----------------Stock ${x}------------------`
						);
						controllerLogger.info({
							oldStock: stock?.stock,
							stockReturn: orderItems[i]?.stockData[x]?.quantityModify,
						});
						controllerLogger.info(`stock`, stock._doc);
						await Stock.findByIdAndUpdate(
							stockId,
							{ stock: newStock },
							{ new: true }
						);
					}
				}
			}
		}

		res.status(200).json({
			ok: true,
			status: 200,
			msg: 'Orden eliminada',
		});
	} catch (error) {
		console.log(error);
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const getUserOrder = async (req, res = response) => {
	try {
		const { id } = req.params;
		const order = await Order.find({ userId: id, state: true })
			.populate('deliveryTruck')
			.populate('deliveryZone');

		res.status(200).json({
			ok: true,
			status: 200,
			data: {
				order,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};
const getClientOrder = async (req, res = response) => {
	try {
		const { id } = req.params;
		const orders = await Order.find({ client: id, state: true })
			.populate('deliveryTruck')
			.populate('deliveryZone')
			.sort({ createdAt: -1 });

		res.status(200).json({
			ok: true,
			status: 200,
			data: {
				orders,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const getOrdersToday = async (req, res = response) => {
	try {
		const today = new Date();

		const from = new Date(
			today.getUTCFullYear(),
			today.getUTCMonth(),
			today.getUTCDate()
		);
		const to = new Date(
			today.getUTCFullYear(),
			today.getUTCMonth(),
			today.getUTCDate(),
			23,
			59,
			59,
			999
		);

		const query = {
			state: true,
			superUser: req.tenant._id,
			$and: [{ deliveryDate: { $gte: from } }, { deliveryDate: { $lte: to } }],
		};

		const [total, orders] = await Promise.all([
			Order.countDocuments(query),
			Order.find(query)

				.populate('deliveryTruck')
				.populate('deliveryZone'),
		]);

		res.status(200).json({
			ok: true,
			status: 200,
			total,
			from,
			to,
			data: {
				orders,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};
const getOrdersByDay = async (req, res = response) => {
	try {
		const { days } = req.params;

		const orders = await Order.find({
			state: true,
			superUser: req.tenant._id,
			deliveryDate: {
				$lt: new Date(),
				$gte: new Date(new Date().setDate(new Date().getDate() - +days)),
			},
		})
			.sort({ deliveryDate: 1 })
			.populate('deliveryTruck')
			.populate('deliveryZone');

		res.status(200).json({
			ok: true,
			status: 200,
			total: orders.length,
			from: new Date(),
			to: new Date(new Date().setDate(new Date().getDate() - +days)),
			range: +days,
			data: {
				orders,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const getOrdersActives = async (req, res = response) => {
	try {
		const { limit = 1000, from = 0 } = req.query;

		const query = {
			state: true,
			active: true,
			superUser: req.tenant._id,
		};

		const [total, orders] = await Promise.all([
			Order.countDocuments(query),
			Order.find(query)
				.skip(Number(from))
				.limit(Number(limit))
				.populate({
					path: 'deliveryTruck',
					populate: {
						path: 'user',
						model: 'User',
					},
				})
				.populate('deliveryZone'),
		]);

		res.status(200).json({
			ok: true,
			status: 200,
			total,
			data: {
				orders,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const getClientOrderDebt = async (req, res = response) => {
	try {
		const { id } = req.params;

		const orders = await Order.find({
			state: true,
			$or: [{ customer: id }, { business: id }],
			paymentStatus: { $ne: 'PAID' },
			status: 'COMPLETED',
			superUser: req.tenant._id,
		});

		// Fetch payments for these orders
		const orderIds = orders.map((o) => o._id);
		const payments = await Payment.find({
			order: { $in: orderIds },
			state: true,
		});

		// Attach payments to orders
		const ordersWithPayments = orders.map((order) => {
			const orderPayments = payments.filter(
				(p) => p.order.toString() === order._id.toString()
			);
			return {
				...order.toObject(),
				payments: orderPayments,
			};
		});

		res.status(200).json({
			ok: true,
			status: 200,
			total: ordersWithPayments.length,
			data: {
				orders: ordersWithPayments,
			},
		});
	} catch (error) {
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};
// ✔
const getOrdersCashier = async (req, res = response) => {
	try {
		const orders = await Order.find({
			state: true,
			cashierMode: true,
			superUser: req.tenant._id,
		})
			.populate('userId')
			.populate('client');

		const ordersWithStockAvailable = [];

		for (let i = 0; i < orders.length; i++) {
			const order = orders[i];

			const orderItemsWithStock = [];

			for (let x = 0; x < order.orderItems.length; x++) {
				const product = order.orderItems[x];

				const stock = await Stock.find({
					state: true,
					product: product.productId,
					stock: {
						$gt: 0,
					},
				});

				orderItemsWithStock.push({
					...product._doc,
					stockAvailable: stock,
				});
			}

			ordersWithStockAvailable.push({
				...order._doc,
				orderItems: orderItemsWithStock,
			});
		}

		res.status(200).json({
			ok: true,
			status: 200,
			data: {
				orders: ordersWithStockAvailable,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const putOrderSetInactiveAll = async (req, res = response) => {
	try {
		await Order.updateMany(
			{ state: true, active: true, superUser: req.tenant._id },
			{ $set: { active: false } }
		);

		res.status(200).json({
			ok: true,
			status: 200,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const bulkUpdateStatus = async (req, res = response) => {
	try {
		const { ids, status, logisticStatus } = req.body;

		// Validation
		if (!ids || !Array.isArray(ids) || ids.length === 0) {
			return res.status(400).json({
				ok: false,
				msg: 'Se requiere una lista de IDs de órdenes.',
			});
		}

		if (!status && !logisticStatus) {
			return res.status(400).json({
				ok: false,
				msg: 'Se requiere un status o logisticStatus para actualizar.',
			});
		}

		const updateData = {};
		if (status) updateData.status = status;
		if (logisticStatus) updateData.logisticStatus = logisticStatus;

		// Execute Update
		const result = await Order.updateMany(
			{ _id: { $in: ids }, superUser: req.tenant._id },
			{ $set: updateData }
		);

		// Optional: Log notifications or audit logs here

		res.status(200).json({
			ok: true,
			msg: `${result.modifiedCount} órdenes actualizadas correctamente.`,
			modifiedCount: result.modifiedCount,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al actualizar órdenes masivamente.',
		});
	}
};

module.exports = {
	postOrder,
	getOrders,
	getOrder,
	putOrder,
	deleteOrder,
	getUserOrder,
	getClientOrder,
	getOrdersToday,
	getOrdersActives,
	getOrdersByDay,
	getOrdersPaginate,
	getClientOrderDebt,
	getOrdersCashier,
	putOrderSetInactiveAll,
	bulkUpdateStatus,
};
