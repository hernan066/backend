const { Schema, model } = require('mongoose');

// @deprecated Use BusinessEntity instead
// This model is kept for legacy compatibility but should not be used for new logic.
const ClientSchema = Schema(
	{
		user: {
			type: Schema.Types.ObjectId,
			ref: 'User',
			required: true,
		},
		clientCategory: {
			type: Schema.Types.ObjectId,
			ref: 'ClientCategory',
		},
		clientType: {
			type: Schema.Types.ObjectId,
			ref: 'ClientType',
		},
		cuit: {
			type: String, // Or Number, but String is safer for IDs
			default: null,
		},
		debt: {
			type: Number,
			default: 0,
		},
		points: {
			type: Number,
			default: 0,
		},
		state: {
			type: Boolean,
			default: true,
		},
		active: {
			type: Boolean,
			default: true,
		},
		superUser: {
			type: Schema.Types.ObjectId,
			ref: 'SuperUser',
		},
		contactMeans: {
			type: String,
		},
		campaignName: {
			type: String,
		},
	},
	{ timestamps: true }
);

module.exports = model('Client', ClientSchema);
