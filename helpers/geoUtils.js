/**
 * Checks if a point is inside a polygon using the Ray-Casting algorithm.
 * @param {Object} point - { lat, lng }
 * @param {Array} polygon - [{ lat, lng }, ...]
 * @returns {boolean}
 */
const isPointInPolygon = (point, polygon) => {
	let x = point.lat,
		y = point.lng;
	let inside = false;

	// Ray casting algorithm
	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		let xi = polygon[i].lat,
			yi = polygon[i].lng;
		let xj = polygon[j].lat,
			yj = polygon[j].lng;

		let intersect =
			yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;

		if (intersect) inside = !inside;
	}

	return inside;
};

module.exports = {
	isPointInPolygon,
};
