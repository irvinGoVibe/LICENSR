import 'dotenv/config';
import { createCertificationApp } from './runtime.js';

export default createCertificationApp(process.env);
