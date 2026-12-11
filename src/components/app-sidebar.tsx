
"use client";

import * as React from "react";

import { NavMain } from "@/components/nav-main";
import { NavSecondary } from "@/components/nav-secondary";
import { NavUser } from "@/components/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

import {
  UtensilsCrossedIcon,
  LayoutDashboardIcon,
  ReceiptTextIcon,
  CalculatorIcon,
  BookOpenIcon,
  ArmchairIcon,
  BoxesIcon,
  UsersIcon,
  Settings2Icon,
  CircleHelpIcon,
  BrainCircuitIcon,
  CalendarDaysIcon,
  MapPinIcon,
} from "lucide-react";

const navMain = [
  { title: "Dashboard", url: "/dashboard", icon: <LayoutDashboardIcon /> },
  { title: "POS", url: "/dashboard/pos", icon: <CalculatorIcon /> },
  { title: "Orders", url: "/dashboard/orders", icon: <ReceiptTextIcon /> },
  { title: "Menu", url: "/dashboard/menu", icon: <BookOpenIcon /> },
  {
    title: "Customer Reservations",
    url: "/reserve/dinesync-dev",
    icon: <CalendarDaysIcon />,
  },
  {
    title: "Arrival Tracking",
    url: "/dashboard/arrival-prediction",
    icon: <MapPinIcon />,
  },
  {
    title: "Kitchen ML Demo",
    url: "/dashboard/kitchen-demo",
    icon: <BrainCircuitIcon />,
  },
  { title: "Tables", url: "/dashboard/tables", icon: <ArmchairIcon /> },
  { title: "Inventory", url: "/dashboard/inventory", icon: <BoxesIcon /> },
  { title: "Staff", url: "/dashboard/staff", icon: <UsersIcon /> },
];

const navSecondary = [
  { title: "Settings", url: "/dashboard/settings", icon: <Settings2Icon /> },
  { title: "Get Help", url: "#", icon: <CircleHelpIcon /> },
];

export function AppSidebar({
  user,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  user: { name: string; contact: string };
}) {
  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="data-[slot=sidebar-menu-button]:p-1.5!"
              render={<a href="/dashboard" />}
            >
              <UtensilsCrossedIcon className="size-5!" />
              <span className="text-base font-semibold">DineSync</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <NavMain items={navMain} />
        <NavSecondary items={navSecondary} className="mt-auto" />
      </SidebarContent>

      <SidebarFooter>
        <NavUser user={user} />
      </SidebarFooter>
    </Sidebar>
  );
}
