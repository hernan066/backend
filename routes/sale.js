const { Router } = require('express');
const {
	getSales,
	getSale,
	putSale,
	deleteSale,
	postSale,
	getBusinessSalesStats,
	getDashboardStats,
	getCommercialStats,
	getFinanceStats,
    getBusinessTimeline,
    getBusinessDebtTimeline
} = require('../controllers/sale');
const {
	getSaleValidator,
	postSaleValidator,
	putSaleValidator,
	deleteSaleValidator,
} = require('../validations/sale-validator');

// New Flow
const {
	generateSaleFromOrder,
} = require('../controllers/salesFlow.controller');
const { generateSaleValidator } = require('../validations/salesFlow.validator');

const router = Router();

/**
 * {{url}}/api/sales
 */

router.get('/', getSales);

router.get('/:id', getSaleValidator, getSale);

router.post('/', postSaleValidator, postSale);

// NEW: Generate from Order
router.post(
	'/from-order/:orderId',
	generateSaleValidator,
	generateSaleFromOrder
);

router.put('/:id', putSaleValidator, putSale);

router.delete('/:id', deleteSaleValidator, deleteSale);

// BI/Intelligence Endpoints
router.get('/stats/dashboard', getDashboardStats);
router.get('/stats/commercial', getCommercialStats);
router.get('/stats/finance', getFinanceStats);
router.get('/stats/business/:businessId', getBusinessSalesStats);
router.get('/timeline/business/:businessId', getBusinessTimeline);
router.get('/timeline/debt/:businessId', getBusinessDebtTimeline);

module.exports = router;
