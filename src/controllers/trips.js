import {
  getTripById as findTripById,
  getTripsPage as findTripsPage,
} from "../models/trips.js";
import {
  buildPagination,
  buildSort,
  parsePagination,
} from "../includes/query-params.js";

// Fields a client may sort the trip list by. Anything else is a 400.
const TRIP_SORT_FIELDS = ["name", "region", "distance", "bestSeason"];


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

  try {
    const { items, totalItems } = await findTripsPage({
      filter: {},
      // "id" is the tiebreaker, so trips with equal values keep a stable order.
      sort: buildSort(sort, order, "id"),
      skip,
      limit,
    });

    return res.status(200).json({
      data: items,
      pagination: buildPagination({ page, limit, totalItems }),
      query: { sort, order },
    });
  } catch (error) {
    console.error("Error fetching trips:", error);
    return res.status(500).json({ error: "Failed to fetch trips" });
  }
}

export function tripListPage(req, res) {
  return res.render("trips/list", { title: "Scenic Train Trips" });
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

