"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
}

interface SidebarProps {
  items: NavItem[];
  title: string;
  subtitle?: string;
  accentColor?: string;
  footer?: React.ReactNode;
}

export function Sidebar({ items, title, subtitle, accentColor, footer }: SidebarProps) {
  const pathname = usePathname();

  return (
    <aside className="w-60 border-r border-zinc-200 bg-white flex flex-col h-full">
      <div className="px-4 py-5 border-b border-zinc-100">
        <div className="flex items-center gap-2">
          {accentColor && (
            <div className={`w-2 h-2 rounded-full ${accentColor}`} />
          )}
          <div>
            <h1 className="text-sm font-semibold text-zinc-900">{title}</h1>
            {subtitle && (
              <p className="text-xs text-zinc-500 mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>
      </div>
      <nav className="flex-1 px-2 py-3 space-y-0.5 overflow-y-auto">
        {items.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors",
                isActive
                  ? "bg-zinc-100 text-zinc-900 font-medium"
                  : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
              )}
            >
              <span className="w-4 h-4 flex-shrink-0">{item.icon}</span>
              {item.label}
            </Link>
          );
        })}
      </nav>
      {footer && (
        <div className="px-4 py-3 border-t border-zinc-100">
          {footer}
        </div>
      )}
    </aside>
  );
}
