const { Router } = require('express');
const { check } = require('express-validator');
const { validateFields, validateJWT } = require('../middlewares');
const {
	getNotifications,
	createNotification,
	markAsRead,
	markAllAsRead,
} = require('../controllers/notifications');

const router = Router();

// Force Reload
router.use(validateJWT);

router.get('/', getNotifications);

router.post(
	'/',
	[
		check('recipient', 'El destinatario es obligatorio').isMongoId(),
		check('title', 'El título es obligatorio').not().isEmpty(),
		check('message', 'El mensaje es obligatorio').not().isEmpty(),
		validateFields,
	],
	createNotification
);

router.put('/read-all', markAllAsRead);

router.put('/:id/read', markAsRead);

module.exports = router;
