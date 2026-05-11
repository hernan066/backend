const express = require('express');
const router = express.Router();
const AnalyticsController = require('./analytics.controller');
const { allowApp } = require('../../../middlewares/allowApp');
const { allowRoles } = require('../../../middlewares/allowRoles');

// Apply protection to all analytics routes
router.use(allowApp(['dashboard']));
router.use(allowRoles('ADMIN_ROLE'));

router.get('/overview', AnalyticsController.getOverview);
router.get(
	'/clients/:businessId/overview',
	AnalyticsController.getClientOverview
);

router.get('/engagement/summary', AnalyticsController.getEngagementSummary);
router.get('/engagement/timeline', AnalyticsController.getEngagementTimeline);

router.get('/funnel', AnalyticsController.getFunnel);
router.get(
	'/lifecycle/transitions',
	AnalyticsController.getLifecycleTransitions
);

router.get('/revenue/summary', AnalyticsController.getRevenueSummary);
router.get('/revenue/trend', AnalyticsController.getRevenueTrend);
router.get('/revenue/by-segment', AnalyticsController.getRevenueBySegment);

router.get('/segments/performance', AnalyticsController.getSegmentsPerformance);
router.get('/tags/distribution', AnalyticsController.getTagsDistribution);

router.get('/assignments/workload', AnalyticsController.getAssignmentsWorkload);

router.get('/alerts/churn-risk', AnalyticsController.getAlertsChurnRisk);

module.exports = router;
