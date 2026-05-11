/**
 * Definitive list of system permissions.
 * Used for RBAC (Role-Based Access Control).
 */

const PERMISSIONS = {
	// 📊 DASHBOARD
	DASHBOARD: {
		VIEW: 'dashboard.view',
		VIEW_STATS: 'dashboard.view_stats',
	},

	// 🛒 VENTAS (Ordres)
	ORDERS: {
		VIEW: 'orders.view',
		CREATE: 'orders.create',
		EDIT: 'orders.edit',
		DELETE: 'orders.delete', // Cancelar
		CHANGE_STATUS: 'orders.change_status',
		ASSIGN_DRIVER: 'orders.assign_driver',
	},

	// 📦 COMPRAS & INVENTARIO
	INVENTORY: {
		VIEW: 'inventory.view',
		CREATE_PRODUCT: 'inventory.create_product',
		EDIT_PRODUCT: 'inventory.edit_product',
		DELETE_PRODUCT: 'inventory.delete_product',
		ADJUST_STOCK: 'inventory.adjust_stock',
		VIEW_COSTS: 'inventory.view_costs',
	},

	// 🏭 MANUFACTURA
	MANUFACTURING: {
		VIEW: 'manufacturing.view',
		CREATE_RECIPE: 'manufacturing.create_recipe',
		CREATE_ORDER: 'manufacturing.create_order',
	},

	// 🚚 DISTRIBUCIÓN
	DISTRIBUTION: {
		VIEW: 'distribution.view',
		MANAGE_TRUCKS: 'distribution.manage_trucks',
		MANAGE_ZONES: 'distribution.manage_zones',
		VIEW_MAP: 'distribution.view_map',
	},

	// 👥 USUARIOS & CLIENTES
	USERS: {
		VIEW: 'users.view',
		CREATE: 'users.create',
		EDIT: 'users.edit',
		DELETE: 'users.delete',
		MANAGE_ROLES: 'users.manage_roles', // ⚠️ High privilege
	},

	// ⚙️ CONFIGURACIÓN
	CONFIG: {
		VIEW: 'config.view',
		EDIT_COMPANY: 'config.edit_company',
		MANAGE_INTEGRATIONS: 'config.manage_integrations',
	},
};

const PERMISSIONS_LIST = Object.values(PERMISSIONS).flatMap((group) =>
	Object.values(group)
);

module.exports = {
	PERMISSIONS,
	PERMISSIONS_LIST,
};
