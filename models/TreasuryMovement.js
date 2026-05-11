const { Schema, model } = require('mongoose');

const TreasuryMovementSchema = new Schema(
	{
		type: {
			type: String,
			enum: ['IN', 'OUT'],
			required: true,
		},
		amount: {
			type: Number,
			required: true,
		},
		concept: {
			type: String,
			// Examples: 'CLOSURE_CONFIRMATION', 'BANK_DEPOSIT', 'PROVIDER_PAYMENT', 'ADJUSTMENT'
			required: true,
		},
		description: {
			type: String,
		},
		// If source is a confirmation of a closure
		sourceRef: {
			kind: { type: String, enum: ['CashierSession', 'Shipment', 'Manual'] },
			item: { type: Schema.Types.ObjectId, refPath: 'sourceRef.kind' },
		},
		performedBy: {
			type: Schema.Types.ObjectId,
			ref: 'User',
			required: true,
		},
		date: {
			type: Date,
			default: Date.now,
		},
		balanceAfter: {
			// Snapshot of safe balance for integrity check
			type: Number,
		},
	},
	{ timestamps: true }
);

module.exports = model('TreasuryMovement', TreasuryMovementSchema);
