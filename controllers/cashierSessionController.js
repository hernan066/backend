const { response } = require('express');
const cashierService = require('../services/cashierSessionService');

const openSession = async (req, res = response) => {
	const { initialCash } = req.body;
	const userId = req.user._id;
	const superUser = req.user.superUser;

	try {
		const session = await cashierService.openSession(
			userId,
			superUser,
			initialCash
		);
		res.status(201).json({
			ok: true,
			msg: 'Caja abierta correctamente',
			session,
		});
	} catch (error) {
		console.log(error);
		res.status(400).json({
			ok: false,
			msg: error.message || 'Error al abrir caja',
		});
	}
};

const getActiveSession = async (req, res = response) => {
	const userId = req.user._id;

	try {
		const session = await cashierService.getActiveSession(userId);

		if (!session) {
			return res.status(404).json({
				ok: false,
				msg: 'No hay ninguna caja abierta',
				isOpen: false,
			});
		}

		res.status(200).json({
			ok: true,
			session,
			isOpen: true,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al obtener caja actual',
		});
	}
};

const closeSession = async (req, res = response) => {
	const { declaredCash, notes } = req.body;
	const userId = req.user._id;

	try {
		const session = await cashierService.closeSession(
			userId,
			declaredCash,
			notes
		);
		res.status(200).json({
			ok: true,
			msg: 'Caja cerrada correctamente',
			session,
		});
	} catch (error) {
		console.log(error);
		res.status(400).json({
			ok: false,
			msg: error.message || 'Error al cerrar caja',
		});
	}
};

const getAllActiveSessions = async (req, res = response) => {
	try {
		const sessions = await cashierService.getAllActiveSessions();
		res.status(200).json({
			ok: true,
			sessions,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al obtener cajas activas',
		});
	}
};

const getSessionsHistory = async (req, res = response) => {
	const { from, limit, startDate, endDate, status } = req.query;
	const superUserId = req.user.superUser;

	try {
		const result = await cashierService.getSessionsHistory({
			from,
			limit,
			startDate,
			endDate,
			status,
			superUserId,
		});

		res.status(200).json({
			ok: true,
			...result,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al obtener historial de cajas',
		});
	}
};

const getSessionById = async (req, res = response) => {
	const { id } = req.params;

	try {
		const session = await cashierService.getSessionById(id);

		if (!session) {
			return res.status(404).json({
				ok: false,
				msg: 'Sesión no encontrada',
			});
		}

		res.status(200).json({
			ok: true,
			session,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al obtener detalle de caja',
		});
	}
};

module.exports = {
	openSession,
	getActiveSession,
	closeSession,
	getAllActiveSessions,
	getSessionsHistory,
	getSessionById,
};
