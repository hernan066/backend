/* 🧠 Qué es
Representa un evento económico (venta, devolución, etc).

📏 Reglas
Nunca se edita (solo ajustes con nuevos registros)
No guarda métricas agregadas
Es inmutable

🔗 Interacciones
Siempre ligada a BusinessEntity
Impacta:
revenue
health
lifecycle

🤖 Notas para IA backend
Separar claramente de BusinessEvent
Usar aggregations para KPIs
No mezclar con marketing */

const { model, Schema } = require('mongoose');

const TransactionSchema = new Schema(
	{
		business: {
			type: Schema.Types.ObjectId,
			ref: 'BusinessEntity',
			required: true,
		},

		amount: {
			type: Number,
			required: true,
		},

		currency: {
			type: String,
			default: 'ARS',
		},

		type: {
			type: String,
			enum: ['sale', 'refund'],
			required: true,
		},

		occurredAt: {
			type: Date,
			required: true,
		},

		superUser: {
			type: Schema.Types.ObjectId,
			ref: 'SuperUser',
			required: true,
		},

		metadata: Schema.Types.Mixed,
	},
	{ timestamps: true }
);

module.exports = model('Transaction', TransactionSchema);
