const { response } = require('express');
const treasuryService = require('../services/treasuryService');

const getPendingClosures = async (req, res = response) => {
	try {
		const superUserId = req.superUser._id;
		const data = await treasuryService.getPendingClosures(superUserId);
		res.json({
			ok: true,
			data,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al obtener cierres pendientes',
		});
	}
};

const confirmReception = async (req, res = response) => {
	try {
		const { type, id, amount } = req.body;
		const userId = req.uid;

		const movement = await treasuryService.confirmReception({
			type,
			id,
			amount,
			userId,
		});

		res.json({
			ok: true,
			movement,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: error.message || 'Error al confirmar recepción',
		});
	}
};

const registerMovement = async (req, res = response) => {
	try {
		const { type, amount, concept, description } = req.body;
		const userId = req.uid;

		const movement = await treasuryService.registerManualMovement({
			type,
			amount,
			concept,
			description,
			userId,
		});

		res.json({
			ok: true,
			movement,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al registrar movimiento',
		});
	}
};

const getBalance = async (req, res = response) => {
	try {
		const data = await treasuryService.getBalance();
		res.json({
			ok: true,
			data,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al obtener balance',
		});
	}
};

module.exports = {
	getPendingClosures,
	confirmReception,
	registerMovement,
	getBalance,
};
