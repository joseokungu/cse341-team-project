// Generates swagger.json from the OpenAPI comments in the route files.
// Run it with `npm run swagger` after adding or changing any API route, and commit
// the regenerated swagger.json. app.js serves it at /api-docs, and Render serves the
// committed file, so it is not generated during deployment.
//
// Foundation change: this is a new file.
// Week 5 change: added shared Page, Limit, Order parameters and Pagination,
// QueryError schemas for the paginated list routes.
// Week 6 change: added the ValidationError schema for the trip write routes.
import { writeFileSync } from 'node:fs';
import swaggerJsdoc from 'swagger-jsdoc';

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Kizuna Rail API',
      version: '1.0.0',
      description: 'JSON API for the Kizuna Rail scenic train trips application'
    },
    servers: [
      {
        // A relative URL, so Try it out works locally and on Render.
        url: '/',
        description: 'Current server'
      }
    ],
    components: {
      // Shared query parameters. Routes reference them with
      // - $ref: '#/components/parameters/Page'
      parameters: {
        Page: {
          name: 'page',
          in: 'query',
          required: false,
          description: 'Page number, starting at 1.',
          schema: { type: 'integer', minimum: 1, default: 1 }
        },
        Limit: {
          name: 'limit',
          in: 'query',
          required: false,
          description: 'Items per page (1 to 50).',
          schema: { type: 'integer', minimum: 1, maximum: 50, default: 10 }
        },
        Order: {
          name: 'order',
          in: 'query',
          required: false,
          description: 'Sort direction.',
          schema: { type: 'string', enum: ['asc', 'desc'] }
        }
      },

      schemas: {
        // Shared error shape. Routes reference it with
        // $ref: '#/components/schemas/Error'. It matches the controllers, which
        // return { error: "message" }.
        Error: {
          type: 'object',
          properties: {
            error: {
              type: 'string',
              example: 'Failed to fetch trains'
            }
          }
        },
        // Error for an invalid query parameter (status 400).
        QueryError: {
          type: 'object',
          properties: {
            error: { type: 'string', example: 'limit must be at most 50' },
            field: { type: 'string', example: 'limit' }
          }
        },
        // Error for an invalid or conflicting request body (status 400 or 409). It
        // names the field that caused the problem.
        ValidationError: {
          type: 'object',
          properties: {
            error: { type: 'string', example: 'region must be one of: central, hokkaido, kansai, northern' },
            field: { type: 'string', example: 'region' }
          }
        },
        // The pagination block returned by every paginated list route.
        Pagination: {
          type: 'object',
          properties: {
            page: { type: 'integer', example: 1 },
            limit: { type: 'integer', example: 10 },
            totalItems: { type: 'integer', example: 6 },
            totalPages: { type: 'integer', example: 1 },
            hasNextPage: { type: 'boolean', example: false },
            hasPreviousPage: { type: 'boolean', example: false }
          }
        }
      }
    }
  },
  apis: ['./src/routes/*.js']
};

const swaggerSpec = swaggerJsdoc(options);

writeFileSync('./swagger.json', JSON.stringify(swaggerSpec, null, 2));
console.log('Swagger documentation generated.');