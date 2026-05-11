const fetch = require('node-fetch'); // O usa axios si prefieres
// En Node 18+ nativo no haría falta, pero por compatibilidad usamos node-fetch o axios.
// backend package.json tiene 'axios', usaremos axios para consistencia?
// No, el código original usaba node-fetch, pero backend tiene axios. Cambiaré a axios.

const axios = require('axios');

const normalizeText = (str = '') =>
	str
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/ñ/g, 'n')
		.replace(/Ñ/g, 'N')
		.trim();

const procesarMensajeConIA = async (texto) => {
	const prompt = `
Interpretá un mensaje de pedido. 
Separalo en cliente y productos. Devolvé SOLO un JSON válido.

FORMATO ESTRICTO:
{
  "nombreCliente": "nombre del cliente", // Si aparece en el texto
  "apellidoCliente": "apellido del cliente", // Si aparece
  "items": [
    {
      "product": "nombre del producto",
      "quantity": número,
      "unit": "kg" | "unidad",
      "manualPrice": número | null
    }
  ]
}

REGLAS:
- Si el mensaje incluye el nombre del cliente al principio, extráelo. Si no, déjalo null.
- Cada línea posterior es un producto.
- Si dice "kilo", "kg", "kgs", "k" → unit = "kg".
- Si no se indica unidad, usar "unidad".
- Si aparece un precio → manualPrice = ese número.
- Si no hay precio → manualPrice = null.
- Convertir "5,5" a 5.5
- Corregir errores ortográficos y diminutivos.
- NO EXPLICACIONES. SOLO JSON.

Texto:
"""${texto}"""
`;

	try {
		const response = await axios.post(
			'https://openrouter.ai/api/v1/chat/completions',
			{
				model: 'xiaomi/mimo-v2-flash:free', // Ojo: Asegurar disponibilidad o usar variable de entorno
				messages: [{ role: 'user', content: prompt }],
			},
			{
				headers: {
					Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
					'Content-Type': 'application/json',
				},
			}
		);

		const data = response.data;
		console.log('IA>>>>>>>>>>>>>>>', JSON.stringify(data, null, 2));

		let raw = data.choices?.[0]?.message?.content || '';
		const start = raw.indexOf('{');
		const end = raw.lastIndexOf('}') + 1;
		const json = raw.slice(start, end);

		const parsed = JSON.parse(json);

		if (parsed.nombreCliente)
			parsed.nombreCliente = normalizeText(parsed.nombreCliente);
		if (parsed.apellidoCliente)
			parsed.apellidoCliente = normalizeText(parsed.apellidoCliente);

		if (parsed.items && Array.isArray(parsed.items)) {
			parsed.items = parsed.items.map((item) => ({
				...item,
				product: normalizeText(item.product),
			}));
		}

		return parsed;
	} catch (error) {
		console.error('Error en IA Processor:', error);
		throw error;
	}
};

module.exports = { procesarMensajeConIA };
