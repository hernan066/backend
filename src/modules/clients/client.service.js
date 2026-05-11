const {
	ClientAccount,
	BusinessEntity,
	ClientMetricsSnapshot,
} = require('../../../models');
const mongoose = require('mongoose');

class ClientService {
	async getClientAccounts({
		superUser,
		lifecycleStage,
		status,
		page = 1,
		limit = 20,
		search = '',
		sortField = 'balance',
		sortOrder = 'desc',
		filterType = 'all',
	}) {
		const superUserId = new mongoose.Types.ObjectId(superUser);
		const skip = (parseInt(page) - 1) * parseInt(limit);
		const pageSize = parseInt(limit);

		// Partir directo desde BusinessEntity → client_sales_summary
		const matchStage = { superUser: superUserId, isClient: true };
		if (search) {
			matchStage.$or = [
				{ legalName: { $regex: search, $options: 'i' } },
				{ alias: { $regex: search, $options: 'i' } },
			];
		}

		const pipeline = [
			{ $match: matchStage },

			// JOIN con client_sales_summary (por businessId o por legacyClientId)
			{
				$lookup: {
					from: 'client_sales_summary',
					let: { busId: '$_id', legacyId: '$legacyClientId' },
					pipeline: [
						{
							$match: {
								$expr: {
									$or: [
										{ $eq: ['$business', '$$busId'] },
										{ $eq: ['$client', '$$legacyId'] },
									],
								},
							},
						},
					],
					as: 'summary',
				},
			},

			// Aplanar los datos del resumen
			{
				$addFields: {
					summaryData: { $arrayElemAt: ['$summary', 0] },
				},
			},
			{
				$addFields: {
					totalSales: { $ifNull: ['$summaryData.totalBuy', 0] },
					totalPayments: {
						$add: [
							{ $ifNull: ['$summaryData.payment.cash', 0] },
							{ $ifNull: ['$summaryData.payment.transfer', 0] },
							{ $ifNull: ['$summaryData.payment.adjustment', 0] },
							{ $ifNull: ['$summaryData.payment.uncollectibleDebt', 0] },
						],
					},
					uncollectibleDebt: { $ifNull: ['$summaryData.payment.uncollectibleDebt', 0] },
					// balance real = totalBuy - pagos cobrados (cash + transfer + adjustment + uncollectible)
					// payment.debt acumula la deuda de cada venta individual, no el saldo actual
					balance: {
						$subtract: [
							{ $ifNull: ['$summaryData.totalBuy', 0] },
							{
								$add: [
									{ $ifNull: ['$summaryData.payment.cash', 0] },
									{ $ifNull: ['$summaryData.payment.transfer', 0] },
									{ $ifNull: ['$summaryData.payment.adjustment', 0] },
									{ $ifNull: ['$summaryData.payment.uncollectibleDebt', 0] },
								],
							},
						],
					},
				},
			},

			// Filtro por tipo de saldo
			...(filterType === 'debt'
				? [{ $match: { balance: { $gt: 0.1 } } }]
				: filterType === 'solvent'
				? [{ $match: { balance: { $lt: 0.1 } } }]
				: []),

			// Facet: stats globales + paginación
			{
				$facet: {
					metadata: [{ $count: 'total' }],
					globalStats: [
						{
							$group: {
								_id: null,
								totalDebt: { $sum: { $cond: [{ $gt: ['$balance', 0.1] }, '$balance', 0] } },
								globalUncollectibleDebt: { $sum: '$uncollectibleDebt' },
								debtorCount: { $sum: { $cond: [{ $gt: ['$balance', 0.1] }, 1, 0] } },
								totalSalesAll: { $sum: '$totalSales' },
								totalCollectedAll: { $sum: '$totalPayments' },
							},
						},
					],
					data: [
						{
							$sort: {
								[sortField === 'legalName' ? 'legalName' : sortField]: sortOrder === 'asc' ? 1 : -1,
								_id: 1,
							},
						},
						{ $skip: skip },
						{ $limit: pageSize },
					],
				},
			},
		];

		const result = await BusinessEntity.aggregate(pipeline);
		const data = result[0].data;
		const total = result[0].metadata[0] ? result[0].metadata[0].total : 0;
		const globalDebt = result[0].globalStats[0]?.totalDebt || 0;
		const globalUncollectibleDebt = result[0].globalStats[0]?.globalUncollectibleDebt || 0;
		const debtorCount = result[0].globalStats[0]?.debtorCount || 0;
		const totalSalesAll = result[0].globalStats[0]?.totalSalesAll || 0;
		const totalCollectedAll = result[0].globalStats[0]?.totalCollectedAll || 0;

		return {
			accounts: data,
			total,
			globalDebt,
			globalUncollectibleDebt,
			debtorCount,
			totalSalesAll,
			totalCollectedAll,
			page: parseInt(page),
			pages: Math.ceil(total / pageSize),
		};
	}

	async getClientAccountById(id, superUser) {
		const account = await ClientAccount.findOne({
			_id: id,
			superUser,
		}).populate('business');

		if (!account) return null;

		const Sale = mongoose.model('Sale');
		const Payment = mongoose.model('Payment');

		// Optimized unifed fetch
		const [sales, payments] = await Promise.all([
			// 1. Sales (Source of Truth for Debits) - Includes legacy orders migrated
			Sale.find({
				business: account.business._id,
				superUser,
				state: true,
			})
				.select('code totals.amount saleDate items payment legacyOrderId')
				.lean(),

			// 2. All Payments (Source of Truth for Credits)
			Payment.find({
				customer: account.business._id,
				superUser,
				state: true,
			})
				.select('amount date method flowType receivedBy adjustmentReason')
				.populate('receivedBy', 'name lastName')
				.lean(),
		]);

		// Merge and Sort
		const movements = [
			...sales.map((s) => ({
				_id: s._id,
				type: s.legacyOrderId ? 'LEGACY_ORDER' : 'SALE',
				date: s.saleDate || s.createdAt,
				amount: s.totals.amount,
				description: s.legacyOrderId ? `Orden Legacy #${s.code}` : `Venta #${s.code}`,
				itemsCount: s.items?.length || 0,
				debit: s.totals.amount,
				credit: 0,
			})),
			...payments.map((p) => ({
				_id: p._id,
				type: 'PAYMENT',
				date: p.date || p.createdAt,
				amount: p.amount,
				description: p.method === 'UNCOLLECTIBLE_DEBT' 
					? `Deuda Incobrable (${p.adjustmentReason || 'Sin motivo'})` 
					: p.method === 'ADJUSTMENT' 
						? `Ajuste (${p.adjustmentReason || 'Sin motivo'})` 
						: p.flowType === 'DEBT_PAYMENT' 
							? `Cobro Cta. Corriente (${p.method})` 
							: `Pago de Orden (${p.method})`,
				method: p.method,
				adjustmentReason: p.adjustmentReason,
				receivedBy: p.receivedBy ? `${p.receivedBy.name || ''} ${p.receivedBy.lastName || ''}`.trim() : 'Sistema',
				debit: 0,
				credit: p.amount,
			})),
		].sort((a, b) => new Date(a.date) - new Date(b.date));

		// Calculate Running Balance
		let runningBalance = 0;
		const movementsWithBalance = movements.map((m) => {
			runningBalance += m.debit - m.credit;
			return { ...m, balance: runningBalance };
		});

		return {
			account,
			customer: account.business,
			movements: movementsWithBalance.reverse(), // Newest first
			currentBalance: runningBalance,
		};
	}

	async getClientAccountByBusinessId(businessId, superUser) {
		const account = await ClientAccount.findOne({
			business: businessId,
			superUser,
		}).populate('business');

		if (!account) return null;

		// Reuse the same full detail logic
		return this.getClientAccountById(account._id, superUser);
	}

	async updateClientAccount(id, updateData, superUser) {
		return await ClientAccount.findOneAndUpdate(
			{ _id: id, superUser },
			updateData,
			{ new: true }
		);
	}

	async getClientMetrics(businessId, superUser) {
		return await ClientMetricsSnapshot.findOne({
			business: businessId,
			superUser,
		}).sort('-calculatedAt');
	}

	// This logic usually would be triggered by a cron or specific events
	async createMetricsSnapshot(businessId, metricsData, superUser) {
		const snapshot = new ClientMetricsSnapshot({
			business: businessId,
			...metricsData,
			superUser,
		});
		return await snapshot.save();
	}
}

module.exports = new ClientService();
