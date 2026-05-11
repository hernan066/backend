const express = require('express');
const router = express.Router();
const ClientController = require('./client.controller');
const { allowApp } = require('../../../middlewares/allowApp');
const { allowRoles } = require('../../../middlewares/allowRoles');
const { check } = require('express-validator');
const { validarCampos } = require('../../../middlewares/validar-campos');

// /api/client-accounts/

router.use(allowApp(['dashboard']));
router.use(allowRoles('ADMIN_ROLE'));

router.get('/accounts', ClientController.getClientAccounts);
router.get('/:id', ClientController.getClientAccountById);
router.get('/accounts/:id', ClientController.getClientAccountById);
router.get(
	'/business/:businessId/account',
	ClientController.getClientAccountByBusinessId
);
router.patch('/accounts/:id', ClientController.updateClientAccount);

router.get('/business/:businessId/metrics', ClientController.getClientMetrics);

router.post(
	'/payment',
	/* [
		check('customerId', 'El cliente es obligatorio').isMongoId(),
		check('amount', 'El monto es obligatorio y debe ser numérico').isNumeric(),
		check('method', 'El método de pago es obligatorio').not().isEmpty(),
		validarCampos,
	], */
	ClientController.registerPayment
);

module.exports = router;
