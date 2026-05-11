const { Shift, Shipment, Order, DeliveryTruck } = require('../models');

const startShift = async (req, res) => {
	const { initialCash } = req.body;
	const userId = req.user._id;
	const superUser = req.user.superUser;

	try {
		// 1. Check if user already has an OPEN shift
		const existingShift = await Shift.findOne({ user: userId, status: 'OPEN' });
		if (existingShift) {
			return res
				.status(400)
				.json({ ok: false, msg: 'Ya tienes un turno abierto.' });
		}

		// 2. CHECK FOR ROUTE (The "Monolithic" Logic)
		// Find existing shipment (CREATED or LOADING)
		let shipment = await Shipment.findOne({
			driver: userId,
			status: { $in: ['CREATED', 'LOADING', 'ON_ROUTE'] },
		}).populate('orders');

		// 2.0 STALE CHECK: If found shipment is fully completed, close it and ignore
		if (shipment) {
			const hasPending = shipment.orders.some(
				(o) =>
					o.status !== 'COMPLETED' &&
					o.status !== 'CANCELLED' &&
					o.active !== false
			);
			if (!hasPending) {
				shipment.status = 'COMPLETED';
				shipment.closedAt = new Date();
				shipment.closedBy = userId; // System close
				await shipment.save();

				// ALSO deactivate orders to be safe
				const orderIds = shipment.orders.map((o) => o._id);
				await Order.updateMany(
					{ _id: { $in: orderIds } },
					{ $set: { active: false } }
				);

				shipment = null; // Look for new one
			}
		}

		// 2.1 Auto-Create/Heal if no shipment but orders exist
		if (!shipment) {
			// Get Truck
			const vehicle = await DeliveryTruck.findOne({ user: userId });
			console.log(`[ShiftStart] Vehicle found: ${vehicle?._id}`);

			if (vehicle) {
				// WARN: This query must match getDriverStatus logic to avoid "ghost" pending states
				const orders = await Order.find({
					deliveryTruck: vehicle._id,
					// Broaden check to catch "ASSIGNED" status which might be used in frontend
					status: {
						$in: ['READY', 'SHIPPED', 'ON_ROUTE', 'ASSIGNED', 'CONFIRMED'],
					},
					logisticStatus: { $in: ['ASSIGNED', 'ON_ROUTE'] },
					active: true, // Only active orders
				});

				console.log(
					`[ShiftStart] Orders found for auto-create: ${orders.length}`
				);

				if (orders.length > 0) {
					// Create Shipment On-the-Fly
					shipment = new Shipment({
						code: `RUTA-${new Date().getTime()}`,
						driver: userId,
						vehicle: vehicle._id, // Assign vehicle
						orders: orders.map((o) => o._id),
						zone: orders[0].deliveryZone, // Roughly take first zone
						superUser: superUser,
						status: 'ON_ROUTE',
					});
					await shipment.save();

					// Manually populate headers for response consistency if needed,
					// though usually frontend refreshes via getDriverStatus
					console.log(`[ShiftStart] Created new Shipment: ${shipment._id}`);
				}
			}
		}

		// 3. REJECT IF NO ROUTE
		if (!shipment) {
			console.warn(
				`[ShiftStart] REJECTED. No shipment or orders found for User: ${userId}`
			);
			return res.status(400).json({
				ok: false,
				msg: 'No se puede iniciar jornada: No tienes una ruta (Shipment) asignada.',
			});
		}

		// 4. START BOTH (Shift + Shipment)
		const shift = new Shift({
			user: userId,
			superUser,
			initialCash,
			startTime: new Date(),
			status: 'OPEN',
		});
		await shift.save();

		// Update Shipment to ON_ROUTE
		shipment.status = 'ON_ROUTE';
		shipment.startTime = new Date();
		await shipment.save();

		res.status(201).json({
			ok: true,
			msg: 'Jornada y Ruta iniciadas correctamente',
			shift,
			shipment,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({ ok: false, msg: 'Error al iniciar turno' });
	}
};

const endShift = async (req, res) => {
	const { _id: userId } = req.user;

	try {
		const shift = await Shift.findOne({
			user: userId,
			status: 'OPEN',
		});

		if (!shift) {
			return res.status(404).json({
				ok: false,
				msg: 'No tienes un turno abierto para cerrar.',
			});
		}

		shift.endTime = new Date();
		shift.status = 'CLOSED';
		await shift.save();

		res.status(200).json({
			ok: true,
			msg: 'Turno cerrado correctamente',
			shift,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al cerrar turno',
		});
	}
};

const getCurrentShift = async (req, res) => {
	const { _id: userId } = req.user;

	try {
		const shift = await Shift.findOne({
			user: userId,
			status: 'OPEN',
		});

		res.status(200).json({
			ok: true,
			shift: shift || null,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al obtener turno actual',
		});
	}
};

// Helper to calculate distance between two coordinates in km
function calculateDistance(lat1, lon1, lat2, lon2) {
	const R = 6371; // Radius of the earth in km
	const dLat = deg2rad(lat2 - lat1);
	const dLon = deg2rad(lon2 - lon1);
	const a =
		Math.sin(dLat / 2) * Math.sin(dLat / 2) +
		Math.cos(deg2rad(lat1)) *
			Math.cos(deg2rad(lat2)) *
			Math.sin(dLon / 2) *
			Math.sin(dLon / 2);
	const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
	const d = R * c; // Distance in km
	return d;
}

function deg2rad(deg) {
	return deg * (Math.PI / 180);
}

const updateLocation = async (req, res) => {
	const { lat, lng } = req.body;
	const { _id: userId } = req.user;

	try {
		const shift = await Shift.findOne({
			user: userId,
			status: 'OPEN',
		});

		if (!shift) {
			return res.status(404).json({
				ok: false,
				msg: 'No tienes un turno abierto.',
			});
		}

		// Calculate distance if there are previous locations
		let distanceToAdd = 0;
		if (shift.locations.length > 0) {
			const lastLoc = shift.locations[shift.locations.length - 1];
			distanceToAdd = calculateDistance(lastLoc.lat, lastLoc.lng, lat, lng);

			// Basic noise filter: Don't add if distance is absurdly small (< 5 meters) to avoid GPS jitter accumulating
			if (distanceToAdd < 0.005) {
				distanceToAdd = 0;
				// We might still want to record the location for "time at place" logic, OR skip it.
				// Let's update the array anyway for path reconstruction, but not distance.
			}
		}

		shift.locations.push({ lat, lng, timestamp: new Date() });
		shift.totalDistance = (shift.totalDistance || 0) + distanceToAdd;

		await shift.save();

		res.status(200).json({
			ok: true,
			totalDistance: shift.totalDistance,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al actualizar ubicación',
		});
	}
};

module.exports = {
	startShift,
	endShift,
	getCurrentShift,
	updateLocation,
};
