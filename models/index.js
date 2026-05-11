const Category = require('./category');
const Client = require('./client');
const ProductLegacy = require('./productLegacy');
const OrderLegacy = require('./orderLegacy');
const Role = require('./role');
const ClientAddressLegacy = require('./clientAddressLegacy');

const User = require('./user');
const Order = require('./order');
const Supplier = require('./supplier');
const Product = require('./product');
const DeliveryZone = require('./deliveryZone');
const Distributor = require('./distributor');
const DeliveryTruck = require('./deliveryTruck');
const Sale = require('./sale');
const SuperUser = require('./superUser');
const Buy = require('./buy');
const Stock = require('./stock');
const StockMovement = require('./stockMovement');
const GoodsReceipt = require('./goodsReceipt');
const PurchaseOrder = require('./purchaseOrder');
const Counter = require('./counter');
const BusinessEntity = require('./businessEntity');
const BusinessEvent = require('./businessEvent');
const ClientAccount = require('./clientAccount');
const ClientMetricsSnapshot = require('./clientMetricsSnapshot');
const ClientSalesSummary = require('./clientSalesSummary');
const Transaction = require('./transaction');
const InteractionChannel = require('./interactionChannel');
const BusinessTag = require('./businessTag');
const BusinessSegment = require('./businessSegment');
const LifecycleRule = require('./lifecycleRule');
const Assignment = require('./assignment');
const Payment = require('./payment');
const ProductLot = require('./productLot');
const Shipment = require('./shipment');
const ManufacturingOrder = require('./manufacturingOrder');
const ProductionCostSnapshot = require('./productionCostSnapshot');
const BillOfMaterials = require('./billOfMaterials');
const ProductAuditLog = require('./productAuditLog');
const Warehouse = require('./warehouse');
const InventoryAdjustment = require('./inventoryAdjustment');
const PurchaseAdjustment = require('./purchaseAdjustment');
const BuySummary = require('./buySummary');
const Notification = require('./notification');
const Shift = require('./shift');
const TenantSettings = require('./tenantSettings');

module.exports = {
	DeliveryZone,
	Distributor,
	DeliveryTruck,
	BusinessEntity,
	BusinessEvent,
	ClientAccount,
	ClientMetricsSnapshot,
	ClientSalesSummary,
	Transaction,
	InteractionChannel,
	BusinessTag,
	BusinessSegment,
	LifecycleRule,
	Assignment,
	Payment,
	Shipment,
	ProductLot,
	ManufacturingOrder,
	ProductionCostSnapshot,
	BillOfMaterials,
	ProductAuditLog,
	Warehouse,
	InventoryAdjustment,
	PurchaseAdjustment,
	Counter,
	PurchaseOrder,
	GoodsReceipt,
	StockMovement,
	Category,
	ProductLegacy,
	Role,
	Client,

	User,
	Order,
	Supplier,
	Product,
	Sale,
	Buy,
	Stock,
	BuySummary,
	SuperUser,
	Notification,
	Shift,
	ClientAddressLegacy,
	OrderLegacy,
	TenantSettings,
};
