import {
  getTripById as findTripById,
  getTripsPage as findTripsPage,
} from "../models/trips.js";
import {
  buildPagination,
  buildSort,
  escapeRegex,
  parseEnumValue,
  parsePagination,
  parseSearchText,
} from "../includes/query-params.js";

// Fields a client may sort the trip list by. Anything else is a 400.
const TRIP_SORT_FIELDS = ["name", "region", "distance", "bestSeason"];

// Values the region and season filters accept. These match the trips data and are
// also used to build the dropdowns on the trip list page, so both always agree.
export const TRIP_REGIONS = ["central", "hokkaido", "kansai", "northern"];
export const TRIP_SEASONS = ["spring", "summer", "autumn", "winter"];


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

