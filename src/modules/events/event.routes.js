const express = require('express');
const router = express.Router();
const EventController = require('./event.controller');
const { allowApp } = require('../../../middlewares/allowApp');
const { allowRoles } = require('../../../middlewares/allowRoles');

router.use(allowApp(['dashboard']));
router.use(allowRoles('ADMIN_ROLE'));

router.get('/', EventController.getEvents);
router.get('/:id', EventController.getEventById);
router.post('/', EventController.createEvent);
router.delete('/:id', EventController.deleteEvent);

module.exports = router;
