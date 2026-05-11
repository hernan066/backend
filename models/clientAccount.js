/* Qué es

Representa el estado actual del negocio como cliente. Solo existe si el negocio llegó a ser cliente.

📏 Reglas

Máximo 1 por BusinessEntity
Define lifecycle y status
Puede cambiar en el tiempo
No guarda historia detallada

🔗 Interacciones

1 ↔ 1 BusinessEntity
1 → 0..1 ClientMetricsSnapshot
Se actualiza según BusinessEvent y Transaction

🤖 Notas para IA backend
Es el modelo central para dashboards
Actualizarlo mediante servicios, no directamente
Nunca crear sin BusinessEntity */

const { Schema, model } = require('mongoose');

const ClientAccountSchema = new Schema(
	{
		business: {
			type: Schema.Types.ObjectId,
			ref: 'BusinessEntity',
			required: true,
			unique: true,
		},

		lifecycleStage: {
			type: String,
			enum: ['lead', 'prospect', 'active_client', 'inactive_client', 'churned'],
			required: true,
		},

		clientSince: Date,
		lastInteractionAt: Date,
		lastTransactionAt: Date,

		status: {
			type: String,
			enum: ['active', 'paused', 'closed'],
			default: 'active',
		},

		createdAt: Date,
		updatedAt: Date,

		superUser: {
			type: Schema.Types.ObjectId,
			ref: 'SuperUser',
			required: true,
		},
	},
	{ timestamps: true }
);

module.exports = model('ClientAccount', ClientAccountSchema);
