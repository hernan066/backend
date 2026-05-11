const axios = require('axios');

// En backend usamos process.env directo (cargado en server.js/index.js)
const TOKEN = process.env.META_JWT_TOKEN;
const URL = `https://graph.facebook.com/v22.0/${process.env.META_NUMBER_ID}/messages`;

const enviarMensaje = async (to, body) => {
	try {
		await axios.post(
			URL,
			{
				messaging_product: 'whatsapp',
				to,
				text: { body },
			},
			{
				headers: {
					Authorization: `Bearer ${TOKEN}`,
					'Content-Type': 'application/json',
				},
			}
		);
	} catch (error) {
		console.error(
			'Error enviando mensaje a WhatsApp:',
			error?.response?.data || error.message
		);
	}
};

module.exports = { enviarMensaje };
