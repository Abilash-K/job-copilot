import { useState } from "react";
import { Link as RouterLink, Outlet, useLocation } from "react-router-dom";
import {
  Avatar,
  Button,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownSection,
  DropdownTrigger,
  Navbar,
  NavbarBrand,
  NavbarContent,
  NavbarItem,
  NavbarMenu,
  NavbarMenuItem,
  NavbarMenuToggle,
} from "@heroui/react";
import { ChevronsUpDown, LogOut, Moon, Settings, Sun } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { isActive, NAV_ITEMS } from "./nav";
import { useTheme } from "./theme";

function Brand() {
  return (
    <RouterLink to="/" className="flex items-center gap-2.5">
      <img src="/icon.svg" alt="" className="size-8 rounded-medium" />
      <span className="text-medium font-bold tracking-tight text-foreground">Job Copilot</span>
    </RouterLink>
  );
}

function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const dark = theme === "dark";
  return (
    <Button
      isIconOnly
      variant="light"
      radius="full"
      size="sm"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      onPress={() => setTheme(dark ? "light" : "dark")}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </Button>
  );
}

function UserMenu() {
  const { session } = useAuth();
  const { theme, setTheme } = useTheme();
  const email = session?.user.email ?? "";
  return (
    <Dropdown placement="top-start">
      <DropdownTrigger>
        <button className="flex w-full items-center gap-3 rounded-medium p-2 text-left transition-colors outline-none hover:bg-default-100 data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-focus">
          <Avatar
            size="sm"
            name={email.slice(0, 1).toUpperCase()}
            color="primary"
            className="shrink-0"
          />
          <span className="min-w-0 flex-1">
            <span className="block text-tiny text-default-500">Signed in as</span>
            <span className="block truncate text-small font-medium text-foreground">{email}</span>
          </span>
          <ChevronsUpDown size={16} className="shrink-0 text-default-400" />
        </button>
      </DropdownTrigger>
      <DropdownMenu aria-label="Account">
        <DropdownSection showDivider>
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

/** Desktop: fixed sidebar. Mobile: HeroUI Navbar with a slide-down menu. */
export function AppShell() {
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="flex min-h-dvh bg-default-50 dark:bg-background">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-divider bg-content1 px-4 py-5 md:flex">
        <div className="px-2 pb-6">
          <Brand />
        </div>
        <nav aria-label="Primary" className="flex flex-col gap-1">
          <p className="px-3 pb-1 text-tiny font-medium tracking-wide text-default-400 uppercase">
            Menu
          </p>
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
            const active = isActive(pathname, to);
            return (
              <RouterLink
                key={to}
                to={to}
                aria-current={active ? "page" : undefined}
                className={`flex h-10 items-center gap-3 rounded-medium px-3 text-small transition-colors ${
                  active
                    ? "bg-primary/10 font-medium text-primary"
                    : "text-default-600 hover:bg-default-100 hover:text-foreground"
                }`}
              >
                <Icon size={18} strokeWidth={active ? 2.25 : 1.75} />
                {label}
              </RouterLink>
            );
          })}
        </nav>
        <div className="mt-auto border-t border-divider pt-3">
          <UserMenu />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <Navbar
          isBordered
          maxWidth="full"
          isMenuOpen={menuOpen}
          onMenuOpenChange={setMenuOpen}
          className="md:hidden"
          classNames={{ wrapper: "px-4" }}
        >
          <NavbarContent justify="start">
            <NavbarMenuToggle aria-label={menuOpen ? "Close menu" : "Open menu"} />
            <NavbarBrand>
              <Brand />
            </NavbarBrand>
          </NavbarContent>
          <NavbarContent justify="end">
            <NavbarItem>
              <ThemeToggle />
            </NavbarItem>
          </NavbarContent>
          <NavbarMenu aria-label="Mobile navigation" className="gap-1 bg-background pt-4">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
              const active = isActive(pathname, to);
              return (
                <NavbarMenuItem key={to} isActive={active}>
                  <RouterLink
                    to={to}
                    onClick={() => setMenuOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex h-12 items-center gap-3 rounded-medium px-3 text-medium ${
                      active ? "bg-primary/10 font-medium text-primary" : "text-foreground"
                    }`}
                  >
                    <Icon size={20} />
                    {label}
                  </RouterLink>
                </NavbarMenuItem>
              );
            })}
            <NavbarMenuItem className="mt-4 border-t border-divider pt-4">
              <Button
                variant="flat"
                color="danger"
                fullWidth
                startContent={<LogOut size={18} />}
                onPress={() => supabase?.auth.signOut()}
              >
                Sign out
              </Button>
            </NavbarMenuItem>
          </NavbarMenu>
        </Navbar>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 md:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
