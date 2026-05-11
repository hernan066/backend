const express = require('express');
const router = express.Router();
const BusinessEventController = require('../controllers/businessEvent.controller');
const { allowApp } = require('../middlewares/allowApp');
const { allowRoles } = require('../middlewares/allowRoles');

// Apply dashboard and admin role protection to all routes
router.use(allowApp(['dashboard']));
router.use(allowRoles('ADMIN_ROLE'));

router.get('/', BusinessEventController.getEvents);
router.get('/:id', BusinessEventController.getEventById);
router.post('/', BusinessEventController.createEvent);
router.delete('/:id', BusinessEventController.deleteEvent);

module.exports = router;
