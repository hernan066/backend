const AssignmentService = require('./assignment.service');

exports.createAssignment = async (req, res) => {
	try {
		const data = { ...req.body, superUser: req.tenant._id };
		const assignment = await AssignmentService.createAssignment(data);
		res.status(201).json(assignment);
	} catch (error) {
		res.status(400).json({ message: error.message });
	}
};

exports.getAssignments = async (req, res) => {
	try {
		const filters = { ...req.query, superUser: req.tenant._id };
		const assignments = await AssignmentService.getAssignments(filters);
		res.json(assignments);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.deleteAssignment = async (req, res) => {
	try {
		await AssignmentService.deleteAssignment(req.params.id, req.tenant._id);
		res.json({ message: 'Assignment deleted successfully' });
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.reassign = async (req, res) => {
	try {
		const { fromUser, toUser } = req.body;
		if (!fromUser || !toUser) {
			return res
				.status(400)
				.json({ message: 'fromUser and toUser are required' });
		}
		const result = await AssignmentService.reassignAll(
			fromUser,
			toUser,
			req.tenant._id
		);
		res.json({
			message: 'Reassignment complete',
			modifiedCount: result.modifiedCount,
		});
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};
