import {
  countTripReferences,
  deleteTrip,
  getTripById as findTripById,
  getTripsPage as findTripsPage,
  insertTrip,
  updateTrip,
} from "../models/trips.js";
import {
  buildPagination,
  buildSort,
  escapeRegex,
  parseEnumValue,
  parsePagination,
  parseSearchText,
} from "../includes/query-params.js";
import {
  TRIP_REGIONS,
  TRIP_SEASONS,
  validateTripInput,
} from "../includes/trip-validation.js";

// Fields a client may sort the trip list by. Anything else is a 400.
const TRIP_SORT_FIELDS = ["name", "region", "distance", "bestSeason"];

// Values the region and season filters accept. They now live in trip-validation.js,
// next to the write-route rules, and are re-exported here so imports keep working.
export { TRIP_REGIONS, TRIP_SEASONS };


export async function getTripById(req, res) {
  try {
    const trip = await findTripById(req.params.id);

    if (!trip) {
      return res.status(404).json({ error: "Trip not found" });
    }

    return res.status(200).json(trip);
  } catch (error) {
    console.error("Error fetching trip:", error);
    return res.status(500).json({ error: "Failed to fetch trip" });
  }
}

export async function getAllTrips(req, res) {
  const parsed = parsePagination(req.query, {
    allowedSortFields: TRIP_SORT_FIELDS,
    defaultSort: "name",
  });

  if (!parsed.ok) {
    return res.status(400).json(parsed.body);
  }

  const { page, limit, skip, sort, order } = parsed.value;

  const region = parseEnumValue(req.query.region, TRIP_REGIONS, "region");
  if (!region.ok) {
    return res.status(400).json(region.body);
  }

  const season = parseEnumValue(req.query.season, TRIP_SEASONS, "season");
  if (!season.ok) {
    return res.status(400).json(season.body);
  }

  const search = parseSearchText(req.query.q, "q");
  if (!search.ok) {
    return res.status(400).json(search.body);
  }

  // Only filters the client sent are added. The same filter is used for the page of
  // trips and for the total count, so totalItems always matches what is being paged.
  const filter = {};
  if (region.value) {
    filter.region = region.value;
  }
  if (season.value) {
    filter.bestSeason = season.value;
  }
  if (search.value) {
    // A case-insensitive "contains" match. The text is escaped first, so characters
    // such as "." or "(" are searched for literally and cannot change the pattern.
    const pattern = new RegExp(escapeRegex(search.value), "i");
    filter.$or = [{ name: pattern }, { description: pattern }];
  }

  // The filters that were applied, echoed back so the client can show them.
  const query = { sort, order };
  if (region.value) {
    query.region = region.value;
  }
  if (season.value) {
    query.season = season.value;
  }
  if (search.value) {
    query.q = search.value;
  }

  try {
    const { items, totalItems } = await findTripsPage({
      filter,
      // "id" is the tiebreaker, so trips with equal values keep a stable order.
      sort: buildSort(sort, order, "id"),
      skip,
      limit,
    });

    return res.status(200).json({
      data: items,
      pagination: buildPagination({ page, limit, totalItems }),
      query,
    });
  } catch (error) {
    console.error("Error fetching trips:", error);
    return res.status(500).json({ error: "Failed to fetch trips" });
  }
}

// Create a trip (admin only). Responds 201 with the saved trip.
export async function createTrip(req, res) {
  const parsed = validateTripInput(req.body);

  if (!parsed.ok) {
    return res.status(400).json(parsed.body);
  }

  try {
    if (await findTripById(parsed.value.id)) {
      return res
        .status(409)
        .json({ error: "A trip with this id already exists", field: "id" });
    }

    const trip = await insertTrip(parsed.value);

    return res.status(201).location(`/api/trips/${trip.id}`).json(trip);
  } catch (error) {
    // Two requests with the same id can pass the check above together. If the database
    // has a unique index on id, the second one fails here.
    if (error.code === 11000) {
      return res
        .status(409)
        .json({ error: "A trip with this id already exists", field: "id" });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({ error: "Invalid trip information" });
    }

    console.error("Error creating trip:", error);
    return res.status(500).json({ error: "Failed to create trip" });
  }
}

// Change fields of a trip (admin only). Send only the fields to change. The id cannot
// be changed. Responds 200 with the updated trip.
export async function updateTripById(req, res) {
  try {
    const { id } = req.params;

    if (!(await findTripById(id))) {
      return res.status(404).json({ error: "Trip not found" });
    }

    const parsed = validateTripInput(req.body, { partial: true, currentId: id });

    if (!parsed.ok) {
      return res.status(400).json(parsed.body);
    }

    const updated = await updateTrip(id, parsed.value);

    // The trip could have been deleted between the check above and the update.
    if (!updated) {
      return res.status(404).json({ error: "Trip not found" });
    }

    return res.status(200).json(updated);
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ error: "Invalid trip information" });
    }

    console.error("Error updating trip:", error);
    return res.status(500).json({ error: "Failed to update trip" });
  }
}

// Delete a trip (admin only). A trip that still has schedules or bookings is not
// deleted (409), so those records never point at a missing trip. Responds 204 on success.
export async function deleteTripById(req, res) {
  try {
    const { id } = req.params;

    if (!(await findTripById(id))) {
      return res.status(404).json({ error: "Trip not found" });
    }

    const references = await countTripReferences(id);

    if (references.schedules > 0 || references.bookings > 0) {
      return res.status(409).json({
        error: "Trip cannot be deleted while schedules or bookings use it",
        ...references,
      });
    }

    await deleteTrip(id);

    return res.status(204).send();
  } catch (error) {
    console.error("Error deleting trip:", error);
    return res.status(500).json({ error: "Failed to delete trip" });
  }
}

export function tripListPage(req, res) {
  return res.render("trips/list", {
    title: "Scenic Train Trips",
    regions: TRIP_REGIONS,
    seasons: TRIP_SEASONS,
  });
}

export async function tripDetailsPage(req, res, next) {
  try {
    const { tripId } = req.params;
    const details = await findTripById(tripId);

    if (!details) {
      const error = new Error("Trip Not Found");
      error.status = 404;
      return next(error);
    }

    return res.render("trips/details", {
      title: "Trip Details",
      details,
    });
  } catch (error) {
    return next(error);
  }
}

