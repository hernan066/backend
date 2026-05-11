/* Qué es
Define cómo comunicarse mejor con el negocio.

📏 Reglas
Puede haber varios por negocio
Puede cambiar con el tiempo
Es complementario, no crítico

🔗 Interacciones
Referencia a BusinessEntity
Puede alimentarse desde BusinessEvent

🤖 Notas para IA backend
Útil para recomendaciones
No usar como criterio duro de estado */

const { model, Schema } = require('mongoose');

const InteractionChannelSchema = new Schema({
	business: {
		type: Schema.Types.ObjectId,
		ref: 'BusinessEntity',
		required: true,
	},

	channel: {
		type: String,
		enum: ['phone', 'whatsapp', 'email', 'in_person'],
	},

	preferred: Boolean,
	responseRate: Number,
	lastUsedAt: Date,

	superUser: {
		type: Schema.Types.ObjectId,
		ref: 'SuperUser',
		required: true,
	},
});

module.exports = model('InteractionChannel', InteractionChannelSchema);
