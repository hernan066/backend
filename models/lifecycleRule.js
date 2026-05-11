/* 🧠 Qué es
Automatiza cambios de lifecycle basados en condiciones.

📏 Reglas
No ejecuta lógica directa
Define reglas, no acciones
Se evalúa periódicamente

🔗 Interacciones
Evalúa:
BusinessEvent
Transaction
ClientMetricsSnapshot

🤖 Notas para IA backend
Implementar como motor de reglas
No acoplar a controllers
 */

const { model, Schema } = require('mongoose');

const LifecycleRuleSchema = new Schema({
	fromStage: String,
	toStage: String,

	condition: {
		type: Schema.Types.Mixed,
	},

	active: {
		type: Boolean,
		default: true,
	},

	superUser: {
		type: Schema.Types.ObjectId,
		ref: 'SuperUser',
		required: true,
	},
});

module.exports = model('LifecycleRule', LifecycleRuleSchema);
