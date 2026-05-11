require('dotenv').config({ path: __dirname + '/../.env' });
const mongoose = require('mongoose');
const { dbConnection } = require('../database/config');
const { Payment, ClientSalesSummary, BusinessEntity } = require('../models');
const PaymentService = require('../services/payment.service');

const testAdjustment = async () => {
    try {
        await dbConnection();
        console.log('--- Probando Registro de Ajuste de Sistema ---');

        // 1. Buscar un cliente de prueba
        const customer = await BusinessEntity.findOne({ superUser: { $exists: true } });
        if (!customer) throw new Error('No se encontró un cliente para la prueba');

        console.log(`Cliente seleccionado: ${customer.legalName} (${customer._id})`);

        // 2. Obtener estado inicial del summary
        let summary = await ClientSalesSummary.findOne({ business: customer._id });
        if (!summary) {
            console.log('Creando un summary de prueba...');
            summary = new ClientSalesSummary({
                superUser: customer.superUser,
                business: customer._id,
                totalBuy: 10000,
                payment: { cash: 0, transfer: 0, debt: 10000, adjustment: 0 }
            });
            await summary.save();
        }

        const initialDebt = summary.payment.debt;
        const initialAdj = summary.payment.adjustment || 0;
        console.log(`Deuda Inicial: ${initialDebt}, Ajuste Inicial: ${initialAdj}`);

        // 3. Registrar un ajuste
        const adjAmount = 150.50;
        const notes = 'Ajuste de prueba auditable';
        
        console.log(`Registrando ajuste de ${adjAmount}...`);
        
        const payment = await PaymentService.registerPayment({
            amount: adjAmount,
            method: 'ADJUSTMENT',
            flowType: 'DEBT_PAYMENT',
            customerId: customer._id,
            receivedBy: summary.superUser, // Simular un receptor
            superUser: customer.superUser,
            notes
        });

        console.log('Pago de ajuste creado:', payment._id);
        console.log('Notas guardadas:', payment.notes);

        // 4. Verificar summary actualizado
        const updatedSummary = await ClientSalesSummary.findOne({ business: customer._id });
        console.log(`Nueva Deuda: ${updatedSummary.payment.debt} (Esperado: ${initialDebt - adjAmount})`);
        console.log(`Nuevo Ajuste: ${updatedSummary.payment.adjustment} (Esperado: ${initialAdj + adjAmount})`);

        if (payment.notes === notes && updatedSummary.payment.debt === (initialDebt - adjAmount)) {
            console.log('✅ PRUEBA EXITOSA');
        } else {
            console.error('❌ PRUEBA FALLIDA: Los valores no coinciden');
        }

    } catch (error) {
        console.error('Error en la prueba:', error);
    } finally {
        process.exit(0);
    }
};

testAdjustment();
