const { response } = require('express');
const { DeliveryZone } = require('../models');

const { ObjectId } = require('mongodb');
const { logger } = require('../helpers/logger');
const { isPointInPolygon } = require('../helpers/geoUtils');

const getDeliveryZones = async (req, res = response) => {
	try {
		const deliveryZones = await DeliveryZone.find({
			state: true,
			superUser: req.tenant._id,
		});

		res.status(200).json({
			ok: true,
			status: 200,
			total: deliveryZones.length,
			data: {
				deliveryZones,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const getDeliveryZone = async (req, res = response) => {
	try {
		const { id } = req.params;
		const deliveryZone = await DeliveryZone.findById(id);

		res.status(200).json({
			ok: true,
			status: 200,
			data: {
				deliveryZone,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const postDeliveryZone = async (req, res = response) => {
	try {
		const { state, ...body } = req.body;

		const deliveryZoneDB = await DeliveryZone.findOne({
			name: body.name,
			superUser: req.tenant._id,
		});

		if (deliveryZoneDB) {
			logger.error({
				msg: `La zona ${deliveryZoneDB.name}, ya existe`,
			});
			return res.status(400).json({
				msg: `La zona ${deliveryZoneDB.name}, ya existe`,
			});
		}

		// Generar la data a guardar
		const data = {
			...body,
			superUser: req.tenant._id,
		};

		const deliveryZone = new DeliveryZone(data);

		// Guardar DB
		await deliveryZone.save();

		res.status(200).json({
			ok: true,
			status: 200,
			data: {
				deliveryZone,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const putDeliveryZone = async (req, res = response) => {
	try {
		const { id } = req.params;
		const { state, ...data } = req.body;

		const deliveryZone = await DeliveryZone.findByIdAndUpdate(id, data, {
			new: true,
		});

		res.status(200).json({
			ok: true,
			status: 200,
			data: {
				deliveryZone,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};
const putDeleteMapZone = async (req, res = response) => {
	try {
		const { id } = req.params;

		await DeliveryZone.updateOne(
			{ _id: ObjectId(id) },
			{ $unset: { mapLimits: '' } }
		);

		res.status(200).json({
			ok: true,
			status: 200,
			msg: 'Dibujo de zona borrado con éxito',
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const deleteDeliveryZone = async (req, res = response) => {
	try {
		const { id } = req.params;
		await DeliveryZone.findByIdAndUpdate(id, { state: false }, { new: true });

		res.status(200).json({
			ok: true,
			status: 200,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const checkZoneByCoordinates = async (req, res = response) => {
	try {
		const { lat, lng } = req.query;

		if (!lat || !lng) {
			return res.status(400).json({
				ok: false,
				msg: 'Latitud y Longitud son requeridas',
			});
		}

		// Obtener todas las zonas activas del tenant
		const zones = await DeliveryZone.find({
			state: true,
			superUser: req.tenant._id,
			mapLimits: { $exists: true, $not: { $size: 0 } },
		});

		const point = { lat: parseFloat(lat), lng: parseFloat(lng) };

		let matchedZone = null;

		for (const zone of zones) {
			if (isPointInPolygon(point, zone.mapLimits)) {
				matchedZone = zone;
				break; // Asumimos que un punto pertenece solo a una zona (o la primera que encuentre)
			}
		}

		if (matchedZone) {
			return res.status(200).json({
				ok: true,
				inZone: true,
				zone: matchedZone,
			});
		} else {
			return res.status(200).json({
				ok: true,
				inZone: false,
				zone: null,
				msg: 'Fuera de zona de reparto',
			});
		}
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

module.exports = {
	postDeliveryZone,
	getDeliveryZones,
	getDeliveryZone,
	putDeliveryZone,
	deleteDeliveryZone,
	putDeleteMapZone,
	checkZoneByCoordinates,
};
