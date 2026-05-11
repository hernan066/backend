
const mongoose = require('mongoose');
const { Schema, model } = mongoose;

// Minimal Schemas
const BusinessEntitySchema = new Schema({ legalName: String, legacyClientId: Schema.Types.ObjectId, superUser: Schema.Types.ObjectId });
const SaleSchema = new Schema({ tenant: Schema.Types.ObjectId, customer: Schema.Types.ObjectId, saleDate: Date, totals: { amount: Number }, payment: { debt: Number }, code: String, items: Array, state: { type: Boolean, default: true } });
const OrderLegacySchema = new Schema({ superUser: Schema.Types.ObjectId, client: Schema.Types.ObjectId, total: Number, payment: { debt: Number }, createdAt: Date, orderNumber: String, receiptId: String, status: String });
const PaymentSchema = new Schema({ superUser: Schema.Types.ObjectId, customer: Schema.Types.ObjectId, amount: Number, date: Date, method: String, state: Boolean });

const BusinessEntity = mongoose.models.BusinessEntity || model('BusinessEntity', BusinessEntitySchema, 'businessentities');
const Sale = mongoose.models.Sale || model('Sale', SaleSchema, 'sales');
const OrderLegacy = mongoose.models.OrderLegacy || model('OrderLegacy', OrderLegacySchema, 'orderlegacies');
const Payment = mongoose.models.Payment || model('Payment', PaymentSchema, 'payments');

async function test() {
    try {
        await mongoose.connect('mongodb://localhost:27017/chat-botDB');
        const id = '69c2deaefc9a29b343099959';
        const superUser = '654974527ae94fa111479ad5';

        const customer = await BusinessEntity.findById(id).lean();
        if (!customer) {
            console.log('Customer not found');
            return;
        }
        console.log('Customer:', customer.legalName);

        const [sales, legacyOrders, payments] = await Promise.all([
            Sale.find({ customer: new mongoose.Types.ObjectId(id), state: true }).select('totals saleDate payment code items').lean(),
            customer.legacyClientId ? OrderLegacy.find({ client: customer.legacyClientId, superUser: new mongoose.Types.ObjectId(superUser), status: { $nin: ['Cancelado', 'Cancelada', 'cancelled'] } }).select('total payment createdAt orderNumber receiptId').lean() : [],
            Payment.find({ customer: new mongoose.Types.ObjectId(id), superUser: new mongoose.Types.ObjectId(superUser), state: true }).select('amount date method').lean()
        ]);

        console.log(`Found ${sales.length} sales, ${legacyOrders.length} legacy orders, ${payments.length} payments.`);

        const movements = [
            ...sales.map((s) => ({
                type: 'SALE',
                date: s.saleDate,
                debit: s.totals?.amount || 0,
                credit: (s.totals?.amount || 0) - (s.payment?.debt || 0),
            })),
            ...legacyOrders.map((o) => ({
                type: 'LEGACY_ORDER',
                date: o.createdAt,
                debit: o.total || 0,
                credit: (o.total || 0) - (o.payment?.debt || 0)
            })),
            ...payments.map((p) => ({
                type: 'PAYMENT',
                date: p.date,
                debit: 0,
                credit: p.amount,
            })),
        ].sort((a, b) => new Date(a.date) - new Date(b.date));

        let runningBalance = 0;
        const movementsWithBalance = movements.map((m) => {
            runningBalance += m.debit - m.credit;
            return { ...m, balance: runningBalance };
        });

        console.log('Final Balance:', runningBalance);
        if (movementsWithBalance.length > 0) {
            console.log('Last 5 movements (sorted by date ascending):');
            console.log(movementsWithBalance.slice(-5).map(m => ({ date: m.date, type: m.type, debit: m.debit, credit: m.credit, balance: m.balance })));
        }

    } catch (err) {
        console.error(err);
    } finally {
        await mongoose.disconnect();
    }
}

test();
