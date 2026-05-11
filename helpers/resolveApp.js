const { isLocal } = require('./env');

const resolveApp = (req) => {
	// 1. Header prefix (X-App-Id)
	const headerApp = req.headers['x-app-id'];
	if (headerApp) return headerApp;

	// 2. Hostname detection
	const host = req.hostname;
	const parts = host.split('.');

	if (parts.length > 2) {
		return parts[1]; // dr_01.dashboard.ourmarket.com -> dashboard
	}

	// 3. Fallback to Clerk (only if authenticated)
	if (req.auth && req.auth.sessionClaims && req.auth.sessionClaims.azp) {
		const match = req.auth.sessionClaims.azp;
		const cleanUrl = match.split('//')[1];
		return cleanUrl.split('.')[1] || null;
	}

	return null;
};

module.exports = {
	resolveApp,
};
