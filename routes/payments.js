const { Router } = require('express');
const { registerPayment } = require('../controllers/salesFlow.controller');
const {
	registerPaymentValidator,
} = require('../validations/salesFlow.validator');

const router = Router();

router.post('/', registerPaymentValidator, registerPayment);

module.exports = router;
