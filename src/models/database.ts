
import mongoose, { Schema, Document } from 'mongoose';
import fs from 'fs';
import path from 'path';
import { Product, User, CompanyInfo, StoreSettings } from '../types';

const JSON_DB_PATH = path.join(__dirname, '../data/db.json');

// --- Schemas & Models ---

const ProductSchema = new Schema({
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    category: { type: String, required: true },
    subcategory: { type: String, required: true },
    price: { type: Number, required: true },
    originalPrice: Number,
    discount: String,
    image: { type: String, required: true },
    views: { type: Number, default: 0 },
    isNewItem: { type: Boolean, default: false } // 'isNew' is reserved in Mongoose Document
}, { timestamps: true });

const CategorySchema = new Schema({
    category: { type: String, required: true },
    subcategories: [{ type: String }]
});

const UserSchema = new Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    role: { type: String, required: true }
});

const KVStoreSchema = new Schema({
    key: { type: String, required: true, unique: true },
    value: { type: Schema.Types.Mixed, required: true }
});

// Use 'models' check to prevent overwrite error in HMR/Serverless
const ProductModel = mongoose.models.Product || mongoose.model('Product', ProductSchema);
const CategoryModel = mongoose.models.Category || mongoose.model('Category', CategorySchema);
const UserModel = mongoose.models.User || mongoose.model('User', UserSchema);
const KVStoreModel = mongoose.models.KVStore || mongoose.model('KVStore', KVStoreSchema);

export class Database {
    private static isConnected = false;

    static async getDb() {
        if (this.isConnected) return;

        try {
            const uri = process.env.MONGODB_URI;
            if (!uri) throw new Error('MONGODB_URI is not defined in .env');

            await mongoose.connect(uri);
            this.isConnected = true;
            console.log("Connected to MongoDB Atlas");

            await this.initialize();
        } catch (error) {
            console.error("MongoDB connection error:", error);
            throw error;
        }
    }

    private static async initialize() {
        // Migration logic: Check if empty and populate from JSON
        const productCount = await ProductModel.countDocuments();
        if (productCount === 0 && fs.existsSync(JSON_DB_PATH)) {
            console.log("Migrating data from JSON to MongoDB...");
            try {
                const jsonData = JSON.parse(fs.readFileSync(JSON_DB_PATH, 'utf-8'));

                if (jsonData.products) {
                    await ProductModel.insertMany(jsonData.products.map((p: any) => ({
                        ...p,
                        isNewItem: p.isNew // map 'isNew' to 'isNewItem'
                    })));
                }

                if (jsonData.categories) {
                    const cats = Object.entries(jsonData.categories).map(([cat, subs]) => ({
                        category: cat,
                        subcategories: subs
                    }));
                    await CategoryModel.insertMany(cats);
                }

                if (jsonData.users) {
                    await UserModel.insertMany(jsonData.users);
                }

                if (jsonData.companyInfo) {
                    await KVStoreModel.create({ key: 'companyInfo', value: jsonData.companyInfo });
                }

                if (jsonData.settings) {
                    await KVStoreModel.create({ key: 'settings', value: jsonData.settings });
                }
                console.log("Migration complete.");
            } catch (e) {
                console.error("Migration failed:", e);
            }
        }
    }

    static async getProducts(): Promise<Product[]> {
        await this.getDb();
        const docs = await ProductModel.find().lean();
        return docs.map((d: any) => ({
            id: d.id,
            name: d.name,
            category: d.category,
            subcategory: d.subcategory,
            price: d.price,
            originalPrice: d.originalPrice,
            discount: d.discount,
            image: d.image,
            views: d.views,
            isNew: d.isNewItem
        }));
    }

    static async saveProducts(products: Product[]) {
        await this.getDb();
        // Sync Strategy: Replace all content
        // In a High-load prod env, you would diff or patch. For specific "save all" request:
        await ProductModel.deleteMany({});
        if (products.length > 0) {
            await ProductModel.insertMany(products.map(p => ({
                ...p,
                isNewItem: p.isNew
            })));
        }
    }

    static async getCategories(): Promise<Record<string, string[]>> {
        await this.getDb();
        const docs = await CategoryModel.find().lean();
        const map: Record<string, string[]> = {};
        docs.forEach((d: any) => {
            map[d.category] = d.subcategories;
        });
        return map;
    }

    static async saveCategories(categories: Record<string, string[]>) {
        await this.getDb();
        await CategoryModel.deleteMany({});
        const cats = Object.entries(categories).map(([cat, subs]) => ({
            category: cat,
            subcategories: subs
        }));
        if (cats.length > 0) await CategoryModel.insertMany(cats);
    }

    static async getUsers(): Promise<User[]> {
        await this.getDb();
        const docs = await UserModel.find().lean();
        return docs.map((d: any) => ({
            name: d.name,
            email: d.email,
            role: d.role
        }));
    }

    static async saveUsers(users: User[]) {
        await this.getDb();
        await UserModel.deleteMany({});
        if (users.length > 0) await UserModel.insertMany(users);
    }

    static async getCompanyInfo(): Promise<CompanyInfo> {
        await this.getDb();
        const doc = await KVStoreModel.findOne({ key: 'companyInfo' }).lean();
        return (doc?.value as CompanyInfo) || {} as CompanyInfo;
    }

    static async saveCompanyInfo(info: CompanyInfo) {
        await this.getDb();
        await KVStoreModel.findOneAndUpdate(
            { key: 'companyInfo' },
            { value: info },
            { upsert: true, new: true }
        );
    }

    static async getSettings(): Promise<StoreSettings> {
        await this.getDb();
        const doc = await KVStoreModel.findOne({ key: 'settings' }).lean();
        return (doc?.value as StoreSettings) || {} as StoreSettings;
    }

    static async saveSettings(settings: StoreSettings) {
        await this.getDb();
        await KVStoreModel.findOneAndUpdate(
            { key: 'settings' },
            { value: settings },
            { upsert: true, new: true }
        );
    }
}
