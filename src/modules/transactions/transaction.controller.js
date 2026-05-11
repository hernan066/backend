const TransactionService = require('./transaction.service');

exports.createTransaction = async (req, res) => {
	try {
		const data = {
			...req.body,
			superUser: req.tenant._id,
		};
		const transaction = await TransactionService.createTransaction(data);
		res.status(201).json(transaction);
	} catch (error) {
		res.status(400).json({ message: error.message });
	}
};

exports.getTransactions = async (req, res) => {
	try {
		const filters = {
			...req.query,
			superUser: req.tenant._id,
		};
		const result = await TransactionService.getTransactions(filters);
		res.json(result);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getTransactionById = async (req, res) => {
	try {
		const transaction = await TransactionService.getTransactionById(
			req.params.id,
			req.tenant._id
		);
		if (!transaction) {
			return res.status(404).json({ message: 'Transaction not found' });
		}
		res.json(transaction);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};
