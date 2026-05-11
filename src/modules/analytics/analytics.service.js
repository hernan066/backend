const mongoose = require('mongoose');
const {
	BusinessEntity,
	ClientAccount,
	Transaction,
	BusinessEvent,
	Assignment,
	BusinessTag,
	BusinessSegment,
} = require('../../../models');

class AnalyticsService {
	/**
	 * Total businesses, total clients, active clients, churned clients,
	 * total revenue, revenue last 30 days, average engagement score
	 */
	async getOverview(superUser) {
		const superUserId = new mongoose.Types.ObjectId(superUser);
		const last30Days = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

		const [bizStats, revenueStats, recentRevenue] = await Promise.all([
			// Business and Client counts
			BusinessEntity.aggregate([
				{ $match: { superUser: superUserId, state: true } },
				{
					$facet: {
						totalBusinesses: [{ $count: 'count' }],
						totalClients: [{ $match: { isClient: true } }, { $count: 'count' }],
						activeClients: [
							{ $match: { isClient: true, lifecycleStage: 'client' } },
							{ $count: 'count' },
						],
						churnedClients: [
							{ $match: { isClient: true, lifecycleStage: 'inactive' } },
							{ $count: 'count' },
						],
						avgEngagement: [
							{ $match: { healthScore: { $ne: null } } },
							{ $group: { _id: null, avg: { $avg: '$healthScore' } } },
						],
					},
				},
			]),
			// Total Revenue
			Transaction.aggregate([
				{ $match: { superUser: superUserId, type: 'sale' } },
				{ $group: { _id: null, total: { $sum: '$amount' } } },
			]),
			// Revenue last 30 days
			Transaction.aggregate([
				{
					$match: {
						superUser: superUserId,
						type: 'sale',
						occurredAt: { $gte: last30Days },
					},
				},
				{ $group: { _id: null, total: { $sum: '$amount' } } },
			]),
		]);

		return {
			totalBusinesses: bizStats[0].totalBusinesses[0]?.count || 0,
			totalClients: bizStats[0].totalClients[0]?.count || 0,
			activeClients: bizStats[0].activeClients[0]?.count || 0,
			churnedClients: bizStats[0].churnedClients[0]?.count || 0,
			averageEngagementScore: Math.round(
				bizStats[0].avgEngagement[0]?.avg || 0
			),
			totalRevenue: revenueStats[0]?.total || 0,
			revenueLast30Days: recentRevenue[0]?.total || 0,
		};
	}

	async getClientOverview(businessId, superUser) {
		const superUserId = new mongoose.Types.ObjectId(superUser);
		const bizId = new mongoose.Types.ObjectId(businessId);
		const last30Days = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
		const last90Days = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

		const [business, revenueStats, recentEvents] = await Promise.all([
			BusinessEntity.findOne({
				_id: bizId,
				superUser: superUserId,
				state: true,
			}),
			Transaction.aggregate([
				{ $match: { business: bizId, superUser: superUserId, type: 'sale' } },
				{
					$facet: {
						total: [
							{
								$group: {
									_id: null,
									sum: { $sum: '$amount' },
									count: { $sum: 1 },
								},
							},
						],
						last90: [
							{ $match: { occurredAt: { $gte: last90Days } } },
							{ $group: { _id: null, sum: { $sum: '$amount' } } },
						],
					},
				},
			]),
			BusinessEvent.countDocuments({
				businessEntity: bizId,
				superUser: superUserId,
				state: true,
				createdAt: { $gte: last30Days },
			}),
		]);

		if (!business) return null;

		const totalSum = revenueStats[0].total[0]?.sum || 0;
		const totalCount = revenueStats[0].total[0]?.count || 1;

		return {
			lifecycleStage: business.lifecycleStage,
			healthScore: business.healthScore,
			churnRisk: business.churnRisk,
			totalRevenue: totalSum,
			revenueLast90Days: revenueStats[0].last90[0]?.sum || 0,
			averageOrderValue: Math.round(totalSum / totalCount),
			engagementScore: business.healthScore, // Alias or same
			eventsLast30Days: recentEvents,
			lastInteractionDate: business.lastInteractionAt,
		};
	}

	async getEngagementSummary(superUser) {
		const superUserId = new mongoose.Types.ObjectId(superUser);

		const [byType, byChannel] = await Promise.all([
			BusinessEvent.aggregate([
				{ $match: { superUser: superUserId, state: true } },
				{ $group: { _id: '$eventType', count: { $sum: 1 } } },
				{ $project: { type: '$_id', count: 1, _id: 0 } },
			]),
			BusinessEvent.aggregate([
				{
					$match: {
						superUser: superUserId,
						state: true,
						source: { $ne: null },
					},
				},
				{ $group: { _id: '$source', count: { $sum: 1 } } },
				{ $project: { channel: '$_id', count: 1, _id: 0 } },
			]),
		]);

		return { eventsByType: byType, eventsByChannel: byChannel };
	}

	async getEngagementTimeline(superUser, interval = 'day') {
		const superUserId = new mongoose.Types.ObjectId(superUser);
		const format = interval === 'week' ? '%Y-%U' : '%Y-%m-%d';

		return await BusinessEvent.aggregate([
			{ $match: { superUser: superUserId, state: true } },
			{
				$group: {
					_id: { $dateToString: { format: format, date: '$createdAt' } },
					count: { $sum: 1 },
				},
			},
			{ $sort: { _id: 1 } },
			{ $project: { date: '$_id', count: 1, _id: 0 } },
		]);
	}

	async getFunnel(superUser) {
		const superUserId = new mongoose.Types.ObjectId(superUser);

		return await BusinessEntity.aggregate([
			{ $match: { superUser: superUserId, state: true } },
			{ $group: { _id: '$lifecycleStage', count: { $sum: 1 } } },
			{ $project: { stage: '$_id', count: 1, _id: 0 } },
		]);
	}

	async getLifecycleTransitions(superUser) {
		const superUserId = new mongoose.Types.ObjectId(superUser);

		return await BusinessEvent.aggregate([
			{
				$match: {
					superUser: superUserId,
					eventType: 'status_change',
					state: true,
				},
			},
			{
				$group: {
					_id: {
						from: '$previousLifecycleStage',
						to: '$newLifecycleStage',
					},
					count: { $sum: 1 },
				},
			},
			{ $project: { transition: '$_id', count: 1, _id: 0 } },
		]);
	}

	async getRevenueSummary(superUser) {
		const superUserId = new mongoose.Types.ObjectId(superUser);

		const stats = await Transaction.aggregate([
			{ $match: { superUser: superUserId, type: 'sale' } },
			{
				$group: {
					_id: null,
					totalRevenue: { $sum: '$amount' },
					transactionsCount: { $sum: 1 },
					avgOrderValue: { $avg: '$amount' },
				},
			},
		]);

		return {
			totalRevenue: stats[0]?.totalRevenue || 0,
			transactionsCount: stats[0]?.transactionsCount || 0,
			averageOrderValue: Math.round(stats[0]?.avgOrderValue || 0),
		};
	}

	async getRevenueTrend(superUser, interval = 'month') {
		const superUserId = new mongoose.Types.ObjectId(superUser);
		const format = interval === 'month' ? '%Y-%m' : '%Y-%m-%d';

		return await Transaction.aggregate([
			{ $match: { superUser: superUserId, type: 'sale' } },
			{
				$group: {
					_id: { $dateToString: { format: format, date: '$occurredAt' } },
					revenue: { $sum: '$amount' },
					count: { $sum: 1 },
				},
			},
			{ $sort: { _id: 1 } },
			{ $project: { period: '$_id', revenue: 1, count: 1, _id: 0 } },
		]);
	}

	async getRevenueBySegment(superUser) {
		const superUserId = new mongoose.Types.ObjectId(superUser);

		// Note: Revenue by segment requires linking BusinessEntity to Transactions and Segments
		// Since membership might be dynamic or separate models, this is a bit trickier.
		// If BusinessEntity has a segment field, we can use it.
		// Assuming we want to see revenue of businesses grouped by their current lifecycleStage as a proxy
		// OR we look into BusinessSegment memberships if they were persisted.
		// For now, let's group by businessCategory or lifecycleStage since BusinessSegment is "criteria based".
		return await Transaction.aggregate([
			{ $match: { superUser: superUserId, type: 'sale' } },
			{
				$lookup: {
					from: 'businessentities',
					localField: 'business',
					foreignField: '_id',
					as: 'biz',
				},
			},
			{ $unwind: '$biz' },
			{
				$group: {
					_id: '$biz.businessCategory',
					revenue: { $sum: '$amount' },
				},
			},
			{ $project: { segment: '$_id', revenue: 1, _id: 0 } },
		]);
	}

	async getSegmentsPerformance(superUser) {
		const superUserId = new mongoose.Types.ObjectId(superUser);

		// Similar to revenue, showing stats by category/stage
		return await BusinessEntity.aggregate([
			{ $match: { superUser: superUserId, state: true } },
			{
				$group: {
					_id: '$businessCategory',
					clientCount: { $sum: { $cond: ['$isClient', 1, 0] } },
					prospectCount: { $sum: { $cond: ['$isClient', 0, 1] } },
					avgHealth: { $avg: '$healthScore' },
				},
			},
			{
				$project: {
					segment: '$_id',
					clientCount: 1,
					prospectCount: 1,
					avgHealth: 1,
					_id: 0,
				},
			},
		]);
	}

	async getTagsDistribution(superUser) {
		const superUserId = new mongoose.Types.ObjectId(superUser);

		// Assuming BusinessEntity has tags array [ObjectId]
		return await BusinessEntity.aggregate([
			{ $match: { superUser: superUserId, state: true } },
			{ $unwind: '$tags' },
			{ $group: { _id: '$tags', count: { $sum: 1 } } },
			{
				$lookup: {
					from: 'businesstags',
					localField: '_id',
					foreignField: '_id',
					as: 'tagInfo',
				},
			},
			{ $unwind: '$tagInfo' },
			{
				$project: {
					tag: '$tagInfo.name',
					count: 1,
					color: '$tagInfo.color',
					_id: 0,
				},
			},
		]);
	}

	async getAssignmentsWorkload(superUser) {
		const superUserId = new mongoose.Types.ObjectId(superUser);

		return await Assignment.aggregate([
			{ $match: { superUser: superUserId } },
			{
				$group: {
					_id: '$user',
					count: { $sum: 1 },
				},
			},
			{
				$lookup: {
					from: 'users',
					localField: '_id',
					foreignField: '_id',
					as: 'userInfo',
				},
			},
			{ $unwind: '$userInfo' },
			{
				$project: {
					userName: { $concat: ['$userInfo.name', ' ', '$userInfo.lastName'] },
					workload: '$count',
					_id: 0,
				},
			},
		]);
	}

	async getAlertsChurnRisk(superUser) {
		const superUserId = new mongoose.Types.ObjectId(superUser);
		const threshold = 30; // healthScore < 30 is high risk

		return await BusinessEntity.find({
			superUser: superUserId,
			state: true,
			isClient: true,
			$or: [
				{ healthScore: { $lt: threshold } },
				{ churnRisk: 'high' },
				{
					lastInteractionAt: {
						$lt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000),
					},
				}, // No interaction in 15 days
			],
		})
			.select(
				'legalName healthScore churnRisk lastInteractionAt lifecycleStage'
			)
			.limit(20);
	}
}

module.exports = new AnalyticsService();
