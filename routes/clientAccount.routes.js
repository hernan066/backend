/*
    Rutas de Cuentas Corrientes
    host + /api/client-accounts
*/

const { Router } = require('express');
const { check } = require('express-validator');
const { validarCampos } = require('../middlewares/validar-campos');
const { validarJWT } = require('../middlewares/validar-jwt');
const {
	getAccounts,
	getAccountDetail,
	registerPayment,
} = require('../controllers/clientAccount.controller');

const router = Router();

// Todas las rutas requieren autenticación
router.use(validarJWT);

router.get('/', getAccounts);

router.get('/:id', getAccountDetail);

router.post(
	'/payment',
	[
		check('customerId', 'El cliente es obligatorio').isMongoId(),
		check('amount', 'El monto es obligatorio y debe ser numérico').isNumeric(),
		check('method', 'El método de pago es obligatorio').not().isEmpty(),
		validarCampos,
	],
	registerPayment
);

module.exports = router;
