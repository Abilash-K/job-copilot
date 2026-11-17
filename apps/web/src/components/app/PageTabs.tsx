import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { cn } from "cn";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export interface PageTab {
  value: string;
  title: ReactNode;
  /** Router link tab (Settings sections). */
  href?: string;
  content?: ReactNode;
}

/**
 * The one tab style used app-wide (Inbox views, Tracker statuses, Settings sections, Job detail):
 * shadcn Tabs with an underline indicator, horizontally scrollable on small screens.
 */
export function PageTabs({
  label,
  value,
  onValueChange,
  items,
  className,
}: {
  label: string;
  value: string;
  onValueChange?: (v: string) => void;
  items: PageTab[];
  className?: string;
}) {
  const hasContent = items.some((t) => t.content !== undefined);
  return (
    <Tabs value={value} onValueChange={onValueChange} className={cn("gap-0", className)}>
      <TabsList
        variant="line"
        aria-label={label}
        className="h-auto w-full justify-start gap-5 overflow-x-auto overflow-y-hidden border-b p-0 group-data-[orientation=horizontal]/tabs:h-auto"
      >
        {items.map((t) => (
          <TabsTrigger
            key={t.value}
            value={t.value}
            asChild={!!t.href}
            className="h-11 flex-none px-0 text-muted-foreground after:bg-primary group-data-[orientation=horizontal]/tabs:after:bottom-0 data-[state=active]:text-primary dark:data-[state=active]:text-primary"
          >
            {t.href ? <RouterLink to={t.href}>{t.title}</RouterLink> : t.title}
          </TabsTrigger>
        ))}
      </TabsList>
      {hasContent &&
        items.map((t) => (
          <TabsContent key={t.value} value={t.value} className="pt-4">
            {t.content}
          </TabsContent>
        ))}
    </Tabs>
  );
}
