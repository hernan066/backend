const { response } = require('express');
const { Sale, Product, Order } = require('../models');
const { logger } = require('../helpers/logger');
const ClientService = require('../src/modules/clients/client.service');
const StockFifoService = require('../services/stockFifo.service');
const { generateDocumentCode } = require('../services/documentNumber.service');
const PaymentService = require('../services/payment.service');
const mongoose = require('mongoose'); // For transaction if needed

const getSales = async (req, res = response) => {
	try {
		const { limit = 20, from = 0, page = 1, business, startDate, endDate, searchTerm } = req.query;
		const query = { state: true, superUser: req.tenant._id };

		// Pagination calculation
		const pageSize = Number(limit);
		const currentPage = Number(page);
		const skip = (currentPage - 1) * pageSize;

		let legacyClientId = null;
		if (business) {
			query.business = business;
			const { BusinessEntity } = require('../models');
			const entity = await BusinessEntity.findById(business);
			if (entity && entity.legacyClientId) {
				legacyClientId = entity.legacyClientId;
			}
		}

		if (startDate || endDate) {
			query.saleDate = {};
			if (startDate) {
				const start = new Date(startDate);
				start.setUTCHours(0, 0, 0, 0);
				query.saleDate.$gte = start;
			}
			if (endDate) {
				const end = new Date(endDate);
				end.setUTCHours(23, 59, 59, 999);
				query.saleDate.$lte = end;
			}
		}

		// Text Search Filter (Simplified server-side)
		if (searchTerm) {
			query.$or = [
				{ code: { $regex: searchTerm, $options: 'i' } }
			];
		}

		// Fetch New Sales
		const sales = await Sale.find(query)
				.populate('business')
				.populate('customer')
				.sort({ saleDate: -1 })
				.skip(skip)
				.limit(pageSize)
				.lean();

		const totalCount = await Sale.countDocuments(query);
		
		// Calcular Totales Globales (para la query actual)
		const [totals] = await Sale.aggregate([
			{ $match: query },
			{
				$group: {
					_id: null,
					amount: { $sum: '$totals.amount' },
					profit: { $sum: '$totals.profit' },
					quantity: { $sum: '$totals.quantity' }
				}
			}
		]);

		res.status(200).json({
			ok: true,
			status: 200,
			total: totalCount,
			totalAmount: totals?.amount || 0,
			totalProfit: totals?.profit || 0,
			totalQuantity: totals?.quantity || 0,
			page: currentPage,
			limit: pageSize,
			totalPages: Math.ceil(totalCount / pageSize),
			data: {
				sales,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const getSale = async (req, res = response) => {
	try {
		const { id } = req.params;
		let sale = await Sale.findById(id)
			.populate('business')
			.populate('customer')
			.populate('user')
			.populate('order');

		if (!sale) {
			return res.status(404).json({ ok: false, msg: 'Venta no encontrada' });
		}

		if (!sale) {
			return res.status(404).json({ ok: false, msg: 'Venta no encontrada' });
		}

		res.status(200).json({
			ok: true,
			status: 200,
			data: {
				sale,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

/**
 * CREATE SALE (FIFO Integration)
 * ------------------------------
 * 1. Validates stock
 * 2. Consumes stock via FIFO
 * 3. Calculates real cost and profit
 * 4. Records Sale
 */
const postSale = async (req, res = response) => {
	// Start transaction for consistency (optional but recommended)
	// const session = await mongoose.startSession();
	// session.startTransaction();

	try {
		const { items, payment, customer, userId } = req.body; // userId might come from req.user
		const superUser = req.tenant._id;
		const performedBy = req.user ? req.user._id : userId; // Fallback

		if (!items || items.length === 0) {
			return res.status(400).json({ ok: false, msg: 'No items in sale' });
		}

		const saleItems = [];
		let totalAmount = 0;
		let totalCost = 0;
		let totalQuantity = 0;

		// Process Items items one by one
		for (const item of items) {
			// 1. Get Product Details (Snapshot Name/Img)
			const product = await Product.findOne({ _id: item.product, superUser });
			if (!product) throw new Error(`Product ${item.product} not found`);

			const quantity = parseFloat(item.quantity);
			const price = parseFloat(item.unitPrice || item.price); // Frontend might send either
			const lineTotal = quantity * price;

			// 2. Consume FIFO Stock
			// This throws if insufficient stock
			const fifoResult = await StockFifoService.consumeFIFO({
				productId: item.product,
				quantity: quantity,
				reason: 'SALE',
				// reference: Will be assigned after Sale ID known?
				// Issue: Reference needs Sale ID. But Sale ID needs Save.
				// Solution: Generate ID first or Update later.
				// Easier: Let's create a temporary code or use "SALE-PENDING" and update?
				// Or just pass a string reference if model allows. Model Reference is ObjectId.
				// We will create the Sale object first (without saving) to get _id?
				// Yes, Mongoose helps here.
				reference: new mongoose.Types.ObjectId(), // Placeholder, see logic below
				code: `SALE-${Date.now()}-${item.product}`,
				superUser,
			});

			const itemCost = fifoResult.totalCost;
			const unitCost = fifoResult.averageUnitCost;

			saleItems.push({
				product: item.product,
				name: product.name,
				img: product.img,
				quantity,
				unitPrice: price,
				unitCost,
				total: lineTotal,
				totalCost: itemCost,
			});

			totalAmount += lineTotal;
			totalCost += itemCost;
			totalQuantity += quantity;
		}

		// 3. Create Sale Document
		// We probably need to fix the 'reference' in StockMovement if strict ObjectId is required to point to this Sale.
		// The above consumeFIFO used a random ID. We can't easily patch StockMovement inside StockFifoService without refetching.
		// Ideally we create Sale first.

		// Correct approach:
		// Since we already consumed stock, we must save this sale or rollback (if transaction).
		// Since I disabled transaction for simplicity in this scaffold, let's proceed.
		// In a real app, I'd pass 'sale._id' to consumeFIFO.
		// Let's create the sale instance to get _id first!

		// RESTARTING LOGIC TO GET ID FIRST
		// But consumeFIFO was already called in loop...
		// Actually, I can instantiate Sale before loop.
	} catch (error) {
		// Rollback? Complicated without transactions.
		// For now, return error.
		logger.error(error);
		return res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

// Re-writing postSale properly
const postSale2 = async (req, res = response) => {
	try {
		const { items, payment, customer } = req.body;
		const superUser = req.tenant._id;
		const user = req.user._id;

		if (!items || items.length === 0) throw new Error('No items');

		// 1. Instantiate Sale to get ID
		const code = await generateDocumentCode({
			tenantId: superUser,
			prefix: 'VTA',
		});

		const sale = new Sale({
			user,
			customer,
			superUser,
			code,
			payment: payment || { cash: 0, transfer: 0, debt: 0 },
			paid: (payment?.cash || 0) + (payment?.transfer || 0) >= 0, // logic depends on full payment
		});

		const processedItems = [];
		let grandTotal = 0;
		let grandCost = 0;
		let grandQty = 0;

		for (const item of items) {
			const product = await Product.findOne({ _id: item.product, superUser });
			if (!product) throw new Error(`Product ${item.product} not found`);

			const qty = Number(item.quantity);
			const price = Number(item.unitPrice || item.price);

			// CONSUME FIFO
			const fifo = await StockFifoService.consumeFIFO({
				productId: item.product,
				quantity: qty,
				reason: 'SALE',
				reference: sale._id, // LINKED!
				code: `SALE-${sale._id}-${item.product}`,
				superUser,
			});

			const lineTotal = qty * price;

			processedItems.push({
				product: item.product,
				name: product.name,
				img: product.img,
				quantity: qty,
				unitPrice: price,
				unitCost: fifo.averageUnitCost,
				total: lineTotal,
				totalCost: fifo.totalCost,
			});

			grandTotal += lineTotal;
			grandCost += fifo.totalCost;
			grandQty += qty;
		}

		sale.items = processedItems;
		sale.totals = {
			quantity: grandQty,
			amount: grandTotal,
			cost: grandCost,
			profit: grandTotal - grandCost,
		};

		// Update payment status (simple logic)
		const paidAmount = (payment?.cash || 0) + (payment?.transfer || 0);
		sale.paid = paidAmount >= grandTotal;

		await sale.save();

		// 2. Register real-time payments for Cashier Session tracking
		// We use PaymentService to handle auto-linking to the active session
		try {
			if (payment?.cash > 0) {
				await PaymentService.registerPayment({
					amount: payment.cash,
					method: 'CASH',
					flowType: 'ORDER_PAYMENT',
					saleId: sale._id,
					customerId: customer,
					receivedBy: user,
					superUser,
				});
			}

			if (payment?.transfer > 0) {
				// Determine if it was TRANSFER, QR or CARD from frontend if possible,
				// otherwise default to TRANSFER as it's the broad category for sessions
				await PaymentService.registerPayment({
					amount: payment.transfer,
					method: payment.method || 'TRANSFER',
					flowType: 'ORDER_PAYMENT',
					saleId: sale._id,
					customerId: customer,
					receivedBy: user,
					superUser,
				});
			}
		} catch (payErr) {
			logger.error('Failed to link payment to session:', payErr.message);
			// We don't block the sale if payment registration fails,
			// though in a perfect world we'd use a transaction.
		}

		res.status(200).json({
			ok: true,
			status: 200,
			data: { sale },
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const putSale = async (req, res = response) => {
	try {
		const { id } = req.params;
		const { state, ...data } = req.body;

		const sale = await Sale.findByIdAndUpdate(id, data, { new: true });

		res.status(200).json({
			ok: true,
			status: 200,
			data: {
				sale,
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const deleteSale = async (req, res = response) => {
	try {
		const { id } = req.params;
		// Refund stock? Complex.
		await Sale.findByIdAndUpdate(id, { state: false }, { new: true });

		res.status(200).json({
			ok: true,
			status: 200,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			status: 500,
			msg: error.message,
		});
	}
};

const getBusinessSalesStats = async (req, res = response) => {
	try {
		const { BusinessEntity, ClientSalesSummary } = require('../models');
		const { businessId } = req.params;
		const superUser = req.tenant._id;

		const entity = await BusinessEntity.findById(businessId);
		
		const summary = await ClientSalesSummary.findOne({
			$or: [
				{ business: businessId },
				{ client: entity?.legacyClientId }
			],
			superUser
		});

		const result = summary ? {
			totalRevenue: summary.totalBuy || 0,
			totalCost: summary.totalCost || 0,
			totalProfit: summary.totalProfits || 0,
			totalQuantity: 0,
			salesCount: summary.ordersCount || 0,
			lastSaleDate: summary.lastSaleAt || null,
			firstSaleDate: summary.firstSaleAt || null,
			avgTicket: summary.ordersCount ? (summary.totalBuy / summary.ordersCount) : 0,
			topProducts: summary.topProducts || [],
			payment: summary.payment || { cash: 0, transfer: 0, debt: 0 }
		} : {
			totalRevenue: 0,
			totalCost: 0,
			totalProfit: 0,
			totalQuantity: 0,
			salesCount: 0,
			avgTicket: 0,
			topProducts: [],
			payment: { cash: 0, transfer: 0, debt: 0 }
		};

		res.status(200).json({
			ok: true,
			data: result,
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

const getDashboardStats = async (req, res = response) => {
	try {
		const superUser = req.tenant._id;
		const today = new Date();
		const startOfDay = new Date(today);
		startOfDay.setHours(0, 0, 0, 0);
		const endOfDay = new Date(today);
		endOfDay.setHours(23, 59, 59, 999);

		const yesterdayStart = new Date(startOfDay);
		yesterdayStart.setDate(yesterdayStart.getDate() - 1);
		const yesterdayEnd = new Date(endOfDay);
		yesterdayEnd.setDate(yesterdayEnd.getDate() - 1);

		const thirtyDaysAgo = new Date(today);
		thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

		// 1. Total Sales Today
		const [todaySales] = await Sale.aggregate([
			{
				$match: {
					superUser,
					state: true,
					saleDate: { $gte: startOfDay, $lte: endOfDay },
				},
			},
			{
				$group: {
					_id: null,
					total: { $sum: '$totals.amount' },
					count: { $sum: 1 },
				},
			},
		]);

		// 2. Total Sales Yesterday (for comparison)
		const [yesterdaySales] = await Sale.aggregate([
			{
				$match: {
					superUser,
					state: true,
					saleDate: { $gte: yesterdayStart, $lte: yesterdayEnd },
				},
			},
			{
				$group: {
					_id: null,
					total: { $sum: '$totals.amount' },
				},
			},
		]);

		// 3. Pending Orders (Not Completed, Not Cancelled)
		const pendingOrdersCount = await Order.countDocuments({
			superUser,
			status: { $nin: ['COMPLETED', 'CANCELLED'] },
		});

		// 4. Average Ticket (Last 30 Days)
		const [avgTicket] = await Sale.aggregate([
			{
				$match: {
					superUser,
					state: true,
					saleDate: { $gte: thirtyDaysAgo },
				},
			},
			{
				$group: {
					_id: null,
					avg: { $avg: '$totals.amount' },
				},
			},
		]);

		// 5. Channel Distribution
		const channelDistrib = await Order.aggregate([
			{
				$match: {
					superUser,
					orderGenerationType: { $ne: null },
				},
			},
			{
				$group: {
					_id: '$orderGenerationType',
					count: { $sum: 1 },
				},
			},
		]);

		// 6. Total Receivables (Debt) - Use the same logic as Client Accounts
		const clientStats = await ClientService.getClientAccounts({
			superUser,
			limit: 1 // We only need the globalStats from the facet
		});
		const totalReceivables = clientStats.globalDebt || 0;

		// 7. Critical Stock Alert
		const { Product } = require('../models');
		const criticalStockCount = await Product.countDocuments({
			superUser,
			state: true,
			$expr: { $lte: ['$stockAvailable', '$minStock'] }
		});
		// Note: Using a fixed 0.1 for now as a placeholder, but ideally comparing with a minStock field if it exists.
		// Let's check Product model for minStock field. 
		// Actually, let's just use totalStock <= 5 for now as a generic rule or 0 if missing.

		// Calculate Comparison Percentage
		const todayTotal = todaySales?.total || 0;
		const yesterdayTotal = yesterdaySales?.total || 0;
		let percentageChange = 0;
		if (yesterdayTotal > 0) {
			percentageChange = ((todayTotal - yesterdayTotal) / yesterdayTotal) * 100;
		} else if (todayTotal > 0) {
			percentageChange = 100; // 100% growth if yesterday was 0
		}

		res.status(200).json({
			ok: true,
			data: {
				todaySales: todayTotal,
				yesterdaySales: yesterdayTotal,
				percentageChange: percentageChange.toFixed(1),
				pendingOrders: pendingOrdersCount,
				avgTicket: avgTicket?.avg || 0,
				channelDistribution: channelDistrib,
				totalReceivables,
				criticalStockCount
			},
		});
	} catch (error) {
		logger.error(error);
		res.status(500).json({
			ok: false,
			msg: error.message,
		});
	}
};

const getCommercialStats = async (req, res = response) => {
	try {
		const superUser = req.tenant._id;
		const { ClientSalesSummary, Category } = require('../models');

		// 1. Top 5 Clients (Real-time aggregation for the last 90 days)
		const ninetyDaysAgo = new Date();
		ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

		const [saleClients] = await Promise.all([
			Sale.aggregate([
				{ $match: { superUser, state: true, saleDate: { $gte: ninetyDaysAgo } } }, // Remove business: { $ne: null }
				{
					$group: {
						_id: { $ifNull: ['$business', '$customer', 'retail'] },
						amount: { $sum: '$totals.amount' }
					}
				},
				{
					$lookup: {
						from: 'businessentities',
						localField: '_id',
						foreignField: '_id',
						as: 'bizInfo'
					}
				},
				{ $unwind: { path: '$bizInfo', preserveNullAndEmptyArrays: true } },
				{
					$project: {
						name: { $ifNull: ['$bizInfo.legalName', '$bizInfo.alias', '$bizInfo.ownerName', 'Venta Directa'] },
						amount: 1
					}
				}
			])
		]);

		const clientMap = {};
		saleClients.forEach(c => {
			const name = c.name ? c.name.toString().trim() : '';
			if (!name) return;

			const nameLow = name.toLowerCase();
			// EXCLUSIVELY exclude "Consumidor Final" as requested
			if (nameLow.includes('consumidor final')) return;

			clientMap[name] = (clientMap[name] || 0) + c.amount;
		});

		const topClients = Object.entries(clientMap)
			.map(([name, value]) => ({ name, value }))
			.sort((a, b) => b.value - a.value)
			.slice(0, 5);

		// 2. Top 5 Products (Real-time aggregation from both sources - last 12 months for performance)
		const yearAgo = new Date();
		yearAgo.setFullYear(yearAgo.getFullYear() - 1);

		const [saleProducts] = await Promise.all([
			Sale.aggregate([
				{ $match: { superUser, state: true, saleDate: { $gte: yearAgo } } },
				{ $unwind: '$items' },
				{
					$group: {
						_id: '$items.product',
						name: { $first: '$items.name' },
						qty: { $sum: '$items.quantity' },
						amount: { $sum: '$items.total' }
					}
				}
			])
		]);

		const productRankingMap = {};
		saleProducts.forEach(p => {
			const nameKey = p.name ? p.name.trim().toLowerCase() : 'desconocido';
			if (!productRankingMap[nameKey]) {
				productRankingMap[nameKey] = { name: p.name || 'Desconocido', value: 0, qty: 0 };
			}
			productRankingMap[nameKey].value += p.amount || 0;
			productRankingMap[nameKey].qty += p.qty || 0;
		});

		const topProducts = Object.values(productRankingMap)
			.sort((a, b) => b.qty - a.qty)
			.slice(0, 5);

		// 3. Category Breakdown (Unified Sale + OrderLegacy - last 90 days)

		const [saleCategories] = await Promise.all([
			Sale.aggregate([
				{ 
					$match: { 
						superUser, 
						state: true,
						saleDate: { $gte: ninetyDaysAgo }
					} 
				},
				{ $unwind: '$items' },
				{
					$lookup: {
						from: 'products',
						localField: 'items.product',
						foreignField: '_id',
						as: 'productInfo'
					}
				},
				{ $unwind: '$productInfo' },
				{
					$group: {
						_id: '$productInfo.category',
						totalRevenue: { $sum: '$items.total' },
					}
				}
			])
		]);

    // Combine Categories and populate names
    const catMap = {};
    saleCategories.forEach(c => {
      const idStr = c._id.toString();
      catMap[idStr] = (catMap[idStr] || 0) + c.totalRevenue;
    });

    const categoryIds = Object.keys(catMap).map(id => new mongoose.Types.ObjectId(id));
    const categories = await require('../models/category').find({ _id: { $in: categoryIds } }).lean();

    const categoryBreakdown = categories.map(cat => ({
      name: cat.name,
      value: catMap[cat._id.toString()] || 0
    })).sort((a,b) => b.value - a.value);

		// 4. Monthly Trend (Last 6 months) - Unified Sale + OrderLegacy
		const sixMonthsAgo = new Date();
		sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
    sixMonthsAgo.setDate(1);
		sixMonthsAgo.setHours(0, 0, 0, 0);

		const [saleTrend] = await Promise.all([
			Sale.aggregate([
				{ 
					$match: { 
						superUser, 
						state: true,
						saleDate: { $gte: sixMonthsAgo }
					} 
				},
				{
					$group: {
						_id: {
							year: { $year: '$saleDate' },
							month: { $month: '$saleDate' }
						},
						revenue: { $sum: '$totals.amount' },
						profit: { $sum: '$totals.profit' }
					}
				}
			])
		]);

    // Merge trends
    const combinedTrend = {};
    
    // Initialize last 6 months
    for (let i = 0; i < 6; i++) {
      const d = new Date();
      d.setMonth(d.getMonth() - (5 - i));
      const m = d.getMonth() + 1;
      const y = d.getFullYear();
      const key = `${m}/${y}`;
      combinedTrend[key] = { date: key, revenue: 0, profit: 0, sortKey: y * 100 + m };
    }

    // Add Sales
    saleTrend.forEach(t => {
      const key = `${t._id.month}/${t._id.year}`;
      if (combinedTrend[key]) {
        combinedTrend[key].revenue += t.revenue;
        combinedTrend[key].profit += t.profit;
      }
    });

		const monthlyTrend = Object.values(combinedTrend).sort((a, b) => a.sortKey - b.sortKey);

		res.json({
			ok: true,
			data: {
				topClients,
				topProducts: topProducts.map(p => ({
					name: p.name,
					value: p.value,
					qty: p.qty
				})),
				categoryBreakdown,
				monthlyTrend
			}
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ ok: false, msg: error.message });
	}
};

const getBusinessTimeline = async (req, res = response) => {
    try {
        const { BusinessEntity, Sale } = require('../models');
        const { businessId } = req.params;
        const superUser = req.tenant._id;

        const entity = await BusinessEntity.findById(businessId);
        if (!entity) return res.status(404).json({ ok: false, msg: 'Negocio no encontrado' });

        // Calcular ventana de 12 meses atrás exactos al 1er día del mes
        const dateFrom = new Date();
        dateFrom.setMonth(dateFrom.getMonth() - 11); 
        dateFrom.setDate(1);
        dateFrom.setHours(0, 0, 0, 0);

        // 1. Agregación de Ventas Nuevas (Sale)
        const salesAgg = await Sale.aggregate([
            {
                $match: {
                    superUser,
                    business: entity._id,
                    saleDate: { $gte: dateFrom }
                }
            },
            {
                $group: {
                    _id: { 
                        year: { $year: "$saleDate" }, 
                        month: { $month: "$saleDate" }
                    },
                    amount: { $sum: "$totals.amount" },
                    orders: { $sum: 1 }
                }
            }
        ]);

        // 2. No more legacy (already migrated)
        let legacyAgg = [];

        // 3. Interpolación temporal estricta (Mes a Mes garantizando que los vacíos bajen a $0)
        const timelineObj = {};
        
        for (let i = 0; i < 12; i++) {
            const d = new Date();
            d.setMonth(d.getMonth() - (11 - i));
            const y = d.getFullYear();
            const m = d.getMonth() + 1;
            const key = `${y}-${m < 10 ? '0'+m : m}`;
            
            timelineObj[key] = {
                period: key, 
                year: y,
                month: m,
                amount: 0,
                orders: 0
            };
        }

        // Rellenar con los resultados de Sale
        salesAgg.forEach(s => {
            const key = `${s._id.year}-${s._id.month < 10 ? '0'+s._id.month : s._id.month}`;
            if (timelineObj[key]) {
                timelineObj[key].amount += s.amount || 0;
                timelineObj[key].orders += s.orders || 0;
            }
        });

        // Rellenar con los resultados de Legacy
        legacyAgg.forEach(s => {
            const key = `${s._id.year}-${s._id.month < 10 ? '0'+s._id.month : s._id.month}`;
            if (timelineObj[key]) {
                timelineObj[key].amount += s.amount || 0;
                timelineObj[key].orders += s.orders || 0;
            }
        });

        // Convertir y formatear
        const timeline = Object.values(timelineObj).sort((a,b) => {
            if (a.year !== b.year) return a.year - b.year;
            return a.month - b.month;
        });

        const monthsEs = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
        const formattedTimeline = timeline.map(t => ({
            period: `${monthsEs[t.month - 1]} ${t.year.toString().slice(-2)}`, 
            amount: t.amount,
            orders: t.orders
        }));

        res.status(200).json({
            ok: true,
            timeline: formattedTimeline
        });

    } catch (error) {
        console.error('[Timeline Handler] Error general:', error);
        res.status(500).json({ ok: false, msg: error.message });
    }
};

const getBusinessDebtTimeline = async (req, res = response) => {
    try {
        const { BusinessEntity, Sale } = require('../models');
        const { businessId } = req.params;
        const superUser = req.tenant._id;

        const entity = await BusinessEntity.findById(businessId);
        if (!entity) return res.status(404).json({ ok: false, msg: 'Negocio no encontrado' });

        const days = 100;
        const dateFrom = new Date();
        dateFrom.setDate(dateFrom.getDate() - (days - 1));
        dateFrom.setHours(0, 0, 0, 0);

        // 1. Sale Aggregation (Debt por día)
        const salesAgg = await Sale.aggregate([
            {
                $match: {
                    superUser,
                    business: entity._id,
                    saleDate: { $gte: dateFrom }
                }
            },
            {
                $group: {
                    _id: { 
                        year: { $year: "$saleDate" }, 
                        month: { $month: "$saleDate" },
                        day: { $dayOfMonth: "$saleDate" }
                    },
                    debt: { $sum: "$payment.debt" }
                }
            }
        ]);

        // 2. No more legacy (already migrated)
        let legacyAgg = [];

        const timelineObj = {};
        for (let i = 0; i < days; i++) {
            const d = new Date(dateFrom);
            d.setDate(d.getDate() + i);
            const y = d.getFullYear();
            const m = d.getMonth() + 1;
            const day = d.getDate();
            const key = `${y}-${m < 10 ? '0'+m : m}-${day < 10 ? '0'+day : day}`;
            
            timelineObj[key] = {
                date: key,
                displayDate: `${day}/${m}`,
                debt: 0
            };
        }

        salesAgg.forEach(s => {
            const key = `${s._id.year}-${s._id.month < 10 ? '0'+s._id.month : s._id.month}-${s._id.day < 10 ? '0'+s._id.day : s._id.day}`;
            if (timelineObj[key]) timelineObj[key].debt += s.debt || 0;
        });

        legacyAgg.forEach(s => {
            const key = `${s._id.year}-${s._id.month < 10 ? '0'+s._id.month : s._id.month}-${s._id.day < 10 ? '0'+s._id.day : s._id.day}`;
            if (timelineObj[key]) timelineObj[key].debt += s.debt || 0;
        });

        const timeline = Object.values(timelineObj).sort((a,b) => a.date.localeCompare(b.date));

        res.status(200).json({ ok: true, timeline });
    } catch (error) {
        console.error('[Debt Timeline Handler] Error:', error);
        res.status(500).json({ ok: false, msg: error.message });
    }
};

const getFinanceStats = async (req, res = response) => {
	try {
		const superUser = req.tenant._id;
		const { ClientSalesSummary, Sale } = require('../models');

		// 1. Calculate Real Debt Totals from Documents (Invoice-based truth)
		const [saleTotals] = await Promise.all([
			Sale.aggregate([
				{ $match: { superUser, state: true } },
				{
					$group: {
						_id: null,
						debt: { $sum: '$payment.debt' },
						paid: { $sum: { $add: ['$payment.cash', '$payment.transfer'] } },
						count: { $sum: 1 }
					}
				}
			])
		]);

		const saleData = saleTotals[0] || { debt: 0, paid: 0, count: 0 };

		const debtSummary = {
			totalDebt: saleData.debt || 0,
			totalPaid: saleData.paid || 0,
			totalClients: saleData.count || 0 // Approximation of transactions/clients with balance
		};

		// 2. Debt Aging (0-30, 31-60, 61-90, 90+ days)
		const now = new Date();

		const [saleAging] = await Promise.all([
			Sale.aggregate([
				{ $match: { superUser, state: true, paid: false, 'payment.debt': { $gt: 0 } } },
				{
					$project: {
						amount: '$payment.debt',
						days: { $divide: [{ $subtract: [now, '$saleDate'] }, 1000 * 60 * 60 * 24] }
					}
				},
				{
					$group: {
						_id: {
							$cond: [
								{ $lte: ['$days', 30] }, '0-30',
								{ $cond: [{ $lte: ['$days', 60] }, '31-60', { $cond: [{ $lte: ['$days', 90] }, '61-90', '90+'] }] }
							]
						},
						total: { $sum: '$amount' }
					}
				}
			])
		]);

		const agingMap = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
		saleAging.forEach(bucket => {
			agingMap[bucket._id] = bucket.total;
		});

		const debtAging = Object.entries(agingMap).map(([range, value]) => ({ range, value }));

		// 3. Top Debtors
		const topDebtorsRaw = await ClientSalesSummary.find({ superUser, 'payment.debt': { $gt: 0 } })
			.sort({ 'payment.debt': -1 })
			.limit(5)
			.populate('business', 'legalName alias ownerName')
			.lean();

		const topDebtors = topDebtorsRaw.map(d => ({
			name: d.business?.legalName || d.business?.alias || d.business?.ownerName || 'S/N',
			value: d.payment.debt
		}));

		// 4. Debt Evolution (Last 365 Days)
		const yearAgo = new Date();
		yearAgo.setDate(yearAgo.getDate() - 364);
		yearAgo.setHours(0, 0, 0, 0);

		// 4.2. New Debt (Daily Creation)
		const newDebtDaily = await Sale.aggregate([
			{
				$match: {
					superUser,
					state: true,
					saleDate: { $gte: yearAgo }
				}
			},
			{
				$group: {
					_id: {
						y: { $year: '$saleDate' },
						m: { $month: '$saleDate' },
						d: { $dayOfMonth: '$saleDate' }
					},
					debt: { $sum: '$payment.debt' }
				}
			}
		]);

		// 4.3. Debt Payments (Daily Recovery)
		const { Payment } = require('../models');
		const debtPaymentsDaily = await Payment.aggregate([
			{
				$match: {
					superUser,
					state: true,
					date: { $gte: yearAgo },
					flowType: 'DEBT_PAYMENT'
				}
			},
			{
				$group: {
					_id: {
						y: { $year: '$date' },
						m: { $month: '$date' },
						d: { $dayOfMonth: '$date' }
					},
					recovered: { $sum: '$amount' }
				}
			}
		]);

		// 4.4. Merge and Calculate Time Series
		const historyMap = {};
		for (let i = 0; i < 365; i++) {
			const d = new Date(yearAgo);
			d.setDate(d.getDate() + i);
			const key = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
			historyMap[key] = {
				date: d,
				displayDate: `${d.getDate()}/${d.getMonth() + 1}`,
				netChange: 0
			};
		}

		newDebtDaily.forEach(item => {
			const key = `${item._id.y}-${item._id.m}-${item._id.d}`;
			if (historyMap[key]) historyMap[key].netChange += item.debt;
		});

		debtPaymentsDaily.forEach(item => {
			const key = `${item._id.y}-${item._id.m}-${item._id.d}`;
			if (historyMap[key]) historyMap[key].netChange -= item.recovered;
		});

		// 4.5. Accumulated Calculation (Backwards from current total)
		let runningDebt = debtSummary.totalDebt;
		const sortedKeys = Object.keys(historyMap).sort((a,b) => new Date(b) - new Date(a));
		
		// Map from Newest to Oldest to find values, then reverse for display
		const timeline = [];
		for (const key of sortedKeys) {
			timeline.push({
				date: historyMap[key].displayDate,
				value: Math.max(0, runningDebt)
			});
			runningDebt -= historyMap[key].netChange;
		}

		res.json({
			ok: true,
			data: {
				summary: debtSummary,
				debtAging,
				topDebtors,
				debtHistory: timeline.reverse()
			}
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ ok: false, msg: error.message });
	}
};

module.exports = {
	postSale: postSale2,
	getSales,
	getSale,
	putSale,
	deleteSale,
	getBusinessSalesStats,
	getDashboardStats,
	getCommercialStats,
	getFinanceStats,
    getBusinessTimeline,
    getBusinessDebtTimeline
};
