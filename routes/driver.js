const { Router } = require('express');
const { getDriverStatus } = require('../controllers/driver');

const router = Router();

// Routes are already protected by global Clerk middleware
router.get('/status', getDriverStatus);

module.exports = router;
