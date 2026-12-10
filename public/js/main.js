// Trip list page: loads one page of trips at a time from /api/trips, with an optional
// region, season, and keyword filter. The filters, page number, and an optional limit
// all live in the URL, so a filtered page can be bookmarked and the browser's Back
// button steps through earlier pages and searches.
const hookTripsCatalog = async () => {
    const formEl = document.getElementById('trips-filters');
    const regionSelect = document.getElementById('region-filter');
    const seasonSelect = document.getElementById('season-filter');
    const searchInput = document.getElementById('trip-search');
    const clearButton = document.getElementById('trips-clear');
    const listEl = document.getElementById('trips-list');
    const templateEl = document.getElementById('trip-card-template');
    const loadingEl = document.getElementById('trips-loading');
    const emptyEl = document.getElementById('trips-empty');
    const errorEl = document.getElementById('trips-error');
    const navEl = document.getElementById('trips-pagination');
    const prevButton = document.getElementById('trips-prev');
    const nextButton = document.getElementById('trips-next');
    const pageLabelEl = document.getElementById('trips-page-label');
    const summaryEl = document.getElementById('trips-summary');

    if (!formEl || !regionSelect || !seasonSelect || !searchInput || !clearButton ||
        !listEl || !templateEl || !navEl || !prevButton || !nextButton) {
        return;
    }

    // Only values the page itself offers are sent to the API, so a hand-edited URL such
    // as ?region=mars or ?page=abc falls back to the default instead of showing an error.
    const readWholeNumber = (value) => (/^\d+$/.test(value ?? '') ? value : null);
    const readChoice = (select, value) =>
        ([...select.options].some((option) => option.value === value) ? value : 'all');

    const readUrlState = () => {
        const params = new URL(window.location.href).searchParams;
        return {
            page: Number(readWholeNumber(params.get('page')) ?? 1) || 1,
            limit: readWholeNumber(params.get('limit')),
            region: readChoice(regionSelect, params.get('region')),
            season: readChoice(seasonSelect, params.get('season')),
            q: (params.get('q') ?? '').trim().slice(0, 100),
        };
    };

    const state = readUrlState();

    // Builds the query string. Filters left at their default are left out entirely.
    const buildParams = (page) => {
        const params = new URLSearchParams({ page: String(page) });
        if (state.limit) {
            params.set('limit', state.limit);
        }
        if (state.region !== 'all') {
            params.set('region', state.region);
        }
        if (state.season !== 'all') {
            params.set('season', state.season);
        }
        if (state.q) {
            params.set('q', state.q);
        }
        return params;
    };

    const showStateInControls = () => {
        regionSelect.value = state.region;
        seasonSelect.value = state.season;
        searchInput.value = state.q;
    };

    const renderTrips = (trips) => {
        const fragment = document.createDocumentFragment();

        trips.forEach((trip) => {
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
            (trip.highlights || []).forEach((highlight) => {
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
    };

    const renderControls = (pagination, shownCount) => {
        const { page, limit, totalItems, totalPages, hasNextPage, hasPreviousPage } = pagination;
        const firstShown = (page - 1) * limit + 1;

        pageLabelEl.textContent = `Page ${page} of ${totalPages}`;
        summaryEl.textContent =
            `Showing ${firstShown} to ${firstShown + shownCount - 1} of ${totalItems} trips`;
        prevButton.disabled = !hasPreviousPage;
        nextButton.disabled = !hasNextPage;
        navEl.hidden = false;
    };

    const updateUrl = (page, mode) => {
        if (mode === 'none') {
            return;
        }

        const url = new URL(window.location.href);
        url.search = buildParams(page).toString();
        const method = mode === 'push' ? 'pushState' : 'replaceState';
        window.history[method](null, '', url);
    };

    // mode: 'replace' (first load), 'push' (a click or search), or 'none' (Back/Forward).
    const loadPage = async (page, mode) => {
        loadingEl.hidden = false;
        errorEl.hidden = true;
        emptyEl.hidden = true;
        prevButton.disabled = true;
        nextButton.disabled = true;

        try {
            const response = await fetch(`/api/trips?${buildParams(page)}`);
            if (!response.ok) {
                throw new Error(`Failed to load trips (${response.status})`);
            }

            const body = await response.json();
            if (!Array.isArray(body.data) || !body.pagination) {
                throw new Error('Trip response did not contain a page of trips');
            }

            const { pagination } = body;

            // A page past the end (for example an old bookmark) goes to the last page.
            if (body.data.length === 0 && pagination.totalItems > 0 && page > pagination.totalPages) {
                return loadPage(pagination.totalPages, mode === 'push' ? 'push' : 'replace');
            }

            state.page = pagination.page;
            updateUrl(pagination.page, mode);
            renderTrips(body.data);
            loadingEl.hidden = true;

            if (body.data.length === 0) {
                navEl.hidden = true;
                emptyEl.hidden = false;
            } else {
                renderControls(pagination, body.data.length);
            }
        } catch (error) {
            listEl.replaceChildren();
            navEl.hidden = true;
            loadingEl.hidden = true;
            if (errorEl) {
                errorEl.hidden = false;
            }
        }

        return undefined;
    };

    // Changing a filter or searching always starts again from page 1.
    const applyFilters = async () => {
        state.region = regionSelect.value;
        state.season = seasonSelect.value;
        state.q = searchInput.value.trim().slice(0, 100);
        showStateInControls();
        await loadPage(1, 'push');
    };

    regionSelect.addEventListener('change', applyFilters);
    seasonSelect.addEventListener('change', applyFilters);
    formEl.addEventListener('submit', async (event) => {
        event.preventDefault();
        await applyFilters();
    });
    clearButton.addEventListener('click', async () => {
        regionSelect.value = 'all';
        seasonSelect.value = 'all';
        searchInput.value = '';
        await applyFilters();
    });

    // state.page is taken from the last response. The page buttons are disabled while a
    // request is running, so a double click cannot skip a page.
    prevButton.addEventListener('click', async () => {
        await loadPage(state.page - 1, 'push');
    });
    nextButton.addEventListener('click', async () => {
        await loadPage(state.page + 1, 'push');
    });

    window.addEventListener('popstate', async () => {
        Object.assign(state, readUrlState());
        showStateInControls();
        await loadPage(state.page, 'none');
    });

    showStateInControls();
    await loadPage(state.page, 'replace');
};



const hookTrainsCatalog = async () => {
    const listEl = document.getElementById('trains-list');
    const templateEl = document.getElementById('train-card-template');
    const loadingEl = document.getElementById('trains-loading');
    const errorEl = document.getElementById('trains-error');

    const paginationEl = document.getElementById('trains-pagination');
    const prevButton = document.getElementById('trains-prev');
    const nextButton = document.getElementById('trains-next');
    const pageInfoEl = document.getElementById('trains-page-info');

    const filterForm = document.getElementById('trains-filters');
    const searchInput = document.getElementById('train-search');
    const typeInput = document.getElementById('train-type');
    const sortSelect = document.getElementById('train-sort');
    const sortOrderSelect = document.getElementById('train-sort-order');
    const clearButton = document.getElementById('trains-clear');

    if (
        !listEl ||
        !templateEl ||
        !filterForm ||
        !searchInput ||
        !typeInput ||
        !sortSelect ||
        !sortOrderSelect ||
        !clearButton
    ) {
        return;
    }

    let currentPage = 1;
    let totalPages = 1;
    let latestRequestId = 0;

    const renderTrains = (trains) => {
        if (trains.length === 0) {
            listEl.textContent =
                'No trains match your search and filter criteria.';
            return;
        }

        const fragment = document.createDocumentFragment();

        trains.forEach((train) => {
            const card = templateEl.content.cloneNode(true);
            const imageEl = card.querySelector('[data-field="image"]');

            imageEl.src = train.imageUrl;
            imageEl.alt = train.imageAlt || `${train.name} train`;

            card.querySelector('[data-field="name"]').textContent = train.name;
            card.querySelector('[data-field="operator"]').textContent = train.operator;
            card.querySelector('[data-field="type"]').textContent = train.type;
            card.querySelector('[data-field="speed"]').textContent =
                `${train.maxSpeedKmh} km/h`;
            card.querySelector('[data-field="seats"]').textContent =
                `${train.capacity} seats`;
            card.querySelector('[data-field="power"]').textContent = train.powerSource;
            card.querySelector('[data-field="description"]').textContent =
                train.description;
            card.querySelector('[data-field="best-for"]').textContent = train.bestFor;

            fragment.appendChild(card);
        });

        listEl.replaceChildren(fragment);
    };

    const updatePagination = () => {
        if (!paginationEl || !prevButton || !nextButton || !pageInfoEl) {
            return;
        }

        paginationEl.hidden = totalPages <= 1;

        pageInfoEl.textContent = totalPages === 0
            ? 'No pages available'
            : `Page ${currentPage} of ${totalPages}`;

        prevButton.disabled = currentPage <= 1;
        nextButton.disabled = currentPage >= totalPages;
    };

    const buildQuery = (page) => {
        const params = new URLSearchParams({
            page: String(page),
        });

        if (searchInput.value.trim()) {
            params.set('search', searchInput.value.trim());
        }

        if (typeInput.value.trim()) {
            params.set('type', typeInput.value.trim());
        }

        params.set('sortBy', sortSelect.value);
        params.set('sortOrder', sortOrderSelect.value);

        return params.toString();
    };

    const loadPage = async (page) => {
        const requestId = ++latestRequestId;

        try {
            if (prevButton) prevButton.disabled = true;
            if (nextButton) nextButton.disabled = true;

            if (loadingEl) {
                loadingEl.hidden = false;
            }

            if (errorEl) {
                errorEl.hidden = true;
            }

            const response = await fetch(
                `/api/trains?${buildQuery(page)}`
            );

            if (!response.ok) {
                throw new Error(
                    `Failed to load trains (${response.status})`
                );
            }

            const data = await response.json();

            // Ignore responses from older requests.
            if (requestId !== latestRequestId) {
                return;
            }

            renderTrains(data.trains);

            currentPage = data.pagination.currentPage;
            totalPages = data.pagination.totalPages;

            updatePagination();
        } catch (error) {
            if (requestId !== latestRequestId) {
                return;
            }

            console.error('Error loading trains:', error);

            if (errorEl) {
                errorEl.hidden = false;
                errorEl.textContent =
                    'Unable to load trains right now. Please try again in a moment.';
            }
        } finally {
            if (requestId === latestRequestId && loadingEl) {
                loadingEl.hidden = true;
            }
        }
    };

    // Apply search, filtering, and sorting.
    filterForm.addEventListener('submit', (event) => {
        event.preventDefault();
        loadPage(1);
    });

    // Reset all controls and reload the original train list.
    clearButton.addEventListener('click', () => {
        searchInput.value = '';
        typeInput.value = '';
        sortSelect.value = 'name';
        sortOrderSelect.value = 'asc';

        loadPage(1);
    });

    // Preserve the selected filters when changing pages.
    prevButton?.addEventListener('click', () => {
        if (currentPage > 1) {
            loadPage(currentPage - 1);
        }
    });

    nextButton?.addEventListener('click', () => {
        if (currentPage < totalPages) {
            loadPage(currentPage + 1);
        }
    });

    // Load the first page when the catalog opens.
    await loadPage(1);
};

const hookDashboard = async () => {
    const loadingEl = document.getElementById('dashboard-bookings-loading');
    const emptyEl = document.getElementById('dashboard-bookings-empty');
    const errorEl = document.getElementById('dashboard-bookings-error');
    const listEl = document.getElementById('dashboard-bookings-list');
    const templateEl = document.getElementById('dashboard-booking-template');

    if (!loadingEl || !emptyEl || !errorEl || !listEl || !templateEl) {
        return;
    }

    try {
        const response = await fetch('/api/bookings?limit=5');
        if (response.status === 401) {
            window.location.href = '/login';
            return;
        }
        if (!response.ok) {
            throw new Error(`Failed to load dashboard bookings (${response.status})`);
        }

        const result = await response.json();
        if (!Array.isArray(result.data)) {
            throw new Error('Invalid dashboard bookings response');
        }

        if (result.data.length === 0) {
            emptyEl.hidden = false;
            return;
        }

        const fragment = document.createDocumentFragment();
        result.data.forEach((booking) => {
            const card = templateEl.content.cloneNode(true);
            const field = (name) => card.querySelector(`[data-field="${name}"]`);
            const displayLabel = (value) =>
                typeof value === 'string' && value.length > 0
                    ? value.charAt(0).toUpperCase() + value.slice(1)
                    : 'Not specified';

            field('reference').textContent = booking.id ?? 'Booking';
            field('trip').textContent = booking.tripId ?? 'Not specified';
            field('day').textContent = displayLabel(booking.selectedDay);
            field('ticket-class').textContent = displayLabel(booking.ticketClass);
            fragment.appendChild(card);
        });

        listEl.replaceChildren(fragment);
    } catch (error) {
        console.error('Error loading dashboard bookings:', error);
        errorEl.hidden = false;
    } finally {
        loadingEl.hidden = true;
    }
};

document.addEventListener('DOMContentLoaded', () => {
    hookTripsCatalog();
    hookTrainsCatalog();
    hookBookingsCatalog();
    hookSchedulesCatalog();
    hookDashboard();
    hookUserAdmin();
    hookUsersCatalog();
});


const hookBookingsCatalog = async () => {
    const ticketClasses = ['standard', 'premium', 'first'];

    const travelDays = [
        'monday',
        'tuesday',
        'wednesday',
        'thursday',
        'friday',
        'saturday',
        'sunday',
    ];

    const listEl = document.getElementById('bookings-list');
    const templateEl = document.getElementById('booking-row-template');
    const loadingEl = document.getElementById('bookings-loading');
    const errorEl = document.getElementById('bookings-error');
    const emptyEl = document.getElementById('bookings-empty');
    const tableEl = document.getElementById('bookings-table');
    const messageEl = document.getElementById('bookings-message');

    const paginationEl = document.getElementById('bookings-pagination');
    const prevButton = document.getElementById('bookings-prev');
    const nextButton = document.getElementById('bookings-next');
    const pageInfoEl = document.getElementById('bookings-page-info');
    const summaryEl = document.getElementById('bookings-pagination-summary');

    const filterForm = document.getElementById('bookings-filters');
    const ticketClassFilter = document.getElementById('bookings-ticket-class');
    const createdAfterFilter = document.getElementById('bookings-created-after');
    const createdBeforeFilter = document.getElementById('bookings-created-before');
    const clearButton = document.getElementById('bookings-clear');

    // Only run on the bookings administration page.
    if (!listEl || !templateEl || !filterForm ||
        !ticketClassFilter || !createdAfterFilter ||
        !createdBeforeFilter || !clearButton) {
        return;
    }

    let requestId = 0;

    const params = new URLSearchParams(window.location.search);

    const readPositiveInteger = (name, fallback, max) => {
        const raw = params.get(name);
        const value = Number(raw);

        return raw && /^\d+$/.test(raw) &&
            Number.isSafeInteger(value) &&
            value >= 1 && value <= max
            ? value
            : fallback;
    };

    let currentPage = readPositiveInteger(
        'page', 1, Number.MAX_SAFE_INTEGER
    );

    const limit = readPositiveInteger('limit', 10, 50);

    // Restore filters from the URL.
    const requestedClass = params.get('ticketClass');

    ticketClassFilter.value = ticketClasses.includes(requestedClass)
        ? requestedClass
        : '';

    createdAfterFilter.value = params.get('createdAfter') || '';
    createdBeforeFilter.value = params.get('createdBefore') || '';

    const showMessage = (message, isError = false) => {
        if (!messageEl) {
            return;
        }

        messageEl.textContent = message;
        messageEl.classList.toggle('bookings-error', isError);
    };

    // Build the API query with pagination and active filters.
    const buildQuery = (page) => {
        const query = new URLSearchParams({
            page: String(page),
            limit: String(limit),
        });

        if (ticketClassFilter.value) {
            query.set('ticketClass', ticketClassFilter.value);
        }

        if (createdAfterFilter.value) {
            query.set('createdAfter', createdAfterFilter.value);
        }

        if (createdBeforeFilter.value) {
            query.set('createdBefore', createdBeforeFilter.value);
        }

        return query;
    };

    const loadBookings = async (page = currentPage) => {
        const currentRequest = ++requestId;

        loadingEl.hidden = false;
        errorEl.hidden = true;
        emptyEl.hidden = true;
        tableEl.hidden = true;
        paginationEl.hidden = true;
        prevButton.disabled = true;
        nextButton.disabled = true;
        listEl.replaceChildren();

        const query = buildQuery(page);

        // Synchronize the URL with the current filters.
        const url = new URL(window.location.href);
        url.search = query.toString();
        window.history.replaceState(null, '', url);

        // Validate the selected date range.
        if (
            createdAfterFilter.value &&
            createdBeforeFilter.value &&
            createdAfterFilter.value > createdBeforeFilter.value
        ) {
            loadingEl.hidden = true;
            errorEl.hidden = false;
            errorEl.textContent =
                'From Date must not be later than To Date.';
            return;
        }

        try {
            const response = await fetch(`/api/bookings?${query}`);

            if (!response.ok) {
                if (response.status === 400) {
                    const body = await response.json();

                    throw new Error(
                        body.error || 'Invalid booking filters.'
                    );
                }

                throw new Error(
                    'Unable to load bookings right now. Please try again later.'
                );
            }

            const { data: bookings, pagination } = await response.json();

            // Ignore outdated responses.
            if (currentRequest !== requestId) {
                return;
            }

            if (!Array.isArray(bookings) || !pagination) {
                throw new Error('Invalid bookings response');
            }

            // Return to the last available page when necessary.
            if (page > Math.max(1, pagination.totalPages)) {
                await loadBookings(Math.max(1, pagination.totalPages));
                return;
            }

            currentPage = pagination.page;

            url.searchParams.set('page', String(currentPage));
            window.history.replaceState(null, '', url);

            paginationEl.hidden = false;

            pageInfoEl.textContent =
                `Page ${pagination.totalPages === 0 ? 0 : currentPage} of ${pagination.totalPages}`;

            const first = bookings.length === 0
                ? 0
                : (currentPage - 1) * limit + 1;

            const last = bookings.length === 0
                ? 0
                : first + bookings.length - 1;

            summaryEl.textContent =
                `Showing ${first} to ${last} of ${pagination.totalItems} bookings`;

            prevButton.disabled = !pagination.hasPreviousPage;
            nextButton.disabled = !pagination.hasNextPage;

            loadingEl.hidden = true;

            if (bookings.length === 0) {
                const hasFilters =
                    query.has('ticketClass') ||
                    query.has('createdAfter') ||
                    query.has('createdBefore');

                emptyEl.textContent = hasFilters
                    ? 'No bookings match your filters. Use Clear Filters to see all bookings.'
                    : 'No bookings have been created yet.';

                emptyEl.hidden = false;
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
                    new Date(booking.createdAt).toLocaleDateString(
                        undefined,
                        { timeZone: 'UTC' }
                    );

                const actionsEl = row.querySelector('[data-field="actions"]');

                const editButton = document.createElement('button');
                editButton.type = 'button';
                editButton.textContent = 'Edit';
                editButton.className = 'booking-edit-button';

                const deleteButton = document.createElement('button');
                deleteButton.type = 'button';
                deleteButton.textContent = 'Delete';
                deleteButton.className = 'booking-delete-button';

                actionsEl.append(editButton, deleteButton);

                deleteButton.addEventListener('click', async () => {
                    const confirmed = window.confirm(
                        `Are you sure you want to delete booking ${booking.id}?`
                    );

                    if (!confirmed) {
                        return;
                    }

                    deleteButton.disabled = true;
                    editButton.disabled = true;

                    try {
                        const response = await fetch(
                            `/api/bookings/${encodeURIComponent(booking.id)}`,
                            {
                                method: 'DELETE',
                            }
                        );

                        if (!response.ok) {
                            throw new Error(
                                `Failed to delete booking (${response.status})`
                            );
                        }

                        showMessage(
                            `Booking ${booking.id} deleted successfully.`
                        );

                        await loadBookings(currentPage);
                    } catch (error) {
                        console.error('Error deleting booking:', error);

                        showMessage(
                            'Unable to delete this booking. Please try again.',
                            true
                        );

                        deleteButton.disabled = false;
                        editButton.disabled = false;
                    }
                });

                editButton.addEventListener('click', () => {
                    const currentRow = actionsEl.closest('tr');

                    if (!currentRow) {
                        return;
                    }

                    const editRow = document.createElement('tr');
                    const editCell = document.createElement('td');

                    editCell.colSpan = 8;

                    const form = document.createElement('form');
                    form.className = 'booking-edit-form';

                    const createSelect = (
                        name,
                        labelText,
                        options,
                        selectedValue
                    ) => {
                        const label = document.createElement('label');
                        label.textContent = labelText;

                        const select = document.createElement('select');
                        select.name = name;
                        select.required = true;

                        options.forEach((optionValue) => {
                            const option = document.createElement('option');
                            option.value = optionValue;
                            option.textContent = optionValue;
                            option.selected = optionValue === selectedValue;
                            select.appendChild(option);
                        });

                        label.appendChild(select);
                        return label;
                    };

                    form.appendChild(
                        createSelect(
                            'ticketClass',
                            'Ticket Class',
                            ticketClasses,
                            booking.ticketClass
                        )
                    );

                    form.appendChild(
                        createSelect(
                            'selectedDay',
                            'Travel Day',
                            travelDays,
                            booking.selectedDay
                        )
                    );

                    const passengersContainer =
                        document.createElement('div');

                    passengersContainer.className =
                        'booking-passengers-form';

                    booking.passengers.forEach((passenger, index) => {
                        const passengerSection =
                            document.createElement('fieldset');

                        const legend = document.createElement('legend');

                        legend.textContent = `Passenger ${index + 1}`;
                        passengerSection.appendChild(legend);

                        ['firstName', 'lastName', 'email', 'phone'].forEach(
                            (field) => {
                                const label = document.createElement('label');

                                label.textContent =
                                    field.charAt(0).toUpperCase() +
                                    field.slice(1);

                                const input = document.createElement('input');

                                input.type =
                                    field === 'email' ? 'email' : 'text';

                                input.name =
                                    `passengers[${index}][${field}]`;

                                input.value = passenger[field] || '';
                                input.required = true;

                                label.appendChild(input);
                                passengerSection.appendChild(label);
                            }
                        );

                        passengersContainer.appendChild(passengerSection);
                    });

                    form.appendChild(passengersContainer);

                    const saveButton = document.createElement('button');
                    saveButton.type = 'submit';
                    saveButton.textContent = 'Save Changes';

                    const cancelButton = document.createElement('button');
                    cancelButton.type = 'button';
                    cancelButton.textContent = 'Cancel';

                    form.append(saveButton, cancelButton);

                    cancelButton.addEventListener('click', () => {
                        editRow.remove();
                        currentRow.hidden = false;
                    });

                    form.addEventListener('submit', async (event) => {
                        event.preventDefault();

                        const updatedBooking = {
                            ticketClass: form.elements.ticketClass.value,
                            selectedDay: form.elements.selectedDay.value,
                            passengers: Array.from(
                                form.querySelectorAll('fieldset'),
                                (section) => ({
                                    firstName: section.querySelector(
                                        '[name$="[firstName]"]'
                                    ).value.trim(),

                                    lastName: section.querySelector(
                                        '[name$="[lastName]"]'
                                    ).value.trim(),

                                    email: section.querySelector(
                                        '[name$="[email]"]'
                                    ).value.trim(),

                                    phone: section.querySelector(
                                        '[name$="[phone]"]'
                                    ).value.trim(),
                                })
                            ),
                        };

                        saveButton.disabled = true;
                        cancelButton.disabled = true;

                        try {
                            const response = await fetch(
                                `/api/bookings/${encodeURIComponent(booking.id)}`,
                                {
                                    method: 'PUT',
                                    headers: {
                                        'Content-Type': 'application/json',
                                    },
                                    body: JSON.stringify(updatedBooking),
                                }
                            );

                            if (!response.ok) {
                                throw new Error(
                                    `Failed to update booking (${response.status})`
                                );
                            }

                            showMessage(
                                `Booking ${booking.id} updated successfully.`
                            );

                            await loadBookings(currentPage);
                        } catch (error) {
                            console.error('Error updating booking:', error);

                            showMessage(
                                'Unable to update this booking. Please check the information and try again.',
                                true
                            );

                            saveButton.disabled = false;
                            cancelButton.disabled = false;
                        }
                    });

                    editCell.appendChild(form);
                    editRow.appendChild(editCell);

                    currentRow.after(editRow);
                    currentRow.hidden = true;
                });

                fragment.appendChild(row);
            });

            listEl.replaceChildren(fragment);
            tableEl.hidden = false;
        } catch (error) {
            if (currentRequest !== requestId) {
                return;
            }

            console.error('Error loading bookings:', error);

            loadingEl.hidden = true;
            paginationEl.hidden = true;
            errorEl.hidden = false;

            errorEl.textContent = error.message ||
                'Unable to load bookings right now. Please try again later.';
        }
    };

    // Changing any filter resets pagination to page 1.
    const applyFilters = () => {
        currentPage = 1;
        loadBookings(1);
    };

    ticketClassFilter.addEventListener('change', applyFilters);
    createdAfterFilter.addEventListener('change', applyFilters);
    createdBeforeFilter.addEventListener('change', applyFilters);

    filterForm.addEventListener('submit', (event) => {
        event.preventDefault();
        applyFilters();
    });

    clearButton.addEventListener('click', () => {
        filterForm.reset();
        applyFilters();
    });

    prevButton.addEventListener('click', () => {
        if (currentPage > 1) {
            loadBookings(currentPage - 1);
        }
    });

    nextButton.addEventListener('click', () => {
        loadBookings(currentPage + 1);
    });

    await loadBookings(currentPage);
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

    let users = [];

    const showStatus = (message, isError = false) => {
        statusEl.textContent = message;
        statusEl.classList.toggle('user-admin-error', isError);
        statusEl.hidden = message === '';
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
            const result = await callApi('/api/users?limit=50');
            if (result.status === 401) {
                return;
            }
            if (!result.ok || !Array.isArray(result.data?.data)) {
                throw new Error(`Failed to load users (${result.status})`);
            }

            const allUsers = [...result.data.data];
            for (let page = 2; page <= result.data.pagination.totalPages; page += 1) {
                const next = await callApi(`/api/users?limit=50&page=${page}`);
                if (!next.ok || !Array.isArray(next.data?.data)) {
                    throw new Error(`Failed to load users (${next.status})`);
                }
                allUsers.push(...next.data.data);
            }

            users = allUsers.map((user) => ({
                ...user,
                id: user.id ?? user._id,
                role: user.role?.name ?? user.role
            }));
            renderUsers();
            showStatus(users.length === 0 ? 'There are no users to show.' : '');
        } catch (error) {
            showStatus('Unable to load users right now. Please try again in a moment.', true);
        } finally {
            loadingEl.hidden = true;
        }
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

        if (button.dataset.action !== 'delete') {
            return;
        }

        showStatus('');
        deleteUser(selectedUser);
    });

    loadUsers();
};

const hookUsersCatalog = async () => {
    const listEl = document.getElementById('users-list');
    const templateEl = document.getElementById('user-row-template');
    const loadingEl = document.getElementById('users-loading');
    const errorEl = document.getElementById('users-error');
    const emptyEl = document.getElementById('users-empty');
    const tableEl = document.getElementById('users-table');
    const paginationEl = document.getElementById('users-pagination');
    const pageInfoEl = document.getElementById('users-page-info');
    const pageNumberEl = document.getElementById('users-page-number');
    const previousButton = document.getElementById('users-prev');
    const nextButton = document.getElementById('users-next');
    const messageEl = document.getElementById('users-message');
    const roleFilterEl = document.getElementById('users-role-filter');
    const searchInputEl = document.getElementById('users-search');
    const searchButton = document.getElementById('users-search-button');
    const clearButton = document.getElementById('users-clear-button');

    // Only run on the users administration page.
    if (!listEl || !templateEl) {
        return;
    }
    const limit = 10;
    const urlParams = new URLSearchParams(window.location.search);
    const requestedPage = Number(urlParams.get('page'));
    const requestedRole = urlParams.get('role') || '';
    const requestedSearch = urlParams.get('q') || '';

    roleFilterEl.value = requestedRole;
    searchInputEl.value = requestedSearch;

    let currentPage =
        Number.isInteger(requestedPage) && requestedPage > 0
            ? requestedPage
            : 1;

    const loadUsers = async () => {
        const params = new URLSearchParams({
            page: currentPage,
            limit,
        });

        if (roleFilterEl.value) {
            params.set('role', roleFilterEl.value);
        }

        if (searchInputEl.value.trim()) {
            params.set('q', searchInputEl.value.trim());
        }

        window.history.replaceState({}, '', `?${params.toString()}`);
        loadingEl.hidden = false;
        errorEl.hidden = true;
        emptyEl.hidden = true;
        tableEl.hidden = true;
        paginationEl.hidden = true;

        try {
            const response = await fetch(
                `/api/users?${params.toString()}`
            );

            if (!response.ok) {
                throw new Error(`Failed to load users (${response.status})`);
            }

            const result = await response.json();

            if (
                !Array.isArray(result.data) ||
                !result.pagination
            ) {
                throw new Error('Invalid users response');
            }

            const { data: users, pagination } = result;
            messageEl.textContent = 'Users loaded successfully.';

            loadingEl.hidden = true;
            listEl.replaceChildren();

            if (users.length === 0) {
                emptyEl.hidden = false;
            } else {
                const fragment = document.createDocumentFragment();

                users.forEach((user) => {
                    const row = templateEl.content.cloneNode(true);

                    row.querySelector('[data-field="display-name"]').textContent =
                        user.displayName;

                    row.querySelector('[data-field="username"]').textContent =
                        user.username;

                    row.querySelector('[data-field="email"]').textContent =
                        user.email;

                    row.querySelector('[data-field="role"]').textContent =
                        user.role?.name ?? 'Unknown';

                    row.querySelector('[data-field="created-at"]').textContent =
                        user.createdAt
                            ? new Date(user.createdAt).toLocaleDateString()
                            : 'Unknown';

                    fragment.appendChild(row);
                });

                listEl.replaceChildren(fragment);
                tableEl.hidden = false;
            }

            const start =
                pagination.totalItems === 0
                    ? 0
                    : (pagination.page - 1) * pagination.limit + 1;

            const end = Math.min(
                pagination.page * pagination.limit,
                pagination.totalItems
            );

            pageInfoEl.textContent =
                `Showing ${start} to ${end} of ${pagination.totalItems} users`;

            pageNumberEl.textContent =
                `Page ${pagination.page} of ${pagination.totalPages}`;

            previousButton.disabled = !pagination.hasPreviousPage;
            nextButton.disabled = !pagination.hasNextPage;

            paginationEl.hidden = false;
        } catch (error) {
            console.error('Error loading users:', error);

            loadingEl.hidden = true;
            errorEl.hidden = false;
            errorEl.textContent =
                'Unable to load users right now. Please try again later.';

            if (messageEl) {
                messageEl.textContent = 'Users could not be loaded.';
            }
        }
    };

    previousButton.addEventListener('click', () => {
        if (currentPage > 1) {
            currentPage -= 1;
            loadUsers();
        }
    });

    nextButton.addEventListener('click', () => {
        currentPage += 1;
        loadUsers();
    });
    searchButton.addEventListener('click', () => {
        currentPage = 1;
        loadUsers();
    });
    clearButton.addEventListener('click', () => {
        roleFilterEl.value = '';
        searchInputEl.value = '';
        currentPage = 1;
        loadUsers();
    });
    roleFilterEl.addEventListener('change', () => {
        currentPage = 1;
        loadUsers();
    });
    searchInputEl.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            currentPage = 1;
            loadUsers();
        }
    });

    loadUsers();
};
