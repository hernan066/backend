/*
    Rutas de Cashier Session
    Host + /api/cashier-session
*/
const { Router } = require('express');
const { check } = require('express-validator');
const router = Router();

const { validarCampos } = require('../middlewares/validar-campos');

const {
	openSession,
	getActiveSession,
	closeSession,
	getAllActiveSessions,
	getSessionsHistory,
	getSessionById,
} = require('../controllers/cashierSessionController');

router.get('/', getSessionsHistory);
router.get('/active', getActiveSession);
router.get('/all-active', getAllActiveSessions);
router.get('/:id', getSessionById);

router.post(
	'/open',
	[
		check('initialCash', 'El monto inicial es obligatorio').isNumeric(),
		validarCampos,
	],
	openSession
);

router.post(
	'/close',
	[
		check('declaredCash', 'El monto declarado es obligatorio').isNumeric(),
		validarCampos,
	],
	closeSession
);

module.exports = router;
