const BusinessEventService = require('../services/businessEvent.service');

exports.createEvent = async (req, res) => {
	try {
		const eventData = {
			...req.body,
			performedBy: req.user.id,
			superUser: req.tenant._id,
		};
		const event = await BusinessEventService.createEvent(eventData);
		res.status(201).json(event);
	} catch (error) {
		res.status(400).json({ message: error.message });
	}
};

exports.getEvents = async (req, res) => {
	try {
		const filters = {
			...req.query,
			superUser: req.tenant._id,
		};
		const result = await BusinessEventService.getEvents(filters);
		res.json(result);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getEventById = async (req, res) => {
	try {
		const event = await BusinessEventService.getEventById(
			req.params.id,
			req.tenant._id
		);
		if (!event) {
			return res.status(404).json({ message: 'Event not found' });
		}
		res.json(event);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.deleteEvent = async (req, res) => {
	try {
		const event = await BusinessEventService.deleteEvent(
			req.params.id,
			req.tenant._id
		);
		if (!event) {
			return res.status(404).json({ message: 'Event not found' });
		}
		res.json({ message: 'Event deleted successfully', event });
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};
