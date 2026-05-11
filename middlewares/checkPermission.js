const { response } = require('express');

/**
 * Middleware factory to check for a specific permission.
 * Usage: router.get('/', checkPermission('orders.view'), controller)
 */
const checkPermission = (requiredPermission) => {
	return (req, res = response, next) => {
		// 1. Verify user exists and has a role
		if (!req.user) {
			return res.status(500).json({
				msg: 'Se quiere verificar el permiso sin validar el token primero',
			});
		}

		if (!req.user.role) {
			return res.status(403).json({
				msg: 'El usuario no tiene un rol asignado',
			});
		}

		// 2. Check for Super Admin Override (Optional, good for dev)
		if (req.user.role.role === 'ADMIN_ROLE') {
			// Uncomment next line if ADMIN_ROLE should bypass all checks
			// return next();
		}

		// 3. Check if user's role has the required permission
		const userPermissions = req.user.role.permissions || [];

		if (!userPermissions.includes(requiredPermission)) {
			console.log(
				`⛔ Acceso denegado. Requiere: ${requiredPermission}. Usuario tiene: ${userPermissions.length} permisos.`
			);
			return res.status(403).json({
				msg: `No tienes permisos para realizar esta acción. Requieres: ${requiredPermission}`,
			});
		}

		next();
	};
};

module.exports = {
	checkPermission,
};
