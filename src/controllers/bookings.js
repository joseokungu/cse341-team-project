import {
  getBookingsPage,
  createBooking,
  getBookingById as findBookingById,
  updateBooking,
  deleteBooking,
} from "../models/bookings.js";

import {
  parsePagination,
  buildSort,
  buildPagination,
  parseEnumValue,
  parseDateValue,
} from "../includes/query-params.js";

import { getDb } from "../db/connect.js";
import { generateConfirmationCode } from "../includes/helpers.js";


 // Retrieve paginated and filtered bookings based on user permissions.
export async function getAllBookings(req, res) {
  try {
    const result = parsePagination(req.query, {
      allowedSortFields: [
        "createdAt",
        "ticketClass",
        "selectedDay",
        "id",
      ],
      defaultSort: "createdAt",
      defaultOrder: "desc",
      defaultLimit: 10,
      maxLimit: 50,
    });

    if (!result.ok) {
      return res.status(400).json(result.body);
    }

    const { page, limit, skip, sort, order } = result.value;

    // Validate ticket class.
    const ticketClassResult = parseEnumValue(
      req.query.ticketClass,
      ["standard", "premium", "first"],
      "ticketClass"
    );

    if (!ticketClassResult.ok) {
      return res.status(400).json(ticketClassResult.body);
    }

    // Validate the starting date.
    const createdAfterResult = parseDateValue(
      req.query.createdAfter,
      "createdAfter"
    );

    if (!createdAfterResult.ok) {
      return res.status(400).json(createdAfterResult.body);
    }

    // Validate the ending date.
    const createdBeforeResult = parseDateValue(
      req.query.createdBefore,
      "createdBefore"
    );

    if (!createdBeforeResult.ok) {
      return res.status(400).json(createdBeforeResult.body);
    }

    const ticketClass = ticketClassResult.value;
    const createdAfter = createdAfterResult.value;
    const createdBefore = createdBeforeResult.value;

    // Reject inverted date ranges.
    if (
      createdAfter &&
      createdBefore &&
      createdAfter > createdBefore
    ) {
      return res.status(400).json({
        error: "createdAfter must not be later than createdBefore",
        field: "createdAfter",
      });
    }

    const filters = [];
    const appliedQuery = { sort, order };

    // Preserve existing role-based permissions.
    if (req.user.role !== "admin") {
      filters.push({
        "passengers.email": req.user.email.toLowerCase(),
      });
    }

    // Apply ticket class filtering.
    if (ticketClass !== undefined) {
      filters.push({ ticketClass });
      appliedQuery.ticketClass = ticketClass;
    }

    // Apply inclusive UTC date filtering.
    if (createdAfter || createdBefore) {
      const dateFilter = {};

      if (createdAfter) {
        dateFilter.$gte = createdAfter;
        appliedQuery.createdAfter =
          createdAfter.toISOString().slice(0, 10);
      }

      if (createdBefore) {
        const nextDay = new Date(createdBefore);
        nextDay.setUTCDate(nextDay.getUTCDate() + 1);

        dateFilter.$lt = nextDay;
        appliedQuery.createdBefore =
          createdBefore.toISOString().slice(0, 10);
      }

      filters.push({ createdAt: dateFilter });
    }

    // Combine all filters with the permission restrictions.
    const filter = filters.length > 0
      ? { $and: filters }
      : {};

    const sortOptions = buildSort(sort, order, "id");

    const { data, totalItems } = await getBookingsPage(filter, {
      skip,
      limit,
      sort: sortOptions,
    });

    return res.status(200).json({
      data,
      pagination: buildPagination({
        page,
        limit,
        totalItems,
      }),
      query: appliedQuery,
    });
  } catch (error) {
    console.error("Error fetching bookings:", error);

    return res.status(500).json({
      error: "Failed to fetch bookings",
    });
  }
}

// Retrieve a single booking after checking the user's permissions.
export async function getBookingById(req, res) {
  try {
    const { id } = req.params;
    const booking = await findBookingById(id);

    if (!booking) {
      return res.status(404).json({
        error: "Booking not found",
      });
    }

    const isAdmin = req.user.role === "admin";
    const userEmail = req.user.email?.toLowerCase();

    const isPassenger = booking.passengers.some(
      (passenger) =>
        passenger.email?.toLowerCase() === userEmail
    );

    if (!isAdmin && !isPassenger) {
      return res.status(403).json({
        error: "Forbidden",
      });
    }

    return res.status(200).json(booking);
  } catch (error) {
    console.error("Error fetching booking:", error);

    return res.status(500).json({
      error: "Failed to fetch booking",
    });
  }
}

// Update a booking after checking the user's permissions.
export async function updateBookingById(req, res) {
  try {
    const { id } = req.params;
    const existingBooking = await findBookingById(id);

    if (!existingBooking) {
      return res.status(404).json({ error: "Booking not found" });
    }

    const isAdmin = req.user.role === "admin";
    const userEmail = req.user.email?.toLowerCase();

    const isPassenger = existingBooking.passengers.some(
      (passenger) => passenger.email?.toLowerCase() === userEmail
    );

    if (!isAdmin && !isPassenger) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const body = req.body;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Invalid booking information" });
    }

    const allowedFields = ["ticketClass", "selectedDay", "passengers"];
    const submittedFields = Object.keys(body);

    if (
      submittedFields.length === 0 ||
      submittedFields.some((field) => !allowedFields.includes(field))
    ) {
      return res.status(400).json({ error: "Invalid booking information" });
    }

    if (
      ("ticketClass" in body && typeof body.ticketClass !== "string") ||
      ("selectedDay" in body && typeof body.selectedDay !== "string") ||
      ("passengers" in body &&
        (!Array.isArray(body.passengers) ||
          body.passengers.length < 1 ||
          body.passengers.length > 8 ||
          body.passengers.some(
            (passenger) =>
              !passenger ||
              typeof passenger !== "object" ||
              Array.isArray(passenger) ||
              ["firstName", "lastName", "email", "phone"].some(
                (field) => typeof passenger[field] !== "string"
              )
          )))
    ) {
      return res.status(400).json({ error: "Invalid booking information" });
    }

    const updatedBooking = await updateBooking(id, body);

    return res.status(200).json(updatedBooking);
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ error: "Invalid booking information" });
    }

    console.error("Error updating booking:", error);
    return res.status(500).json({ error: "Failed to update booking" });
  }
}


// Delete a booking after checking the user's permissions.
export async function deleteBookingById(req, res) {
  try {
    const { id } = req.params;
    const existingBooking = await findBookingById(id);

    if (!existingBooking) {
      return res.status(404).json({ error: "Booking not found" });
    }

    const isAdmin = req.user.role === "admin";
    const userEmail = req.user.email?.toLowerCase();

    const isPassenger = existingBooking.passengers.some(
      (passenger) => passenger.email?.toLowerCase() === userEmail
    );

    if (!isAdmin && !isPassenger) {
      return res.status(403).json({ error: "Forbidden" });
    }

    await deleteBooking(id);

    return res.status(204).send();
  } catch (error) {
    console.error("Error deleting booking:", error);
    return res.status(500).json({ error: "Failed to delete booking" });
  }
}

// Display the bookings administration page.
export function bookingsAdminPage(req, res) {
  return res.render("bookings", {
    title: "Bookings Administration",
  });
}

// Display the booking form for a selected schedule.
export async function bookingPage(req, res) {
  const { scheduleId } = req.params;

  const db = getDb();

  const schedule = await db
    .collection("schedules")
    .findOne({ id: Number(scheduleId) });

  if (!schedule) {
    return res.status(404).send("Schedule not found");
  }

  const trip = await db.collection("trips").findOne({ id: schedule.tripId });

  if (!trip) {
    return res.status(404).send("Trip not found");
  }

  const ticketClasses = await db.collection("ticketClasses").find({}).toArray();

  const ticketOptions = ticketClasses.map((ticketClass) => ({
    class: ticketClass.class,
    name: ticketClass.name,
    price: trip.distance * ticketClass.pricePerKm,
    amenities: ticketClass.amenities,
    description: ticketClass.description,
  }));

  return res.render("trips/book", {
    title: "Book Trip",
    schedule,
    ticketOptions,
  });
}

// Process the submitted booking form and save the booking.
export async function processBookingRequest(req, res, next) {
  try {
    const bookingData = {
      ...req.body,
      id: generateConfirmationCode(),
    };

    const booking = await createBooking(bookingData);

    return res.redirect(`/trips/confirmation/${booking.id}`);
  } catch (error) {
    // Invalid booking data should return a client error.
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({
        error: "Invalid booking information",
      });
    }

    // Pass unexpected errors to the application error handler.
    return next(error);
  }
}

// Display the confirmation page for a specific booking.
export async function bookingConfirmationPage(req, res) {
  const { confirmationId } = req.params;

  const confirmation = await findBookingById(confirmationId);

  if (!confirmation) {
    return res.status(404).send("Booking not found");
  }

  return res.render("trips/confirm", {
    title: "Trip Confirmation",
    confirmation,
  });
}
