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
    
    // New pagination variables and URL validation go here.
    
    const paginationEl = document.getElementById('bookings-pagination');
    const prevButton = document.getElementById('bookings-prev');
    const nextButton = document.getElementById('bookings-next');
    const pageInfoEl = document.getElementById('bookings-page-info');
    const summaryEl = document.getElementById('bookings-pagination-summary');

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

    let currentPage = readPositiveInteger('page', 1, Number.MAX_SAFE_INTEGER);
    const limit = readPositiveInteger('limit', 10, 50);

    const showMessage = (message, isError = false) => {
        if (!messageEl) {
            return;
        }

        messageEl.textContent = message;
        messageEl.classList.toggle('bookings-error', isError);
    };

    // Only run on the bookings administration page.
    if (!listEl || !templateEl) {
        return;
    }

        const loadBookings = async (page = currentPage) => {
        loadingEl.hidden = false;
        errorEl.hidden = true;
        emptyEl.hidden = true;
        tableEl.hidden = true;
        prevButton.disabled = true;
        nextButton.disabled = true;
        listEl.replaceChildren();

        try {
            const query = new URLSearchParams({
                page: String(page),
                limit: String(limit),
            });

            const response = await fetch(`/api/bookings?${query}`);

            if (!response.ok) {
                throw new Error(`Failed to load bookings (${response.status})`);
            }

            const { data: bookings, pagination } = await response.json();

            if (!Array.isArray(bookings) || !pagination) {
                throw new Error('Invalid bookings response');
            }

            if (page > Math.max(1, pagination.totalPages)) {
                await loadBookings(Math.max(1, pagination.totalPages));
                return;
            }

            currentPage = pagination.page;

            const url = new URL(window.location.href);
            url.searchParams.set('page', String(currentPage));
            url.searchParams.set('limit', String(limit));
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
                new Date(booking.createdAt).toLocaleDateString();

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
                        throw new Error(`Failed to delete booking (${response.status})`);
                    }

                    showMessage(`Booking ${booking.id} deleted successfully.`);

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

                const createSelect = (name, labelText, options, selectedValue) => {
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
                    createSelect('ticketClass', 'Ticket Class', ticketClasses, booking.ticketClass)
                );

                form.appendChild(
                    createSelect('selectedDay', 'Travel Day', travelDays, booking.selectedDay)
                );
                const passengersContainer = document.createElement('div');
                passengersContainer.className = 'booking-passengers-form';

                booking.passengers.forEach((passenger, index) => {
                    const passengerSection = document.createElement('fieldset');
                    const legend = document.createElement('legend');

                    legend.textContent = `Passenger ${index + 1}`;
                    passengerSection.appendChild(legend);

                    ['firstName', 'lastName', 'email', 'phone'].forEach((field) => {
                        const label = document.createElement('label');
                        label.textContent =
                            field.charAt(0).toUpperCase() + field.slice(1);

                        const input = document.createElement('input');
                        input.type = field === 'email' ? 'email' : 'text';
                        input.name = `passengers[${index}][${field}]`;
                        input.value = passenger[field] || '';
                        input.required = true;

                        label.appendChild(input);
                        passengerSection.appendChild(label);
                    });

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
                                firstName: section.querySelector('[name$="[firstName]"]').value.trim(),
                                lastName: section.querySelector('[name$="[lastName]"]').value.trim(),
                                email: section.querySelector('[name$="[email]"]').value.trim(),
                                phone: section.querySelector('[name$="[phone]"]').value.trim(),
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
                            throw new Error(`Failed to update booking (${response.status})`);
                        }

                        showMessage(`Booking ${booking.id} updated successfully.`);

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

        if (tableEl) {
            tableEl.hidden = false;
        }
            } catch (error) {
            console.error('Error loading bookings:', error);

            loadingEl.hidden = true;
            paginationEl.hidden = true;
            errorEl.hidden = false;

            errorEl.textContent =
                'Unable to load bookings right now. Please try again later.';
        }
    };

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
