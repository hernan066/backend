require('dotenv').config({ path: __dirname + '/../.env' });
const { dbConnection } = require('../database/config');
const {
	Client,
	User,
	ClientAddressLegacy,
	BusinessEntity,
	ClientAccount,
} = require('../models');

const migrateClients = async () => {
	console.log('--- Iniciando Migración de Clientes a BusinessEntity ---');

	try {
		await dbConnection();

		console.log(
			'Limpiando colecciones destino (BusinessEntity y ClientAccount)...'
		);
		await BusinessEntity.deleteMany({});
		await ClientAccount.deleteMany({});
		console.log('Limpieza completada.');

		const clients = await Client.find({});
		console.log(`Clientes totales a procesar: ${clients.length}`);

		let successCount = 0;
		let errorCount = 0;
		let count = 0;

		for (const client of clients) {
			count++;

			// Mostrar % de avance en consola
			if (count % 25 === 0 || count === clients.length) {
				const percent = ((count / clients.length) * 100).toFixed(2);
				console.log(
					`Progreso: ${percent}% (${count}/${clients.length}) procesados...`
				);
			}
			try {
				// Buscar al usuario asociado
				const user = await User.findById(client.user);
				if (!user) {
					console.warn(
						`[WARN] Cliente ${client._id} no tiene un User válido. Saltando...`
					);
					continue;
				}

				// Buscar dirección heredada (por client_id)
				const addressLegacy = await ClientAddressLegacy.findOne({
					client: client._id,
				});

				// Construir nombres
				let fullName = 'Cliente Sin Nombre';
				if (user.name) {
					fullName = user.name + (user.lastName ? ' ' + user.lastName : '');
				} else if (user.email) {
					fullName = user.email.split('@')[0];
				}

				// Determinar si está activo explícitamente tratando cualquier 'false' como inactivo
				let isCompletelyActive = true;
				if (
					client.state === false ||
					client.state === 'false' ||
					client.state === 0
				)
					isCompletelyActive = false;
				if (
					client.active === false ||
					client.active === 'false' ||
					client.active === 0
				)
					isCompletelyActive = false;

				// Preparar data para BusinessEntity
				const entityData = {
					legacyClientId: client._id,
					legalName: fullName,
					ownerName: fullName,
					taxId: client.cuit ? client.cuit.toString() : null,
					entityType: 'person',
					businessCategory: 'other',
					registrationSource: 'manual',
					lifecycleStage: isCompletelyActive ? 'client' : 'inactive',
					isClient: true,
					potentialScore: 1,
					contactEmail: null,
					phone: null,
					superUser: client.superUser,
					state: true,
					createdBy: user._id,
				};

				// Agregar data de address legacy si existe
				if (addressLegacy) {
					entityData.address = addressLegacy.address || null;
					entityData.city = addressLegacy.city || null;
					entityData.province = addressLegacy.province || null;
					entityData.postalCode = addressLegacy.zip
						? addressLegacy.zip.toString()
						: null;
					entityData.deliveryZone = addressLegacy.deliveryZone || null;

					if (addressLegacy.lat && addressLegacy.lng) {
						entityData.location = {
							lat: addressLegacy.lat,
							lng: addressLegacy.lng,
						};
					}
				}

				// Crear BusinessEntity (evitar duplicados SÓLO por legacyClientId)
				// NOTA: Se removió la búsqueda insegura por legalName o taxId porque sobreescribía
				// clientes distintos con el mismo nombre u omitía documentos si CUIT era nulo.
				let businessEntity = await BusinessEntity.findOne({
					legacyClientId: client._id,
				});

				if (businessEntity) {
					// Actualiza toda la info del registro existente
					Object.assign(businessEntity, entityData);
					await businessEntity.save();
				} else {
					businessEntity = new BusinessEntity(entityData);
					await businessEntity.save();
				}

				// Crear ClientAccount
				let clientAccount = await ClientAccount.findOne({
					business: businessEntity._id,
				});
				if (!clientAccount) {
					clientAccount = new ClientAccount({
						business: businessEntity._id,
						lifecycleStage: client.active ? 'active_client' : 'inactive_client',
						status: client.state ? 'active' : 'closed',
						superUser: client.superUser,
					});
					await clientAccount.save();
				}

				successCount++;
			} catch (err) {
				console.error(`[ERROR] Procesando el cliente ${client._id}:`, err);
				errorCount++;
			}
		}

		console.log('--- Migración Finalizada ---');
		console.log(`Exitosos: ${successCount}`);
		console.log(`Errores: ${errorCount}`);
	} catch (error) {
		console.error('Error al conectar a la DB:', error);
	} finally {
		process.exit(0);
	}
};

migrateClients();
