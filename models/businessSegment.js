/* 🧠 Qué es
Agrupaciones estratégicas basadas en reglas.

📏 Reglas
Definen criterios, no datos
Pueden recalcular membresía
No se asignan “a mano” idealmente

🔗 Interacciones
Dependen de analytics
Se aplican sobre BusinessEntity + métricas

🤖 Notas para IA backend
No persistir membresía si no es necesario
Usar pipelines de agregación */

const { model, Schema } = require('mongoose');

const BusinessSegmentSchema = new Schema({
	name: {
		type: String,
		required: true,
	},

	description: String,

	criteria: Schema.Types.Mixed, // rules used by analytics

	superUser: {
		type: Schema.Types.ObjectId,
		ref: 'SuperUser',
		required: true,
	},
});

module.exports = model('BusinessSegment', BusinessSegmentSchema);
