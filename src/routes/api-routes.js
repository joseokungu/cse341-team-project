// Routes that return JSON. Every route here has an OpenAPI comment, which
// `npm run swagger` turns into swagger.json for the /api-docs page.
//
// Foundation change: this is a new file. /api/trains used to be defined in
// src/routes/router.js and queried the database directly. It now uses the trains
// controller, which returns a plain JSON array.
//
// Pattern for the other feature issues:
//   1. Add a controller function in src/controllers/.
//   2. Add the route below with its OpenAPI comment (document every status code).
//   3. Run `npm run swagger` and commit the regenerated swagger.json.
//
// Route paths here are written in full (for example '/api/trains'), so each path
// matches the one in its OpenAPI comment exactly.
import { Router } from 'express';
import { getAllTrains } from '../controllers/trains.js';
import {
  getAllBookings,
  getBookingById,
  updateBookingById,
  deleteBookingById,
} from '../controllers/bookings.js';
import {
  createTrip,
  deleteTripById,
  getAllTrips,
  getTripById,
  updateTripById,
} from '../controllers/trips.js';
import { requireApiLogin, requireApiRole } from '../middleware/auth.js';
import {
  getAllSchedulesHandler,
  getScheduleByIdHandler,
  getSchedulesForTrip,
  getSchedulesForTripAndMonth,
} from "../controllers/schedules.js";
import {
  getAllUsers,
  getUserById,
  updateUser,
  deleteUser,
} from '../controllers/users.js';

const router = Router()

/**
 * @openapi
 * /api/users:
 *   get:
 *     summary: Get a paginated list of users accessible to the authenticated user
 *     tags:
 *       - Users
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *           default: 10
 *       - in: query
 *         name: sort
 *         schema:
 *           type: string
 *           enum: [username, displayName, email, createdAt]
 *           default: username
 *       - in: query
 *         name: order
 *         schema:
 *           type: string
 *           enum: [asc, desc]
 *           default: asc
 *       - in: query
 *         name: role
 *         description: Filter users by role name
 *         schema:
 *           type: string
 *           enum: [customer, admin]
 *       - in: query
 *         name: q
 *         description: Search by display name, username, or email (case-insensitive)
 *         schema:
 *           type: string
 *           maxLength: 100
 *     responses:
 *       200:
 *         description: Paginated users. Admins receive all users; customers receive only their own account.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       _id:
 *                         type: string
 *                       displayName:
 *                         type: string
 *                       username:
 *                         type: string
 *                       email:
 *                         type: string
 *                       role:
 *                         type: object
 *                         properties:
 *                           name:
 *                             type: string
 *                           description:
 *                             type: string
 *                       createdAt:
 *                         type: string
 *                         format: date-time
 *                 pagination:
 *                   type: object
 *                   properties:
 *                     page:
 *                       type: integer
 *                     limit:
 *                       type: integer
 *                     totalItems:
 *                       type: integer
 *                     totalPages:
 *                       type: integer
 *                     hasNextPage:
 *                       type: boolean
 *                     hasPreviousPage:
 *                       type: boolean
 *                 query:
 *                   type: object
 *                   properties:
 *                     sort:
 *                       type: string
 *                     order:
 *                       type: string
 *                     role:
 *                       type: string
 *                       enum: [customer, admin]
 *                     q:
 *                       type: string
 *                       description: Applied keyword search
 *       400:
 *         description: Invalid pagination, sorting, role, or search parameters
 *       401:
 *         description: Authentication required
 *       500:
 *         description: Failed to fetch users
 */
router.get('/api/users', requireApiLogin(), getAllUsers);

/**
 * @openapi
 * /api/users/{id}:
 *   get:
 *     summary: Get one user by ID
 *     description: Admins can retrieve any user. Customers can retrieve only their own account. Password data is never returned.
 *     tags:
 *       - Users
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: MongoDB ObjectId of the user
 *         schema:
 *           type: string
 *           pattern: '^[a-fA-F0-9]{24}$'
 *           example: 507f1f77bcf86cd799439011
 *     responses:
 *       200:
 *         description: User successfully retrieved
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 _id:
 *                   type: string
 *                 displayName:
 *                   type: string
 *                 username:
 *                   type: string
 *                 email:
 *                   type: string
 *                   format: email
 *                 role:
 *                   type: object
 *                   properties:
 *                     name:
 *                       type: string
 *                     description:
 *                       type: string
 *                 createdAt:
 *                   type: string
 *                   format: date-time
 *       400:
 *         description: Invalid user ID
 *       401:
 *         description: Authentication required
 *       403:
 *         description: The authenticated customer cannot access this user
 *       404:
 *         description: User not found
 *       500:
 *         description: Failed to fetch user
 */
router.get('/api/users/:id', requireApiLogin(), getUserById);

/**
 * @openapi
 * /api/users/{id}:
 *   put:
 *     summary: Update a user account
 *     description: >
 *       Administrators can update any account. Customers can update only
 *       their own account. Only administrators can change a user's role.
 *       Passwords are hashed before storage and password data is never returned.
 *     tags:
 *       - Users
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: MongoDB ObjectId of the user
 *         schema:
 *           type: string
 *           example: 65a123456789abcdef123456
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             minProperties: 1
 *             properties:
 *               displayName:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 100
 *               username:
 *                 type: string
 *                 minLength: 3
 *                 maxLength: 30
 *                 pattern: '^[a-z0-9_]+$'
 *               email:
 *                 type: string
 *                 format: email
 *                 maxLength: 254
 *               password:
 *                 type: string
 *                 minLength: 8
 *                 maxLength: 72
 *                 description: Maximum 72 UTF-8 bytes.
 *               role:
 *                 type: string
 *                 enum: [customer, admin]
 *                 description: Administrators only.
 *             additionalProperties: false
 *     responses:
 *       200:
 *         description: User updated successfully
 *       400:
 *         description: Invalid user ID or user data
 *       401:
 *         description: Authentication required
 *       403:
 *         description: User is not allowed to update this account
 *       404:
 *         description: User not found
 *       409:
 *         description: Email or username already exists
 *       500:
 *         description: Failed to update user
 *   delete:
 *     summary: Delete a user account
 *     description: Users can delete their own account; administrators can delete any account.
 *     tags:
 *       - Users
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: MongoDB ObjectId of the user
 *         schema:
 *           type: string
 *           example: 65a123456789abcdef123456
 *     responses:
 *       204:
 *         description: User deleted successfully
 *       400:
 *         description: Invalid user ID
 *       401:
 *         description: Authentication required
 *       403:
 *         description: A non-administrator tried to delete another user's account
 *       404:
 *         description: User not found
 *       500:
 *         description: Failed to delete user
 */
router.put('/api/users/:id', requireApiLogin(), updateUser);
router.delete('/api/users/:id', requireApiLogin(), deleteUser);

// The comment block below is YAML. Keep the indentation exactly as shown, because
// a wrong indent can silently drop a route from the documentation.

/**
 * @openapi
 * /api/trains:
 *   get:
 *     summary: Get a paginated list of trains
 *     description: >
 *       Returns trains with optional name search, train type filtering,
 *       sorting, and pagination. Search is case-insensitive and matches
 *       part of a train name. Train type filtering is case-insensitive
 *       and matches the complete type. Search and type filters can be
 *       combined. Results are filtered and sorted before pagination.
 *       The default page size is 10 trains.
 *     tags:
 *       - Trains
 *     parameters:
 *       - in: query
 *         name: page
 *         required: false
 *         description: Page number, starting at 1.
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *       - in: query
 *         name: search
 *         required: false
 *         description: Case-insensitive search for part of a train name.
 *         schema:
 *           type: string
 *           example: Series E353
 *       - in: query
 *         name: type
 *         required: false
 *         description: Filter by exact train type (case-insensitive).
 *         schema:
 *           type: string
 *           example: Steam Excursion
 *       - in: query
 *         name: sortBy
 *         required: false
 *         description: Field used to sort the trains.
 *         schema:
 *           type: string
 *           enum: [name, speed, capacity]
 *           default: name
 *       - in: query
 *         name: sortOrder
 *         required: false
 *         description: Sorting direction.
 *         schema:
 *           type: string
 *           enum: [asc, desc]
 *           default: asc
 *     responses:
 *       200:
 *         description: Paginated list of trains and applied query filters.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [trains, pagination, filters]
 *               properties:
 *                 trains:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id:
 *                         type: string
 *                         example: series-e353
 *                       name:
 *                         type: string
 *                         example: Series E353 Limited Express
 *                       operator:
 *                         type: string
 *                       type:
 *                         type: string
 *                         example: Limited Express
 *                       maxSpeedKmh:
 *                         type: number
 *                         example: 130
 *                       capacity:
 *                         type: number
 *                         example: 500
 *                       powerSource:
 *                         type: string
 *                       bestFor:
 *                         type: string
 *                       description:
 *                         type: string
 *                       imageUrl:
 *                         type: string
 *                       imageAlt:
 *                         type: string
 *                 pagination:
 *                   type: object
 *                   required: [currentPage, totalPages, totalTrains, limit]
 *                   properties:
 *                     currentPage:
 *                       type: integer
 *                       example: 1
 *                     totalPages:
 *                       type: integer
 *                       example: 1
 *                     totalTrains:
 *                       type: integer
 *                       example: 4
 *                     limit:
 *                       type: integer
 *                       example: 10
 *                 filters:
 *                   type: object
 *                   required: [search, type, sortBy, sortOrder]
 *                   properties:
 *                     search:
 *                       type: string
 *                       example: Series E353
 *                     type:
 *                       type: string
 *                       example: Limited Express
 *                     sortBy:
 *                       type: string
 *                       enum: [name, speed, capacity]
 *                       example: name
 *                     sortOrder:
 *                       type: string
 *                       enum: [asc, desc]
 *                       example: asc
 *       500:
 *         description: Unexpected server error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */

router.get('/api/trains', getAllTrains);

/**
 * @openapi
 * components:
 *   schemas:
 *     Trip:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           example: alpine-panorama
 *         name:
 *           type: string
 *           example: Alpine Panorama Express
 *         description:
 *           type: string
 *         region:
 *           type: string
 *           example: central
 *         startStation:
 *           type: string
 *           example: nagoya
 *         endStation:
 *           type: string
 *           example: toyama
 *         duration:
 *           type: string
 *           example: 4.5 hours
 *         distance:
 *           type: number
 *           description: Distance in kilometers
 *           example: 180
 *         highlights:
 *           type: array
 *           items:
 *             type: string
 *         bestSeason:
 *           type: string
 *           example: autumn
 *         operatingMonths:
 *           type: array
 *           description: Month numbers, 1 (January) to 12 (December)
 *           items:
 *             type: integer
 *         imageUrl:
 *           type: string
 *           example: /images/routes/alpine-panorama.png
 */

/**
 * @openapi
 * components:
 *   schemas:
 *     TripInput:
 *       type: object
 *       description: >
 *         The fields of a trip that a client may send. The same rules apply to every
 *         field on create and update. Unknown fields are rejected.
 *       properties:
 *         id:
 *           type: string
 *           description: Lowercase letters, numbers and single hyphens (1 to 60 characters)
 *           example: lakeside-limited
 *         name:
 *           type: string
 *           maxLength: 100
 *           example: Lakeside Limited
 *         description:
 *           type: string
 *           maxLength: 1000
 *           example: A slow ride along the lake with mountain views.
 *         region:
 *           type: string
 *           enum: [central, hokkaido, kansai, northern]
 *         startStation:
 *           type: string
 *           maxLength: 50
 *           example: nagoya
 *         endStation:
 *           type: string
 *           maxLength: 50
 *           example: toyama
 *         duration:
 *           type: string
 *           maxLength: 50
 *           example: 3 hours
 *         distance:
 *           type: number
 *           exclusiveMinimum: true
 *           minimum: 0
 *           description: Distance in kilometers
 *           example: 95
 *         highlights:
 *           type: array
 *           maxItems: 10
 *           items:
 *             type: string
 *             maxLength: 100
 *         bestSeason:
 *           type: string
 *           enum: [spring, summer, autumn, winter]
 *         operatingMonths:
 *           type: array
 *           maxItems: 12
 *           description: Month numbers, 1 (January) to 12 (December), without repeats
 *           items:
 *             type: integer
 *             minimum: 1
 *             maximum: 12
 *         imageUrl:
 *           type: string
 *           maxLength: 200
 *           description: A site path (starting with /) or an http(s) address
 *           example: /images/routes/lakeside-limited.png
 */

/**
 * @openapi
 * /api/trips:
 *   get:
 *     summary: Get one page of trips, optionally filtered or searched
 *     description: >
 *       Returns trips 10 at a time by default. The response includes the trips in
 *       `data`, paging details in `pagination`, and the sort and filters that were
 *       applied in `query`. Filters can be combined. `totalItems` and `totalPages`
 *       count only the trips that match them. `q` is a case-insensitive "contains"
 *       search of the trip name and description, so `alp` finds "Alpine".
 *       Trips are always ordered by the chosen field, then by `id`, so pages never
 *       repeat or skip a trip. A page past the last page returns an empty `data` array.
 *     tags:
 *       - Trips
 *     parameters:
 *       - $ref: '#/components/parameters/Page'
 *       - $ref: '#/components/parameters/Limit'
 *       - in: query
 *         name: sort
 *         required: false
 *         description: Field to sort by.
 *         schema:
 *           type: string
 *           enum: [name, region, distance, bestSeason]
 *           default: name
 *       - $ref: '#/components/parameters/Order'
 *       - in: query
 *         name: region
 *         required: false
 *         description: Only trips in this region.
 *         schema:
 *           type: string
 *           enum: [central, hokkaido, kansai, northern]
 *       - in: query
 *         name: season
 *         required: false
 *         description: Only trips whose best season is this one.
 *         schema:
 *           type: string
 *           enum: [spring, summer, autumn, winter]
 *       - in: query
 *         name: q
 *         required: false
 *         description: Keyword to look for in the trip name or description (1 to 100 characters).
 *         schema:
 *           type: string
 *           minLength: 1
 *           maxLength: 100
 *           example: alpine
 *     responses:
 *       200:
 *         description: One page of trips
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Trip'
 *                 pagination:
 *                   $ref: '#/components/schemas/Pagination'
 *                 query:
 *                   type: object
 *                   properties:
 *                     sort:
 *                       type: string
 *                       example: name
 *                     order:
 *                       type: string
 *                       example: asc
 *                     region:
 *                       type: string
 *                       example: central
 *                     season:
 *                       type: string
 *                       example: autumn
 *                     q:
 *                       type: string
 *                       example: alpine
 *       400:
 *         description: A query parameter is not valid (the response names the field)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/QueryError'
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.get('/api/trips', getAllTrips);

/**
 * @openapi
 * /api/schedules:
 *   get:
 *     summary: Get all schedules
 *     tags:
 *       - Schedules
 *     responses:
 *       200:
 *         description: All schedules retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   id:
 *                     type: integer
 *                     example: 1
 *                   tripId:
 *                     type: string
 *                     example: alpine-panorama
 *                   departureTime:
 *                     type: string
 *                     example: "08:30"
 *                   arrivalTime:
 *                     type: string
 *                     example: "13:00"
 *                   daysOfWeek:
 *                     type: array
 *                     items:
 *                       type: string
 *                   status:
 *                     type: boolean
 *                     example: true
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.get('/api/schedules', getAllSchedulesHandler);

/**
 * @openapi
 * /api/schedules/{id}:
 *   get:
 *     summary: Get a schedule by ID
 *     tags:
 *       - Schedules
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: Numeric schedule ID
 *         schema:
 *           type: integer
 *           example: 1
 *     responses:
 *       200:
 *         description: Schedule retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: integer
 *                 tripId:
 *                   type: string
 *                 departureTime:
 *                   type: string
 *                 arrivalTime:
 *                   type: string
 *                 daysOfWeek:
 *                   type: array
 *                   items:
 *                     type: string
 *                 status:
 *                   type: boolean
 *       404:
 *         description: Schedule not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.get('/api/schedules/:id', getScheduleByIdHandler);

/**
 * @openapi
 * /api/trips/{id}:
 *   get:
 *     summary: Get one trip by ID
 *     tags:
 *       - Trips
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: The trip's string ID
 *         schema:
 *           type: string
 *           example: alpine-panorama
 *     responses:
 *       200:
 *         description: The requested trip
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Trip'
 *       404:
 *         description: No trip with that ID
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.get('/api/trips/:id', getTripById);


/**
 * @openapi
 * /api/trips:
 *   post:
 *     summary: Create a trip (administrators only)
 *     description: >
 *       Creates a trip. `id`, `name`, `description`, `region`, `startStation`,
 *       `endStation`, `duration`, `distance` and `bestSeason` are required.
 *       `highlights`, `operatingMonths` and `imageUrl` are optional. The response
 *       has a `Location` header with the new trip's URL.
 *     tags:
 *       - Trips
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/TripInput'
 *               - type: object
 *                 required:
 *                   - id
 *                   - name
 *                   - description
 *                   - region
 *                   - startStation
 *                   - endStation
 *                   - duration
 *                   - distance
 *                   - bestSeason
 *     responses:
 *       201:
 *         description: The trip was created
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Trip'
 *       400:
 *         description: A field is missing or not valid (the response names the field)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ValidationError'
 *       401:
 *         description: Authentication required
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       403:
 *         description: The signed-in user is not an administrator
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       409:
 *         description: A trip with this id already exists
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ValidationError'
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.post('/api/trips', requireApiRole('admin'), createTrip);

/**
 * @openapi
 * /api/trips/{id}:
 *   put:
 *     summary: Update a trip (administrators only)
 *     description: >
 *       Changes the fields that are sent and leaves the others as they are, so send
 *       only what should change. At least one field is required. The body may repeat
 *       the trip's `id`, but the id cannot be changed.
 *     tags:
 *       - Trips
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: The trip's string ID
 *         schema:
 *           type: string
 *           example: alpine-panorama
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/TripInput'
 *     responses:
 *       200:
 *         description: The updated trip
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Trip'
 *       400:
 *         description: A field is not valid, the id was changed, or no fields were sent
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ValidationError'
 *       401:
 *         description: Authentication required
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       403:
 *         description: The signed-in user is not an administrator
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: No trip with that ID
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.put('/api/trips/:id', requireApiRole('admin'), updateTripById);

/**
 * @openapi
 * /api/trips/{id}:
 *   delete:
 *     summary: Delete a trip (administrators only)
 *     description: >
 *       Deletes a trip that no schedule or booking uses. A trip that is still used
 *       is not deleted and returns 409 with the number of schedules and bookings.
 *     tags:
 *       - Trips
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: The trip's string ID
 *         schema:
 *           type: string
 *           example: lakeside-limited
 *     responses:
 *       204:
 *         description: The trip was deleted
 *       401:
 *         description: Authentication required
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       403:
 *         description: The signed-in user is not an administrator
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: No trip with that ID
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       409:
 *         description: Schedules or bookings still use this trip
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 *                   example: Trip cannot be deleted while schedules or bookings use it
 *                 schedules:
 *                   type: integer
 *                   example: 4
 *                 bookings:
 *                   type: integer
 *                   example: 0
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.delete('/api/trips/:id', requireApiRole('admin'), deleteTripById);


/**
 * @openapi
 * /api/bookings:
 *   get:
 *     summary: Get paginated and filtered bookings
 *     description: >
 *       Administrators can access all bookings.
 *       Customers can only access bookings containing their email.
 *       Bookings are sorted newest first by default so recent
 *       reservations appear first. Booking ID is used as a
 *       stable sorting tiebreaker.
 *       Optional ticket class and booking creation date filters
 *       can be combined with pagination and sorting.
 *       Date boundaries are inclusive and use UTC.
 *       Pagination totals count only authorized bookings
 *       that match all applied filters.
 *       Omitting a filter applies no restriction for that field.
 *     tags:
 *       - Bookings
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         required: false
 *         description: Page number, starting at 1
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *       - in: query
 *         name: limit
 *         required: false
 *         description: Number of bookings per page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *           default: 10
 *       - in: query
 *         name: sort
 *         required: false
 *         description: Field used to sort bookings
 *         schema:
 *           type: string
 *           enum: [createdAt, ticketClass, selectedDay, id]
 *           default: createdAt
 *       - in: query
 *         name: order
 *         required: false
 *         description: Sorting direction
 *         schema:
 *           type: string
 *           enum: [asc, desc]
 *           default: desc
 *       - in: query
 *         name: ticketClass
 *         required: false
 *         description: >
 *           Filter bookings by ticket class.
 *           Omit this parameter to include all ticket classes.
 *         schema:
 *           type: string
 *           enum: [standard, premium, first]
 *           example: first
 *       - in: query
 *         name: createdAfter
 *         required: false
 *         description: >
 *           Include bookings created on or after this date.
 *           Must be a valid calendar date in YYYY-MM-DD format.
 *           The entire starting day is included using UTC.
 *           Omit this parameter for no lower date boundary.
 *         schema:
 *           type: string
 *           format: date
 *           example: '2026-11-28'
 *       - in: query
 *         name: createdBefore
 *         required: false
 *         description: >
 *           Include bookings created on or before this date.
 *           Must be a valid calendar date in YYYY-MM-DD format.
 *           The entire ending day is included using UTC.
 *           Must not be earlier than createdAfter when both are provided.
 *           Omit this parameter for no upper date boundary.
 *         schema:
 *           type: string
 *           format: date
 *           example: '2026-12-01'
 *     responses:
 *       200:
 *         description: >
 *           Paginated and filtered bookings with metadata and
 *           applied query options. Pagination totals reflect
 *           authorized bookings matching all active filters.
 *           No matching bookings return an empty data array
 *           with zero totalItems and totalPages.
 *           Pages beyond the last page return an empty data array.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [data, pagination, query]
 *               properties:
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id:
 *                         type: string
 *                         example: JRABC12345
 *                       scheduleId:
 *                         type: number
 *                         example: 1
 *                       tripId:
 *                         type: string
 *                         example: alpine-panorama
 *                       ticketClass:
 *                         type: string
 *                         enum: [standard, premium, first]
 *                       selectedDay:
 *                         type: string
 *                         example: monday
 *                       passengers:
 *                         type: array
 *                         items:
 *                           type: object
 *                           properties:
 *                             firstName:
 *                               type: string
 *                             lastName:
 *                               type: string
 *                             email:
 *                               type: string
 *                               format: email
 *                             phone:
 *                               type: string
 *                       createdAt:
 *                         type: string
 *                         format: date-time
 *                       updatedAt:
 *                         type: string
 *                         format: date-time
 *                 pagination:
 *                   type: object
 *                   properties:
 *                     page:
 *                       type: integer
 *                       example: 1
 *                     limit:
 *                       type: integer
 *                       example: 10
 *                     totalItems:
 *                       type: integer
 *                       description: Total authorized bookings matching all applied filters
 *                       example: 12
 *                     totalPages:
 *                       type: integer
 *                       description: Total pages of matching bookings
 *                       example: 2
 *                     hasNextPage:
 *                       type: boolean
 *                       example: true
 *                     hasPreviousPage:
 *                       type: boolean
 *                       example: false
 *                 query:
 *                   type: object
 *                   required: [sort, order]
 *                   description: Applied sorting options and any active filters
 *                   properties:
 *                     sort:
 *                       type: string
 *                       enum: [createdAt, ticketClass, selectedDay, id]
 *                       example: createdAt
 *                     order:
 *                       type: string
 *                       enum: [asc, desc]
 *                       example: desc
 *                     ticketClass:
 *                       type: string
 *                       enum: [standard, premium, first]
 *                       description: Included only when a ticket class filter is applied
 *                       example: first
 *                     createdAfter:
 *                       type: string
 *                       format: date
 *                       description: Included only when a starting date filter is applied
 *                       example: '2026-11-28'
 *                     createdBefore:
 *                       type: string
 *                       format: date
 *                       description: Included only when an ending date filter is applied
 *                       example: '2026-12-01'
 *       400:
 *         description: >
 *           Invalid or repeated query parameter.
 *           Includes invalid pagination, unsupported sorting options,
 *           unknown ticket classes, incorrectly formatted dates,
 *           impossible calendar dates, and inverted date ranges.
 *           The response identifies the invalid parameter.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [error, field]
 *               properties:
 *                 error:
 *                   type: string
 *                   example: createdAfter must not be later than createdBefore
 *                 field:
 *                   type: string
 *                   example: createdAfter
 *       401:
 *         description: Authentication required
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             example:
 *               error: Authentication required
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             example:
 *               error: Failed to fetch bookings
 */
router.get('/api/bookings', requireApiLogin(), getAllBookings);

/**
 * @swagger
 * /api/bookings/{id}:
 *   get:
 *     summary: Retrieve a single booking
 *     description: Administrators can retrieve any booking. Customers can only retrieve bookings associated with their passenger email.
 *     tags: [Bookings]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Booking confirmation ID
 *     responses:
 *       200:
 *         description: Booking retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: string
 *                 scheduleId:
 *                   type: integer
 *                 tripId:
 *                   type: string
 *                 ticketClass:
 *                   type: string
 *                 selectedDay:
 *                   type: string
 *                 passengers:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       firstName:
 *                         type: string
 *                       lastName:
 *                         type: string
 *                       email:
 *                         type: string
 *                       phone:
 *                         type: string
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Booking not found
 *       500:
 *         description: Failed to fetch booking
 */
router.get('/api/bookings/:id', requireApiLogin(), getBookingById);

/**
 * @openapi
 * /api/bookings/{id}:
 *   put:
 *     summary: Update an existing booking
 *     tags:
 *       - Bookings
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: Booking confirmation code
 *         schema:
 *           type: string
 *           example: JRABC12345
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               ticketClass:
 *                 type: string
 *                 enum: [standard, premium, first]
 *               selectedDay:
 *                 type: string
 *               passengers:
 *                 type: array
 *                 minItems: 1
 *                 maxItems: 8
 *                 items:
 *                   type: object
 *                   required:
 *                     - firstName
 *                     - lastName
 *                     - email
 *                     - phone
 *                   properties:
 *                     firstName:
 *                       type: string
 *                     lastName:
 *                       type: string
 *                     email:
 *                       type: string
 *                     phone:
 *                       type: string
 *     responses:
 *       200:
 *         description: Booking updated successfully
 *       400:
 *         description: Invalid booking information
 *       401:
 *         description: Authentication required
 *       403:
 *         description: User is not authorized to update this booking
 *       404:
 *         description: Booking not found
 *       500:
 *         description: Unexpected server error
 */
router.put('/api/bookings/:id', requireApiLogin(), updateBookingById);


/**
 * @openapi
 * /api/bookings/{id}:
 *   delete:
 *     summary: Delete an existing booking
 *     tags:
 *       - Bookings
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: Booking confirmation code
 *         schema:
 *           type: string
 *           example: JRABC12345
 *     responses:
 *       204:
 *         description: Booking deleted successfully
 *       401:
 *         description: Authentication required
 *       403:
 *         description: User is not authorized to delete this booking
 *       404:
 *         description: Booking not found
 *       500:
 *         description: Unexpected server error
 */
router.delete('/api/bookings/:id', requireApiLogin(), deleteBookingById);


/**
 * @openapi
 * /api/trips/{id}/schedules:
 *   get:
 *     summary: Get schedules for a trip, optionally filtered by month
 *     tags:
 *       - Schedules
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: The trip's string ID
 *         schema:
 *           type: string
 *           example: alpine-panorama
 *       - in: query
 *         name: month
 *         required: false
 *         description: Filter schedules by operating month (1-12)
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 12
 *           example: 5
 *     responses:
 *       200:
 *         description: A JSON array of schedules (may be empty)
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   id:
 *                     type: integer
 *                     example: 1
 *                   tripId:
 *                     type: string
 *                     example: alpine-panorama
 *                   departureTime:
 *                     type: string
 *                     example: "08:30"
 *                   arrivalTime:
 *                     type: string
 *                     example: "13:00"
 *                   daysOfWeek:
 *                     type: array
 *                     items:
 *                       type: string
 *                   status:
 *                     type: boolean
 *                     example: true
 *       400:
 *         description: Invalid month (must be a whole number from 1 to 12)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: Trip not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.get('/api/trips/:id/schedules', (req, res) => {
  if (req.query.month !== undefined) {
    return getSchedulesForTripAndMonth(req, res);
  }

  return getSchedulesForTrip(req, res);
});

/**
 * @openapi
 * components:
 *   securitySchemes:
 *     cookieAuth:
 *       type: apiKey
 *       in: cookie
 *       name: connect.sid
 *       description: Session cookie set when signed in.
 *   schemas:
 *     User:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         displayName:
 *           type: string
 *         username:
 *           type: string
 *         email:
 *           type: string
 *         role:
 *           type: string
 *           enum: [customer, admin]
 *         createdAt:
 *           type: string
 *           format: date-time
 *         updatedAt:
 *           type: string
 *           format: date-time
 *     UserUpdate:
 *       type: object
 *       description: Send one or more editable fields. Only an admin may send role; a password is always ignored.
 *       properties:
 *         displayName:
 *           type: string
 *           minLength: 1
 *           maxLength: 100
 *         username:
 *           type: string
 *           description: 3 to 30 lowercase letters, digits, or underscores
 *         email:
 *           type: string
 *         role:
 *           type: string
 *           enum: [customer, admin]
 *           description: Admins only
 */

/**
 * @openapi
 * /api/users/{id}:
 *   put:
 *     summary: Update a user
 *     description: Users can update themselves; admins can update any user and can also change roles. Roles sent by non-admins are ignored. The last admin cannot be demoted.
 *     tags:
 *       - Users
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UserUpdate'
 *     responses:
 *       200:
 *         description: Updated user
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *       400:
 *         description: Invalid id or field values
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       401:
 *         description: Not signed in
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       403:
 *         description: A non-admin tried to update another user's account
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       409:
 *         description: Email or username already in use, or the last admin cannot be demoted
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *   delete:
 *     summary: Delete a user
 *     description: Users can delete themselves; admins can delete any user. The last admin cannot be deleted.
 *     tags:
 *       - Users
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       204:
 *         description: User deleted
 *       400:
 *         description: Invalid id
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       401:
 *         description: Not signed in
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       403:
 *         description: A non-admin tried to delete another user's account
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       409:
 *         description: The last admin cannot be deleted
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         description: Unexpected server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.put('/api/users/:id', requireApiLogin(), updateUser);
router.delete('/api/users/:id', requireApiLogin(), deleteUser);

export default router;