const { BusinessSegment, BusinessEntity } = require('../../../models');

class SegmentService {
	async createSegment(data) {
		const segment = new BusinessSegment(data);
		return await segment.save();
	}

	async getSegments(superUser) {
		return await BusinessSegment.find({ superUser });
	}

	async getSegmentById(id, superUser) {
		return await BusinessSegment.findOne({ _id: id, superUser });
	}

	async updateSegment(id, data, superUser) {
		return await BusinessSegment.findOneAndUpdate(
			{ _id: id, superUser },
			data,
			{ new: true }
		);
	}

	async deleteSegment(id, superUser) {
		return await BusinessSegment.findOneAndDelete({ _id: id, superUser });
	}

	/**
	 * Matches businesses based on segment criteria
	 * Criteria is expected to be a MongoDB query object
	 */
	async getBusinessesInSegment(segmentId, superUser) {
		const segment = await this.getSegmentById(segmentId, superUser);
		if (!segment) throw new Error('Segment not found');

		const query = {
			...segment.criteria,
			superUser,
			state: true,
		};

		return await BusinessEntity.find(query).select(
			'legalName lifecycleStage healthScore'
		);
	}
}

module.exports = new SegmentService();
