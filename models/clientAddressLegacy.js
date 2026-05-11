const { Schema, model } = require('mongoose');

const ClientAddressLegacySchema = Schema(
	{
		address: { type: String },
		flor: { type: String },
		department: { type: String },
		city: { type: String },
		province: { type: String },
		zip: { type: Number },
		phone: { type: String },
		type: { type: String },
		state: { type: Boolean, default: true },
		user: { type: Schema.Types.ObjectId, ref: 'User' },
		client: { type: Schema.Types.ObjectId, ref: 'Client' },
		deliveryZone: { type: Schema.Types.ObjectId, ref: 'DeliveryZone' },
		lat: { type: Number },
		lng: { type: Number },
		superUser: {
			type: Schema.Types.ObjectId,
			ref: 'SuperUser',
			required: true,
		},
	},
	{ timestamps: true }
);

ClientAddressLegacySchema.methods.toJSON = function () {
	const { __v, ...clientAddress } = this.toObject();
	return clientAddress;
};

module.exports = model('ClientAddressLegacy', ClientAddressLegacySchema, 'clientaddresses');
