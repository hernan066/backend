const AnalyticsService = require('./analytics.service');
const mongoose = require('mongoose');

exports.getOverview = async (req, res) => {
	try {
		const stats = await AnalyticsService.getOverview(req.tenant._id);
		res.json(stats);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getClientOverview = async (req, res) => {
	try {
		const { businessId } = req.params;
		if (!mongoose.Types.ObjectId.isValid(businessId)) {
			return res.status(400).json({ message: 'Invalid Business ID' });
		}
		const stats = await AnalyticsService.getClientOverview(
			businessId,
			req.tenant._id
		);
		if (!stats) {
			return res.status(404).json({ message: 'Business not found' });
		}
		res.json(stats);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getEngagementSummary = async (req, res) => {
	try {
		const stats = await AnalyticsService.getEngagementSummary(req.tenant._id);
		res.json(stats);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getEngagementTimeline = async (req, res) => {
	try {
		const { interval } = req.query;
		const stats = await AnalyticsService.getEngagementTimeline(
			req.tenant._id,
			interval
		);
		res.json(stats);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getFunnel = async (req, res) => {
	try {
		const stats = await AnalyticsService.getFunnel(req.tenant._id);
		res.json(stats);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getLifecycleTransitions = async (req, res) => {
	try {
		const stats = await AnalyticsService.getLifecycleTransitions(
			req.tenant._id
		);
		res.json(stats);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getRevenueSummary = async (req, res) => {
	try {
		const stats = await AnalyticsService.getRevenueSummary(req.tenant._id);
		res.json(stats);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getRevenueTrend = async (req, res) => {
	try {
		const { interval } = req.query;
		const stats = await AnalyticsService.getRevenueTrend(
			req.tenant._id,
			interval
		);
		res.json(stats);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getRevenueBySegment = async (req, res) => {
	try {
		const stats = await AnalyticsService.getRevenueBySegment(req.tenant._id);
		res.json(stats);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getSegmentsPerformance = async (req, res) => {
	try {
		const stats = await AnalyticsService.getSegmentsPerformance(req.tenant._id);
		res.json(stats);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getTagsDistribution = async (req, res) => {
	try {
		const stats = await AnalyticsService.getTagsDistribution(req.tenant._id);
		res.json(stats);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getAssignmentsWorkload = async (req, res) => {
	try {
		const stats = await AnalyticsService.getAssignmentsWorkload(req.tenant._id);
		res.json(stats);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getAlertsChurnRisk = async (req, res) => {
	try {
		const alerts = await AnalyticsService.getAlertsChurnRisk(req.tenant._id);
		res.json(alerts);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};
