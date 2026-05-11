const { Schema, model } = require('mongoose');

const NotificationSchema = Schema(
	{
		title: {
			type: String,
			required: true,
		},
		message: {
			type: String,
			required: true,
		},
		type: {
			type: String, // 'info', 'success', 'warning', 'error'
			default: 'info',
		},
		recipient: {
			type: Schema.Types.ObjectId,
			ref: 'User',
			required: true,
		},
		isRead: {
			type: Boolean,
			default: false,
		},
		relatedResource: {
			model: {
				type: String, // 'Order', 'Product', etc.
			},
			id: {
				type: Schema.Types.ObjectId,
			},
		},
		superUser: {
			type: Schema.Types.ObjectId,
			ref: 'SuperUser',
			required: true,
		},
	},
	{ timestamps: true }
);

module.exports = model('Notification', NotificationSchema);
