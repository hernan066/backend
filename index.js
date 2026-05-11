const express = require('express');
const fileUpload = require('express-fileupload');
const { dbConnection } = require('./database/config');
const expressWinston = require('express-winston');
const credentials = require('./middlewares/credentials');
const cors = require('cors');
const corsOptions = require('./config/corsOptions');
const cookieParser = require('cookie-parser');
require('dotenv').config();
const bodyParser = require('body-parser');
const { requestLogger, logger } = require('./helpers/logger');
const requestIp = require('request-ip');
const { ClerkExpressRequireAuth } = require('@clerk/clerk-sdk-node');

const app = express();
const http = require('http');
const server = http.createServer(app);
const Sockets = require('./sockets/sockets');
const { tenantMiddleware } = require('./middlewares/tenant');
const { clerkAuth } = require('./middlewares/clerkAuth');
const { appMiddleware } = require('./middlewares/appMiddleware');
const { socketController } = require('./sockets/controller');
const { initKpiCronJobs } = require('./cron/kpiCron');

const io = require('socket.io')(server, {
	cors: { origin: '*', methods: ['GET', 'POST'] },
});

// ------------connect to db ------------

const connection = async () => {
	await dbConnection();
};
connection();
// ---------middlewares-------------

// Logs

app.use(
	expressWinston.logger({
		winstonInstance: requestLogger,
		statusLevels: true,
	})
);

expressWinston.requestWhitelist.push('body');
expressWinston.responseWhitelist.push('body');

// Credentials
app.use(credentials);

// Utiliza el middleware de request-ip
app.use(requestIp.mw());

// CORS
//app.use(cors(corsOptions));
app.use(cors('*'));

// Lectura y parseo del body
app.use(express.json());

// Lectura y parseo del body
app.use(cookieParser());

// Configurar body-parser para aumentar el límite
app.use(bodyParser.json({ limit: '5mb' })); // Ajusta el límite según sea necesario

// Directorio Público
app.use(express.static('public'));

// Fileupload - Carga de archivos
app.use(
	fileUpload({
		useTempFiles: true,
		tempFileDir: '/tmp/',
		createParentPath: true,
	})
);
// ImageKit allow cors
app.use(function (req, res, next) {
	// res.header("Access-Control-Allow-Origin", "*");
	res.header(
		'Access-Control-Allow-Headers',
		'Origin, X-Requested-With, Content-Type, Accept'
	);
	res.header(
		'Access-Control-Allow-Methods',
		'GET, POST, PUT, DELETE, PATCH, OPTIONS'
	);
	res.header(
		'Access-Control-Allow-Methods',
		'GET, POST, PUT, DELETE, PATCH, OPTIONS'
	);
	next();
});

// Middleware to expose io to controllers
app.use((req, res, next) => {
	req.io = io;
	next();
});

//bot whatsapp
app.use('/webhook', require('./src/bot/flows/router'));
// --- Middlewares de Contexto ---
app.use(appMiddleware);
app.use(tenantMiddleware);

// --- Rutas 100% Públicas (Bypassean Clerk) ---

app.use('/api/imageKit', require('./routes/imageKit'));
app.use('/api/scripts', require('./routes/scripts'));
app.use(
	'/api/public/business-entities',
	require('./routes/businessEntity.public.routes')
);

// --- Protección Global de Clerk ---
app.use(
	ClerkExpressRequireAuth({
		unauthorizedHandler: (req, res) =>
			res.status(401).json({ message: 'No autorizado - Sesión requerida' }),
	})
);

// --- Carga de Usuario ---
app.use(clerkAuth);

// --------------Socket-------------
// --------------Socket-------------
Sockets(io);
io.on('connection', socketController);

// -------------routes-----------
app.use('/api/auth', require('./routes/auth'));
app.use('/api/categories', require('./routes/category'));
app.use('/api/products', require('./routes/product.route.js'));
app.use('/api/user', require('./routes/user'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/suppliers', require('./routes/supplier'));
app.use('/api/delivery_zone', require('./routes/deliveryZone'));
app.use('/api/roles', require('./routes/role'));
app.use('/api/distributors', require('./routes/distributor'));
app.use('/api/delivery_trucks', require('./routes/deliveryTruck'));
app.use('/api/sales', require('./routes/sale'));
app.use('/api/payments', require('./routes/payments'));
app.use('/api/superUser', require('./routes/superUser'));
app.use('/api/settings', require('./routes/settings'));

app.use('/api/stock', require('./routes/stock.routes.js'));
app.use('/api/stock-movements', require('./routes/stockMovement.routes.js'));
app.use(
	'/api/stock-adjustments',
	require('./routes/stockAdjustment.routes.js')
);
app.use('/api/business-entities', require('./routes/businessEntity.routes'));
app.use('/api/business-events', require('./routes/businessEvent.routes'));
app.use('/api/shifts', require('./routes/shift'));
app.use('/api/shipments', require('./routes/shipments'));
app.use('/api/shipments', require('./routes/shipments'));
app.use('/api/driver', require('./routes/driver')); // New Unified Endpoint
app.use('/api/cashier-session', require('./routes/cashierSession'));
app.use('/api/optimization', require('./routes/optimization'));

// Modular routes v2
app.use('/api/analytics', require('./src/modules/analytics/analytics.routes'));
app.use('/api/client-accounts', require('./src/modules/clients/client.routes'));
app.use(
	'/api/transactions',
	require('./src/modules/transactions/transaction.routes')
);
app.use('/api/segments', require('./src/modules/segments/segment.routes'));
app.use(
	'/api/assignments',
	require('./src/modules/assignments/assignment.routes')
);
app.use('/api/events-v2', require('./src/modules/events/event.routes'));

app.use('/api/buy', require('./routes/buy.routes.js'));
app.use('/api/purchase-orders', require('./routes/purchaseOrder.routes.js'));
app.use('/api/goods-receipts', require('./routes/goodsReceipt.routes.js'));
app.use(
	'/api/purchase-adjustments',
	require('./routes/purchaseAdjustment.routes.js')
);

// Manufatura
app.use('/api/bom', require('./routes/billOfMaterials.routes.js'));
app.use(
	'/api/manufacturing-orders',
	require('./routes/manufacturingOrder.routes.js')
);
app.use('/api/notifications', require('./routes/notifications.js'));

// -----------error----------------
app.use(
	expressWinston.errorLogger({
		winstonInstance: logger,
	})
);

// -----------Cron Jobs--------------
initKpiCronJobs();

// -----------Listen----------------

server.listen(process.env.PORT || 3040, () => {
	console.log('Servidor corriendo en puerto', process.env.PORT);
});
