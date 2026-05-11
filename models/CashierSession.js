const { Schema, model } = require('mongoose');

const CashierSessionSchema = new Schema(
	{
		// Who owns this session? (Usually an Admin or Cashier)
		user: {
			type: Schema.Types.ObjectId,
			ref: 'User',
			required: true,
		},
		superUser: {
			type: Schema.Types.ObjectId,
			ref: 'SuperUser',
			required: true,
		},

		// Lifecycle State
		status: {
			type: String,
			enum: ['OPEN', 'CLOSED'],
			default: 'OPEN',
			index: true,
		},
		treasuryStatus: {
			type: String,
			enum: ['PENDING', 'CONFIRMED'],
			default: 'PENDING',
			index: true,
		},
		openedAt: { type: Date, default: Date.now },
		closedAt: { type: Date },

		// Financials
		initialCash: { type: Number, required: true, default: 0 }, // Change/Base

		// System Calculated Totals (What the software thinks we have)
		systemTotals: {
			totalIn: { type: Number, default: 0 },
			totalOut: { type: Number, default: 0 },
			balance: { type: Number, default: 0 }, // Initial + In - Out
		},

		// Breakdown by Method (For future reconciliation if we add non-cash methods to "Cashier")
		methodBreakdown: {
			CASH: { type: Number, default: 0 },
			TRANSFER: { type: Number, default: 0 },
			// ... extendable
		},

		// Closing Data (What the human counted)
		declaredCash: { type: Number },
		difference: { type: Number }, // Declared - System
		notes: { type: String },

		// Audit Log for sensitive actions
		auditLog: [
			{
				action: { type: String, required: true }, // 'OPEN', 'CLOSE', 'ADJUST'
				performedBy: { type: Schema.Types.ObjectId, ref: 'User' },
				timestamp: { type: Date, default: Date.now },
				note: String,
			},
		],
	},
	{ timestamps: true }
);

// Index to quickly find the open session for a user
CashierSessionSchema.index({ user: 1, status: 1 });

module.exports = model('CashierSession', CashierSessionSchema);
