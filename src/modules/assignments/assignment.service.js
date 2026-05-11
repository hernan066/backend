const { Assignment } = require('../../../models');

class AssignmentService {
	async createAssignment(data) {
		const assignment = new Assignment(data);
		return await assignment.save();
	}

	async getAssignments({ business, user, role, superUser }) {
		const query = { superUser };
		if (business) query.business = business;
		if (user) query.user = user;
		if (role) query.role = role;

		return await Assignment.find(query)
			.populate('business', 'legalName')
			.populate('user', 'name lastName');
	}

	async getWorkload(superUser) {
		// This is also in Analytics but keeping it here for operational use
		return await Assignment.aggregate([
			{ $match: { superUser } },
			{ $group: { _id: '$user', count: { $sum: 1 } } },
		]);
	}

	async deleteAssignment(id, superUser) {
		return await Assignment.findOneAndDelete({ _id: id, superUser });
	}

	async reassignAll(fromUserId, toUserId, superUser) {
		return await Assignment.updateMany(
			{ user: fromUserId, superUser },
			{ user: toUserId }
		);
	}
}

module.exports = new AssignmentService();
