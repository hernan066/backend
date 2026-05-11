const { response } = require('express');
const mongoose = require('mongoose');
const Sale = require('../models/sale');
const Payment = require('../models/payment');
const BusinessEntity = require('../models/businessEntity');
const PaymentService = require('../services/payment.service');
const ClientSalesSummary = require('../models/clientSalesSummary');
const convertToBSON = (id) => new mongoose.Types.ObjectId(id);

/**
 * Get all client accounts with their current balance
 */
const getAccounts = async (req, res = response) => {
	try {
		const superUser = req.tenant._id;
		const { search, page = 1, limit = 10, sortField = 'balance', sortOrder = 'desc' } = req.query;
		const skip = (parseInt(page) - 1) * parseInt(limit);
		const pageSize = parseInt(limit);

		const pipeline = [];

		// 1. Filter BusinessEntities (Customers)
		const matchStage = {
			superUser: convertToBSON(superUser),
		};

		if (search) {
			matchStage.$or = [
				{ legalName: { $regex: search, $options: 'i' } },
				{ alias: { $regex: search, $options: 'i' } },
			];
		}

		pipeline.push({ $match: matchStage });

		// 2. Lookup ClientSalesSummary (Total Historical Invoice) - UNIFIED SOURCE
		pipeline.push({
			$lookup: {
				from: 'client_sales_summary',
				localField: '_id',
				foreignField: 'business',
				as: 'summary'
			}
		});

		// 3. Calculate Unified Balances from Summary
		pipeline.push({
			$addFields: {
				totalSales: { $ifNull: [{ $arrayElemAt: ['$summary.totalBuy', 0] }, 0] },
				summaryPayment: { $arrayElemAt: ['$summary.payment', 0] }
			}
		});

		pipeline.push({
			$addFields: {
				totalPayments: { 
					$add: [
						{ $ifNull: ['$summaryPayment.cash', 0] },
						{ $ifNull: ['$summaryPayment.transfer', 0] }
					]
				},
				balance: { $ifNull: ['$summaryPayment.debt', 0] }
			}
		});

		// 4. Facet for Pagination and Sorting
		const sortObj = {};
		sortObj[sortField] = sortOrder === 'desc' ? -1 : 1;

		pipeline.push({
			$facet: {
				metadata: [{ $count: "total" }],
				globalStats: [
					{
						$group: {
							_id: null,
							totalDebt: { $sum: { $cond: [{ $gt: ["$balance", 0] }, "$balance", 0] } }
						}
					}
				],
				data: [
					{ $sort: sortObj },
					{ $skip: skip },
					{ $limit: pageSize }
				]
			}
		});

		const result = await BusinessEntity.aggregate(pipeline);
        const accounts = result[0].data;
        const total = result[0].metadata[0]?.total || 0;
        const globalDebt = result[0].globalStats[0]?.totalDebt || 0;

		res.json({
			ok: true,
			accounts,
            globalDebt,
            pagination: {
                total,
                page: parseInt(page),
                limit: pageSize,
                totalPages: Math.ceil(total / pageSize)
            }
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error obteniendo cuentas corrientes',
		});
	}
};

/**
 * Get detailed movements for a specific client
 */
const getAccountDetail = async (req, res = response) => {
	try {
		const { id } = req.params;
		const superUser = req.tenant._id;

		// 1. Get Customer Info
		const customer = await BusinessEntity.findById(id).lean();
		if (!customer) {
			return res.status(404).json({ ok: false, msg: 'Cliente no encontrado' });
		}

		// 2. Optimized unified fetch
		const [sales, payments] = await Promise.all([
			// 1. Sales (Source of Truth for Debits) - Includes legacy orders migrated
			Sale.find({
				business: id,
				superUser,
				state: true,
			}).select('code totals.amount saleDate payment legacyOrderId').lean(),

			// 2. All Payments (Source of Truth for Credits)
			Payment.find({
				customer: id,
				superUser,
				state: true,
			}).select('amount date method flowType').lean()
		]);

		// 3. Merge and Sort onto a Unified Ledger
		// Rules: 
		// - Sales are DEBITS (increase balance)
		// - Payments are CREDITS (decrease balance)
		const movements = [
			// Map Sales
			...sales.map(s => ({
				_id: s._id,
				type: s.legacyOrderId ? 'LEGACY_ORDER' : 'SALE',
				date: s.saleDate,
				amount: s.totals.amount,
				description: s.legacyOrderId ? `Orden Legacy #${s.code}` : `Venta #${s.code}`,
				debit: s.totals.amount,
				credit: 0
			})),

			// Map Payments
			...payments.map(p => ({
				_id: p._id,
				type: 'PAYMENT',
				date: p.date,
				amount: p.amount,
				description: p.flowType === 'DEBT_PAYMENT' ? `Cobro Cta. Corriente (${p.method})` : `Pago de Orden (${p.method})`,
				method: p.method,
				debit: 0,
				credit: p.amount
			}))
		].sort((a, b) => new Date(a.date) - new Date(b.date));

		// 4. Calculate Running Balance
		let runningBalance = 0;
		const movementsWithBalance = movements.map((m) => {
			runningBalance += m.debit - m.credit;
			return { ...m, balance: runningBalance };
		});

		res.json({
			ok: true,
			customer,
			movements: movementsWithBalance.reverse(),
			currentBalance: runningBalance,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error obteniendo detalle de cuenta',
		});
	}
};

/**
 * Register a new payment for the account
 */
const registerPayment = async (req, res = response) => {
	try {
		const { customerId, amount, method, notes } = req.body;
		const superUser = req.tenant._id;
		const userId = req.user.id;

		if (!customerId || !amount || !method) {
			return res
				.status(400)
				.json({ ok: false, msg: 'Faltan datos requeridos' });
		}

		// Use the Service to ensure consistency
		const payment = await PaymentService.registerPayment({
			customerId,
			amount,
			method,
			flowType: 'DEBT_PAYMENT',
			receivedBy: userId,
			notes,
			superUser,
			// notes // Assuming PaymentService handles or we add it to metadata if needed, current Payment model doesn't show notes/metadata prominently but we can check.
			// Payment model doesn't have 'notes'. It relies on flowType? Or maybe we should add it?
			// Checking Payment model... checked earlier. No 'notes'.
			// But 'Payment' is simple. I'll stick to basic fields.
		});

		res.status(201).json({
			ok: true,
			payment,
			msg: 'Pago registrado correctamente',
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: error.message || 'Error registrando pago',
		});
	}
};

module.exports = {
	getAccounts,
	getAccountDetail,
	registerPayment,
};
