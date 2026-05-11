const StockService = require('../services/stock.service');
const { generateDocumentCode } = require('../services/documentNumber.service');

/**
 * POST /api/stock-adjustments
 * Registro de ajuste manual de inventario
 */
exports.createAdjustment = async (req, res) => {
	try {
		const { reason, observations, items } = req.body;
		const superUser = req.tenant._id;
		const createdBy = req.user._id;

		// 1. Generar código correlativo para el ajuste
		const code = await generateDocumentCode({
			tenantId: superUser,
			prefix: 'AJI', // Ajuste de Inventario
		});

		// 2. Ejecutar ajuste a través del servicio
		const adjustment = await StockService.adjustStock({
			code,
			reason,
			observations,
			items,
			createdBy,
			superUser,
		});

		res.status(201).json(adjustment);
	} catch (error) {
		res.status(400).json({ message: error.message });
	}
};

/**
 * GET /api/stock-adjustments
 * Historial de ajustes
 */
exports.getAdjustments = async (req, res) => {
	try {
		const superUser = req.tenant._id;
		const { limit = 20, page = 1 } = req.query;

		const skip = (page - 1) * limit;

		const [data, total] = await Promise.all([
			require('../models/inventoryAdjustment')
				.find({ superUser })
				.populate('createdBy', 'name lastName')
				.populate('items.product', 'name code img')
				.sort({ createdAt: -1 })
				.skip(Number(skip))
				.limit(Number(limit))
				.lean(),
			require('../models/inventoryAdjustment').countDocuments({ superUser }),
		]);

		res.json({
			ok: true,
			data,
			total,
			page: Number(page),
			limit: Number(limit),
		});
	} catch (error) {
		console.log(error);
		res.status(500).json({
			ok: false,
			msg: 'Error al obtener historial de ajustes',
		});
	}
};
