const mongoose = require('mongoose');

const BotSessionSchema = new mongoose.Schema({
	phone: {
		type: String,
		required: true,
		unique: true,
	},
	step: {
		type: String,
		default: 'IDLE',
	},
	data: {
		type: Object,
		default: {},
	},
	lastActivity: {
		type: Date,
		default: Date.now,
	},
	// Referencia opcional al usuario/negocio si ya se identificó
	businessEntity: {
		type: mongoose.Schema.Types.ObjectId,
		ref: 'BusinessEntity',
		default: null,
	},
});

module.exports = mongoose.model('BotSession', BotSessionSchema);
