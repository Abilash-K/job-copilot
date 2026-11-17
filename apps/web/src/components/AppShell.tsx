import { Link as RouterLink, Outlet, useLocation } from "react-router-dom";
import { cn } from "cn";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { useQuery } from "@tanstack/react-query";
import { listRuns } from "@/lib/ops";
import { ago } from "@/lib/format";
import { useState } from "react";
import {
  ChevronsUpDown,
  CloudDownload,
  Loader2,
  LogOut,
  Moon,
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
import { FetchNowIconButton, FetchNowProvider, useFetchNow } from "./FetchNow";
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
  return <img src="/icon.svg" alt="" className="size-8 shrink-0 rounded-md" />;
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
          <SidebarMenuButton size="lg" aria-label="Account">
            {avatar}
            <span className="grid min-w-0 leading-tight">
              <span className="text-xs text-muted-foreground">Signed in as</span>
              <span className="truncate text-sm font-medium text-foreground">{email}</span>
            </span>
            <ChevronsUpDown className="ml-auto text-muted-foreground" />
          </SidebarMenuButton>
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

/** Sidebar count badges: Inbox stays a plain number; Tracker/Runs keep their alert colours. */
const SIDEBAR_BADGE: Record<string, string> = {
  "/tracker":
    "bg-warning text-warning-foreground peer-hover/menu-button:text-warning-foreground peer-data-[active=true]/menu-button:text-warning-foreground",
  "/runs":
    "bg-destructive text-white peer-hover/menu-button:text-white peer-data-[active=true]/menu-button:text-white",
};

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
const readOpen = () => {
  try {
    return localStorage.getItem(COLLAPSE_KEY) !== "1";
  } catch {
    return true;
  }
};

/** Sidebar "Fetch now": label + when the last run started (hidden on /runs, which has its own). */
function SidebarFetchNow() {
  const m = useFetchNow();
  const { pathname } = useLocation();
  const last = useQuery({ queryKey: ["runs", "latest"], queryFn: () => listRuns(1) });
  if (pathname.startsWith("/runs")) return null;
  const run = last.data?.[0];
  const note = m.isSuccess
    ? "Started — see Runs"
    : m.isError
      ? "Couldn't start"
      : run?.started_at
        ? `Last run ${ago(run.started_at)}`
        : "No runs yet";
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        size="lg"
        aria-label="Fetch now"
        tooltip="Fetch now"
        disabled={m.isPending}
        onClick={() => m.mutate()}
        className={cn(
          m.isSuccess && "text-success hover:text-success",
          m.isError && "text-destructive hover:text-destructive",
        )}
      >
        {m.isPending ? <Loader2 className="animate-spin" /> : <CloudDownload />}
        <span className="flex min-w-0 flex-col leading-tight group-data-[collapsible=icon]:hidden">
          <span className="font-medium">Fetch now</span>
          <span aria-hidden className="truncate text-xs text-muted-foreground">
            {note}
          </span>
        </span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/**
 * Desktop navigation: the shadcn Sidebar (inset variant). Collapses to an icon rail with tooltips
 * (button, rail or Ctrl/⌘+B); the choice is remembered per browser.
 */
function AppSidebar({
  active,
  counts,
}: {
  active: (to: string) => boolean;
  counts: Record<string, number | undefined>;
}) {
  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <RouterLink to="/" aria-label="Job Copilot home">
                <BrandMark />
                <span className="grid leading-tight">
                  <span className="truncate font-semibold">Job Copilot</span>
                  <span className="truncate text-xs text-muted-foreground">
                    Find · tailor · track
                  </span>
                </span>
              </RouterLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                tooltip="Add job"
                className="bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground"
              >
                <RouterLink to="/add" aria-label="Add job">
                  <Plus />
                  <span>Add job</span>
                </RouterLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarFetchNow />
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <nav aria-label="Primary">
            <SidebarMenu>
              {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
                const on = active(to);
                const n = counts[to];
                return (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton asChild isActive={on} tooltip={label}>
                      <RouterLink
                        to={to}
                        aria-label={countLabel(to, label, n)}
                        aria-current={on ? "page" : undefined}
                      >
                        <Icon />
                        <span aria-hidden>{label}</span>
                      </RouterLink>
                    </SidebarMenuButton>
                    {!!n && (
                      <SidebarMenuBadge
                        aria-hidden
                        className={cn("rounded-full px-1.5", SIDEBAR_BADGE[to])}
                      >
                        {n > 99 ? "99+" : n}
                      </SidebarMenuBadge>
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <UserMenu side="right" align="end" expanded />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

/** Desktop top bar inside the inset: sidebar toggle + where you are. */
function DesktopTopBar() {
  const { pathname } = useLocation();
  const section = NAV_ITEMS.find((n) =>
    n.to === "/" ? pathname === "/" : pathname.startsWith(n.to),
  );
  const sub = pathname.startsWith("/jobs/")
    ? "Job"
    : pathname === "/add"
      ? "Add job"
      : pathname === "/settings/search"
        ? "Search & sources"
        : pathname === "/settings/watchlist"
          ? "Watchlist"
          : null;
  return (
    <header className="hidden h-12 shrink-0 items-center gap-2 border-b px-4 md:flex">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            {sub && section ? (
              <BreadcrumbLink asChild>
                <RouterLink to={section.to}>{section.label}</RouterLink>
              </BreadcrumbLink>
            ) : (
              <BreadcrumbPage>{section?.label ?? sub ?? "Job Copilot"}</BreadcrumbPage>
            )}
          </BreadcrumbItem>
          {sub && section && (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>{sub}</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>
    </header>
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
  const [open, setOpen] = useState(readOpen);
  const onOpenChange = (o: boolean) => {
    setOpen(o);
    try {
      localStorage.setItem(COLLAPSE_KEY, o ? "0" : "1");
    } catch {
      /* private mode: just don't remember */
    }
  };

  return (
    <FetchNowProvider>
      <SidebarProvider open={open} onOpenChange={onOpenChange}>
        <AppSidebar active={active} counts={counts} />
        <SidebarInset className="min-w-0">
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
          <DesktopTopBar />
          <div className="mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] md:px-8 md:pb-12">
            <OfflineBanner />
            <ErrorBoundary resetKey={location.pathname}>
              <Outlet />
            </ErrorBoundary>
          </div>
        </SidebarInset>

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
                  on ? "font-medium text-foreground" : "text-muted-foreground"
                }`}
              >
                <NavIcon to={to} Icon={icon} n={counts[to]} active={on} />
                <span aria-hidden>{label}</span>
              </RouterLink>
            );
          })}
        </nav>
      </SidebarProvider>
    </FetchNowProvider>
  );
}
