/* 🧠 Qué es
Registro histórico de toda interacción o hecho relevante con el negocio.

📏 Reglas
Append-only (no se edita)
Puede existir aunque no sea cliente
Cada evento representa un hecho puntual

🔗 Interacciones
Siempre referencia BusinessEntity
Puede afectar:
ClientAccount
métricas
lifecycle

🤖 Notas para IA backend
Usar como input para analytics
No guardar estado acá
Es la base del marketing timeline
*/
const { Schema, model } = require('mongoose');

const BusinessEventSchema = Schema(
	{
		// ===== Relations =====
		businessEntity: {
			type: Schema.Types.ObjectId,
			ref: 'BusinessEntity',
			required: true,
			index: true,
		},

		client: {
			type: Schema.Types.ObjectId,
			ref: 'Client',
			default: null,
		},

		// ===== Event Classification =====
		eventType: {
			type: String,
			enum: [
				// Prospect / Sales
				'visit',
				'call',
				'message',
				'email',
				'meeting',
				'interest_detected',
				'qualified_lead',
				'lost_opportunity',

				// Client lifecycle
				'client_created',
				'status_change',
				'renewal',
				'churn_risk_detected',
				'client_lost',

				// Financial (si aún no hay Transaction)
				'purchase',
				'payment_delay',
				'debt_increase',

				// Notes / System
				'note',
				'system_alert',
			],
			required: true,
			index: true,
		},

		// ===== Event Context =====
		title: {
			type: String,
			required: true,
		},

		description: {
			type: String,
			default: null,
		},

		// ===== Quantitative Signals =====
		impactScore: {
			type: Number,
			min: -100,
			max: 100,
			default: 0,
		},

		monetaryValue: {
			type: Number,
			default: null,
		},

		// ===== Lifecycle Impact =====
		previousLifecycleStage: {
			type: String,
			default: null,
		},

		newLifecycleStage: {
			type: String,
			default: null,
		},

		// ===== Metadata (IA gold) =====
		metadata: {
			type: Schema.Types.Mixed,
			default: {},
		},

		// ===== Actor =====
		performedBy: {
			type: Schema.Types.ObjectId,
			ref: 'User',
			default: null,
		},

		source: {
			type: String,
			enum: ['manual', 'system', 'integration', 'ai'],
			default: 'manual',
		},

		// ===== State =====
		isVisibleToClient: {
			type: Boolean,
			default: false,
		},

		superUser: {
			type: Schema.Types.ObjectId,
			ref: 'SuperUser',
			required: true,
		},

		state: {
			type: Boolean,
			default: true,
		},
	},
	{ timestamps: true }
);

BusinessEventSchema.methods.toJSON = function () {
	const { __v, state, ...data } = this.toObject();
	return data;
};

module.exports = model('BusinessEvent', BusinessEventSchema);
