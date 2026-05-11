const cron = require('node-cron');
const { TenantSettings } = require('../models');
const { updateTenantKpis } = require('../services/kpiService');

const initKpiCronJobs = () => {
    // Se ejecuta todos los días a las 00:00 (Medianoche servidor)
    // Patrón: "Minuto Hora DíaDelMes Mes DíaDeLaSemana"
    cron.schedule('0 0 * * *', async () => {
        console.log('--- [CRON START] Actualización Diaria (00:00) de KPIs ---');
        
        try {
            // Obtenemos todos los configuradores de tenants existentes en el sistema
            const tenanSettingsList = await TenantSettings.find({});

            if (tenanSettingsList.length === 0) {
                console.log('No hay tenants configurados todavía.');
                return;
            }

            console.log(`Se detectaron ${tenanSettingsList.length} tenants para automatizar.`);

            // Lanzamos en serie (o asíncronamente en bloque) los calculos para cada cliente
            for (const tenantSetting of tenanSettingsList) {
                const superUserObjId = tenantSetting.superUser;
                // Dispara el worker que diseñamos
                updateTenantKpis(superUserObjId).catch(err => {
                    console.error(`Error en worker automático para tenant ${superUserObjId}`, err);
                });
            }

            console.log('--- [CRON DISPATCHED] Todos los workers han sido alistados ---');

        } catch (error) {
            console.error('Error maestro en cronjob de KPIs:', error);
        }
    });

    console.log('[CRON] Jobs de KPIs montados exitosamente.');
}

module.exports = {
    initKpiCronJobs
};
