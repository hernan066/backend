const { response } = require('express');
const { TenantSettings } = require('../models');
const { logger } = require('../helpers/logger');
const { updateTenantKpis } = require('../services/kpiService');

// Obtener o crear configuración por defecto del tenant
const getSettings = async (req, res = response) => {
	try {
		const superUser = req.tenant._id;

		let settings = await TenantSettings.findOne({ superUser });

		if (!settings) {
			settings = new TenantSettings({ superUser });
			await settings.save();
		}

		res.status(200).json({
			ok: true,
			data: settings,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: 'Error obteniendo settings',
			error: error.message,
		});
	}
};

// Actualizar KPIs
const updateKpiConfig = async (req, res = response) => {
	try {
		const superUser = req.tenant._id;
		const { kpiConfig } = req.body;

		let settings = await TenantSettings.findOne({ superUser });

		if (!settings) {
			settings = new TenantSettings({ superUser, kpiConfig });
		} else {
			settings.kpiConfig = kpiConfig;
		}

		await settings.save();

		// Lanzamos el recálculo masivo en 2do Plano (Asíncrono - Non-Blocking)
		updateTenantKpis(superUser).catch((err) => {
			logger.error(`Error en worker asíncrono para tenant ${superUser}`, err);
		});

		res.status(200).json({
			ok: true,
			data: settings,
			msg: 'Configuración guardada. Los cálculos se visualizarán en unos minutos.',
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: 'Error actualizando settings',
			error: error.message,
		});
	}
};

module.exports = {
	getSettings,
	updateKpiConfig,
};
