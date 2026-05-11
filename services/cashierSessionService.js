const CashierSession = require('../models/CashierSession');
const Payment = require('../models/payment');

const openSession = async (userId, superUserId, initialCash) => {
	const existing = await CashierSession.findOne({
		user: userId,
		status: 'OPEN',
	});
	if (existing) {
		throw new Error(
			'Ya tienes una caja abierta. Debes cerrarla antes de abrir una nueva.'
		);
	}

	const session = new CashierSession({
		user: userId,
		superUser: superUserId,
		initialCash,
		status: 'OPEN',
		openedAt: new Date(),
		auditLog: [
			{
				action: 'OPEN',
				performedBy: userId,
				note: 'Apertura de caja',
			},
		],
	});

	await session.save();
	return session;
};

const closeSession = async (userId, declaredCash, notes = '') => {
	const session = await CashierSession.findOne({
		user: userId,
		status: 'OPEN',
	});
	if (!session) {
		throw new Error('No hay caja abierta para cerrar.');
	}

	// Calculate final stats before closing
	const stats = await calculateLiveStats(session._id);

	// Update system totals one last time
	session.systemTotals = stats.systemTotals;

	session.declaredCash = declaredCash;
	session.difference = declaredCash - stats.systemTotals.balance;
	session.status = 'CLOSED';
	session.notes = notes;
	session.closedAt = new Date();
	session.auditLog.push({
		action: 'CLOSE',
		performedBy: userId,
		note: `Cierre de caja. Declarado: ${declaredCash}. Diferencia: ${session.difference}. Notas: ${notes}`,
	});

	await session.save();
	return session;
};

const getActiveSession = async (userId) => {
	const session = await CashierSession.findOne({
		user: userId,
		status: 'OPEN',
	});
	if (!session) return null;

	const stats = await calculateLiveStats(session._id);
	// We return the session object joined with the live stats
	// Mongoose documents are immutable-ish, so convert to entry object
	return {
		...session.toObject(),
		liveStats: stats,
	};
};

const getAllActiveSessions = async () => {
	const sessions = await CashierSession.find({ status: 'OPEN' }).populate(
		'user',
		'name lastName email'
	);

	// Enrich with live stats
	const enrichedSessions = await Promise.all(
		sessions.map(async (session) => {
			const stats = await calculateLiveStats(session._id);
			return {
				...session.toObject(),
				liveStats: stats,
			};
		})
	);

	return enrichedSessions;
};

// Helper: Aggregate payments for this session
const calculateLiveStats = async (sessionId) => {
	const [paymentsData, session] = await Promise.all([
		Payment.find({ cashierSession: sessionId, state: true })
			.populate('customer', 'name lastName')
			.populate('sale', 'code totals')
			.populate('order', 'orderNumber')
			.sort({ createdAt: -1 }),
		CashierSession.findById(sessionId),
	]);

	let totalIn = 0;
	let totalOut = 0;
	let totalSales = 0;
	let totalExpenses = 0;
	let ticketCount = 0;
	const customersSet = new Set();

	const methodBreakdown = {
		CASH: 0,
		TRANSFER: 0,
		DEBIT: 0,
		CREDIT: 0,
		QR: 0,
		ACCOUNT: 0,
		OTHER: 0,
	};

	paymentsData.forEach((payment) => {
		ticketCount++;
		if (payment.customer) customersSet.add(payment.customer._id.toString());

		if (['EXPENSE', 'REFUND'].includes(payment.flowType)) {
			totalOut += payment.amount;
			totalExpenses += payment.amount;
		} else {
			totalIn += payment.amount;
			totalSales += payment.amount;
		}

		if (methodBreakdown.hasOwnProperty(payment.method)) {
			methodBreakdown[payment.method] += payment.amount;
		} else {
			methodBreakdown.OTHER += payment.amount;
		}
	});

	const balance = (session?.initialCash || 0) + totalIn - totalOut;

	return {
		systemTotals: {
			totalIn,
			totalOut,
			totalSales,
			totalExpenses,
			balance,
			initialCash: session?.initialCash || 0,
		},
		methodBreakdown,
		metadata: {
			ticketCount,
			customerCount: customersSet.size,
		},
		transactions: paymentsData,
	};
};

const getSessionsHistory = async ({
	limit = 100,
	from = 0,
	startDate,
	endDate,
	status,
	superUserId,
}) => {
	const query = { superUser: superUserId };

	if (status) query.status = status;

	if (startDate || endDate) {
		query.openedAt = {};
		if (startDate) {
			const start = new Date(startDate);
			start.setUTCHours(0, 0, 0, 0);
			query.openedAt.$gte = start;
		}
		if (endDate) {
			const end = new Date(endDate);
			end.setUTCHours(23, 59, 59, 999);
			query.openedAt.$lte = end;
		}
	}

	const [total, sessions] = await Promise.all([
		CashierSession.countDocuments(query),
		CashierSession.find(query)
			.sort({ openedAt: -1 })
			.skip(Number(from))
			.limit(Number(limit))
			.populate('user', 'name lastName email'),
	]);

	return {
		total,
		sessions,
	};
};

const getSessionById = async (sessionId) => {
	const session = await CashierSession.findById(sessionId).populate(
		'user',
		'name lastName email'
	);
	if (!session) return null;

	const stats = await calculateLiveStats(session._id);
	return {
		...session.toObject(),
		liveStats: stats,
	};
};

module.exports = {
	openSession,
	closeSession,
	getActiveSession,
	getAllActiveSessions,
	getSessionsHistory,
	getSessionById,
};
