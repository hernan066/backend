const calculateScoring = (events = [], lastInteractionAt = null) => {
	let healthScore = 50; // Starting point

	// Weight of events
	events.forEach((event) => {
		const impact = event.impactScore || 0;
		// Recent events have more weight (simple decay logic)
		const daysAgo =
			(new Date() - new Date(event.createdAt)) / (1000 * 60 * 60 * 24);
		const decay = Math.max(0, 1 - daysAgo / 30); // 30-day linear decay
		healthScore += impact * decay;
	});

	// Inactivity penalty
	if (lastInteractionAt) {
		const daysInactive =
			(new Date() - new Date(lastInteractionAt)) / (1000 * 60 * 60 * 24);
		if (daysInactive > 7) {
			healthScore -= (daysInactive - 7) * 2; // -2 points per day after 1 week
		}
	} else {
		healthScore -= 10; // Penalty for no interactions
	}

	// Clamp healthScore between 0 and 100
	healthScore = Math.max(0, Math.min(100, healthScore));

	// Determine churnRisk
	let churnRisk = 'low';
	if (healthScore < 30) {
		churnRisk = 'high';
	} else if (healthScore < 60) {
		churnRisk = 'medium';
	}

	return {
		healthScore: Math.round(healthScore),
		churnRisk,
	};
};

module.exports = {
	calculateScoring,
};
