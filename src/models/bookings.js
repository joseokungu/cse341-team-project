import booking from "./schemas/bookings.js";

// Create and save a new booking.
export async function createBooking(bookingData) {
  const newBooking = new booking(bookingData);
  return newBooking.save();
}

// Retrieve all bookings.
export async function getAllBookings() {
  return booking.find({}).lean();
}

// Retrieve bookings associated with a passenger's email.
export async function getBookingsByPassengerEmail(email) {
  return booking.find({
    "passengers.email": email.toLowerCase(),
  }).lean();
}

// Update an existing booking.
export async function updateBooking(id, fields) {
  return booking.findOneAndUpdate(
    { id },
    fields,
    {
      returnDocument: "after",
      runValidators: true,
    }
  ).lean();
}

// Delete an existing booking.
export async function deleteBooking(id) {
  return booking.findOneAndDelete({ id }).lean();
}

// Retrieve one booking using its unique ID.
export async function getBookingById(id) {
  return booking.findOne({ id }).lean();
}

// Retrieve a page of bookings and count matching records.
export async function getBookingsPage(filter, { skip, limit, sort }) {
  const [data, totalItems] = await Promise.all([
    booking.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    booking.countDocuments(filter),
  ]);

  return { data, totalItems };
}