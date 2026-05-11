const express = require('express');
const router = express.Router();
const AssignmentController = require('./assignment.controller');
const { allowApp } = require('../../../middlewares/allowApp');
const { allowRoles } = require('../../../middlewares/allowRoles');

router.use(allowApp(['dashboard']));
router.use(allowRoles('ADMIN_ROLE'));

router.get('/', AssignmentController.getAssignments);
router.post('/', AssignmentController.createAssignment);
router.post('/reassign', AssignmentController.reassign);
router.delete('/:id', AssignmentController.deleteAssignment);

module.exports = router;
