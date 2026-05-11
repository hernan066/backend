const { Router } = require('express');
const {
	getOrders,
	postOrder,
	putOrder,
	deleteOrder,
	getOrder,
	getUserOrder,
	getClientOrder,
	getOrdersToday,
	getOrdersActives,
	getOrdersByDay,
	getOrdersPaginate,
	getClientOrderDebt,
	getOrdersCashier,
	putOrderSetInactiveAll,
	bulkUpdateStatus,
} = require('../controllers/orders');
const {
	postOrderValidator,
	getOrderValidator,
	putOrderValidator,
	deleteOrderValidator,
	getOrderUserValidator,
	getOrderClientValidator,
	postOrderLocalValidator,
	putOrderSetInactiveAllValidator,
} = require('../validations/order-validator');

// New Sales Flow Controllers & Validators
const {
	createOrder,
	confirmOrder,
	markAsPreparing,
	markAsReady,
	assignOrder,
	processQuickSale,
	updateOrder,
	startDelivery,
	completeDelivery,
	rejectDelivery,
	cancelOrder,
} = require('../controllers/salesFlow.controller');
const {
	createOrderValidator,
	updateOrderValidator,
	confirmOrderValidator,
} = require('../validations/salesFlow.validator');

const router = Router();

// /api/orders?limit=20&init=10

router.get('/', getOrders);
router.get('/paginate', getOrdersPaginate);
router.get('/today', getOrdersToday);
router.get('/active', getOrdersActives);
router.get('/cashier', getOrdersCashier);
router.get('/days/:days', getOrdersByDay);

router.get('/:id', getOrderValidator, getOrder);
router.get('/user/:id', getOrderUserValidator, getUserOrder);
router.get('/client/:id', getOrderClientValidator, getClientOrder);
router.get('/clientDebt/:id', getClientOrderDebt);

// NEW FLOW: Create Order (Replaces legacy postOrder)
router.post('/', createOrderValidator, createOrder);
router.put('/:id/update', updateOrderValidator, updateOrder); // Reusing create validator for body payload

// NEW FLOW: Centralized Quick Sale (TPV)
router.post('/quick-sale', processQuickSale);

// NEW FLOW: Status Transitions
router.post('/:id/confirm', confirmOrderValidator, confirmOrder);
router.post('/:id/preparing', confirmOrderValidator, markAsPreparing); // reusing validator as it checks ID
router.post('/:id/ready', confirmOrderValidator, markAsReady);
router.post('/:id/assign', confirmOrderValidator, assignOrder);
router.post('/:id/start-delivery', confirmOrderValidator, startDelivery);
router.post('/:id/complete-delivery', confirmOrderValidator, completeDelivery);
router.post('/:id/reject-delivery', confirmOrderValidator, rejectDelivery);
router.post('/:id/cancel', confirmOrderValidator, cancelOrder);
router.post('/bulk-update', bulkUpdateStatus);

// Legacy Local (Maintain for backward compatibility if needed, or replace?)
// User asked to implement flows. Assuming /local might be TPV specific legacy. Keeping for safety unless conflict.
router.post('/local', postOrderLocalValidator, postOrder);

router.put(
	'/setAllOrdersToInactive',
	putOrderSetInactiveAllValidator,
	putOrderSetInactiveAll
);

router.put('/:id', putOrderValidator, putOrder);

router.delete('/:id', deleteOrderValidator, deleteOrder);

module.exports = router;
