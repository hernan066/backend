const { check } = require('express-validator');
const { validateFields } = require('../middlewares');
const { existOrderById } = require('../helpers');

const createOrderValidator = [
	check('items', 'Los items son obligatorios').isArray({ min: 1 }),
	check('items.*.product', 'El producto es obligatorio').isMongoId(),
	check('items.*.quantity', 'La cantidad debe ser mayor a 0').isFloat({
		min: 0.001,
	}),
	check('orderType', 'El tipo de orden es obligatorio').isIn([
		'LOCAL',
		'DELIVERY',
	]),
	check('orderGenerationType', 'El tipo de generación es obligatorio').isIn([
		'TPV',
		'DASHBOARD',
		'WEB',
		'BOT',
	]),
	validateFields,
];

const updateOrderValidator = [
	check('items', 'Los items son obligatorios').isArray({ min: 1 }),
	check('items.*.product', 'El producto es obligatorio').isMongoId(),
	check('items.*.quantity', 'La cantidad debe ser mayor a 0').isFloat({
		min: 0.001,
	}),
	check('orderType', 'El tipo de orden es obligatorio').isIn([
		'LOCAL',
		'DELIVERY',
	]),
	validateFields,
];

const confirmOrderValidator = [
	check('id', 'No es un ID válido').isMongoId(),
	// check('id').custom(existOrderById), // Helper import needed if strict check desired here
	validateFields,
];

const createShipmentValidator = [
	check('driver', 'El conductor es obligatorio').isMongoId(),
	check('vehicle', 'El vehículo es obligatorio').isMongoId(),
	check('zone', 'La zona es obligatoria').isMongoId(),
	check('orderIds', 'Se requiere una lista de órdenes').isArray({ min: 1 }),
	check('orderIds.*', 'ID de orden inválido').isMongoId(),
	validateFields,
];

const registerPaymentValidator = [
	check('amount', 'El monto es obligatorio').isFloat({ min: 0.01 }),
	check('method', 'El método es obligatorio').isIn([
		'CASH',
		'TRANSFER',
		'DEBIT',
		'CREDIT',
		'QR',
		'CHECK',
	]),
	check('flowType', 'El tipo de flujo es obligatorio').isIn([
		'ORDER_PAYMENT',
		'DEBT_PAYMENT',
		'DEPOSIT',
	]),
	validateFields,
];

const generateSaleValidator = [
	check('orderId', 'ID de orden inválido').isMongoId(),
	validateFields,
];

module.exports = {
	createOrderValidator,
	updateOrderValidator,
	confirmOrderValidator,
	createShipmentValidator,
	registerPaymentValidator,
	generateSaleValidator,
};
