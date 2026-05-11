const { response } = require('express');
const Notification = require('../models/notification');

const getNotifications = async (req, res = response) => {
	try {
		const { _id } = req.user;
		// Limit to last 50 notifications to avoid overload
		const notifications = await Notification.find({ recipient: _id })
			.sort({ createdAt: -1 })
			.limit(50);

		res.json({
			ok: true,
			notifications,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al obtener notificaciones',
		});
	}
};

const createNotification = async (req, res = response) => {
	try {
		const { recipient, title, message, type, relatedResource } = req.body;
		const superUser = req.tenant._id;

		const notification = new Notification({
			recipient,
			title,
			message,
			type,
			relatedResource,
			superUser,
		});

		await notification.save();

		// TODO: Emit socket event here if needed immediately

		res.json({
			ok: true,
			notification,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al crear notificación',
		});
	}
};

const markAsRead = async (req, res = response) => {
	try {
		const { id } = req.params;
		const { _id } = req.user;

		const notification = await Notification.findOneAndUpdate(
			{ _id, recipient: _id },
			{ isRead: true },
			{ new: true }
		);

		if (!notification) {
			return res.status(404).json({
				ok: false,
				msg: 'Notificación no encontrada',
			});
		}

		res.json({
			ok: true,
			notification,
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al marcar como leída',
		});
	}
};

const markAllAsRead = async (req, res = response) => {
	try {
		const { _id } = req.user;

		await Notification.updateMany(
			{ recipient: _id, isRead: false },
			{ isRead: true }
		);

		res.json({
			ok: true,
			msg: 'Todas las notificaciones marcadas como leídas',
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error masivo al marcar como leídas',
		});
	}
};

module.exports = {
	getNotifications,
	createNotification,
	markAsRead,
	markAllAsRead,
};
