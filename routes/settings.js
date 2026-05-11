const { Router } = require('express');
const { check } = require('express-validator');
const { validateFields } = require('../middlewares/validar-campos');
const { getSettings, updateKpiConfig } = require('../controllers/settings.controller');

const router = Router();

/**
 * {{url}}/api/settings
 */

// Obtener la configuración general del tenant
router.get('/', getSettings);

// Actualizar la configuración de KPI de Inteligencia
router.put(
	'/kpi',
	[
		check('kpiConfig', 'La configuración es obligatoria').not().isEmpty(),
        check('kpiConfig', 'La configuración debe ser un objeto').isObject(),
		validateFields,
	],
	updateKpiConfig
);

module.exports = router;
