export function dashboardPage(req, res) {
    return res.render('dashboard', {
        title: 'My Dashboard'
    });
}

// Display the administration dashboard.
export function adminDashboardPage(req, res) {
    return res.render('admin-dashboard', {
        title: 'Admin Dashboard'
    });
}