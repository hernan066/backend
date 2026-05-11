const express = require('express');
const router = express.Router();
const BusinessEntityController = require('../controllers/businessEntity.controller');

const { ClerkExpressRequireAuth } = require('@clerk/clerk-sdk-node');
const { clerkAuth } = require('../middlewares/clerkAuth');

// GET /api/public/business-entities/:id
router.get('/:id', BusinessEntityController.getPublicEntityById);

// POST /api/public/business-entities/join
// Requiere login (Google/Apple) pero NO requiere rol de administrador
router.post(
	'/join',
	ClerkExpressRequireAuth({
		unauthorizedHandler: (req, res) =>
			res.status(401).json({ message: 'Inicia sesión para unirte' }),
	}),
	clerkAuth,
	BusinessEntityController.handleDigitalJoin
);

module.exports = router;
