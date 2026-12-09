import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import App from './App';
import './styles.css';
const query = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false } } });
createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={query}><BrowserRouter><><div className="local-mode-banner" role="note" dir="rtl">HighStyle • مساحة Concierge محلية • المنتجات التجريبية ليست عروض بيع • الأرصدة محاكاة فقط <a href="http://localhost:3000/ar">المتجر الأصلي</a> <a href="http://localhost:5174/admin/merchant">استديو التاجر</a></div><App /></></BrowserRouter></QueryClientProvider></React.StrictMode>);
