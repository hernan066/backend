const { Transaction } = require('../../../models');

class TransactionService {
	async createTransaction(data) {
		const transaction = new Transaction(data);
		return await transaction.save();
	}

	async getTransactions({
		business,
		type,
		startDate,
		endDate,
		superUser,
		page = 1,
		limit = 20,
	}) {
		const query = { superUser };
		if (business) query.business = business;
		if (type) query.type = type;
		if (startDate || endDate) {
			query.occurredAt = {};
			if (startDate) query.occurredAt.$gte = new Date(startDate);
			if (endDate) query.occurredAt.$lte = new Date(endDate);
		}

		const total = await Transaction.countDocuments(query);
		const transactions = await Transaction.find(query)
			.populate('business', 'legalName')
			.sort('-occurredAt')
			.skip((page - 1) * limit)
			.limit(limit);

		return {
			transactions,
			total,
			page,
			pages: Math.ceil(total / limit),
		};
	}

	async getTransactionById(id, superUser) {
		return await Transaction.findOne({ _id: id, superUser }).populate(
			'business'
		);
	}
}

module.exports = new TransactionService();
