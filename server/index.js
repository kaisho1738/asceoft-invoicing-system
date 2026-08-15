import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import express from 'express';
import cors from 'cors';
import { appAuthMiddleware } from './auth.js';
import webhookRoutes from './routes/webhookRoutes.js';
import cronRoutes from './routes/cronRoutes.js';
import clientRoutes from './routes/clientRoutes.js';
import invoiceRoutes from './routes/invoiceRoutes.js';
import companyRoutes from './routes/companyRoutes.js';

const app = express();
const allowedOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
app.use(cors({ origin: allowedOrigin }));

// Webhook placed before express & auth to maintain raw body signiture verification (svix) and bypass regular auth
app.use('/api/webhooks', webhookRoutes);

// Email-polling through Supabase cron, protected by CRON_SECRET
app.use('/api/cron', cronRoutes);

app.use(express.json({ limit: '10mb' }));
app.use(appAuthMiddleware);

// Routes
app.use('/api/clients', clientRoutes); //all client routes to be prefixed with /api/clients
app.use('/api/invoices', invoiceRoutes); //all invoice routes to be prefixed with /api/invoices
app.use('/api/company', companyRoutes); //all company routes to be prefixed with /api/company
/*
Main Flow of the server:
1. index.js receives HTTP requests, and calls the appropriate route file.
2. The route file handles the HTTP request, and calls the appropriate service function.
3. The service function handles verifications/requirements, and calls the appropriate repository function.
4. The repository function performs the DB operation, and returns the data to the service function.
5. The service function formats the data, and returns it to the route file.
*/

if (process.env.NODE_ENV !== 'production') {
  const PORT = process.env.PORT || 4000;
  app.listen(PORT, () => {
    console.log(`Client management server listening on http://localhost:${PORT}`);
  });
}

export default app;
