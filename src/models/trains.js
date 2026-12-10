
// src/models/trains.js
import train from "./schemas/trains.js";

// Escape special regex characters supplied by users.
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Build the MongoDB query from the supplied filters.
function buildTrainFilter({ search = "", type = "" } = {}) {
  const filter = {};

  if (search) {
    filter.name = {
      $regex: escapeRegex(search),
      $options: "i",
    };
  }

  if (type) {
    filter.type = {
      $regex: `^${escapeRegex(type)}$`,
      $options: "i",
    };
  }

  return filter;
}

export async function getTrainById(id) {
  return train.findOne({ id }).lean();
}

export async function getAllTrains(
  page = 1,
  limit = 10,
  filters = {}
) {
  const skip = (page - 1) * limit;

  const filter = buildTrainFilter(filters);

  const sortFields = {
    name: "name",
    speed: "maxSpeedKmh",
    capacity: "capacity",
  };

  const sortField = sortFields[filters.sortBy] || "name";
  const sortOrder = filters.sortOrder === "desc" ? -1 : 1;

  return train
    .find(filter)
    .sort({ [sortField]: sortOrder, name: 1 })
    .skip(skip)
    .limit(limit)
    .lean();
}

export async function getTrainsCount(filters = {}) {
  const filter = buildTrainFilter(filters);

  return train.countDocuments(filter);
}
