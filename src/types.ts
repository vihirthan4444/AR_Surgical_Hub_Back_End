
export interface Product {
    id: string;
    name: string;
    category: string;
    subcategory: string;
    price: number;
    originalPrice?: number;
    discount?: string;
    image: string;
    views: number;
    isNew?: boolean;
}

export interface User {
    name: string;
    email: string;
    role: 'Customer' | 'Medical Professional' | 'Admin';
}

export interface CompanyInfo {
    address: string;
    phone: string;
    email: string;
    regNo: string;
    description: string;
    workingHours: string;
}

export interface StoreSettings {
    storeName: string;
    logoUrl: string | null;
    bannerText: string;
}
