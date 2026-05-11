const { validateFields } = require('../middlewares');
const { check } = require('express-validator');
const {
	existSaleById,
	existSaleOrLegacyById,
	existClientById,
	existDeliveryTruckById,
	existOrderById,
} = require('../helpers');
const { hasRole } = require('../middlewares/hasRole');

const getSaleValidator = [
	check('id', 'No es un id de Mongo válido').isMongoId(),
	check('id').custom(existSaleOrLegacyById),
	validateFields,
];
const postSaleValidator = [
	check('items', 'Los items son obligatorios').isArray({ min: 1 }),
	check('items.*.product', 'El producto es obligatorio').isMongoId(),
	check('items.*.quantity', 'La cantidad es obligatoria').isFloat({
		min: 0.001,
	}),
	validateFields,
];
const putSaleValidator = [
	check('id', 'No es un id de Mongo').isMongoId(),
	check('id').custom(existSaleById),
	validateFields,
];
const deleteSaleValidator = [
	hasRole('ADMIN_ROLE'),
	check('id', 'No es un id de Mongo válido').isMongoId(),
	check('id').custom(existSaleById),
	validateFields,
];

module.exports = {
	getSaleValidator,
	postSaleValidator,
	putSaleValidator,
	deleteSaleValidator,
};
