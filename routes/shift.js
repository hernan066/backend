const { Router } = require('express');
const { check } = require('express-validator');
const { validateFields } = require('../middlewares/validar-campos');
const {
	startShift,
	endShift,
	getCurrentShift,
	updateLocation,
} = require('../controllers/shift');

const router = Router();

// Todas las rutas de turnos requieren autenticación (manejada por Clerk globalmente o middleware aquí si es necesario)
// Asumiendo que ClerkExpressRequireAuth y clerkAuth ya se ejecutan antes en index.js

router.post(
	'/start',
	[
		check(
			'initialCash',
			'El monto inicial es obligatorio y debe ser numérico'
		).isNumeric(),
		validateFields,
	],
	startShift
);

router.post('/end', endShift);

router.get('/current', getCurrentShift);

router.post(
	'/location',
	[
		check('lat', 'La latitud es obligatoria').isNumeric(),
		check('lng', 'La longitud es obligatoria').isNumeric(),
		validateFields,
	],
	updateLocation
);

module.exports = router;
