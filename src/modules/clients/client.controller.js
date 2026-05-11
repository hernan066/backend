const ClientService = require('./client.service');
const mongoose = require('mongoose');
const PaymentService = require('../../../services/payment.service');

exports.registerPayment = async (req, res) => {
	try {
		const { customerId, amount, method, notes, adjustmentReason } = req.body;
		const superUser = req.tenant._id;
		const userId = req.user.id; // Clerk user ID or similar

		if (!customerId || !amount || !method) {
			return res.status(400).json({
				ok: false,
				msg: 'Faltan datos requeridos (customerId, amount, method)',
			});
		}

		// Use PaymentService to create the payment
		const payment = await PaymentService.registerPayment({
			customerId,
			amount,
			method,
			flowType: 'DEBT_PAYMENT', // Enforce DEBT_PAYMENT for this endpoint
			receivedBy: userId,
			superUser,
			notes: notes,
			adjustmentReason: adjustmentReason,
		});

		res.status(201).json({
			ok: true,
			payment,
			msg: 'Pago registrado correctamente',
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message || 'Error registrando pago',
		});
	}
};

exports.getClientAccounts = async (req, res) => {
	try {
		const filters = {
			...req.query,
			superUser: req.tenant._id,
		};
		const result = await ClientService.getClientAccounts(filters);
		res.json(result);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getClientAccountById = async (req, res) => {
	try {
		const account = await ClientService.getClientAccountById(
			req.params.id,
			req.tenant._id
		);
		if (!account) {
			return res.status(404).json({ message: 'Client Account not found' });
		}
		res.json(account);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getClientAccountByBusinessId = async (req, res) => {
	try {
		const account = await ClientService.getClientAccountByBusinessId(
			req.params.businessId,
			req.tenant._id
		);
		if (!account) {
			return res
				.status(404)
				.json({ message: 'Client Account not found for this business' });
		}
		res.json(account);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.updateClientAccount = async (req, res) => {
	try {
		const account = await ClientService.updateClientAccount(
			req.params.id,
			req.body,
			req.tenant._id
		);
		if (!account) {
			return res.status(404).json({ message: 'Client Account not found' });
		}
		res.json(account);
	} catch (error) {
		res.status(400).json({ message: error.message });
	}
};

exports.getClientMetrics = async (req, res) => {
	try {
		const metrics = await ClientService.getClientMetrics(
			req.params.businessId,
			req.tenant._id
		);
		if (!metrics) {
			return res
				.status(404)
				.json({ message: 'No metrics found for this business' });
		}
		res.json(metrics);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};
