const { response } = require('express');
const mongoose = require('mongoose');
const OrderService = require('../services/order.service');
const ShipmentService = require('../services/shipment.service');
const PaymentService = require('../services/payment.service');
const SaleService = require('../services/sale.service');
const { logger } = require('../helpers/logger');

// --- ORDER CONTROLLERS ---

const createOrder = async (req, res = response) => {
	try {
		const {
			items,
			customer,
			business,
			orderType,
			orderGenerationType,
			shippingAddress,
			deliveryZone,
			status,
			logisticStatus,
			deliveryTruck,
			notes,
		} = req.body;
		const user = req.user.id;
		const superUser = req.tenant._id; // From JWT

		const order = await OrderService.createOrder({
			items,
			customer,
			business,
			orderType,
			orderGenerationType,
			user,
			superUser,
			shippingAddress,
			deliveryZone,
			status,
			logisticStatus,
			deliveryTruck,
			notes,
		});

		res.status(201).json({
			order,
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
			msg: error.message,
		});
	}
};

const updateOrder = async (req, res = response) => {
	try {
		const { id } = req.params;
		const {
			items,
			customer,
			business,
			orderType,
			shippingAddress,
			deliveryZone,
			deliveryTruck,
			notes,
		} = req.body;
		const superUser = req.tenant._id;

		const order = await OrderService.updateOrder(
			id,
			{
				items,
				customer,
				business,
				orderType,
				shippingAddress,
				deliveryZone,
				deliveryTruck,
				notes,
			},
			superUser,
			req.user.id
		);

		res.status(200).json({
			order,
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
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

const confirmOrder = async (req, res = response) => {
	try {
		const { id } = req.params;
		const superUser = req.tenant._id;
		const userId = req.user.id;

		const order = await OrderService.confirmOrder(id, superUser, userId);

		// Si la orden es LOCAL, generamos la venta inmediatamente
		if (order.orderType === 'LOCAL') {
			await SaleService.generateSaleFromOrder(id, superUser, userId);
		}

		res.status(200).json({
			ok: true,
			order,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

const markAsPreparing = async (req, res = response) => {
	try {
		const { id } = req.params;
		const superUser = req.tenant._id;

		const userId = req.user.id; // Get user ID
		const order = await OrderService.markAsPreparing(id, superUser, userId);

		res.status(200).json({
			ok: true,
			order,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

const markAsReady = async (req, res = response) => {
	try {
		const { id } = req.params;
		const superUser = req.tenant._id;

		const userId = req.user.id; // Get user ID
		const order = await OrderService.markAsReady(id, superUser, userId);

		res.status(200).json({
			ok: true,
			order,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

const startDelivery = async (req, res = response) => {
	try {
		const { id } = req.params;
		const superUser = req.tenant._id;

		const userId = req.user.id; // Get user ID
		const order = await OrderService.startDelivery(id, superUser, userId);

		res.status(200).json({
			ok: true,
			order,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

const completeDelivery = async (req, res = response) => {
	try {
		const { id } = req.params;
		const { payments, comment } = req.body;
		const superUser = req.tenant._id;
		const userId = req.user.id;

		const result = await OrderService.completeDelivery(
			id,
			{ payments, comment },
			superUser,
			userId
		);

		res.status(200).json({
			ok: true,
			...result,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

const rejectDelivery = async (req, res = response) => {
	try {
		const { id } = req.params;
		const { comment } = req.body;
		const superUser = req.tenant._id;

		const userId = req.user.id;
		const order = await OrderService.rejectDelivery(
			id,
			{ comment },
			superUser,
			userId
		);

		res.status(200).json({
			ok: true,
			order,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

const cancelOrder = async (req, res = response) => {
	try {
		const { id } = req.params;
		const { reason } = req.body;
		const superUser = req.tenant._id;
		const userId = req.user.id;

		const order = await OrderService.cancelOrder(id, superUser, userId, reason);

		res.status(200).json({
			ok: true,
			order,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

// --- SHIPMENT CONTROLLERS ---

const createShipment = async (req, res = response) => {
	try {
		const { driver, vehicle, zone, orderIds, code } = req.body;
		const superUser = req.tenant._id;

		const shipment = await ShipmentService.createShipment({
			superUser,
			driver,
			vehicle,
			zone,
			orderIds,
			code,
		});

		res.status(201).json({
			ok: true,
			shipment,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

const startRoute = async (req, res = response) => {
	try {
		const { id } = req.params;
		const superUser = req.tenant._id;

		const shipment = await ShipmentService.startRoute(id, superUser);

		res.status(200).json({
			ok: true,
			shipment,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

const completeRoute = async (req, res = response) => {
	try {
		const { id } = req.params;
		const superUser = req.tenant._id;

		const shipment = await ShipmentService.completeRoute(id, superUser);

		res.status(200).json({
			ok: true,
			shipment,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

// --- PAYMENT CONTROLLERS ---

const registerPayment = async (req, res = response) => {
	try {
		const {
			amount,
			method,
			flowType,
			orderId,
			customerId,
			receivedBy,
			cashierSession,
		} = req.body;
		const superUser = req.tenant._id;

		const payment = await PaymentService.registerPayment({
			amount,
			method,
			flowType,
			orderId,
			customerId,
			receivedBy: receivedBy || req.user.id, // Fixed: req.id -> req.user.id
			cashierSession,
			superUser,
		});

		res.status(201).json({
			ok: true,
			payment,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

// --- SALE CONTROLLERS ---

const generateSaleFromOrder = async (req, res = response) => {
	try {
		const { orderId } = req.params;
		const superUser = req.tenant._id;
		const userId = req.user.id; // Fixed: req.id -> req.user.id

		const sale = await SaleService.generateSaleFromOrder(
			orderId,
			superUser,
			userId
		);

		res.status(201).json({
			ok: true,
			sale,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

const assignOrder = async (req, res = response) => {
	try {
		const { id } = req.params;
		const { deliveryTruckId, employeeId } = req.body;
		const superUser = req.tenant._id;

		const order = await OrderService.assignOrder(
			id,
			{ deliveryTruckId, employeeId },
			superUser,
			req.user.id
		);

		res.status(200).json({
			ok: true,
			order,
		});

		// Notify Driver via Socket
		if (deliveryTruckId && req.io) {
			const truckRoom = `truck-${deliveryTruckId}`;
			req.io.to(truckRoom).emit('server:order-assigned', {
				message: 'Nueva orden asignada',
				orderId: order._id,
			});
		}
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

const processQuickSale = async (req, res = response) => {
	const session = await mongoose.startSession();
	session.startTransaction();

	try {
		const { orderData, paymentData, deliveryData } = req.body;
		const userId = req.user.id;
		const superUser = req.tenant._id;

		// 1. Crear Orden (Siempre requerida)
		const order = await OrderService.createOrder(
			{
				...orderData,
				user: userId,
				superUser,
			},
			session
		);

		// 2. Si es DELIVERY, asignar reparto
		if (orderData.orderType === 'DELIVERY' && deliveryData?.deliveryTruckId) {
			await OrderService.assignOrder(
				order._id,
				{ deliveryTruckId: deliveryData.deliveryTruckId },
				superUser,
				userId,
				session
			);
		}

		// 3. Registrar Pago si existe importe
		if (paymentData && paymentData.amount > 0) {
			await PaymentService.registerPayment(
				{
					...paymentData,
					orderId: order._id,
					receivedBy: userId,
					superUser,
				},
				session
			);
		}

		// 4. Transformar a Venta si es LOCAL (Y confirmar orden)
		if (orderData.orderType === 'LOCAL') {
			await OrderService.confirmOrder(order._id, superUser, userId, session);
			await SaleService.generateSaleFromOrder(
				order._id,
				superUser,
				userId,
				session
			);
		}

		await session.commitTransaction();

		res.status(201).json({
			ok: true,
			msg:
				orderData.orderType === 'LOCAL'
					? 'Venta procesada correctamente'
					: 'Pedido registrado correctamente',
			orderId: order._id,
		});

		// Notify Driver via Socket
		if (
			orderData.orderType === 'DELIVERY' &&
			deliveryData?.deliveryTruckId &&
			req.io
		) {
			const truckRoom = `truck-${deliveryData.deliveryTruckId}`;
			req.io.to(truckRoom).emit('server:order-assigned', {
				message: 'Nueva orden asignada',
				orderId: order._id,
			});
		}
	} catch (error) {
		await session.abortTransaction();
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	} finally {
		session.endSession();
	}
};

module.exports = {
	createOrder,
	confirmOrder,
	markAsPreparing,
	markAsReady,
	assignOrder,
	createShipment,
	startRoute,
	completeRoute,
	registerPayment,
	generateSaleFromOrder,
	processQuickSale,
	updateOrder,
	startDelivery,
	completeDelivery,
	rejectDelivery,
	cancelOrder,
};
