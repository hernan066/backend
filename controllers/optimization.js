const Shipment = require('../models/shipment');
const { Order } = require('../models');

// Helper: Calculate standard Euclidean distance (sufficient for local sorting vs Haversine for speed if needed, but let's use Haversine for accuracy)
// Note: We already have a Haversine helper in shift.js, we could extract it to a util, but for now I'll duplicate/inline to keep this module self-contained or use simple hypot for short distances.
// Let's use a robust Haversine.

function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
	var R = 6371; // Radius of the earth in km
	var dLat = deg2rad(lat2 - lat1); // deg2rad below
	var dLon = deg2rad(lon2 - lon1);
	var a =
		Math.sin(dLat / 2) * Math.sin(dLat / 2) +
		Math.cos(deg2rad(lat1)) *
			Math.cos(deg2rad(lat2)) *
			Math.sin(dLon / 2) *
			Math.sin(dLon / 2);
	var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
	var d = R * c; // Distance in km
	return d;
}

function deg2rad(deg) {
	return deg * (Math.PI / 180);
}

const optimizeShipmentRoute = async (req, res) => {
	const { id: shipmentId, currentLat, currentLng } = req.body;

	try {
		const shipment = await Shipment.findById(shipmentId).populate({
			path: 'orders',
			populate: [{ path: 'business' }, { path: 'customer' }],
		});

		if (!shipment) {
			return res.status(404).json({ ok: false, msg: 'Ruta no encontrada' });
		}

		let pendingOrders = shipment.orders.filter(
			(o) => o.status !== 'COMPLETED' && o.status !== 'CANCELLED'
		);
		const completedOrders = shipment.orders.filter(
			(o) => o.status === 'COMPLETED' || o.status === 'CANCELLED'
		);

		if (pendingOrders.length === 0) {
			return res.status(200).json({
				ok: true,
				msg: 'No hay órdenes pendientes para optimizar',
				shipment,
			});
		}

		// Nearest Neighbor Algorithm
		// Start from current location
		let currentLocation = {
			lat: parseFloat(currentLat),
			lng: parseFloat(currentLng),
		};
		const sortedOrders = [];

		// Safety: If currentLat/Lng not provided, sorting might be weird (maybe keep original?).
		// Assuming valid coords.

		while (pendingOrders.length > 0) {
			let nearestIndex = -1;
			let minDist = Infinity;

			for (let i = 0; i < pendingOrders.length; i++) {
				const order = pendingOrders[i];
				// Extract coords from order.shippingAddress.coordinates (lat, lng) or similar structure
				// Adjust this path based on your actual Order model structure!
				// Assuming order.shippingAddress.lat and .lng exist based on typical schemas.
				// If not, we skip (put at end).

				const destLat =
					order.shippingAddress?.location?.lat ||
					order.business?.location?.lat ||
					order.customer?.location?.lat;
				const destLng =
					order.shippingAddress?.location?.lng ||
					order.business?.location?.lng ||
					order.customer?.location?.lng;

				if (!destLat || !destLng) {
					// --- DEBUG MISSING COORDS ---
					console.log(
						`[OPTIMIZER] SKIPPING Order ${order._id} - Missing Coords. Structure preview:`,
						JSON.stringify(
							{
								shippingLoc: order.shippingAddress?.location,
								businessLoc: order.business?.location,
								customerLoc: order.customer?.location,
							},
							null,
							2
						)
					);
					// ----------------------------
					// If no coords, treating as infinite distance (will be processed last)
					continue;
				}

				const dist = getDistanceFromLatLonInKm(
					currentLocation.lat,
					currentLocation.lng,
					destLat,
					destLng
				);

				if (dist < minDist) {
					minDist = dist;
					nearestIndex = i;
				}
			}

			if (nearestIndex !== -1) {
				// Found nearest
				const nextOrder = pendingOrders[nearestIndex];
				sortedOrders.push(nextOrder);

				// --- DEBUG LOG ---
				console.log(
					`[OPTIMIZER] Stop #${sortedOrders.length}: ${minDist.toFixed(
						2
					)} km - Order: ${nextOrder._id}`
				);
				// -----------------

				// Update current location to this order's location for next hop
				currentLocation = {
					lat:
						nextOrder.shippingAddress?.location?.lat ||
						nextOrder.business?.location?.lat ||
						nextOrder.customer?.location?.lat,
					lng:
						nextOrder.shippingAddress?.location?.lng ||
						nextOrder.business?.location?.lng ||
						nextOrder.customer?.location?.lng,
				};
				// Remove from pending
				pendingOrders.splice(nearestIndex, 1);
			} else {
				// No remaining orders have valid coords? Push the rest and break.
				console.log(
					`[OPTIMIZER] Remaining ${pendingOrders.length} orders have no coords. Appending to end.`
				);
				sortedOrders.push(...pendingOrders);
				break;
			}
		}

		// Reconstruct full list: Completed (kept as is) + Sorted Pending
		// We preserve completed orders at the *start* or *end* depending on logic?
		// Usually, shipment.orders is the list in sequence. If we reorder, we update the whole list.
		// Let's put Completed first (history) and then Sorted Pending (future).

		const newOrderList = [...completedOrders, ...sortedOrders];

		// Update Shipment using IDs
		shipment.orders = newOrderList.map((o) => o._id);
		await shipment.save();

		res.status(200).json({
			ok: true,
			msg: 'Ruta optimizada correctamente',
			shipment, // Return updated shipment
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ ok: false, msg: 'Error al optimizar ruta' });
	}
};

module.exports = {
	optimizeShipmentRoute,
};
