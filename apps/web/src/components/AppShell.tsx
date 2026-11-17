import { Link as RouterLink, Outlet, useLocation } from "react-router-dom";
import {
  Avatar,
  Badge,
  Button,
  Chip,
  Tooltip,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownSection,
  DropdownTrigger,
  Navbar,
  NavbarBrand,
  NavbarContent,
  NavbarItem,
} from "@heroui/react";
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
      className="sticky top-2 z-30 mx-auto mt-3 flex w-fit items-center gap-2 rounded-full bg-warning-100 px-4 py-2 text-small text-warning-800 shadow-sm"
    >
      <WifiOff size={16} /> You're offline. Changes will fail until you reconnect.
    </div>
  );
}

function BrandMark() {
  return <img src="/icon.svg" alt="" className="size-8 rounded-medium" />;
}

function UserMenu({
  placement,
  expanded = false,
}: {
  placement: "right-end" | "bottom-end" | "top-start";
  expanded?: boolean;
}) {
  const { session } = useAuth();
  const { theme, setTheme } = useTheme();
  const email = session?.user.email ?? "";
  const install = useInstall();
  const avatar = <Avatar size="sm" name={email.slice(0, 1).toUpperCase()} color="primary" />;
  return (
    <Dropdown placement={placement}>
      <DropdownTrigger>
        {expanded ? (
          <button
            aria-label="Account"
            className="flex w-full items-center gap-3 rounded-medium p-2 text-left outline-none hover:bg-default-100 data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-focus"
          >
            {avatar}
            <span className="flex min-w-0 flex-col">
              <span className="text-tiny text-default-500">Signed in as</span>
              <span className="truncate text-small font-medium text-foreground">{email}</span>
            </span>
            <ChevronsUpDown size={16} className="ml-auto shrink-0 text-default-400" />
          </button>
        ) : (
          <button
            aria-label="Account"
            className="rounded-full outline-none data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-focus"
          >
            {avatar}
          </button>
        )}
      </DropdownTrigger>
      <DropdownMenu aria-label="Account">
        <DropdownSection showDivider>
          <DropdownItem key="who" isReadOnly className="cursor-default opacity-100">
            <span className="block text-tiny text-default-500">Signed in as</span>
            <span className="block text-small font-medium break-all">{email}</span>
          </DropdownItem>
          <DropdownItem key="settings" href="/settings" startContent={<Settings size={16} />}>
            Settings
          </DropdownItem>
          <DropdownItem
            key="theme"
            startContent={theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            onPress={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </DropdownItem>
          {install.mode === "prompt" ? (
            <DropdownItem
              key="install"
              startContent={<Smartphone size={16} />}
              onPress={() => void install.install()}
            >
              Install app
            </DropdownItem>
          ) : null}
        </DropdownSection>
        <DropdownSection>
          <DropdownItem
            key="signout"
            color="danger"
            className="text-danger"
            startContent={<LogOut size={16} />}
            onPress={() => supabase?.auth.signOut()}
          >
            Sign out
          </DropdownItem>
        </DropdownSection>
      </DropdownMenu>
    </Dropdown>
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

const badgeColor = (to: string) =>
  to === "/tracker" ? "warning" : to === "/runs" ? "danger" : "primary";

/** Nav icon with its count badge (Tracker shows follow-ups due, in warning colour). */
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
    <Badge
      content={n && n > 99 ? "99+" : n}
      isInvisible={!n}
      size="sm"
      color={badgeColor(to)}
      shape="circle"
      aria-hidden
    >
      <Icon size={22} strokeWidth={active ? 2.25 : 1.75} />
    </Badge>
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
    <Tooltip content={collapsed ? "Expand sidebar" : "Collapse sidebar"} placement="right">
      <Button
        isIconOnly
        size="sm"
        variant="light"
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
        onPress={toggle}
        className="text-default-500"
      >
        {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
      </Button>
    </Tooltip>
  );

  if (collapsed)
    return (
      <aside className="sticky top-0 z-30 hidden h-dvh w-20 shrink-0 flex-col items-center gap-2 border-r border-divider bg-content1 py-4 md:flex">
        <RouterLink to="/" aria-label="Job Copilot home" className="mb-1">
          <BrandMark />
        </RouterLink>
        {toggleButton}
        <LinkButton href="/add" isIconOnly color="primary" radius="full" aria-label="Add job">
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
                className={`flex w-full flex-col items-center gap-1 rounded-medium py-2 text-tiny transition-colors ${
                  on
                    ? "bg-primary/10 font-medium text-primary"
                    : "text-default-600 hover:bg-default-100 hover:text-foreground"
                }`}
              >
                <NavIcon to={to} Icon={icon} n={counts[to]} active={on} />
                <span aria-hidden>{label}</span>
              </RouterLink>
            );
          })}
        </nav>
        <div className="mt-auto">
          <UserMenu placement="right-end" />
        </div>
      </aside>
    );

  return (
    <aside className="sticky top-0 z-30 hidden h-dvh w-64 shrink-0 flex-col border-r border-divider bg-content1 md:flex">
      <div className="flex items-center gap-2.5 px-4 pt-5 pb-4">
        <RouterLink
          to="/"
          aria-label="Job Copilot home"
          className="flex min-w-0 items-center gap-2.5"
        >
          <BrandMark />
          <span className="flex flex-col leading-tight">
            <span className="text-medium font-bold tracking-tight text-foreground">
              Job Copilot
            </span>
            <span className="text-tiny text-default-500">Find · tailor · track</span>
          </span>
        </RouterLink>
        <div className="ml-auto">{toggleButton}</div>
      </div>

      <div className="flex flex-col gap-2 px-3">
        <LinkButton
          href="/add"
          color="primary"
          fullWidth
          className="justify-start font-medium"
          startContent={<Plus size={18} />}
        >
          Add job
        </LinkButton>
        <FetchNowSidebarButton />
      </div>

      <nav aria-label="Primary" className="mt-5 flex flex-col gap-0.5 px-3">
        <p
          aria-hidden
          className="px-3 pb-1.5 text-tiny font-medium tracking-wide text-default-400 uppercase"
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
              className={`group relative flex h-10 items-center gap-3 rounded-medium px-3 text-small transition-colors ${
                on
                  ? "bg-primary/10 font-semibold text-primary"
                  : "text-default-600 hover:bg-default-100 hover:text-foreground"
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
                <Chip
                  aria-hidden
                  size="sm"
                  variant={on ? "solid" : "flat"}
                  color={badgeColor(to)}
                  classNames={{ base: "h-5 min-w-5 px-1", content: "px-1 text-tiny font-semibold" }}
                >
                  {n > 99 ? "99+" : n}
                </Chip>
              )}
            </RouterLink>
          );
        })}
      </nav>

      <div className="mt-auto border-t border-divider p-3">
        <UserMenu placement="top-start" expanded />
      </div>
    </aside>
  );
}

/**
 * Desktop (md+): expandable sidebar (collapses to an icon rail) with counts, Add job, Fetch now, account.
 * Mobile: HeroUI Navbar on top (brand, Fetch now, Add job, account) and a bottom tab bar.
 */
export function AppShell() {
  const location = useLocation();
  const from = (location.state as FromState)?.from;
  const counts = useNavCounts();
  const active = (to: string) => isActive(location.pathname, to, from);

  return (
    <FetchNowProvider>
      <div className="flex min-h-dvh bg-default-50 dark:bg-background">
        <DesktopSidebar active={active} counts={counts} />

        <div className="flex min-w-0 flex-1 flex-col">
          <Navbar
            isBordered
            maxWidth="full"
            height="3.5rem"
            className="md:hidden"
            classNames={{ wrapper: "px-4" }}
          >
            <NavbarContent justify="start">
              <NavbarBrand>
                <RouterLink to="/" className="flex items-center gap-2">
                  <BrandMark />
                  <span className="text-medium font-bold tracking-tight text-foreground">
                    Job Copilot
                  </span>
                </RouterLink>
              </NavbarBrand>
            </NavbarContent>
            <NavbarContent justify="end" className="gap-1">
              <NavbarItem>
                <FetchNowIconButton placement="bottom" />
              </NavbarItem>
              <NavbarItem>
                <LinkButton
                  href="/add"
                  isIconOnly
                  variant="light"
                  radius="full"
                  aria-label="Add job"
                >
                  <Plus size={22} />
                </LinkButton>
              </NavbarItem>
              <NavbarItem className="ml-1">
                <UserMenu placement="bottom-end" />
              </NavbarItem>
            </NavbarContent>
          </Navbar>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] md:px-8 md:pb-12">
            <OfflineBanner />
            <ErrorBoundary resetKey={location.pathname}>
              <Outlet />
            </ErrorBoundary>
          </main>
        </div>

        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-divider bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg backdrop-saturate-150 md:hidden"
        >
          {NAV_ITEMS.map(({ to, label, icon }) => {
            const on = active(to);
            return (
              <RouterLink
                key={to}
                to={to}
                aria-label={countLabel(to, label, counts[to])}
                aria-current={on ? "page" : undefined}
                className={`flex h-16 flex-col items-center justify-center gap-1 text-tiny ${
                  on ? "font-medium text-primary" : "text-default-500"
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
