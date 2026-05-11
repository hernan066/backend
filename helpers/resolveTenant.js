const resolveTenant = (req) => {
	// 1. Header prefix (X-Tenant)
	const headerTenant = req.headers['x-tenant'];
	if (headerTenant) return headerTenant;

	// 2. Hostname detection (most reliable for subdomains)
	const host = req.hostname;
	const parts = host.split('.');

	if (parts.length > 2 || (parts.length === 2 && parts[1] !== 'localhost')) {
		return parts[0];
	}

	// 3. Fallback to Clerk (only if authenticated)
	if (req.auth && req.auth.sessionClaims && req.auth.sessionClaims.azp) {
		const match = req.auth.sessionClaims.azp;
		const cleanUrl = match.split('//')[1];
		return cleanUrl.split('.')[0] || null;
	}

	return null;
};

module.exports = {
	resolveTenant,
};
