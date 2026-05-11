const { Schema, model } = require('mongoose');

const ShiftSchema = new Schema(
	{
		user: {
			type: Schema.Types.ObjectId,
			ref: 'User',
			required: true,
			index: true,
		},
		superUser: {
			type: Schema.Types.ObjectId,
			ref: 'SuperUser',
			required: true,
		},
		startTime: {
			type: Date,
			required: true,
			default: Date.now,
		},
		endTime: {
			type: Date,
			default: null,
		},
		initialCash: {
			type: Number,
			required: true,
			default: 0,
		},
		locations: [
			{
				lat: { type: Number, required: true },
				lng: { type: Number, required: true },
				timestamp: { type: Date, default: Date.now },
			},
		],
		totalDistance: {
			type: Number,
			default: 0, // In Kilometers
		},
		status: {
			type: String,
			enum: ['OPEN', 'CLOSED'],
			default: 'OPEN',
			index: true,
		},
	},
	{ timestamps: true }
);

// Ensure a user has only one OPEN shift at a time (compound unique index could be tricky if we want multiple historical closed shifts, so maybe just index)
// We'll enforce the "one open shift" rule in the controller logic.

module.exports = model('Shift', ShiftSchema);
