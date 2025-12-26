
import sqlite3 from 'sqlite3';
import { open, Database as SQLiteDB } from 'sqlite';
import path from 'path';
import fs from 'fs';
import { Product, User, CompanyInfo, StoreSettings } from '../types';

const DB_PATH = path.join(__dirname, '../data/database.sqlite');
const JSON_DB_PATH = path.join(__dirname, '../data/db.json');

export class Database {
    private static db: SQLiteDB | null = null;

    static async getDb() {
        if (!this.db) {
            this.db = await open({
                filename: DB_PATH,
                driver: sqlite3.Database
            });
            await this.initialize();
        }
        return this.db;
    }

    private static async initialize() {
        const db = this.db!;

        // Enable foreign keys
        await db.exec('PRAGMA foreign_keys = ON;');

        // Create Tables
        await db.exec(`
            CREATE TABLE IF NOT EXISTS products (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT NOT NULL,
                subcategory TEXT NOT NULL,
                price REAL NOT NULL,
                originalPrice REAL,
                discount TEXT,
                image TEXT NOT NULL,
                views INTEGER NOT NULL DEFAULT 0,
                isNew INTEGER
            );
        `);

        await db.exec(`
            CREATE TABLE IF NOT EXISTS categories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL,
                subcategory TEXT NOT NULL,
                UNIQUE(category, subcategory)
            );
        `);

        await db.exec(`
            CREATE TABLE IF NOT EXISTS users (
                email TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                role TEXT NOT NULL
            );
        `);

        await db.exec(`
            CREATE TABLE IF NOT EXISTS kv_store (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
        `);

        // Check if data migration likely needed (empty products)
        const count = await db.get('SELECT count(*) as count FROM products');
        if (count.count === 0 && fs.existsSync(JSON_DB_PATH)) {
            console.log("Migrating data from JSON to SQLite...");
            const jsonData = JSON.parse(fs.readFileSync(JSON_DB_PATH, 'utf-8'));

            // Migrate Products
            if (jsonData.products) {
                const stmt = await db.prepare('INSERT OR REPLACE INTO products (id, name, category, subcategory, price, originalPrice, discount, image, views, isNew) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
                for (const p of jsonData.products) {
                    await stmt.run(p.id, p.name, p.category, p.subcategory, p.price, p.originalPrice, p.discount, p.image, p.views, p.isNew ? 1 : 0);
                }
                await stmt.finalize();
            }

            // Migrate Categories
            if (jsonData.categories) {
                const stmt = await db.prepare('INSERT OR IGNORE INTO categories (category, subcategory) VALUES (?, ?)');
                for (const [cat, subs] of Object.entries(jsonData.categories)) {
                    for (const sub of (subs as string[])) {
                        await stmt.run(cat, sub);
                    }
                }
                await stmt.finalize();
            }

            // Migrate Users
            if (jsonData.users) {
                const stmt = await db.prepare('INSERT OR REPLACE INTO users (name, email, role) VALUES (?, ?, ?)');
                for (const u of jsonData.users) {
                    await stmt.run(u.name, u.email, u.role);
                }
                await stmt.finalize();
            }

            // Migrate Company Info
            if (jsonData.companyInfo) {
                await db.run('INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)', 'companyInfo', JSON.stringify(jsonData.companyInfo));
            }

            // Migrate Settings
            if (jsonData.settings) {
                await db.run('INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)', 'settings', JSON.stringify(jsonData.settings));
            }
            console.log("Migration complete.");
        }
    }

    static async getProducts(): Promise<Product[]> {
        const db = await this.getDb();
        const rows = await db.all('SELECT * FROM products');
        return rows.map(r => ({
            ...r,
            isNew: r.isNew === 1
        }));
    }

    static async saveProducts(products: Product[]) {
        const db = await this.getDb();
        await db.run('DELETE FROM products'); // Simplistic approach: wipe and rewrite to match generic JSON logic of "saveProducts"
        if (products.length === 0) return;

        const placeholders = products.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(',');
        const values: any[] = [];
        products.forEach(p => {
            values.push(p.id, p.name, p.category, p.subcategory, p.price, p.originalPrice, p.discount, p.image, p.views, p.isNew ? 1 : 0);
        });

        // Batch insert might hit limits if too huge, but fine for small datasets
        await db.run(`INSERT INTO products (id, name, category, subcategory, price, originalPrice, discount, image, views, isNew) VALUES ${placeholders}`, values);
    }

    static async getCategories(): Promise<Record<string, string[]>> {
        const db = await this.getDb();
        const rows = await db.all('SELECT category, subcategory FROM categories');
        const map: Record<string, string[]> = {};
        for (const row of rows) {
            if (!map[row.category]) map[row.category] = [];
            map[row.category].push(row.subcategory);
        }
        return map;
    }

    static async saveCategories(categories: Record<string, string[]>) {
        const db = await this.getDb();
        await db.run('DELETE FROM categories');

        const stmt = await db.prepare('INSERT INTO categories (category, subcategory) VALUES (?, ?)');
        for (const [cat, subs] of Object.entries(categories)) {
            for (const sub of subs) {
                await stmt.run(cat, sub);
            }
        }
        await stmt.finalize();
    }

    static async getUsers(): Promise<User[]> {
        const db = await this.getDb();
        return await db.all('SELECT * FROM users');
    }

    static async saveUsers(users: User[]) {
        const db = await this.getDb();
        await db.run('DELETE FROM users');
        const stmt = await db.prepare('INSERT INTO users (name, email, role) VALUES (?, ?, ?)');
        for (const u of users) {
            await stmt.run(u.name, u.email, u.role);
        }
        await stmt.finalize();
    }

    static async getCompanyInfo(): Promise<CompanyInfo> {
        const db = await this.getDb();
        const row = await db.get('SELECT value FROM kv_store WHERE key = ?', 'companyInfo');
        return row ? JSON.parse(row.value) : {} as CompanyInfo;
    }

    static async saveCompanyInfo(info: CompanyInfo) {
        const db = await this.getDb();
        await db.run('INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)', 'companyInfo', JSON.stringify(info));
    }

    static async getSettings(): Promise<StoreSettings> {
        const db = await this.getDb();
        const row = await db.get('SELECT value FROM kv_store WHERE key = ?', 'settings');
        return row ? JSON.parse(row.value) : {} as StoreSettings;
    }

    static async saveSettings(settings: StoreSettings) {
        const db = await this.getDb();
        await db.run('INSERT OR REPLACE INTO kv_store (key, value) VALUES (?, ?)', 'settings', JSON.stringify(settings));
    }
}
