const { response } = require('express');
const {
	User,
	Shift,
	Shipment,
	DeliveryTruck,
	Order,
	Payment,
} = require('../models');

/**
 * GET /api/driver/status
 * Unified endpoint to get all driver context in one call.
 */
const getDriverStatus = async (req, res = response) => {
	const userId = req.user._id;

	try {
		// 1. Get User Profile (Light)
		const user = await User.findById(userId).select('name email role img');

		// 2. Get Current Active Shift
		// Status: OPEN
		const shift = await Shift.findOne({
			user: userId,
			status: 'OPEN',
		}).sort({ startTime: -1 });

		// 3. Get Vehicle
		// Usually linked to User or Shift. Let's find truck assigned to user.
		const vehicle = await DeliveryTruck.findOne({
			user: userId,
		}).select('patent brand model');

		// 4. Get Current Active Shipment (or Pending)
		// We prioritize ON_ROUTE/LOADING. If none, look for created but not started.
		// Also "Sync" logic from getActiveShipment is useful here, but maybe too heavy?
		// Let's keep it simple: Find valid shipment.
		let shipment = await Shipment.findOne({
			driver: userId,
			status: { $in: ['LOADING', 'ON_ROUTE', 'CREATED'] },
		})
			.sort({ createdAt: -1 }) // Get latest
			.populate({
				path: 'orders',
				match: { active: true }, // ONLY SHOW ACTIVE ORDERS
				select:
					'code status logisticStatus shippingAddress business customer items totals priority history coordinates superUser client createdAt updatedAt paymentStatus',
				populate: [
					{ path: 'shippingAddress' },
					{
						path: 'business',
						select: 'legalName name address location deliveryZone phone',
					},
					{
						path: 'customer',
						select: 'name address location deliveryZone phone',
					},
				],
			});

		// 4.0.5 SYNC: Check for new orders assigned to truck but missing from shipment
		// 4.0.5 SYNC: Check for new orders assigned to truck but missing from shipment
		if (shipment) {
			// Prioritize the vehicle defined in the shipment.
			// If the driver switched trucks mid-shift, we still want orders for the shift's truck.
			const targetVehicleId = shipment.vehicle || (vehicle && vehicle._id);

			if (targetVehicleId) {
				// Extract current IDs (since orders is populated, map to _id)
				const currentIds = shipment.orders.map((o) => o._id);

				const newOrders = await Order.find({
					deliveryTruck: targetVehicleId,
					status: {
						$in: ['READY', 'SHIPPED', 'ON_ROUTE', 'ASSIGNED', 'CONFIRMED'],
					},
					logisticStatus: { $in: ['ASSIGNED', 'ON_ROUTE'] },
					active: true,
					_id: { $nin: currentIds },
				}).select('_id');

				if (newOrders.length > 0) {
					console.log(
						`[DriverStatus] Found ${newOrders.length} new orders for Truck ${targetVehicleId}. Adding to Shipment ${shipment._id}`
					);
					const newIds = newOrders.map((o) => o._id);

					// Update DB
					await Shipment.updateOne(
						{ _id: shipment._id },
						{ $addToSet: { orders: { $each: newIds } } }
					);

					// Re-fetch to return fresh data
					shipment = await Shipment.findById(shipment._id).populate({
						path: 'orders',
						match: { active: true },
						select:
							'code status logisticStatus shippingAddress business customer items totals priority history coordinates superUser client createdAt updatedAt paymentStatus',
						populate: [
							{ path: 'shippingAddress' },
							{
								path: 'business',
								select: 'legalName name address location deliveryZone phone',
							},
							{
								path: 'customer',
								select: 'name address location deliveryZone phone',
							},
						],
					});
				}
			}
		}

		// 4.1 "Self-Healing": If no shipment but we have specific assigned orders, maybe signal that?
		// For now, let's just count pending orders if no shipment exists to hint UI.
		let pendingOrdersCount = 0;
		if (!shipment && vehicle) {
			pendingOrdersCount = await Order.countDocuments({
				deliveryTruck: vehicle._id,
				status: { $in: ['READY', 'SHIPPED', 'ON_ROUTE', 'ASSIGNED'] },
				logisticStatus: { $in: ['ASSIGNED', 'ON_ROUTE'] },
			});
		}

		// 5. Calculate Stats (from Shipment) & Attach Payments
		let stats = {
			total: 0,
			completed: 0,
			pending: 0,
		};

		if (shipment) {
			stats.total = shipment.orders.length;
			stats.completed = shipment.orders.filter(
				(o) => o.status === 'COMPLETED'
			).length;
			stats.pending = stats.total - stats.completed;

			// FETCH PAYMENTS for these orders
			const orderIds = shipment.orders.map((o) => o._id);
			console.log(`[DriverStatus] Fetching payments for orders:`, orderIds);

			const payments = await Payment.find({
				order: { $in: orderIds },
				state: true,
			});
			console.log(`[DriverStatus] Found ${payments.length} payments.`);

			// Attach payments to orders
			const ordersWithPayments = shipment.orders.map((o) => {
				const orderObj = o.toObject ? o.toObject() : o;
				orderObj.payments = payments.filter(
					(p) => p.order.toString() === o._id.toString()
				);
				return orderObj;
			});

			shipment = {
				...shipment.toObject(),
				orders: ordersWithPayments,
			};
		} else if (pendingOrdersCount > 0) {
			// Virtual stats for pending "start"
			stats.total = pendingOrdersCount;
			stats.pending = pendingOrdersCount;
		}

		res.json({
			ok: true,
			status: {
				user,
				shift,
				vehicle,
				shipment, // May be null or modified object
				stats,
				hasPendingRoute: !!shipment || pendingOrdersCount > 0, // Flag to show "Start Day"
			},
		});
	} catch (error) {
		console.error('Error in getDriverStatus:', error);
		res.status(500).json({ ok: false, msg: 'Error getting driver status' });
	}
};

module.exports = {
	getDriverStatus,
};
