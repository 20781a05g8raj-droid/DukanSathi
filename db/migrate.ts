import 'dotenv/config';
import { getDb, closeDb } from './connection';

const db = getDb();
const rows = db.prepare('SELECT filename, applied_at FROM migrations ORDER BY id ASC').all();
console.log('Migrations applied:', rows);
closeDb();
