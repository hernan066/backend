const allowedOrigins = [
	/(^|\.)ringo-agromarket\.netlify\.app$/,
	/(^|\.)ringoagromarket\.com$/,
	/(^|\.)dashboard\.ourmarket\.com$/,
	/(^|\.)tpv\.ourmarket\.com$/,
	/(^|\.)delivery\.ourmarket\.com$/,
	/(^|\.)admin\.ourmarket\.com$/,
	/(^|\.)netlify\.app$/,
	/localhost:\d+$/,
	/\.localhost:\d+$/,
];

module.exports = allowedOrigins;

/* const allowedOrigins = [
	'https://dashboard-ourmarket.netlify.app',
	'https://delivery-ourmarket.netlify.app',
	'https://tpv-ourmarket.netlify.app',
	'http://127.0.0.1:5500',
	'http://localhost:3500',
	'http://localhost:3010',
	'http://localhost:3000',
	'http://127.0.0.1:3000',
	'http://localhost:3015',
	'http://localhost:3016',
	'http://192.168.100.1:3015',
	'http://192.168.100.2:3015',
	'http://192.168.100.3:3015',
	'http://192.168.100.4:3015',
	'http://192.168.100.5:3015',
	'http://localhost:5173',
	'http://localhost:5174',
	'https://preventa-ringoagromarket.netlify.app',
]; */
