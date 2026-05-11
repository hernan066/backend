const express = require('express');
const router = express.Router();
const BusinessEntityController = require('../controllers/businessEntity.controller');
const { allowApp } = require('../middlewares/allowApp');
const { allowRoles } = require('../middlewares/allowRoles');

// Apply dashboard and admin role protection to all routes
router.use(allowApp(['dashboard']));
router.use(allowRoles('ADMIN_ROLE'));

router.get('/', BusinessEntityController.getEntities);
router.get('/:id', BusinessEntityController.getEntityById);
router.post('/', BusinessEntityController.createEntity);
router.put('/:id', BusinessEntityController.updateEntity);
router.patch('/:id', BusinessEntityController.updateEntity);
router.patch('/:id/lifecycle', BusinessEntityController.updateLifecycle);
router.patch('/:id/state', BusinessEntityController.toggleState);
router.post('/:id/convert-to-client', BusinessEntityController.convertToClient);

module.exports = router;
