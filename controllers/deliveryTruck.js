const { response } = require('express');
const { DeliveryTruck, User } = require('../models');
const bcryptjs = require('bcryptjs');

const { logger } = require('../helpers/logger');

const getDeliveryTrucks = async (req, res = response) => {
	try {
		const deliveryTrucks = await DeliveryTruck.find({
			state: true,
			superUser: req.tenant._id,
		}).populate('user', ['name', 'lastName', 'phone', 'email']);

		return res.status(200).json({
			ok: true,
			status: 200,
			total: deliveryTrucks.length,
			data: {
				deliveryTrucks,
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

const getDeliveryTruck = async (req, res = response) => {
	try {
		const { id } = req.params;
		const deliveryTruck = await DeliveryTruck.findById(id)
			.populate('user', ['name', 'lastName', 'phone', 'email'])
			.populate('distributor');

		res.status(200).json({
			ok: true,
			status: 200,
			data: {
				deliveryTruck,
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
const getUserDeliveryTruck = async (req, res = response) => {
	try {
		const { id } = req.params;
		const deliveryTruck = await DeliveryTruck.find({ user: id, state: true })
			.populate('distributor')
			.populate('user', ['name', 'lastName', 'phone', 'email'])
			.populate('defaultZone', ['name', 'cost']);

		res.status(200).json({
			ok: true,
			status: 200,
			data: {
				deliveryTruck,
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

const postDeliveryTruck = async (req, res = response) => {
	try {
		const {
			user, // Expected Link to existing User (Clerk/Mongo)
			truckId,
			patent,
			coldChamber,
			maximumLoad,
		} = req.body;

		// 1. Validar Patente duplicada
		const existPatent = await DeliveryTruck.findOne({
			patent,
			superUser: req.tenant._id,
		});

		if (existPatent) {
			logger.error({
				msg: `La patente ${patent} ya esta registrada en un repartidor`,
			});
			return res.status(400).json({
				ok: false,
				status: 400,
				msg: `La patente ${patent} ya esta registrada`,
			});
		}

		// 2. Validar Usuario existente y rol (Opcional, pero bueno)
		// Se asume que el frontend envía un ID de usuario válido.
		// Validar que el usuario no tenga ya un camión activo.
		if (user) {
			const existingTruck = await DeliveryTruck.findOne({
				user,
				state: true,
			});
			if (existingTruck) {
				return res.status(400).json({
					ok: false,
					msg: 'El usuario seleccionado ya tiene un camión asignado.',
				});
			}
		} else {
			return res.status(400).json({
				ok: false,
				msg: 'Debe seleccionar un usuario (Repartidor).',
			});
		}

		// 3. Crear DeliveryTruck vinculado
		const delivery = new DeliveryTruck({
			user,
			truckId,
			patent,
			coldChamber,
			maximumLoad,
			superUser: req.tenant._id,
		});

		await delivery.save();

		return res.status(200).json({
			ok: true,
			status: 200,
			data: {
				deliveryTruck: delivery,
			},
		});
	} catch (error) {
		logger.error(error);
		return res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const putDeliveryTruck = async (req, res = response) => {
	try {
		const { id } = req.params;
		const { state, ...data } = req.body;

		const deliveryTruck = await DeliveryTruck.findByIdAndUpdate(id, data, {
			new: true,
		});

		res.status(200).json({
			ok: true,
			status: 200,
			data: {
				deliveryTruck,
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

const deleteDeliveryTruck = async (req, res = response) => {
	try {
		const { id } = req.params;
		await DeliveryTruck.findByIdAndUpdate(id, { state: false }, { new: true });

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

module.exports = {
	postDeliveryTruck,
	getDeliveryTrucks,
	getDeliveryTruck,
	putDeliveryTruck,
	deleteDeliveryTruck,
	getUserDeliveryTruck,
};
