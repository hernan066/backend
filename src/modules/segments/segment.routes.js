const express = require('express');
const router = express.Router();
const SegmentController = require('./segment.controller');
const { allowApp } = require('../../../middlewares/allowApp');
const { allowRoles } = require('../../../middlewares/allowRoles');

router.use(allowApp(['dashboard']));
router.use(allowRoles('ADMIN_ROLE'));

router.get('/', SegmentController.getSegments);
router.get('/:id', SegmentController.getSegmentById);
router.get('/:id/businesses', SegmentController.getSegmentBusinesses);
router.post('/', SegmentController.createSegment);
router.put('/:id', SegmentController.updateSegment);
router.delete('/:id', SegmentController.deleteSegment);

module.exports = router;
