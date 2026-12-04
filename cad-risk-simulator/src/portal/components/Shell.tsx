import React, { useState } from 'react';
import { HeartPulse, LogOut, Menu, X } from 'lucide-react';
import { useSession } from '../session';
import { initials } from './ui';

export interface NavItem { path: string; label: string; icon: React.ReactNode; match?: (p: string) => boolean }

export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <span className="cc-brand-mark" style={{ width: size, height: size }}>
      <HeartPulse size={size * 0.58} color="#fff" strokeWidth={2.2} />
    </span>
  );
}

export function Brand() {
  return (
    <div className="cc-brand">
      <BrandMark />
      <div>CardioCare<small>CAD early prediction</small></div>
    </div>
  );
}

export function Shell({ nav, path, title, subtitle, actions, children }: {
  nav: { section?: string; items: NavItem[] }[]; path: string; title: React.ReactNode; subtitle?: React.ReactNode;
  actions?: React.ReactNode; children: React.ReactNode;
}) {
  const { user, logout } = useSession();
  const [open, setOpen] = useState(false);
  return (
    <div className="cc-shell">
      <aside className={`cc-side${open ? ' open' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Brand />
          {open && <button className="cc-btn ghost sm" onClick={() => setOpen(false)} aria-label="Close menu"><X size={14} /></button>}
        </div>
        {nav.map((sec, i) => (
          <nav className="cc-nav" key={i}>
            {sec.section && <div className="cc-nav-label">{sec.section}</div>}
            {sec.items.map((it) => {
              const active = it.match ? it.match(path) : path === it.path;
              return (
                <a key={it.path} href={`#${it.path}`} className={active ? 'active' : ''} onClick={() => setOpen(false)}>
                  {it.icon}{it.label}
                </a>
              );
            })}
          </nav>
        ))}
        <div className="cc-side-foot">
          <div className="cc-user">
            <div className="cc-avatar">{initials(user?.name)}</div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user?.name}</b>
              <small>{user?.role}</small>
            </div>
            <button className="cc-btn sm" style={{ background: 'transparent', border: '1px solid rgba(255,255,255,.15)' }} onClick={logout} aria-label="Sign out" title="Sign out"><LogOut size={14} /></button>
          </div>
        </div>
      </aside>
      <main className="cc-main">
        <div className="cc-mobile-bar">
          <Brand />
          <button onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={22} /></button>
        </div>
        <div className="cc-top">
          <div>
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{actions}</div>}
        </div>
        <div className="cc-content">{children}</div>
      </main>
    </div>
  );
}
