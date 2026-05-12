const allowedOrigins = require('../config/allowedOrigins');

const credentials = (req, res, next) => {
	const origin = req.headers.origin;
	if (origin) {
		try {
			const { hostname } = new URL(origin);
			const isAllowed = hostname === 'localhost' || 
				hostname.endsWith('.localhost') || 
				allowedOrigins.some((p) => p.test(hostname));
				
			if (isAllowed) {
				res.header('Access-Control-Allow-Credentials', 'true');
			}
		} catch (err) {
			// Ignore malformed origins
		}
	}
	next();
};

module.exports = credentials;
