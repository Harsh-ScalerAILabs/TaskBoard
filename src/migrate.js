// Creates or updates the schema, then exits. Deploys run this with the migration login
// before starting the app, which runs with a login that cannot change the schema.
import { openDb } from './db.js';
const db=await openDb(process.env.DATABASE_URL,{migrate:true});
await db.close();
console.log('Database schema is up to date.');
