const hookTripsCatalog = async () => {
    const regionSelect = document.getElementById('region-filter');
    const seasonSelect = document.getElementById('season-filter');
    const listEl = document.getElementById('trips-list');
    const templateEl = document.getElementById('trip-card-template');
    const loadingEl = document.getElementById('trips-loading');
    const emptyEl = document.getElementById('trips-empty');
    const errorEl = document.getElementById('trips-error');

    if (!regionSelect || !seasonSelect || !listEl || !templateEl) {
        return;
    }

    try {
        const response = await fetch('/api/trips');
        if (!response.ok) {
            throw new Error(`Failed to load trips (${response.status})`);
        }

        const trips = await response.json();
        if (!Array.isArray(trips)) {
            throw new Error('Trip response did not contain a trips list');
        }
        const populateFilter = (select, values, queryParam) => {
            values.forEach((value) => {
                const option = document.createElement('option');
                option.value = value;
                option.textContent = value.charAt(0).toUpperCase() + value.slice(1);
                select.appendChild(option);
            });

            const requestedValue = new URL(window.location.href).searchParams.get(queryParam);
            if (values.includes(requestedValue)) {
                select.value = requestedValue;
            }
        };

        populateFilter(
            regionSelect,
            [...new Set(trips.map((trip) => trip.region).filter((value) => typeof value === 'string'))].sort(),
            'region'
        );
        populateFilter(
            seasonSelect,
            [...new Set(trips.map((trip) => trip.bestSeason).filter((value) => typeof value === 'string'))].sort(),
            'season'
        );

        const renderTrips = () => {
            const fragment = document.createDocumentFragment();
            const filteredTrips = trips.filter((trip) =>
                (regionSelect.value === 'all' || trip.region === regionSelect.value) &&
                (seasonSelect.value === 'all' || trip.bestSeason === seasonSelect.value)
            );

            filteredTrips.forEach((trip) => {
                const card = templateEl.content.cloneNode(true);
                const cardEl = card.querySelector('.route-card');
                cardEl.classList.add(trip.region);

                card.querySelector('[data-field="name"]').textContent = trip.name;
                card.querySelector('[data-field="region"]').textContent = trip.region;
                card.querySelector('[data-field="start-station"]').textContent = trip.startStation;
                card.querySelector('[data-field="end-station"]').textContent = trip.endStation;
                card.querySelector('[data-field="duration"]').textContent = trip.duration;
                card.querySelector('[data-field="distance"]').textContent = `${trip.distance}km`;
                card.querySelector('[data-field="description"]').textContent = trip.description;

                const seasonBadge = card.querySelector('[data-field="season"]');
                seasonBadge.classList.add(`season-${trip.bestSeason}`);
                seasonBadge.textContent = `Best in ${trip.bestSeason}`;

                const highlightsList = card.querySelector('[data-field="highlights"]');
                trip.highlights.forEach((highlight) => {
                    const tag = document.createElement('span');
                    tag.className = 'highlight-tag';
                    tag.textContent = highlight;
                    highlightsList.appendChild(tag);
                });

                card.querySelector('[data-field="details-link"]').href =
                    `/trips/${encodeURIComponent(trip.id)}`;
                fragment.appendChild(card);
            });

            listEl.replaceChildren(fragment);
            if (emptyEl) {
                emptyEl.hidden = filteredTrips.length > 0;
            }
        };

        const updateFilter = (select, queryParam) => {
            const url = new URL(window.location.href);
            if (select.value === 'all') {
                url.searchParams.delete(queryParam);
            } else {
                url.searchParams.set(queryParam, select.value);
            }
            window.history.replaceState(null, '', url);
            renderTrips();
        };

        regionSelect.addEventListener('change', () => updateFilter(regionSelect, 'region'));
        seasonSelect.addEventListener('change', () => updateFilter(seasonSelect, 'season'));
        renderTrips();

        if (loadingEl) {
            loadingEl.hidden = true;
        }
    } catch (error) {
        if (loadingEl) {
            loadingEl.hidden = true;
        }
        if (errorEl) {
            errorEl.hidden = false;
        }
    }
};

const hookTrainsCatalog = async () => {
    const listEl = document.getElementById('trains-list');
    const templateEl = document.getElementById('train-card-template');
    const loadingEl = document.getElementById('trains-loading');
    const errorEl = document.getElementById('trains-error');

    if (!listEl || !templateEl) {
        return;
    }

    try {
        const response = await fetch('/api/trains');
        if (!response.ok) {
            throw new Error(`Failed to load trains (${response.status})`);
        }

        const trains = await response.json();
        const fragment = document.createDocumentFragment();

        trains.forEach((train) => {
            const card = templateEl.content.cloneNode(true);
            const imageEl = card.querySelector('[data-field="image"]');

            imageEl.src = train.imageUrl;
            imageEl.alt = train.imageAlt || `${train.name} train`;

            card.querySelector('[data-field="name"]').textContent = train.name;
            card.querySelector('[data-field="operator"]').textContent = train.operator;
            card.querySelector('[data-field="type"]').textContent = train.type;
            card.querySelector('[data-field="speed"]').textContent = `${train.maxSpeedKmh} km/h`;
            card.querySelector('[data-field="seats"]').textContent = `${train.capacity} seats`;
            card.querySelector('[data-field="power"]').textContent = train.powerSource;
            card.querySelector('[data-field="description"]').textContent = train.description;
            card.querySelector('[data-field="best-for"]').textContent = train.bestFor;

            fragment.appendChild(card);
        });

        listEl.replaceChildren(fragment);
        if (loadingEl) {
            loadingEl.hidden = true;
        }
    } catch (error) {
        if (loadingEl) {
            loadingEl.hidden = true;
        }
        if (errorEl) {
            errorEl.hidden = false;
            errorEl.textContent = 'Unable to load trains right now. Please try again in a moment.';
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    hookTripsCatalog();
    hookTrainsCatalog();
    hookBookingsCatalog();
    hookSchedulesCatalog();
    hookUserAdmin();
});


const hookBookingsCatalog = async () => {
    const listEl = document.getElementById('bookings-list');
    const templateEl = document.getElementById('booking-row-template');
    const loadingEl = document.getElementById('bookings-loading');
    const errorEl = document.getElementById('bookings-error');
    const emptyEl = document.getElementById('bookings-empty');
    const tableEl = document.getElementById('bookings-table');

    // Only run on the bookings administration page.
    if (!listEl || !templateEl) {
        return;
    }

    try {
        const response = await fetch('/api/bookings');

        if (!response.ok) {
            throw new Error(`Failed to load bookings (${response.status})`);
        }

        const bookings = await response.json();

        if (!Array.isArray(bookings)) {
            throw new Error('Invalid bookings response');
        }

        if (loadingEl) {
            loadingEl.hidden = true;
        }

        if (bookings.length === 0) {
            if (emptyEl) {
                emptyEl.hidden = false;
            }
            return;
        }

        const fragment = document.createDocumentFragment();

        bookings.forEach((booking) => {
            const row = templateEl.content.cloneNode(true);

            row.querySelector('[data-field="reference"]').textContent =
                booking.id;

            row.querySelector('[data-field="trip"]').textContent =
                booking.tripId;

            row.querySelector('[data-field="schedule"]').textContent =
                booking.scheduleId;

            row.querySelector('[data-field="day"]').textContent =
                booking.selectedDay.charAt(0).toUpperCase() +
                booking.selectedDay.slice(1);

            row.querySelector('[data-field="ticket-class"]').textContent =
                booking.ticketClass.charAt(0).toUpperCase() +
                booking.ticketClass.slice(1);

            row.querySelector('[data-field="passengers"]').textContent =
                booking.passengers.length;

            row.querySelector('[data-field="created-at"]').textContent =
                new Date(booking.createdAt).toLocaleDateString();

            fragment.appendChild(row);
        });

        listEl.replaceChildren(fragment);

        if (tableEl) {
            tableEl.hidden = false;
        }
    } catch (error) {
        console.error('Error loading bookings:', error);

        if (loadingEl) {
            loadingEl.hidden = true;
        }

        if (errorEl) {
            errorEl.hidden = false;
            errorEl.textContent =
                'Unable to load bookings right now. Please try again later.';
        }
    }
};


const hookSchedulesCatalog = () => {
    const sectionEl = document.getElementById('trip-schedules');
    const monthSelect = document.getElementById('schedule-month');
    const listEl = document.getElementById('schedules-grid');
    const templateEl = document.getElementById('schedule-card-template');
    const messageEl = document.getElementById('schedules-message');

    // Only run on the trip details page.
    if (!sectionEl || !monthSelect || !listEl || !templateEl || !messageEl) {
        return;
    }

    const tripId = sectionEl.dataset.tripId;
    let requestId = 0;

    const loadSchedules = async () => {
        const currentRequest = ++requestId;
        const month = monthSelect.value;

        const url = `/api/trips/${encodeURIComponent(tripId)}/schedules` +
            (month ? `?month=${encodeURIComponent(month)}` : '');

        messageEl.hidden = false;
        messageEl.textContent = 'Loading schedules...';
        listEl.replaceChildren();

        try {
            const response = await fetch(url);

            if (!response.ok) {
                throw new Error(`Failed to load schedules (${response.status})`);
            }

            const schedules = await response.json();

            if (!Array.isArray(schedules)) {
                throw new Error('Invalid schedules response');
            }

            // Ignore an older response if the visitor changed months.
            if (currentRequest !== requestId) {
                return;
            }

            if (schedules.length === 0) {
                messageEl.textContent = 'No schedules available for this month.';
                return;
            }

            const fragment = document.createDocumentFragment();

            schedules.forEach((schedule) => {
                const card = templateEl.content.cloneNode(true);

                card.querySelector('.departure-time').textContent =
                    schedule.departureTime;

                card.querySelector('.arrival-time').textContent =
                    schedule.arrivalTime;

                const daysEl = card.querySelector('.schedule-days');

                schedule.daysOfWeek.forEach((day) => {
                    const badge = document.createElement('span');
                    badge.className = 'day-badge';
                    badge.textContent = day.substring(0, 3);
                    daysEl.appendChild(badge);
                });

                card.querySelector('.book-btn').href =
                    `/trips/booking/${encodeURIComponent(schedule.id)}`;

                fragment.appendChild(card);
            });

            listEl.replaceChildren(fragment);
            messageEl.hidden = true;
        } catch (error) {
            if (currentRequest !== requestId) {
                return;
            }

            console.error('Error loading schedules:', error);
            messageEl.textContent =
                'Unable to load schedules right now. Please try again later.';
        }
    };

    monthSelect.addEventListener('change', loadSchedules);
    loadSchedules();
};

const hookUserAdmin = () => {
    const root = document.getElementById('user-admin');
    if (!root) {
        return;
    }

    const currentUserId = root.dataset.currentUserId;
    const tableEl = document.getElementById('user-table');
    const tableBody = document.getElementById('user-table-body');
    const rowTemplate = document.getElementById('user-row-template');
    const loadingEl = document.getElementById('user-admin-loading');
    const statusEl = document.getElementById('user-admin-status');
    const form = document.getElementById('user-edit-form');
    const formError = document.getElementById('user-edit-error');
    const cancelButton = document.getElementById('user-edit-cancel');

    let users = [];
    let editingId = null;

    const showStatus = (message, isError = false) => {
        statusEl.textContent = message;
        statusEl.classList.toggle('user-admin-error', isError);
        statusEl.hidden = message === '';
    };

    const closeForm = () => {
        editingId = null;
        formError.hidden = true;
        form.hidden = true;
    };

    const callApi = async (url, options = {}) => {
        const response = await fetch(url, {
            ...options,
            headers: { 'Content-Type': 'application/json' }
        });

        if (response.status === 401) {
            window.location.href = '/login';
            return { ok: false, status: 401, data: null };
        }

        const data = response.status === 204 ? null : await response.json();

        return { ok: response.ok, status: response.status, data };
    };

    const renderUsers = () => {
        const fragment = document.createDocumentFragment();

        users.forEach((user) => {
            const row = rowTemplate.content.cloneNode(true);
            const field = (name) => row.querySelector(`[data-field="${name}"]`);

            row.querySelector('tr').dataset.userId = user.id;
            field('name').textContent = user.id === currentUserId
                ? `${user.displayName} (you)`
                : user.displayName;
            field('username').textContent = user.username;
            field('email').textContent = user.email;
            field('role').textContent = user.role;
            field('created').textContent = user.createdAt
                ? new Date(user.createdAt).toLocaleDateString()
                : '';

            fragment.appendChild(row);
        });

        tableBody.replaceChildren(fragment);
        tableEl.hidden = users.length === 0;
    };

    const loadUsers = async () => {
        try {
            const result = await callApi('/api/users');
            if (result.status === 401) {
                return;
            }
            if (!result.ok || !Array.isArray(result.data)) {
                throw new Error(`Failed to load users (${result.status})`);
            }

            users = result.data;
            renderUsers();
            showStatus(users.length === 0 ? 'There are no users to show.' : '');
        } catch (error) {
            showStatus('Unable to load users right now. Please try again in a moment.', true);
        } finally {
            loadingEl.hidden = true;
        }
    };

    const openForm = (user) => {
        editingId = user.id;
        form.elements.displayName.value = user.displayName;
        form.elements.username.value = user.username;
        form.elements.email.value = user.email;
        formError.hidden = true;
        form.hidden = false;
        form.elements.displayName.focus();
    };

    const deleteUser = async (user) => {
        const isSelf = user.id === currentUserId;
        const question = isSelf
            ? 'Delete your own account? You will be signed out. This cannot be undone.'
            : `Delete ${user.displayName}? This cannot be undone.`;

        if (!window.confirm(question)) {
            return;
        }

        try {
            const result = await callApi(`/api/users/${encodeURIComponent(user.id)}`, {
                method: 'DELETE'
            });
            if (result.status === 401) {
                return;
            }
            if (!result.ok) {
                showStatus(result.data?.error || 'Unable to delete that user.', true);
            } else if (isSelf) {
                window.location.href = '/';
                return;
            } else {
                if (editingId === user.id) {
                    closeForm();
                }
                showStatus(`Deleted ${user.displayName}.`);
            }
        } catch (error) {
            showStatus('Unable to delete that user right now.', true);
        }

        await loadUsers();
    };

    tableBody.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-action]');
        const row = event.target.closest('tr');
        if (!button || !row) {
            return;
        }

        const selectedUser = users.find((candidate) => candidate.id === row.dataset.userId);
        if (!selectedUser) {
            return;
        }

        showStatus('');
        if (button.dataset.action === 'edit') {
            openForm(selectedUser);
        } else if (button.dataset.action === 'delete') {
            deleteUser(selectedUser);
        }
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        formError.hidden = true;

        const body = JSON.stringify({
            displayName: form.elements.displayName.value,
            username: form.elements.username.value,
            email: form.elements.email.value
        });

        try {
            const result = await callApi(`/api/users/${encodeURIComponent(editingId)}`, {
                method: 'PUT',
                body
            });
            if (result.status === 401) {
                return;
            }
            if (result.ok) {
                closeForm();
                showStatus(`Updated ${result.data.displayName}.`);
                await loadUsers();
                return;
            }

            formError.textContent = result.data?.error || 'Unable to save those changes.';
            formError.hidden = false;
            if (result.status === 404) {
                closeForm();
                showStatus('That user no longer exists.', true);
                await loadUsers();
            }
        } catch (error) {
            formError.textContent = 'Unable to save those changes right now.';
            formError.hidden = false;
        }
    });

    cancelButton.addEventListener('click', closeForm);
    loadUsers();
};
