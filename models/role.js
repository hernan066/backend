const { Schema, model } = require('mongoose');

const RoleSchema = Schema(
	{
		role: {
			type: String,
			required: [true, 'El rol es obligatorio'],
		},
		type: { type: String }, // [client, employee]
		es: { type: String }, // nombre en español del rol
		permissions: [{ type: String }], // List of permission codes
	},
	{ timestamps: true }
);

module.exports = model('Role', RoleSchema);
