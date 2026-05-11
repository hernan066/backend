const validaCampos = require('../middlewares/validar-campos');
const validarArchivo = require('../middlewares/validar-archivo');
const { clerkAuth } = require('../middlewares/clerkAuth');
const { checkPermission } = require('../middlewares/checkPermission');

module.exports = {
	...validaCampos,
	...validarArchivo,
	validateJWT: clerkAuth,
	checkPermission,
};
