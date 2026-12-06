import 'dotenv/config';
import type { Hono } from 'hono';
import { createCertificationApp } from './runtime.js';

const app: Hono = createCertificationApp(process.env);
export default app;
