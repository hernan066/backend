const { BusinessEvent, BusinessEntity } = require('../models');
const { calculateScoring } = require('../utils/scoring.utils');

class BusinessEventService {
	async createEvent(eventData) {
		const { businessEntity: entityId, eventType, superUser } = eventData;

		// 1. Create the event
		const event = new BusinessEvent(eventData);
		await event.save();

		// 2. Update BusinessEntity activity timestamps
		const updateFields = {
			lastInteractionAt: new Date(),
		};

		if (eventType === 'visit') {
			updateFields.lastVisitedAt = new Date();
		}

		// 3. Recalculate Scoring
		const recentEvents = await BusinessEvent.find({
			businessEntity: entityId,
			superUser,
			state: true,
			createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }, // Last 30 days
		}).sort({ createdAt: -1 });

		const { healthScore, churnRisk } = calculateScoring(
			recentEvents,
			updateFields.lastInteractionAt
		);

		updateFields.healthScore = healthScore;
		updateFields.churnRisk = churnRisk;

		await BusinessEntity.findByIdAndUpdate(entityId, updateFields);

		return event;
	}

	async getEvents({
		businessEntity,
		client,
		eventType,
		performedBy,
		source,
		startDate,
		endDate,
		superUser,
		page = 1,
		limit = 20,
		sort = '-createdAt',
	}) {
		const query = { state: true, superUser };

		if (businessEntity) query.businessEntity = businessEntity;
		if (client) query.client = client;
		if (eventType) query.eventType = eventType;
		if (performedBy) query.performedBy = performedBy;
		if (source) query.source = source;

		if (startDate || endDate) {
			query.createdAt = {};
			if (startDate) query.createdAt.$gte = new Date(startDate);
			if (endDate) query.createdAt.$lte = new Date(endDate);
		}

		const total = await BusinessEvent.countDocuments(query);
		const events = await BusinessEvent.find(query)
			.populate('performedBy', 'name lastName')
			.populate('businessEntity', 'legalName')
			.populate('client')
			.sort(sort)
			.skip((page - 1) * limit)
			.limit(limit);

		return {
			events,
			total,
			page,
			pages: Math.ceil(total / limit),
		};
	}

	async getEventById(id, superUser) {
		return await BusinessEvent.findOne({ _id: id, superUser, state: true })
			.populate('performedBy', 'name lastName')
			.populate('businessEntity', 'legalName')
			.populate('client');
	}

	async deleteEvent(id, superUser) {
		const event = await BusinessEvent.findOneAndUpdate(
			{ _id: id, superUser },
			{ state: false },
			{ new: true }
		);

		if (event) {
			// Trigger scoring recalculation after deletion
			const recentEvents = await BusinessEvent.find({
				businessEntity: event.businessEntity,
				superUser,
				state: true,
				createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
			}).sort({ createdAt: -1 });

			const entity = await BusinessEntity.findById(event.businessEntity);
			const { healthScore, churnRisk } = calculateScoring(
				recentEvents,
				entity.lastInteractionAt
			);

			await BusinessEntity.findByIdAndUpdate(event.businessEntity, {
				healthScore,
				churnRisk,
			});
		}

		return event;
	}
}

module.exports = new BusinessEventService();
