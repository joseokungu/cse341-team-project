import trips from "./schemas/trips.js";
import schedules from "./schemas/schedules.js";
import bookings from "./schemas/bookings.js";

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

// Create a trip. The caller has already validated the fields and checked that no trip
// with the same id exists. Returns the saved trip as a plain object.
export async function insertTrip(tripData) {
  const created = await trips.create(tripData);
  return created.toObject();
}

// Change some fields of a trip. Returns the updated trip, or null when there is no trip
// with that id. The id is never in `fields` (validateTripInput does not return it for
// an update), so a trip keeps its id.
export async function updateTrip(id, fields) {
  return trips
    .findOneAndUpdate(
      { id },
      { $set: fields },
      { returnDocument: "after", runValidators: true }
    )
    .lean();
}

// Delete a trip. Returns the deleted trip, or null when there is no trip with that id.
export async function deleteTrip(id) {
  return trips.findOneAndDelete({ id }).lean();
}

// How many schedules and bookings point at a trip. A trip that is still used cannot be
// deleted, because those records would be left pointing at a trip that no longer exists.
export async function countTripReferences(id) {
  const [scheduleCount, bookingCount] = await Promise.all([
    schedules.countDocuments({ tripId: id }),
    bookings.countDocuments({ tripId: id }),
  ]);

  return { schedules: scheduleCount, bookings: bookingCount };
}
