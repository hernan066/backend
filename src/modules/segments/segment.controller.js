const SegmentService = require('./segment.service');

exports.createSegment = async (req, res) => {
	try {
		const data = { ...req.body, superUser: req.tenant._id };
		const segment = await SegmentService.createSegment(data);
		res.status(201).json(segment);
	} catch (error) {
		res.status(400).json({ message: error.message });
	}
};

exports.getSegments = async (req, res) => {
	try {
		const segments = await SegmentService.getSegments(req.tenant._id);
		res.json(segments);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getSegmentById = async (req, res) => {
	try {
		const segment = await SegmentService.getSegmentById(
			req.params.id,
			req.tenant._id
		);
		if (!segment) return res.status(404).json({ message: 'Segment not found' });
		res.json(segment);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.getSegmentBusinesses = async (req, res) => {
	try {
		const businesses = await SegmentService.getBusinessesInSegment(
			req.params.id,
			req.tenant._id
		);
		res.json(businesses);
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};

exports.updateSegment = async (req, res) => {
	try {
		const segment = await SegmentService.updateSegment(
			req.params.id,
			req.body,
			req.tenant._id
		);
		if (!segment) return res.status(404).json({ message: 'Segment not found' });
		res.json(segment);
	} catch (error) {
		res.status(400).json({ message: error.message });
	}
};

exports.deleteSegment = async (req, res) => {
	try {
		await SegmentService.deleteSegment(req.params.id, req.tenant._id);
		res.json({ message: 'Segment deleted successfully' });
	} catch (error) {
		res.status(500).json({ message: error.message });
	}
};
