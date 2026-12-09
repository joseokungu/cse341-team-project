document.addEventListener('DOMContentLoaded', () => {
    const root = document.getElementById('user-admin');
    if (!root) return;

    const tableBody = document.getElementById('user-table-body');
    const rowTemplate = document.getElementById('user-row-template');
    const editTemplate = document.getElementById('user-edit-template');
    const statusEl = document.getElementById('user-admin-status');
    const currentUserId = root.dataset.currentUserId;
    const currentRole = root.dataset.currentRole;
    let editingRow = null;

    const showStatus = (message, isError = false) => {
        if (!statusEl) return;
        statusEl.textContent = message;
        statusEl.classList.toggle('user-admin-error', isError);
        statusEl.hidden = message === '';
    };

    const closeEditForm = () => {
        if (!editingRow) return;
        const id = editingRow.dataset.userId;
        const original = document.querySelector(`#user-table-body tr[data-user-id="${CSS.escape(id)}"]`);
        if (original) original.remove();
        editingRow.remove();
        editingRow = null;
    };

    tableBody.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-action]');
        if (!button) return;
        const action = button.dataset.action;
        if (action !== 'edit' && action !== 'cancel') return;

        // Capture handlers run before the existing main.js listener. Stop it for
        // edit/cancel so inline editing does not also open the removed server form.
        event.stopImmediatePropagation();

        const row = button.closest('tr');
        if (!row) return;

        if (action === 'cancel') {
            if (editingRow) {
                editingRow.remove();
                editingRow = null;
                // Reload the list from the API through the existing hook after cancel.
                const table = document.getElementById('user-table');
                table.dispatchEvent(new CustomEvent('user-admin-refresh'));
            }
            return;
        }

        if (editingRow) editingRow.remove();
        const id = row.dataset.userId;
        const name = row.querySelector('[data-field="name"]')?.textContent || '';
        const username = row.querySelector('[data-field="username"]')?.textContent || '';
        const email = row.querySelector('[data-field="email"]')?.textContent || '';
        const role = row.querySelector('[data-field="role"]')?.textContent || '';

        const formRow = editTemplate.content.cloneNode(true).querySelector('tr');
        formRow.dataset.userId = id;
        const form = formRow.querySelector('form');
        form.elements.displayName.value = name.replace(/ \(you\)$/u, '');
        form.elements.username.value = username;
        form.elements.email.value = email;
        if (form.elements.role) form.elements.role.value = role;

        row.replaceWith(formRow);
        editingRow = formRow;
        form.elements.displayName.focus();
    }, true);

    tableBody.addEventListener('submit', async (event) => {
        const form = event.target.closest('form');
        if (!form || !form.classList.contains('user-edit-form')) return;
        event.preventEvent?.();
        event.preventDefault();

        const formRow = form.closest('tr');
        const id = formRow.dataset.userId;
        const errorEl = form.querySelector('[data-field="error"]');
        errorEl.hidden = true;

        const changes = {
            displayName: form.elements.displayName.value,
            username: form.elements.username.value,
            email: form.elements.email.value
        };
        if (form.elements.role) changes.role = form.elements.role.value;

        try {
            const response = await fetch(`/api/users/${encodeURIComponent(id)}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(changes)
            });
            if (response.status === 401) {
                window.location.href = '/login';
                return;
            }
            const data = response.status === 204 ? null : await response.json();
            if (!response.ok) {
                errorEl.textContent = data?.error || 'Unable to save those changes.';
                errorEl.hidden = false;
                return;
            }
            if (id === currentUserId && data.role !== currentRole) {
                window.location.reload();
                return;
            }

            const user = { ...data, id: data.id ?? data._id };
            const row = rowTemplate.content.cloneNode(true).querySelector('tr');
            row.dataset.userId = user.id;
            row.querySelector('[data-field="name"]').textContent = user.id === currentUserId
                ? `${user.displayName} (you)` : user.displayName;
            row.querySelector('[data-field="username"]').textContent = user.username;
            row.querySelector('[data-field="email"]').textContent = user.email;
            row.querySelector('[data-field="role"]').textContent = user.role;
            row.querySelector('[data-field="created"]').textContent = user.createdAt
                ? new Date(user.createdAt).toLocaleDateString() : '';
            formRow.replaceWith(row);
            editingRow = null;
            showStatus(`Updated ${user.displayName}.`);
        } catch (error) {
            errorEl.textContent = 'Unable to save those changes right now.';
            errorEl.hidden = false;
        }
    });
});
