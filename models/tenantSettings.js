const { Schema, model } = require('mongoose');

const TenantSettingsSchema = new Schema(
	{
		superUser: {
			type: Schema.Types.ObjectId,
			ref: 'SuperUser',
			required: true,
			unique: true, // Una sola configuración por tenant
		},
		kpiConfig: {
			healthScoreDays: {
				excellent: { type: Number, default: 30 }, // <= 30 días -> 100%
				good: { type: Number, default: 60 },      // <= 60 días -> 75%
				fair: { type: Number, default: 90 },      // <= 90 días -> 50%
				poor: { type: Number, default: 180 },     // <= 180 días -> 25%
				// > 180 días -> 10%
			},
			potentialScoreAvgTicket: {
				fiveStars: { type: Number, default: 250000 },
				fourStars: { type: Number, default: 100000 },
				threeStars: { type: Number, default: 50000 },
				twoStars: { type: Number, default: 20000 },
				// else 1
			},
		},
	},
	{ timestamps: true }
);

TenantSettingsSchema.methods.toJSON = function () {
	const { __v, ...data } = this.toObject();
	return data;
};

module.exports = model('TenantSettings', TenantSettingsSchema);
