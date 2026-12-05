import trips from "./schemas/trips.js";

export async function getTripById(id) {
  return trips.findOne({ id }).lean();
}

export async function getAllTrips() {
  return trips.find({}).lean();
}

// One page of trips plus the total number of trips that match the same filter.
// `sort` is a MongoDB sort object (see buildSort), `skip` and `limit` come from
// parsePagination. The filter is passed in so the page and the count always
// describe the same set of trips (Issue 1b adds region, season, and q to it).
export async function getTripsPage({ filter = {}, sort, skip, limit }) {
  const [items, totalItems] = await Promise.all([
    trips.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    trips.countDocuments(filter),
  ]);

  return { items, totalItems };
}
