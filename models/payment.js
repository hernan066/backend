const { Schema, model } = require('mongoose');

const PaymentSchema = new Schema(
	{
		amount: { type: Number, required: true },
		method: {
			type: String,
			enum: [
				'CASH',
				'TRANSFER',
				'DEBIT',
				'CREDIT',
				'QR',
				'CHECK',
				'ADJUSTMENT',
				'UNCOLLECTIBLE_DEBT',
			],
			required: true,
		},
		flowType: {
			type: String,
			enum: [
				'ORDER_PAYMENT',
				'DEBT_PAYMENT',
				'DEPOSIT',
				'ROUTE_SETTLEMENT',
				'EXPENSE',
				'REFUND',
				'SYSTEM_ADJUSTMENT',
			],
			default: 'ORDER_PAYMENT',
		},

		// Relations (Decoupled from Sale)
		order: { type: Schema.Types.ObjectId, ref: 'Order' }, // Link to the operational request
		sale: { type: Schema.Types.ObjectId, ref: 'Sale' }, // Link to the accounting record (DIRECT TPV SALES)
		customer: { type: Schema.Types.ObjectId, ref: 'BusinessEntity' }, // For Account Payments

		// Audit (WHO received the money? Driver or Cashier?)
		receivedBy: {
			type: Schema.Types.ObjectId,
			ref: 'User',
			required: true,
		},
		notes: { type: String },
		adjustmentReason: { type: String },

		// Cash Control (Optional - Enforced by Logic if TPV + CASH)
		cashierSession: { type: Schema.Types.ObjectId, ref: 'CashierSession' },

		createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
		date: { type: Date, default: Date.now },

		superUser: {
			type: Schema.Types.ObjectId,
			ref: 'SuperUser',
			required: true,
			index: true,
		},
		state: {
			type: Boolean,
			default: true,
		},
	},
	{ timestamps: true }
);

module.exports = model('Payment', PaymentSchema);
