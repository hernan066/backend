/*
    Rutas de Tesorería (Bóveda)
    Host + /api/treasury
*/
const { Router } = require('express');
const { check } = require('express-validator');
const router = Router();

const { validarCampos } = require('../middlewares/validar-campos');
const { validarJWT } = require('../middlewares/validar-jwt');
const {
	getPendingClosures,
	confirmReception,
	registerMovement,
	getBalance,
} = require('../controllers/treasuryController');

// Proteccion global
router.use(validarJWT);

router.get('/pending', getPendingClosures);
router.get('/balance', getBalance);

router.post(
	'/confirm',
	[
		check('type', 'El tipo de origen es obligatorio').isIn([
			'CashierSession',
			'Shipment',
		]),
		check('id', 'El ID es obligatorio').isMongoId(),
		check('amount', 'El monto es obligatorio').isNumeric(),
		validarCampos,
	],
	confirmReception
);

router.post(
	'/movement',
	[
		check('type', 'El tipo (IN/OUT) es obligatorio').isIn(['IN', 'OUT']),
		check('amount', 'El monto es obligatorio').isNumeric(),
		check('concept', 'El concepto es obligatorio').not().isEmpty(),
		validarCampos,
	],
	registerMovement
);

module.exports = router;
