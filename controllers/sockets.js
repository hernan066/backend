const { Order } = require('../models');

const saveOrder = async (payload) => {
	try {
		const order = new Order({
			...payload,
			history: [
				{
					user: payload.user || payload.userId,
					action: 'CREATED',
					details: 'Orden creada via Socket/Bot',
					timestamp: new Date(),
				},
			],
		});
		await order.save();

		return {
			ok: true,
			order,
		};
	} catch (error) {
		return {
			ok: false,
			error,
		};
	}
};

module.exports = {
	saveOrder,
};
