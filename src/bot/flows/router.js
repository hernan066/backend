const express = require('express');
const router = express.Router();
const { Types } = require('mongoose');

const {
	STATE_IDLE,
	STATE_WAITING_FOR_ORDER,
	STATE_WAITING_CLIENT_SELECTION,
	STATE_WAITING_PRODUCT_SELECTION,
	STATE_FINAL_CONFIRMATION,
} = require('./constants');

const { procesarMensajeConIA } = require('../ai/iaProcessor');
const { enviarMensaje } = require('../config/whatsapp');

// Modelos Backend
const BotSession = require('../../../models/BotSession');
const BusinessEntity = require('../../../models/businessEntity');
const Product = require('../../../models/product');
const User = require('../../../models/user');
const Role = require('../../../models/role'); // Added Role import
const OrderService = require('../../../services/order.service');

/* =====================================================
   FUNCIONES AUXILIARES (DB Queries)
   ===================================================== */
async function getSession(phone) {
	let session = await BotSession.findOne({ phone });
	if (!session) {
		session = await BotSession.create({ phone, step: STATE_IDLE });
	}
	return session;
}

async function updateSession(phone, updates) {
	return await BotSession.findOneAndUpdate(
		{ phone },
		{ ...updates, lastActivity: Date.now() },
		{ new: true }
	);
}

async function clearSession(phone) {
	await BotSession.deleteOne({ phone });
}

async function getSystemUser() {
	// 1. Buscar el rol ADMIN
	const adminRole = await Role.findOne({ role: 'ADMIN_ROLE' });
	if (!adminRole) {
		console.warn(
			'⚠️ No se encontró el rol ADMIN_ROLE. Buscando cualquier usuario.'
		);
		const anyUser = await User.findOne();
		return anyUser?._id;
	}

	// 2. Buscar un usuario con ese rol
	const user = await User.findOne({ role: adminRole._id });
	if (!user) {
		console.warn(
			'⚠️ No se encontró usuario ADMIN. Buscando cualquier usuario.'
		);
		const anyUser = await User.findOne();
		return anyUser?._id;
	}

	return user._id;
}

/* =====================================================
   LOGICA DE PROCESAMIENTO DE ITEMS
   ===================================================== */

/**
 * Procesa el siguiente item de la lista pendiente.
 * Si encuentra ambigüedad, cambia el estado a WAITING_PRODUCT.
 * Si termina, pasa a FINAL_CONFIRMATION.
 */
async function processNextItem(phone, session) {
	const itemsToProcess = session.data.itemsToProcess || [];
	const confirmedItems = session.data.confirmedItems || [];

	// Si no hay más items, vamos al resumen final
	if (itemsToProcess.length === 0) {
		await updateSession(phone, {
			step: STATE_FINAL_CONFIRMATION,
			'data.confirmedItems': confirmedItems,
		});
		await sendFinalSummary(
			phone,
			confirmedItems,
			session.data.clienteSeleccionado
		);
		return;
	}

	// Tomar el siguiente item
	const currentItem = itemsToProcess[0]; // Miramos el primero sin sacarlo aun (o lo sacamos y lo guardamos en currentProcessing)

	// Buscar productos candidatos
	// Normalizar nombre para búsqueda regex
	const searchName = currentItem.product;
	const regex = new RegExp(searchName.split(' ').join('.*'), 'i'); // "vacio fino" -> /vacio.*fino/i

	const products = await Product.find({
		name: regex,
		state: true,
		available: true,
	}).limit(5);

	// CASO 1: NO SE ENCUENTRA NADA
	if (products.length === 0) {
		await enviarMensaje(
			phone,
			`⚠️ No encontré el producto: *${currentItem.product}*. Lo omitiré.`
		);

		// Lo quitamos de la lista y seguimos
		itemsToProcess.shift();
		await updateSession(phone, { 'data.itemsToProcess': itemsToProcess });
		return processNextItem(phone, await getSession(phone));
	}

	// CASO 2: UNICO MATCH EXACTO (O PARECIDO)
	if (products.length === 1) {
		const p = products[0];
		// Auto confirmar
		const finalItem = {
			product: p,
			quantity: currentItem.quantity,
			unit: currentItem.unit,
			manualPrice: currentItem.manualPrice, // Precio del mensaje original
		};

		confirmedItems.push(finalItem);
		itemsToProcess.shift(); // Removemos el procesado

		await updateSession(phone, {
			'data.itemsToProcess': itemsToProcess,
			'data.confirmedItems': confirmedItems,
		});

		// Feedback opcional? No, mejor fluido.
		return processNextItem(phone, await getSession(phone));
	}

	// CASO 3: AMBIGÜEDAD (Varios matches)
	if (products.length > 1) {
		// Preguntar al usuario
		const optionsList = products
			.map((p, i) => `${i + 1}. ${p.name} ($${p.price})`)
			.join('\n');

		await updateSession(phone, {
			step: STATE_WAITING_PRODUCT_SELECTION,
			'data.productOptions': products,
			'data.currentProcessingItem': currentItem, // Guardamos el que estamos resolviendo
		});

		await enviarMensaje(
			phone,
			`🔎 Para *"${currentItem.product}"* encontré varios:\n\n${optionsList}\n\nEnviá el número correcto o 0 para omitir.`
		);
	}
}

async function sendFinalSummary(phone, items, client) {
	let totalEstimado = 0;
	const lines = items.map((item) => {
		// Lógica de precio: Si vino manual usalo, sino precio lista
		const price =
			item.manualPrice && item.manualPrice > 0
				? item.manualPrice
				: item.product.price || 0;
		const subtotal = price * item.quantity;
		totalEstimado += subtotal;

		const priceOrigin =
			item.manualPrice && item.manualPrice > 0 ? '(Manual)' : '(Lista)';
		return `- ${item.quantity} ${item.unit || 'u'} ${
			item.product.name
		} ($${price} ${priceOrigin})`;
	});

	await enviarMensaje(
		phone,
		`📋 *Resumen Final para ${client.legalName || client.alias}*\n\n` +
			lines.join('\n') +
			`\n\n💰 Total Estimado: $${totalEstimado}` +
			`\n\n¿Confirmar Pedido? (Respondé *SI* o *NO*)`
	);
}

/* =====================================================
   GET: VERIFICACIÓN META
   ===================================================== */
router.get('/', (req, res) => {
	const mode = req.query['hub.mode'];
	const token = req.query['hub.verify_token'];
	const challenge = req.query['hub.challenge'];

	if (mode === 'subscribe' && token === process.env.META_VERIFY_TOKEN) {
		return res.status(200).send(challenge);
	}
	return res.sendStatus(403);
});

/* =====================================================
   POST: FLUJO PRINCIPAL
   ===================================================== */
router.post('/', async (req, res) => {
	res.sendStatus(200);

	try {
		const entry = req.body.entry?.[0];
		const changes = entry?.changes?.[0];
		const message = changes?.value?.messages?.[0];

		if (!message) return;

		let from = message.from;
		if (from.startsWith('549')) {
			from = from.substring(0, 2) + from.substring(3);
		}

		const rawText = message.text?.body?.trim() || '';
		const text = rawText.toLowerCase();

		let userState = await getSession(from);

		// --- COMANDO DE REINICIO ---
		if (text === 'iniciar') {
			await updateSession(from, {
				step: STATE_WAITING_FOR_ORDER,
				data: {},
				businessEntity: null,
			});
			await enviarMensaje(
				from,
				`👋 ¡Hola! Envíame el pedido (Cliente + Items).`
			);
			return;
		}

		// ==================================================
		// ESTADO: ESPERANDO PEDIDO (TEXTO LIBRE)
		// ==================================================
		if (userState.step === STATE_WAITING_FOR_ORDER) {
			await enviarMensaje(from, 'procesando...');

			let procesado;
			try {
				procesado = await procesarMensajeConIA(rawText);
				await updateSession(from, { 'data.originalMsg': rawText });
			} catch (e) {
				await enviarMensaje(from, '⚠️ Error interpretando mensaje.');
				return;
			}

			// BUSQUEDA CLIENTE
			const searchName = procesado.nombreCliente;
			let clientes = [];

			if (searchName) {
				const terms = [procesado.nombreCliente, procesado.apellidoCliente]
					.filter(Boolean)
					.join(' ');
				const regex = new RegExp(terms, 'i');
				clientes = await BusinessEntity.find({
					$or: [{ legalName: regex }, { alias: regex }, { ownerName: regex }],
				}).limit(5);
			}

			// RESULTADO CLIENTE
			if (clientes.length === 0) {
				await enviarMensaje(
					from,
					'❌ No encontré cliente. Intenta de nuevo incluyendo el nombre.'
				);
				return;
			}

			if (clientes.length === 1) {
				const chosen = clientes[0];
				// Guardar Items para procesar
				await updateSession(from, {
					'data.clienteSeleccionado': chosen,
					'data.itemsToProcess': procesado.items,
					'data.confirmedItems': [],
					step: STATE_IDLE, // Temporal, processNextItem define el step
				});

				await enviarMensaje(
					from,
					`Cliente: *${chosen.legalName || chosen.alias}*`
				);

				// INICIAR PROCESAMIENTO DE ITEMS
				await processNextItem(from, await getSession(from));
				return;
			} else {
				// Múltiples clientes
				await updateSession(from, {
					step: STATE_WAITING_CLIENT_SELECTION,
					'data.clientesEncontrados': clientes,
					'data.itemsToProcess': procesado.items,
					'data.confirmedItems': [],
				});
				const list = clientes
					.map((c, i) => `${i + 1}. ${c.legalName || c.alias}`)
					.join('\n');
				await enviarMensaje(
					from,
					`Varios clientes encontrados:\n${list}\n\nIndica el número.`
				);
				return;
			}
		}

		// ==================================================
		// ESTADO: SELECCION DE CLIENTE
		// ==================================================
		else if (userState.step === STATE_WAITING_CLIENT_SELECTION) {
			const n = parseInt(text.replace(/\D/g, ''));
			const list = userState.data.clientesEncontrados || [];

			if (isNaN(n) || n < 1 || n > list.length) {
				await enviarMensaje(from, 'Número inválido.');
				return;
			}

			const chosen = list[n - 1];
			await updateSession(from, {
				'data.clienteSeleccionado': chosen,
				step: STATE_IDLE,
			});

			await enviarMensaje(from, `Cliente seleccionado: *${chosen.legalName}*`);

			// INICIAR ITEMS
			await processNextItem(from, await getSession(from));
			return;
		}

		// ==================================================
		// ESTADO: SELECCION DE PRODUCTO (AMBIGÜEDAD)
		// ==================================================
		else if (userState.step === STATE_WAITING_PRODUCT_SELECTION) {
			const n = parseInt(text.replace(/\D/g, ''));
			const options = userState.data.productOptions || [];
			const currentItem = userState.data.currentProcessingItem;

			if (n === 0) {
				// Omitir
				await enviarMensaje(from, 'Producto omitido.');
			} else if (isNaN(n) || n < 1 || n > options.length) {
				await enviarMensaje(from, 'Opción inválida. 0 para omitir.');
				return;
			} else {
				// Seleccionado
				const p = options[n - 1];
				const confirmed = userState.data.confirmedItems || [];
				confirmed.push({
					product: p,
					quantity: currentItem.quantity,
					unit: currentItem.unit,
					manualPrice: currentItem.manualPrice,
				});
				await updateSession(from, { 'data.confirmedItems': confirmed });
			}

			// Remover el item de la lista de pendientes (itemsToProcess)
			// OJO: processNextItem SIEMPRE lee itemsToProcess[0].
			// Debemos eliminarlo AHORA antes de llamar de nuevo.
			const pendientes = userState.data.itemsToProcess;
			pendientes.shift();
			await updateSession(from, { 'data.itemsToProcess': pendientes });

			// SEGUIR CON EL SIGUIENTE
			await processNextItem(from, await getSession(from));
			return;
		}

		// ==================================================
		// ESTADO: CONFIRMACION FINAL (CREAR ORDEN)
		// ==================================================
		else if (userState.step === STATE_FINAL_CONFIRMATION) {
			if (text === 'si' || text === 'sí') {
				// CREAR ORDEN
				const client = userState.data.clienteSeleccionado;
				const confirmedItems = userState.data.confirmedItems;
				const originalMsg = userState.data.originalMsg;

				try {
					const userId = await getSystemUser();
					const superUserId = client.superUser;

					// Mapear items al formato de OrderService
					const serviceItems = confirmedItems.map((i) => ({
						product: i.product._id,
						quantity: i.quantity,
						// Si hay precio manual se usa, sino el del producto (OrderService validará vs Costo)
						unitPrice:
							i.manualPrice && i.manualPrice > 0
								? i.manualPrice
								: i.product.price,
					}));

					await OrderService.createOrder({
						items: serviceItems,
						customer: null, // Sistema V2 usa business
						business: Types.ObjectId(client._id),
						orderType: 'DELIVERY', // Default
						orderGenerationType: 'BOT',
						user: userId,
						superUser: Types.ObjectId(superUserId),
						shippingAddress: null, // Podríamos buscar address default
						deliveryZone: null,
						originalMessage: originalMsg,
					});

					await enviarMensaje(from, '✅ ¡Pedido creado exitosamente!');
					await updateSession(from, {
						step: STATE_WAITING_FOR_ORDER,
						data: {},
					});
				} catch (err) {
					console.error(err);
					await enviarMensaje(from, `❌ Error creando orden: ${err.message}`);
				}
			} else {
				await enviarMensaje(
					from,
					'Cancelado. Escribí "iniciar" para empezar de nuevo.'
				);
				await clearSession(from);
			}
			return;
		}

		// DEFAULT
		await enviarMensaje(from, 'Escribí *iniciar* para comenzar.');
	} catch (error) {
		console.error('Error Bot Router:', error);
	}
});

module.exports = router;
