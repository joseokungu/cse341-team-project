
import schedule from "./schemas/schedules.js";
import { getTripById } from "./trips.js";

export async function getSchedulesByTripId(tripId, month) {
  if (month !== undefined) {
    const trip = await getTripById(tripId);

    if (!trip || !trip.operatingMonths.includes(month)) {
      return [];
    }
  }

  return schedule.find({ tripId }).lean();
}

export async function getAllSchedules() {
  return schedule.find({}).lean();
}

export async function getScheduleById(id) {
  const scheduleId = Number(id);

  if (!Number.isInteger(scheduleId) || scheduleId < 1) {
    return null;
  }

  return schedule.findOne({ id: scheduleId }).lean();
}