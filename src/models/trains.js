//src/models/trains.js. 
import train from "./schemas/trains.js";

export async function getTrainById(id) {
  return train.findOne({ id }).lean();
}

export async function getAllTrains(page = 1, limit = 10) {
  const skip = (page - 1) * limit;

  return train
    .find({})
    .sort({ name: 1 })
    .skip(skip)
    .limit(limit)
    .lean();
}

export async function getTrainsCount() {
  return train.countDocuments();
}