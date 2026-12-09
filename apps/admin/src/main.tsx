import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import MerchantWorkbench from './MerchantWorkbench';
import './merchant.css';
import './styles.css';
const client = new QueryClient({defaultOptions:{queries:{retry:0,staleTime:15000}}});
createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={client}><><div className="local-mode-banner" dir="rtl">تطوير محلي • جميع الأرصدة محاكاة فقط • No real payments <a href="/admin/merchant">استديو التاجر / Merchant Studio</a></div>{window.location.pathname.startsWith('/admin/merchant')?<MerchantWorkbench/>:<App/>}</></QueryClientProvider></React.StrictMode>);
