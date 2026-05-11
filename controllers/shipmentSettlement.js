const Shipment = require('../models/shipment');
const Order = require('../models/order');
const Payment = require('../models/payment');
const cashierService = require('../services/cashierSessionService');

/**
 * Cierra una sesión de reparto (Shipment).
 * Calcula el dinero esperado vs el rendido por el chofer.
 */
const closeShipment = async (req, res) => {
	const { id } = req.params;
	const { cashCollected = 0, expenses = [] } = req.body;
	const userId = req.uid; // Asumiendo middleware de auth que setea req.uid

	try {
		const shipment = await Shipment.findById(id).populate('orders');
		if (!shipment) {
			return res.status(404).json({ ok: false, msg: 'Shipment not found' });
		}

		if (shipment.status === 'COMPLETED') {
			return res
				.status(400)
				.json({ ok: false, msg: 'Shipment already closed' });
		}

		// 1. Calcular Cash Expected
		// Sumar el total de todas las órdenes que fueron ENTREGADAS (COMPLETED) y son COD (Cash On Delivery)
		// NOTA: Asumimos por ahora que todas las órdenes 'COMPLETED' en el shipment fueron pagadas al chofer
		// En un sistema más complejo, verificaríamos paymentStatus o paymentMethod de cada orden.
		// Por simplicidad inicial: Sumamos el total de las órdenes con status 'COMPLETED'.

		let cashExpected = 0;

		shipment.orders.forEach((order) => {
			if (order.status === 'COMPLETED' && order.paymentStatus !== 'PAID') {
				// Si la orden está completada pero NO pagada previamente (ej. transferencia), asumimos que el chofer cobró.
				// Ajustar lógíca según reglas de negocio exactas.
				// Opción segura: Si paymentStatus es PENDING o PARTIAL y se entregó, el chofer cobró.
				cashExpected += order.totals.amount;
			}
		});

		// 2. Calcular Balance
		const totalExpenses = expenses.reduce((acc, curr) => acc + curr.amount, 0);
		const balance = Number(cashCollected) + totalExpenses - cashExpected;

		// 3. Actualizar Shipment
		shipment.cashExpected = cashExpected;
		shipment.cashCollected = Number(cashCollected);
		shipment.expenses = expenses;
		shipment.balance = balance;
		shipment.status = 'COMPLETED'; // Marcar como cerrada
		shipment.closedAt = new Date();
		shipment.closedBy = userId;

		// --- NEW LOGIC: Generate Payments & Expenses ---
		// Find Active Session of the Admin closing the route
		const activeSession = await cashierService.getActiveSession(userId);
		const sessionId = activeSession?._id;
		// Note: We proceed even if no session is open, but ideally should warn.
		// For now, payments created without session will be "Floating" until reconciled,
		// or better: force open session? Let's allow loose coupling but try to link.

		// A. Income Payment (What the driver brought back)
		if (Number(cashCollected) > 0) {
			const payment = new Payment({
				amount: Number(cashCollected),
				method: 'CASH', // Assuming drivers return cash
				flowType: 'ROUTE_SETTLEMENT',
				receivedBy: userId, // Admin receiving the money
				createdBy: userId,
				superUser: shipment.superUser,
				cashierSession: sessionId, // Link to box if open
				metadata: { shipmentId: shipment._id, driverId: shipment.driver },
			});
			await payment.save();
		}

		// B. Expenses (What the driver spent)
		if (expenses && expenses.length > 0) {
			for (const exp of expenses) {
				const expensePayment = new Payment({
					amount: Number(exp.amount),
					method: 'CASH',
					flowType: 'EXPENSE',
					receivedBy: userId,
					createdBy: userId,
					superUser: shipment.superUser,
					cashierSession: sessionId,
					metadata: {
						shipmentId: shipment._id,
						description: exp.description,
						driverId: shipment.driver,
					},
				});
				await expensePayment.save();
			}
		}
		// --- END NEW LOGIC ---

		// 3.1 Desactivar Órdenes (Archivar)
		// Para que no aparezcan en futuras sesiones si se reutiliza el camión/shipment por error
		await Order.updateMany(
			{ _id: { $in: shipment.orders } },
			{ $set: { active: false } }
		);

		await shipment.save();

		res.json({
			ok: true,
			msg: 'Shipment closed successfully',
			results: {
				cashExpected,
				cashCollected,
				totalExpenses,
				balance,
			},
			shipment,
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ ok: false, msg: 'Error closing shipment' });
	}
};

/**
 * Obtener estado actual de la liquidación (Preview antes de cerrar)
 */
const getShipmentSettlementPreview = async (req, res) => {
	const { id } = req.params;

	try {
		const shipment = await Shipment.findById(id).populate('orders');
		if (!shipment) {
			return res.status(404).json({ ok: false, msg: 'Shipment not found' });
		}

		let cashExpected = 0;
		let deliveredOrdersCount = 0;

		shipment.orders.forEach((order) => {
			// Misma lógica de cálculo que en closeShipment
			if (order.status === 'COMPLETED' && order.paymentStatus !== 'PAID') {
				cashExpected += order.totals.amount;
				deliveredOrdersCount++;
			}
		});

		res.json({
			ok: true,
			preview: {
				cashExpected,
				deliveredOrdersCount,
				totalOrders: shipment.orders.length,
			},
		});
	} catch (error) {
		console.error(error);
		res
			.status(500)
			.json({ ok: false, msg: 'Error getting settlement preview' });
	}
};

const getActiveShipment = async (req, res) => {
	const userId = req.user.id;

	try {
		// Buscar el último shipment activo para este chofer
		// Estados activos: LOADING, ON_ROUTE
		let shipment = await Shipment.findOne({
			driver: userId,
			status: { $in: ['LOADING', 'ON_ROUTE'] },
		}).sort({ createdAt: -1 });

		if (!shipment) {
			return res.json({
				ok: false,
				msg: 'No active shipment found',
				shipment: null,
			});
		}

		// --- SYNC LOGIC: Self-Healing ---
		// Detectar si hay órdenes asignadas al camión pero que no están en el shipment
		// Esto pasa si se asignan después de crear la ruta o si hubo un error previo.
		const missingOrders = await Order.find({
			deliveryTruck: shipment.vehicle,
			_id: { $nin: shipment.orders },
			status: { $in: ['READY', 'SHIPPED', 'ON_ROUTE', 'ASSIGNED'] },
			items: { $exists: true, $not: { $size: 0 } }, // Ensure valid orders
		});

		if (missingOrders.length > 0) {
			console.log(
				`[Sync] Found ${missingOrders.length} missing orders. Adding to shipment ${shipment._id}`
			);
			shipment.orders.push(...missingOrders.map((o) => o._id));
			await shipment.save();
		}

		// --- SORT LOGIC: Enforce DB Order ---
		// Capturar el orden EXACTO de los IDs antes de poblar
		const originalOrderIds = shipment.orders.map((id) => id.toString());

		// Poblar
		await shipment.populate({
			path: 'orders',
			populate: [
				{ path: 'business' },
				{ path: 'customer' },
				{ path: 'deliveryZone' },
			],
		});

		// Convertir a Objeto JS para manipular
		const shipmentObj = shipment.toObject();

		// Crear Mapa para acceso rápido
		const orderMap = new Map(
			shipmentObj.orders.map((o) => [o._id.toString(), o])
		);

		// Reconstruir array de odrnes respetando la secuencia de IDs original
		// Filtramos Boolean para evitar nulos si alguna orden se borró físicamente
		shipmentObj.orders = originalOrderIds
			.map((id) => orderMap.get(id))
			.filter(Boolean);

		res.json({ ok: true, shipment: shipmentObj });
	} catch (error) {
		console.error(error);
		res.status(500).json({ ok: false, msg: 'Error getting active shipment' });
	}
};

module.exports = {
	closeShipment,
	getShipmentSettlementPreview,
	getActiveShipment,
};
