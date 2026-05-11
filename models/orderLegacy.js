const { Schema, model } = require('mongoose');

const OrderLegacySchema = new Schema(
	{
		userCashier: { type: String, default: null }, // Ya no ref: 'User'
		userSeller: { type: String, default: null }, // Ya no ref: 'User'
		client: { type: Schema.Types.ObjectId, ref: 'Client' }, // Se mantiene intacto según el usuario
		userId: { type: String }, // Se quita el ref por relaciones rotas
		receiptId: { type: String },

		cashierMode: { type: Boolean, default: false },

		orderItems: [
			{
				uniqueId: { type: String },
				productId: { type: String }, // Se cambia a String porque el producto ya no existe
				name: { type: String, required: true },
				unit: { type: String },
				description: { type: String },
				img: { type: String },
				totalQuantity: { type: Number, required: true },
				totalPrice: { type: Number, required: true },
				unitPrice: { type: Number, required: true },
				unitCost: { type: Number },
				stockId: { type: String, default: null },
				stockData: [
					{
						stockId: { type: String },
						quantityOriginal: { type: Number },
						quantityNew: { type: Number },
						quantityModify: { type: Number },
						unitCost: { type: Number },
						dateStock: { type: Date },
					},
				],
			},
		],

		shippingAddress: {
			addressId: { type: String }, // Se quita mútliples referencies a modelos eliminados
			name: { type: String },
			lastName: { type: String },
			phone: { type: String },
			address: { type: String },
			flor: { type: String },
			department: { type: String },
			city: { type: String },
			province: { type: String },
			zip: { type: Number },
			lat: { type: Number },
			lng: { type: Number },
		},

		deliveryTruck: { type: Schema.Types.ObjectId, ref: 'DeliveryTruck' },
		employee: { type: String }, // Quitamos ref por si acaso (o mantenerlo si existe empleado. Pero el usuario no lo mencionó)
		deliveryZone: { type: Schema.Types.ObjectId, ref: 'DeliveryZone' },
		numberOfItems: { type: Number, required: true },
		tax: { type: Number },
		subTotal: { type: Number, required: true },
		total: { type: Number, required: true },

		status: { type: String, default: 'Pendiente' },
		active: { type: Boolean, default: false },

		commentary: { type: String },

		payment: {
			cash: { type: Number, default: 0 },
			transfer: { type: Number, default: 0 },
			debt: { type: Number, default: 0 },
		},

		paid: { type: Boolean, default: false },
		discount: { type: Number, default: 0 },

		deliveryDate: { type: Date },

		state: { type: Boolean, default: true },

		superUser: {
			type: Schema.Types.ObjectId,
			ref: 'SuperUser',
			required: true,
		},
	},
	{ timestamps: true }
);

module.exports = model('OrderLegacy', OrderLegacySchema, 'orderlegacies');
