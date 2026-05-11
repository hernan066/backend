const express = require('express');
const router = express.Router();
const TransactionController = require('./transaction.controller');
const { allowApp } = require('../../../middlewares/allowApp');
const { allowRoles } = require('../../../middlewares/allowRoles');

router.use(allowApp(['dashboard']));
router.use(allowRoles('ADMIN_ROLE'));

router.get('/', TransactionController.getTransactions);
router.get('/:id', TransactionController.getTransactionById);
router.post('/', TransactionController.createTransaction);

module.exports = router;
