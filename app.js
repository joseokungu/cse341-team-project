import express from 'express';
import Path from 'path';
import { fileURLToPath } from 'url';
import pkg from './package.json' with { type: 'json' };
import globalMiddleware from './src/middleware/global.js';
import routes from './src/routes/router.js';
import { loadSessionUser, sessionMiddleware } from './src/middleware/session.js';
import swaggerUi from 'swagger-ui-express';
import swaggerDocument from './swagger.json' with { type: 'json' };

const __filename = fileURLToPath(import.meta.url);
const __dirname = Path.dirname(__filename);

const app = express();

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// Add version info to res.locals for access in templates.
app.use((req, res, next) => {
    res.locals.appVersion = pkg.version;
    next();
});

// Configure static files and EJS templates.
app.use(express.static(Path.join(__dirname, 'public')));
app.set('view engine', 'ejs');
app.set('views', Path.join(__dirname, 'src/views'));

// Parse JSON and URL-encoded request bodies.
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Behind Render's proxy, trust the first proxy so secure session cookies work.
if ((process.env.NODE_ENV?.toLowerCase() || 'production') === 'production') {
    app.set('trust proxy', 1);
}

// Sessions must be set up before the routes. loadSessionUser then makes the signed-in
// user available as req.user and, in templates, as `user`.
app.use(sessionMiddleware);
app.use(loadSessionUser);

app.use(globalMiddleware);
app.use('/', routes);

// Catch requests that did not match a route.
app.use((req, res, next) => {
    const err = new Error('Page Not Found');
    err.status = 404;
    next(err);
});

// Render the appropriate error page.
app.use((err, req, res, next) => {
    const status = err.status || 500;
    const pages = {
        403: { template: '403', title: 'Access Denied' },
        404: { template: '404', title: 'Page Not Found' }
    };
    const { template, title } = pages[status] || { template: '500', title: 'Server Error' };
    const context = {
        title,
        error: err.message,
        stack: err.stack
    };

    return res.status(status).render(`errors/${template}`, context);
});

export default app;