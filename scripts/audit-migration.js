require('dotenv').config({ path: __dirname + '/../.env' });
const fs = require('fs');
const mongoose = require('mongoose');
const { dbConnection } = require('../database/config');
const {
	OrderLegacy,
	BusinessEntity,
	Payment,
	ClientSalesSummary,
} = require('../models');

const auditMigration = async () => {
    console.log('--- Iniciando Auditoria de Migración ---');
    try {
        await dbConnection();

        // 1. Obtener todos los BusinessEntity con legacyClientId
        const clients = await BusinessEntity.find({ legacyClientId: { $exists: true, $ne: null } });
        console.log(`Clientes a auditar: ${clients.length}`);

        const report = [];
        let totalDiscrepancies = 0;

        for (let i = 0; i < clients.length; i++) {
            const business = clients[i];
            
            if (i % 100 === 0) {
                console.log(`Progreso: ${Math.round((i / clients.length) * 100)}% (${i}/${clients.length})...`);
            }

            // A. Sumar de OrderLegacy
            const legacyOrders = await OrderLegacy.find({ client: business.legacyClientId, state: true, status: "Entregado" });
            
            const legacyData = {
                totalBuy: 0,
                cash: 0,
                transfer: 0,
                debt: 0,
                totalPaid: 0
            };

            legacyOrders.forEach(o => {
                legacyData.totalBuy += (o.total || 0);
                legacyData.cash += (o.payment?.cash || 0);
                legacyData.transfer += (o.payment?.transfer || 0);
                legacyData.debt += (o.payment?.debt || 0);
            });
            legacyData.totalPaid = legacyData.cash + legacyData.transfer;

            // B. Sumar de Payments (Módulo actual)
            const systemPayments = await Payment.find({ customer: business._id, flowType: 'ORDER_PAYMENT', state: true });
            
            const systemData = {
                cash: 0,
                transfer: 0,
                totalPaid: 0
            };

            systemPayments.forEach(p => {
                if (p.method === 'TRANSFER') systemData.transfer += p.amount;
                else systemData.cash += p.amount;
            });
            systemData.totalPaid = systemData.cash + systemData.transfer;

            // C. Obtener ClientSalesSummary
            const summary = await ClientSalesSummary.findOne({ business: business._id });
            const summaryDebt = summary?.payment?.debt || 0;

            // D. Calcular Discrepancias
            // Redondeamos a 2 decimales para evitar errores de precisión de punto flotante
            const diffPaid = Math.abs(legacyData.totalPaid - systemData.totalPaid);
            const diffDebt = Math.abs(legacyData.debt - summaryDebt);

            const hasDiscrepancy = diffPaid > 0.01 || diffDebt > 0.01;

            if (hasDiscrepancy) {
                totalDiscrepancies++;
            }

            report.push({
                clientIdAtSystem: business._id,
                legacyClientId: business.legacyClientId,
                name: business.legalName,
                legacy: {
                    ordersCount: legacyOrders.length,
                    totalBuy: parseFloat(legacyData.totalBuy.toFixed(2)),
                    payments: parseFloat(legacyData.totalPaid.toFixed(2)),
                    debt: parseFloat(legacyData.debt.toFixed(2))
                },
                system: {
                    paymentsCount: systemPayments.length,
                    paymentsSum: parseFloat(systemData.totalPaid.toFixed(2)),
                    summaryDebt: parseFloat(summaryDebt.toFixed(2))
                },
                discrepancies: {
                    found: hasDiscrepancy,
                    paidDiff: parseFloat(diffPaid.toFixed(2)),
                    debtDiff: parseFloat(diffDebt.toFixed(2))
                }
            });
        }

        // 2. Guardar reporte
        const outputFilename = 'migration_audit_report.json';
        fs.writeFileSync(outputFilename, JSON.stringify(report, null, 2));

        console.log('\n--- Auditoría Finalizada ---');
        console.log(`Total Clientes Auditados: ${clients.length}`);
        console.log(`Total Discrepacias Encontradas: ${totalDiscrepancies}`);
        console.log(`Reporte guardado en: ${outputFilename}`);

    } catch (error) {
        console.error('Error durante la auditoría:', error);
    } finally {
        process.exit(0);
    }
};

auditMigration();
