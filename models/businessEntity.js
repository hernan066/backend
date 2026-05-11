/* Qué es (humano)

Representa un negocio real del mundo. Existe aunque no sea cliente. Es la entidad raíz del sistema. Todo lo demás cuelga de acá.

📏 Reglas

Nunca se elimina (soft delete si es necesario)

No contiene métricas ni estado de cliente

Puede existir sin ser cliente

No guarda historia ni dinero

🔗 Interacciones

1 → 0..1 ClientAccount

1 → N BusinessEvent

1 → N Transaction

1 → N InteractionChannel

1 → N Assignment

N ↔ N BusinessTag

N ↔ N BusinessSegment

🤖 Notas para IA backend

Este modelo es la fuente de verdad

No inferir estado desde aquí

Nunca calcular KPIs directamente en este modelo */

const { Schema, model } = require('mongoose');

const BusinessEntitySchema = Schema(
	{
		// ===== Identity =====
		legalName: {
			type: String,
			required: true,
		},
		alias: {
			type: String,
			default: null,
		},
		taxId: {
			type: String, // CUIT / DNI
			default: null,
			index: true,
		},
		ownerName: {
			type: String,
			default: null,
		},
		clerkId: {
			type: String, // Link to Clerk User
			default: null,
			index: true,
		},
		legacyClientId: {
			type: Schema.Types.ObjectId,
			ref: 'Client',
			default: null,
			index: true,
		},

		// ===== Classification =====
		entityType: {
			type: String,
			enum: ['business', 'person'],
			default: 'business',
		},
		businessCategory: {
			type: String,
			enum: [
				'butcher',
				'poultry',
				'grocery',
				'kiosk',
				'supermarket',
				'restaurant',
				'grill',
				'rotisserie',
				'other',
			],
			required: true,
		},

		// ===== Registration =====
		registrationSource: {
			type: String,
			enum: ['manual', 'qr_link', 'auto_registration'],
			default: 'manual',
		},

		// ===== Lifecycle =====
		lifecycleStage: {
			type: String,
			enum: [
				'prospect', // relevamiento
				'lead', // interés detectado
				'qualified', // potencial alto
				'client', // cliente activo
				'inactive', // cliente inactivo
				'lost', // oportunidad perdida
			],
			default: 'prospect',
			index: true,
		},

		isClient: {
			type: Boolean,
			default: false,
		},

		// ===== Potential & Scoring =====
		potentialScore: {
			type: Number,
			min: 1,
			max: 5,
			default: null,
		},

		healthScore: {
			type: Number,
			min: 0,
			max: 100,
			default: null,
		},

		churnRisk: {
			type: String,
			enum: ['low', 'medium', 'high', null],
			default: null,
		},

		// ===== Commercial Intelligence =====
		sellsOurCategories: {
			type: Boolean,
			default: false,
		},

		currentSuppliers: {
			type: [String],
			default: [],
		},

		productsPurchased: {
			type: [String],
			default: [],
		},

		productsOfInterest: {
			type: [String],
			default: [],
		},

		// ===== Contact & Location =====
		phone: {
			type: String,
			default: null,
		},
		contactEmail: {
			type: String,
			default: null,
		},

		address: {
			type: String,
			default: null,
		},

		city: {
			type: String,
			default: null,
		},

		province: {
			type: String,
			default: null,
		},

		postalCode: {
			type: String,
			default: null,
		},

		location: {
			lat: { type: Number, default: null },
			lng: { type: Number, default: null },
		},

		deliveryZone: {
			type: Schema.Types.ObjectId,
			ref: 'DeliveryZone',
			default: null,
		},

		// ===== Activity =====
		lastVisitedAt: {
			type: Date,
			default: null,
		},

		lastInteractionAt: {
			type: Date,
			default: null,
		},

		createdBy: {
			type: Schema.Types.ObjectId,
			ref: 'User',
			required: false, // Optional for auto-registrations
		},

		superUser: {
			type: Schema.Types.ObjectId,
			ref: 'SuperUser',
			required: true,
		},

		state: {
			type: Boolean,
			default: true,
			index: true,
		},
	},
	{ timestamps: true }
);

BusinessEntitySchema.methods.toJSON = function () {
	const { __v, ...data } = this.toObject();
	return data;
};

module.exports = model('BusinessEntity', BusinessEntitySchema);
