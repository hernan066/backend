/* 🧠 Qué es
Define responsabilidad interna sobre un negocio.

📏 Reglas
Un negocio puede tener varios roles
No afecta métricas ni estado

🔗 Interacciones
BusinessEntity ↔ User

🤖 Notas para IA backend
Útil para permisos y filtros
No usar como criterio de lifecycle */

const { model, Schema } = require('mongoose');

const AssignmentSchema = new Schema({
	business: {
		type: Schema.Types.ObjectId,
		ref: 'BusinessEntity',
		required: true,
	},

	user: {
		type: Schema.Types.ObjectId,
		ref: 'User',
		required: true,
	},

	role: {
		type: String,
		enum: ['account_manager', 'sales_rep'],
	},

	superUser: {
		type: Schema.Types.ObjectId,
		ref: 'SuperUser',
		required: true,
	},
});

module.exports = model('Assignment', AssignmentSchema);
