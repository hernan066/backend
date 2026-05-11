const TreasuryMovement = require('../models/TreasuryMovement');
const CashierSession = require('../models/CashierSession');
const Shipment = require('../models/shipment');

const getPendingClosures = async (superUserId) => {
	// 1. Closed Cashier Sessions pending confirmation
	const sessions = await CashierSession.find({
		status: 'CLOSED',
		treasuryStatus: 'PENDING',
		// optionally filter by superUser if multi-tenant
	}).populate('user', 'name lastName');

	// 2. Completed Shipments pending confirmation
	const shipments = await Shipment.find({
		status: 'COMPLETED',
		treasuryStatus: 'PENDING',
		superUser: superUserId,
	})
		.populate('driver', 'name lastName')
		.populate('vehicle', 'patent');

	return {
		sessions,
		shipments,
	};
};

const confirmReception = async ({ type, id, amount, userId }) => {
	let sourceRefStr;

	if (type === 'CashierSession') {
		const session = await CashierSession.findById(id);
		if (!session) throw new Error('Caja no encontrada');
		if (session.treasuryStatus === 'CONFIRMED')
			throw new Error('Esta caja ya fue rendida');

		session.treasuryStatus = 'CONFIRMED';
		await session.save();
		sourceRefStr = `Cierre Caja: ${session.user?.name || 'Usuario'}`;
	} else if (type === 'Shipment') {
		const shipment = await Shipment.findById(id).populate('driver');
		if (!shipment) throw new Error('Ruta no encontrada');
		if (shipment.treasuryStatus === 'CONFIRMED')
			throw new Error('Esta ruta ya fue rendida');

		shipment.treasuryStatus = 'CONFIRMED';
		await shipment.save();
		sourceRefStr = `Rendición Ruta: ${shipment.driver?.name || 'Chofer'}`;
	} else {
		throw new Error('Tipo de origen inválido');
	}

	// Register Movement
	const movement = new TreasuryMovement({
		type: 'IN',
		amount: Number(amount),
		concept: 'CLOSURE_CONFIRMATION',
		description: `Ingreso por ${sourceRefStr}`,
		sourceRef: {
			kind: type,
			item: id,
		},
		performedBy: userId,
		balanceAfter: 0, // TODO: Calculate cumulative balance if needed
	});

	await movement.save();
	return movement;
};

const registerManualMovement = async ({
	type,
	amount,
	concept,
	description,
	userId,
}) => {
	const movement = new TreasuryMovement({
		type,
		amount: Number(amount),
		concept,
		description,
		sourceRef: {
			kind: 'Manual',
			item: null,
		},
		performedBy: userId,
	});
	await movement.save();
	return movement;
};

const getBalance = async () => {
	const movements = await TreasuryMovement.find();

	let totalIn = 0;
	let totalOut = 0;

	movements.forEach((m) => {
		if (m.type === 'IN') totalIn += m.amount;
		else totalOut += m.amount;
	});

	return {
		balance: totalIn - totalOut,
		totalIn,
		totalOut,
		history: movements.reverse(), // Newest first
	};
};

module.exports = {
	getPendingClosures,
	confirmReception,
	registerManualMovement,
	getBalance,
};
