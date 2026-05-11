const { Schema, model } = require('mongoose');

const ShipmentSchema = new Schema(
	{
		code: { type: String, unique: true }, // e.g. RUTA-2024-001
		driver: { type: Schema.Types.ObjectId, ref: 'User' },
		vehicle: { type: Schema.Types.ObjectId, ref: 'DeliveryTruck' },
		zone: { type: Schema.Types.ObjectId, ref: 'DeliveryZone' },

		orders: [{ type: Schema.Types.ObjectId, ref: 'Order' }],

		status: {
			type: String,
			enum: ['LOADING', 'ON_ROUTE', 'COMPLETED', 'CANCELLED'],
			default: 'LOADING',
		},
		treasuryStatus: {
			type: String,
			enum: ['PENDING', 'CONFIRMED'],
			default: 'PENDING',
			index: true,
		},

		startTime: Date,
		endTime: Date,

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

		/**
		 * LIQUIDACIÓN / RENDICIÓN DE CAJA
		 */
		cashExpected: { type: Number, default: 0 }, // Monto calculado por sistema (COD entregados)
		cashCollected: { type: Number, default: 0 }, // Monto declarado por el chofer
		expenses: [
			{
				description: String,
				amount: Number,
				receiptImg: String,
			},
		],
		balance: { type: Number, default: 0 }, // cashCollected + expenses - cashExpected
		closedAt: Date, // Fecha de cierre de la sesión
		closedBy: { type: Schema.Types.ObjectId, ref: 'User' }, // Usuario que realizó el cierre (chofer)
	},
	{ timestamps: true }
);

module.exports = model('Shipment', ShipmentSchema);
