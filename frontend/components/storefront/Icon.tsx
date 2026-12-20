
const shapes = {
  star: <path fill="currentColor" d="m12 2.4 2.94 6.05 6.7.91-4.85 4.7 1.16 6.6L12 17.53l-5.95 3.13 1.16-6.6-4.85-4.7 6.7-.91Z" />,
  heart: <path d="M20.4 5.6a5.5 5.5 0 0 0-7.8 0l-.6.7-.6-.7a5.5 5.5 0 0 0-7.8 7.8L12 21l8.4-7.6a5.5 5.5 0 0 0 0-7.8Z" />,
  sliders: <><path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/></>,
  tag: <><path d="M3 3h8l10 10-8 8L3 11Z" /><circle cx="7.5" cy="7.5" r="1" /></>,
  menu: <path d="M3 6h18M3 12h18M3 18h13" />,
  down: <path d="m6 9 6 6 6-6" />,
  sort: <path d="M8 3v18m-4-4 4 4 4-4M16 21V3m-4 4 4-4 4 4" />,
  bag: <><path d="M6 7h12l1 14H5L6 7Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
  arrow: <><path d="M4 12h16m-6-6 6 6-6 6" /></>,
  user: <><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" /></>,
  box: <><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v10l9 5 9-5V8M12 13v10M7 5.8l10 5.5" /></>,
  remove: <><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-10v1" /></>,
  refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1" /></>,
};

export default function Icon({ name, size = 22, className = "" }: { name: keyof typeof shapes; size?: number; className?: string }) {
  return <svg data-icon={name} className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[name]}</svg>;
}
