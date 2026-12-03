
// Routes that render EJS pages. JSON routes live in api-routes.js.
import { Router } from 'express';

import {
  requirePageLogin,
  requirePageRole,
} from '../middleware/auth.js';
import {
  bookingConfirmationPage,
  bookingPage,
  bookingsAdminPage,
  processBookingRequest,
} from '../controllers/bookings.js';

import { trainsPage } from '../controllers/trains.js';
import { tripDetailsPage, tripListPage } from '../controllers/trips.js';

import { aboutPage, homePage, testErrorPage } from './index.js';

import {
  loginPage,
  loginUser,
  logoutUser,
  registerPage,
  registerUser,
} from '../controllers/auth.js';

import {
  dashboardPage,
  adminDashboardPage,
} from '../controllers/dashboard.js';

import { usersAdminPage } from '../controllers/users.js';

const router = Router();

router.get('/', homePage);
router.get('/about', aboutPage);
router.get('/register', registerPage);
router.get('/login', loginPage);

router.post('/register', registerUser);
router.post('/login', loginUser);
router.post('/logout', logoutUser);

router.get('/trains', trainsPage);
router.get('/trips', tripListPage);
router.get('/trips/:tripId', tripDetailsPage);

router.get('/trips/booking/:scheduleId', bookingPage);
router.post('/trips/book', processBookingRequest);
router.get('/trips/confirmation/:confirmationId', bookingConfirmationPage);

router.get('/500', testErrorPage);

router.get('/bookings-admin', requirePageLogin('admin'), bookingsAdminPage);
router.get('/users-admin', requirePageRole('admin'), usersAdminPage);
router.get('/logout', logoutUser);

// Temporary authentication guard for local integration testing.
router.get('/dashboard', (req, res, next) => {
  if (!req.user) {
    return res.redirect('/login');
  }

  return next();
}, dashboardPage);

router.get(
  '/admin-dashboard',
  requirePageRole('admin'),
  adminDashboardPage
);

export default router;
