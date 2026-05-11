/*
🧠 Qué es
Una foto calculada del rendimiento del cliente en un momento dado.

📏 Reglas
Se regenera periódicamente
No se edita manualmentePuede sobrescribirse o versionarse

Es derivado, no fuente primaria

🔗 Interacciones

Depende de:
BusinessEvent
Transaction
ClientAccount

🤖 Notas para IA backend
Ideal para cache de analytics
Puede borrarse y recalcularse
No disparar lógica de negocio desde acá
*/
const { model, Schema } = require('mongoose');

const ClientMetricsSnapshotSchema = new Schema({
	business: {
		type: Schema.Types.ObjectId,
		ref: 'BusinessEntity',
		required: true,
	},

	engagementScore: Number,
	healthScore: Number,
	churnRisk: {
		type: String,
		enum: ['low', 'medium', 'high'],
	},

	totalRevenue: Number,
	averageOrderValue: Number,
	purchaseFrequency: Number,

	calculatedAt: {
		type: Date,
		default: Date.now,
	},

	superUser: {
		type: Schema.Types.ObjectId,
		ref: 'SuperUser',
		required: true,
	},
});

module.exports = model('ClientMetricsSnapshot', ClientMetricsSnapshotSchema);
