
import express, { Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { Database } from './models/database';

dotenv.config();

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Routes
app.get('/api/products', async (req: Request, res: Response) => {
    res.json(await Database.getProducts());
});

app.post('/api/products', async (req: Request, res: Response) => {
    // Note: In a real SQLite implementation, we would insert directly.
    // However, to keep consistency with the "load all, modify, save all" pattern the user likely expects/uses for simple syncing:
    const products = await Database.getProducts();
    const newProduct = { ...req.body, id: Date.now().toString() };
    products.push(newProduct);
    await Database.saveProducts(products); // This wipes and rewrites in the current SQLite impl
    res.status(201).json(newProduct);
});

app.put('/api/products', async (req: Request, res: Response) => {
    await Database.saveProducts(req.body);
    res.json(req.body);
});

app.put('/api/products/:id', async (req: Request, res: Response) => {
    const products = await Database.getProducts();
    const index = products.findIndex(p => p.id === req.params.id);
    if (index !== -1) {
        products[index] = { ...products[index], ...req.body };
        await Database.saveProducts(products);
        res.json(products[index]);
    } else {
        res.status(404).send('Product not found');
    }
});

app.delete('/api/products/:id', async (req: Request, res: Response) => {
    let products = await Database.getProducts();
    products = products.filter(p => p.id !== req.params.id);
    await Database.saveProducts(products);
    res.status(204).send();
});

app.get('/api/categories', async (req: Request, res: Response) => {
    res.json(await Database.getCategories());
});

app.post('/api/categories', async (req: Request, res: Response) => {
    await Database.saveCategories(req.body);
    res.json(await Database.getCategories());
});

app.get('/api/users', async (req: Request, res: Response) => {
    res.json(await Database.getUsers());
});

app.post('/api/users', async (req: Request, res: Response) => {
    await Database.saveUsers(req.body);
    res.json(await Database.getUsers());
});

app.get('/api/info', async (req: Request, res: Response) => {
    res.json({
        companyInfo: await Database.getCompanyInfo(),
        settings: await Database.getSettings()
    });
});

app.put('/api/info', async (req: Request, res: Response) => {
    if (req.body.companyInfo) {
        const current = await Database.getCompanyInfo();
        await Database.saveCompanyInfo({ ...current, ...req.body.companyInfo });
    }
    if (req.body.settings) {
        const current = await Database.getSettings();
        await Database.saveSettings({ ...current, ...req.body.settings });
    }
    res.json({
        companyInfo: await Database.getCompanyInfo(),
        settings: await Database.getSettings()
    });
});

// For Vercel, we need to export the app.
// Serverless environments might not support top-level await perfectly or might reuse instances.
// We'll wrap the logic to ensure DB is ready before handling requests.

const startServer = async () => {
    try {
        await Database.getDb();
        if (process.env.NODE_ENV !== 'production' && require.main === module) {
            app.listen(port, () => {
                console.log(`Server is running on port ${port}`);
            });
        }
    } catch (err) {
        console.error("Failed to initialize database", err);
    }
};

startServer();

// Export for Vercel Serverless
export default async (req: Request, res: Response) => {
    await Database.getDb(); // Ensure DB is initialized (re-entrant safe)
    app(req, res);
};
