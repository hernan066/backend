const { getTokenData } = require('../helpers');

module.exports = (io) => {
	const deliveryPosition = io.of('/orders/delivery');
	const ordersCashier = io.of('/orders/cashier');

	deliveryPosition.on('connection', (socket) => {
		const tokenData = getTokenData(socket.handshake.query['x-token']);

		// Validate token
		// Assuming tokenData.data.UserInfo is the structure based on generate-jwt.js
		const userInfo = tokenData?.data?.UserInfo || tokenData?.UserInfo;
		// Fallback for legacy tokens or if structure is different

		if (!userInfo?.superUser) {
			console.log('Socket delivery: Token no válido o sin superUser');
			return socket.disconnect();
		}

		const superUser = userInfo.superUser;
		const userName = userInfo.name || 'Desconocido';
		const userLastName = userInfo.lastName || '';

		console.log(
			`Una conexión de superUser: ${userName} ${userLastName} a socket.io => /orders/delivery`
		);

		socket.on('position', (data) => {
			// Validate that the client sending the position matches the superUser
			// data.superUser should be sent by client
			if (data?.truckId && data.superUser === superUser) {
				deliveryPosition.emit('delivery', data);

				if (process.env.NODE_ENV !== 'production') {
					// console.log('CLIENTE EMITIÓ: ', data);
				}
			}
		});

		socket.on('disconnect', () => {
			console.log('Se desconectó de socket.io /orders/delivery');
		});
	});

	ordersCashier.on('connection', (socket) => {
		const tokenData = getTokenData(socket.handshake.query['x-token']);

		const userInfo = tokenData?.data?.UserInfo || tokenData?.UserInfo;

		if (!userInfo?.superUser) {
			console.log('Socket cashier: Token no válido o sin superUser');
			return socket.disconnect();
		}

		const superUser = userInfo.superUser;
		const userName = userInfo.name || 'Desconocido';
		const userLastName = userInfo.lastName || '';

		console.log(
			`Una conexión de superUser: ${userName} ${userLastName} a socket.io => /orders/cashier`
		);

		socket.on('order', async (data) => {
			if (data.superUser === superUser) {
				console.log('CLIENTE EMITIÓ: ', data);
				ordersCashier.emit('orderData', data);
			}
		});

		socket.on('disconnect', () => {
			console.log('Se desconectó de socket.io /orders/cashier');
		});
	});
};
