const BusinessEntityService = require('../services/businessEntity.service');

exports.createEntity = async (req, res) => {
	try {
		const entityData = {
			...req.body,
			createdBy: req.user.id,
			superUser: req.tenant._id,
		};
		const entity = await BusinessEntityService.createEntity(entityData);
		res.status(201).json(entity);
	} catch (error) {
		res.status(400).json({ message: error.message });
	}
};

exports.getEntities = async (req, res) => {
	try {
		const filters = {
			...req.query,
			superUser: req.tenant._id,
		};
		const result = await BusinessEntityService.getEntities(filters);
		res.json(result);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getEntityById = async (req, res) => {
	try {
		const entity = await BusinessEntityService.getEntityById(
			req.params.id,
			req.tenant._id
		);
		if (!entity) {
			return res.status(404).json({ message: 'Business Entity not found' });
		}
		res.json(entity);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getPublicEntityById = async (req, res) => {
	try {
		const entity = await BusinessEntityService.getEntityById(
			req.params.id,
			req.tenant._id
		);
		if (!entity) {
			return res.status(404).json({ message: 'Business Entity not found' });
		}

		// Solo devolver campos seguros/publicos
		const publicData = {
			_id: entity._id,
			legalName: entity.legalName,
			alias: entity.alias,
			potentialScore: entity.potentialScore,
			city: entity.city,
			province: entity.province,
			entityType: entity.entityType,
		};

		res.json(publicData);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.updateEntity = async (req, res) => {
	try {
		const entity = await BusinessEntityService.updateEntity(
			req.params.id,
			req.body,
			req.tenant._id
		);
		if (!entity) {
			return res.status(404).json({ message: 'Business Entity not found' });
		}
		res.json(entity);
	} catch (error) {
		res.status(400).json({ message: error.message });
	}
};

exports.updateLifecycle = async (req, res) => {
	try {
		const { lifecycleStage } = req.body;
		if (!lifecycleStage) {
			return res.status(400).json({ message: 'lifecycleStage is required' });
		}
		const entity = await BusinessEntityService.updateLifecycle(
			req.params.id,
			lifecycleStage,
			req.tenant._id,
			req.user.id
		);
		res.json(entity);
	} catch (error) {
		res.status(400).json({ message: error.message });
	}
};

exports.convertToClient = async (req, res) => {
	try {
		const result = await BusinessEntityService.convertToClient(
			req.params.id,
			req.body, // client input
			req.tenant._id,
			req.user.id
		);
		res.status(201).json(result);
	} catch (error) {
		res.status(400).json({ message: error.message });
	}
};

exports.handleDigitalJoin = async (req, res) => {
	try {
		const { taxId, phone, entityId } = req.body;
		const clerkId = req.auth.userId;

		// Clerk user info (ya cargado por ClerkExpressRequireAuth si lo llamamos después)
		// Pero como lo llamaremos en una ruta que requiere auth, req.auth está presente.
		// clerkAuth middleware (nuestro) ya pobló req.user pero quizás sea un usuario nuevo.

		const result = await BusinessEntityService.handleDigitalJoin({
			taxId,
			phone,
			clerkId,
			name: `${req.user?.name || ''} ${req.user?.lastName || ''}`.trim(),
			email: req.user?.email,
			superUser: req.tenant._id,
			entityId,
		});

		res.json({
			ok: true,
			entity: result,
		});
	} catch (error) {
		res.status(400).json({ message: error.message });
	}
};

exports.toggleState = async (req, res) => {
	try {
		const { state } = req.body;
		if (state === undefined) {
			return res.status(400).json({ message: 'state is required' });
		}
		const entity = await BusinessEntityService.toggleState(
			req.params.id,
			state,
			req.tenant._id
		);
		if (!entity) {
			return res.status(404).json({ message: 'Business Entity not found' });
		}
		res.json(entity);
	} catch (error) {
		res.status(400).json({ message: error.message });
	}
};
