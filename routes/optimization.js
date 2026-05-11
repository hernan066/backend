const { Router } = require('express');
const { check } = require('express-validator');
const { validateFields } = require('../middlewares/validar-campos');
const { optimizeShipmentRoute } = require('../controllers/optimization');

const router = Router();

router.post(
	'/shipment',
	[
		check('id', 'El ID de la ruta es obligatorio').isMongoId(),
		check('currentLat', 'Latitud actual obligatoria').isNumeric(),
		check('currentLng', 'Longitud actual obligatoria').isNumeric(),
		validateFields,
	],
	optimizeShipmentRoute
);

module.exports = router;
