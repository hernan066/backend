const socketController = (socket) => {
	console.log('Cliente conectado', socket.id);

	socket.on('disconnect', () => {
		console.log('Cliente desconectado', socket.id);
	});

	// Join a specific truck room
	socket.on('client:join-truck', (truckId) => {
		if (truckId) {
			socket.join(`truck-${truckId}`);
			console.log(`Socket ${socket.id} joined room: truck-${truckId}`);
		}
	});

	// We can add more rooms here like 'user-{userId}' if needed
};

module.exports = {
	socketController,
};
