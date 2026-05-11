/**
 * ORDER
 * -----
 * Documento OPERATIVO.
 *
 * REGLAS:
 *
 * 1) Order NO descuenta stock.
 *    - El stock se descuenta SOLO al confirmar una venta (Sale).
 *
 * 2) Order NO es una venta.
 *    - Puede cancelarse.
 *    - Puede no pagarse.
 *
 * 3) Los precios se congelan en la orden.
 *    - Cambios en Product.price NO afectan órdenes existentes.
 *
 * 4) Order NO se usa para reportes.
 *    - Los reportes se hacen desde Sale.
 *
 * 5) Una Order CONFIRMED genera:
 *    - Sale
 *    - StockMovement (OUT)
 */

const { Schema, model } = require('mongoose');

const OrderSchema = new Schema(
	{
		/**
		 * Usuario que crea la orden
		 */
		code: {
			type: String,
			required: true,
			unique: true,
		},

		/**
		 * Usuario que crea la orden
		 */
		user: {
			type: Schema.Types.ObjectId,
			ref: 'User',
			required: true,
		},

		/**
		 * Cliente (opcional)
		 */
		customer: {
			type: Schema.Types.ObjectId,
			ref: 'Client',
		},
		business: {
			type: Schema.Types.ObjectId,
			ref: 'BusinessEntity',
		},

		/**
		 * Estado de la orden
		 */
		status: {
			type: String,
			enum: [
				'OPEN',
				'CONFIRMED',
				'PREPARING',
				'READY',
				'LOADING',
				'LOADED',
				'SHIPPED',
				'ON_ROUTE',
				'CANCELLED',
				'COMPLETED',
			],
			default: 'OPEN',
			index: true,
		},

		orderType: {
			type: String,
			enum: ['LOCAL', 'DELIVERY'],
			required: true,
			/**
			 * CICLO DE VIDA:
			 *
			 * - DELIVERY (Complejo):
			 *   OPEN -> CONFIRMED -> PREPARING -> READY -> ON_ROUTE -> COMPLETED
			 *
			 * - LOCAL (Rápido):
			 *   OPEN -> COMPLETED
			 */
		},
		orderGenerationType: {
			type: String,
			enum: ['TPV', 'DASHBOARD', 'WEB', 'BOT', 'PRE_SALES'],
			required: true,
		},

		/**
		 * Estado de Pago (Calculado / Caché)
		 */
		paymentStatus: {
			type: String,
			enum: ['PENDING', 'PARTIAL', 'PAID'],
			default: 'PENDING',
			index: true,
		},

		/**
		 * Estado Logístico
		 */
		logisticStatus: {
			type: String,
			enum: ['UNASSIGNED', 'ASSIGNED', 'ON_ROUTE', 'DELIVERED', 'FAILED'],
			default: 'UNASSIGNED',
			index: true,
		},

		/**
		 * Control de Visibilidad (Ciclo de Vida)
		 * true: Visible en listas operativas (Rutas, Cocina, etc)
		 * false: Solo visible en historial
		 */
		active: {
			type: Boolean,
			default: true,
			index: true,
		},
		confirmedAt: { type: Date },
		confirmedBy: { type: Schema.Types.ObjectId, ref: 'User' },

		deliveryTruck: {
			type: Schema.Types.ObjectId,
			ref: 'DeliveryTruck',
			default: null,
		},
		deliveryZone: { type: Schema.Types.ObjectId, ref: 'DeliveryZone' },

		/**
		 * Mensaje Original (WhatsApp/Bot)
		 */
		originalMessage: { type: String },

		/**
		 * Detalle de productos
		 * Precio congelado al momento de la orden
		 */
		items: [
			{
				product: {
					type: Schema.Types.ObjectId,
					ref: 'Product',
					required: true,
				},

				name: String,
				img: String,

				quantity: {
					type: Number,
					required: true,
					min: 1,
				},

				/**
				 * Precio unitario aplicado
				 * (no se recalcula jamás)
				 */
				unitPrice: {
					type: Number,
					required: true,
					min: 0,
				},

				total: {
					type: Number,
					required: true,
					min: 0,
				},
			},
		],

		/**
		 * Totales congelados
		 */
		totals: {
			quantity: {
				type: Number,
				required: true,
			},
			amount: {
				type: Number,
				required: true,
			},
		},

		shippingAddress: {
			type: Schema.Types.Mixed,
			default: null,
		},

		notes: {
			type: String,
			default: '',
		},
		deliveryNotes: {
			type: String,
			default: '',
		},

		/**
		 * Historial de ciclo de vida
		 */
		history: [
			{
				user: {
					type: Schema.Types.ObjectId,
					ref: 'User',
					required: true,
				},
				action: {
					type: String, // 'CREATED', 'CONFIRMED', 'ASSIGNED', 'CANCELLED', etc.
					required: true,
				},
				timestamp: {
					type: Date,
					default: Date.now,
				},
				details: {
					type: String,
				},
			},
		],

		/**
		 * Super usuario / comercio
		 */
		superUser: {
			type: Schema.Types.ObjectId,
			ref: 'SuperUser',
			required: true,
			index: true,
		},
	},
	{ timestamps: true }
);

module.exports = model('Order', OrderSchema);
