import { Link as RouterLink, Outlet, useLocation } from "react-router-dom";
import { cn } from "cn";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tip } from "@/components/app/Tip";
import { useState } from "react";
import {
  ChevronsUpDown,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Smartphone,
  Sun,
  WifiOff,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { useInstall, useOnline } from "@/lib/pwa";
import { ErrorBoundary } from "./ErrorBoundary";
import { supabase } from "@/lib/supabase";
import { FetchNowIconButton, FetchNowProvider, FetchNowSidebarButton } from "./FetchNow";
import { LinkButton } from "./LinkButton";
import { isActive, NAV_ITEMS, useNavCounts, type FromState } from "./nav";
import { useTheme } from "./theme";

function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div
      role="status"
      className="sticky top-2 z-30 mx-auto mt-3 flex w-fit items-center gap-2 rounded-full bg-warning/15 px-4 py-2 text-sm text-warning shadow-sm"
    >
      <WifiOff size={16} /> You're offline. Changes will fail until you reconnect.
    </div>
  );
}

function BrandMark() {
  return <img src="/icon.svg" alt="" className="size-8 rounded-md" />;
}

function UserMenu({
  side,
  align = "end",
  expanded = false,
}: {
  side: "right" | "bottom" | "top";
  align?: "start" | "end";
  expanded?: boolean;
}) {
  const { session } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const email = session?.user.email ?? "";
  const install = useInstall();
  const avatar = (
    <Avatar className="size-8">
      <AvatarFallback className="bg-primary text-sm font-medium text-primary-foreground">
        {email.slice(0, 1).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {expanded ? (
          <button
            aria-label="Account"
            className="flex w-full items-center gap-3 rounded-md p-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            {avatar}
            <span className="flex min-w-0 flex-col">
              <span className="text-xs text-muted-foreground">Signed in as</span>
              <span className="truncate text-sm font-medium text-foreground">{email}</span>
            </span>
            <ChevronsUpDown size={16} className="ml-auto shrink-0 text-muted-foreground" />
          </button>
        ) : (
          <button
            aria-label="Account"
            className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {avatar}
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent side={side} align={align} className="w-60">
        <DropdownMenuLabel className="font-normal">
          <span className="block text-xs text-muted-foreground">Signed in as</span>
          <span className="block text-sm font-medium break-all">{email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate("/settings")}>
          <Settings /> Settings
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme(theme === "dark" ? "light" : "dark")}>
          {theme === "dark" ? <Sun /> : <Moon />} {theme === "dark" ? "Light mode" : "Dark mode"}
        </DropdownMenuItem>
        {install.mode === "prompt" && (
          <DropdownMenuItem onSelect={() => void install.install()}>
            <Smartphone /> Install app
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => void supabase?.auth.signOut()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const countLabel = (to: string, label: string, n?: number) =>
  !n
    ? label
    : to === "/tracker"
      ? `${label}, ${n} follow-up${n > 1 ? "s" : ""} due`
      : to === "/runs"
        ? `${label}, ${n} ${n > 1 ? "sources need" : "source needs"} attention`
        : `${label}, ${n}`;

const BADGE_CLASS = (to: string) =>
  to === "/tracker"
    ? "bg-warning text-warning-foreground"
    : to === "/runs"
      ? "bg-destructive text-white"
      : "bg-primary text-primary-foreground";

/** Nav icon with its count badge (Tracker: follow-ups due in warning colour; Runs: red sources). */
function NavIcon({
  to,
  Icon,
  n,
  active,
}: {
  to: string;
  Icon: typeof Plus;
  n?: number;
  active: boolean;
}) {
  return (
    <span className="relative inline-flex" aria-hidden>
      <Icon size={22} strokeWidth={active ? 2.25 : 1.75} />
      {!!n && (
        <span
          className={cn(
            "absolute -top-1.5 -right-2 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] leading-none font-semibold ring-2 ring-background",
            BADGE_CLASS(to),
          )}
        >
          {n > 99 ? "99+" : n}
        </span>
      )}
    </span>
  );
}

const COLLAPSE_KEY = "jc.sidebar.collapsed";
const readCollapsed = () => {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
};

/**
 * Desktop sidebar: expanded (brand, labelled Add job / Fetch now, nav with counts, account row) or
 * collapsed to a slim icon rail. The choice is remembered per browser.
 */
function DesktopSidebar({
  active,
  counts,
}: {
  active: (to: string) => boolean;
  counts: Record<string, number | undefined>;
}) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
    } catch {
      /* private mode: just don't remember */
    }
  };
  const toggleButton = (
    <Tip content={collapsed ? "Expand sidebar" : "Collapse sidebar"} side="right">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
        onClick={toggle}
        className="text-muted-foreground"
      >
        {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
      </Button>
    </Tip>
  );

  if (collapsed)
    return (
      <aside className="sticky top-0 z-30 hidden h-dvh w-20 shrink-0 flex-col items-center gap-2 border-r border-border bg-card py-4 md:flex">
        <RouterLink to="/" aria-label="Job Copilot home" className="mb-1">
          <BrandMark />
        </RouterLink>
        {toggleButton}
        <LinkButton size="icon" href="/add" aria-label="Add job" className="rounded-full">
          <Plus size={20} />
        </LinkButton>
        <FetchNowIconButton />
        <nav aria-label="Primary" className="mt-3 flex w-full flex-col items-center gap-1 px-2">
          {NAV_ITEMS.map(({ to, label, icon }) => {
            const on = active(to);
            return (
              <RouterLink
                key={to}
                to={to}
                aria-label={countLabel(to, label, counts[to])}
                aria-current={on ? "page" : undefined}
                className={`flex w-full flex-col items-center gap-1 rounded-md py-2 text-xs transition-colors ${
                  on
                    ? "bg-primary/10 font-medium text-primary"
                    : "text-foreground/75 hover:bg-muted hover:text-foreground"
                }`}
              >
                <NavIcon to={to} Icon={icon} n={counts[to]} active={on} />
                <span aria-hidden>{label}</span>
              </RouterLink>
            );
          })}
        </nav>
        <div className="mt-auto">
          <UserMenu side="right" />
        </div>
      </aside>
    );

  return (
    <aside className="sticky top-0 z-30 hidden h-dvh w-64 shrink-0 flex-col border-r border-border bg-card md:flex">
      <div className="flex items-center gap-2.5 px-4 pt-5 pb-4">
        <RouterLink
          to="/"
          aria-label="Job Copilot home"
          className="flex min-w-0 items-center gap-2.5"
        >
          <BrandMark />
          <span className="flex flex-col leading-tight">
            <span className="text-base font-bold tracking-tight text-foreground">Job Copilot</span>
            <span className="text-xs text-muted-foreground">Find · tailor · track</span>
          </span>
        </RouterLink>
        <div className="ml-auto">{toggleButton}</div>
      </div>

      <div className="flex flex-col gap-2 px-3">
        <LinkButton href="/add" className="justify-start font-medium w-full">
          <Plus size={18} />
          Add job
        </LinkButton>
        <FetchNowSidebarButton />
      </div>

      <nav aria-label="Primary" className="mt-5 flex flex-col gap-0.5 px-3">
        <p
          aria-hidden
          className="px-3 pb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase"
        >
          Workspace
        </p>
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
          const on = active(to);
          const n = counts[to];
          return (
            <RouterLink
              key={to}
              to={to}
              aria-label={countLabel(to, label, n)}
              aria-current={on ? "page" : undefined}
              className={`group relative flex h-10 items-center gap-3 rounded-md px-3 text-sm transition-colors ${
                on
                  ? "bg-primary/10 font-semibold text-primary"
                  : "text-foreground/75 hover:bg-muted hover:text-foreground"
              }`}
            >
              {on && (
                <span
                  aria-hidden
                  className="absolute inset-y-2 left-0 w-1 rounded-full bg-primary"
                />
              )}
              <Icon size={18} strokeWidth={on ? 2.25 : 1.75} aria-hidden />
              <span aria-hidden className="flex-1">
                {label}
              </span>
              {!!n && (
                <Badge aria-hidden className={cn("h-5 min-w-5 px-1.5", BADGE_CLASS(to))}>
                  {n > 99 ? "99+" : n}
                </Badge>
              )}
            </RouterLink>
          );
        })}
      </nav>

      <div className="mt-auto border-t border-border p-3">
        <UserMenu side="top" align="start" expanded />
      </div>
    </aside>
  );
}

/**
 * Desktop (md+): expandable sidebar (collapses to an icon rail) with counts, Add job, Fetch now, account.
 * Mobile: a top bar (brand, Fetch now, Add job, account) and a bottom tab bar.
 */
export function AppShell() {
  const location = useLocation();
  const from = (location.state as FromState)?.from;
  const counts = useNavCounts();
  const active = (to: string) => isActive(location.pathname, to, from);

  return (
    <FetchNowProvider>
      <div className="flex min-h-dvh bg-muted/50 dark:bg-background">
        <DesktopSidebar active={active} counts={counts} />

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b bg-background/90 px-4 backdrop-blur-lg backdrop-saturate-150 md:hidden">
            <RouterLink to="/" className="flex items-center gap-2">
              <BrandMark />
              <span className="text-base font-bold tracking-tight text-foreground">
                Job Copilot
              </span>
            </RouterLink>
            <div className="ml-auto flex items-center gap-1">
              <FetchNowIconButton placement="bottom" />
              <LinkButton
                variant="ghost"
                size="icon"
                href="/add"
                aria-label="Add job"
                className="size-10 rounded-full"
              >
                <Plus className="size-[22px]" />
              </LinkButton>
              <div className="ml-1">
                <UserMenu side="bottom" />
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] md:px-8 md:pb-12">
            <OfflineBanner />
            <ErrorBoundary resetKey={location.pathname}>
              <Outlet />
            </ErrorBoundary>
          </main>
        </div>

        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg backdrop-saturate-150 md:hidden"
        >
          {NAV_ITEMS.map(({ to, label, icon }) => {
            const on = active(to);
            return (
              <RouterLink
                key={to}
                to={to}
                aria-label={countLabel(to, label, counts[to])}
                aria-current={on ? "page" : undefined}
                className={`flex h-16 flex-col items-center justify-center gap-1 text-xs ${
                  on ? "font-medium text-primary" : "text-muted-foreground"
                }`}
              >
                <NavIcon to={to} Icon={icon} n={counts[to]} active={on} />
                <span aria-hidden>{label}</span>
              </RouterLink>
            );
          })}
        </nav>
      </div>
    </FetchNowProvider>
  );
}
