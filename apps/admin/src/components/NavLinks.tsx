'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  { href: '/', label: '总览', exact: true },
  { href: '/opportunities', label: '机会研究' },
  { href: '/projects', label: '网站项目' },
  { href: '/content', label: '内容' },
  { href: '/seo', label: 'SEO & GEO' },
  { href: '/growth', label: '增长' },
  { href: '/automation', label: '自动化' },
  { href: '/help', label: '使用说明' },
];

export default function NavLinks() {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-1" aria-label="主导航">
      {ITEMS.map((item) => {
        const active = item.exact ? pathname === '/' : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
              active ? 'bg-teal-500/20 text-teal-200' : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
