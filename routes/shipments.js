const { Router } = require('express');
const {
	createShipment,
	startRoute,
	completeRoute,
} = require('../controllers/salesFlow.controller');
const {
	createShipmentValidator,
	confirmOrderValidator, // Reuse ID check
} = require('../validations/salesFlow.validator');

const router = Router();

const {
	closeShipment,
	getShipmentSettlementPreview,
	getActiveShipment,
} = require('../controllers/shipmentSettlement');

router.post('/', createShipmentValidator, createShipment);

// Active Shipment
router.get('/active', getActiveShipment);

router.post('/:id/start', confirmOrderValidator, startRoute);
router.post('/:id/complete', confirmOrderValidator, completeRoute);

// Settlement Routes
router.get(
	'/:id/settlement-preview',
	confirmOrderValidator,
	getShipmentSettlementPreview
);
router.post('/:id/close', confirmOrderValidator, closeShipment);

module.exports = router;
