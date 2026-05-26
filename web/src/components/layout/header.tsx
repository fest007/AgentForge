interface HeaderProps {
  title: string;
  actions?: React.ReactNode;
}

export function Header({ title, actions }: HeaderProps) {
  return (
    <header className="h-14 border-b border-zinc-200 bg-white px-6 flex items-center justify-between flex-shrink-0">
      <h2 className="text-sm font-medium text-zinc-900">{title}</h2>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}
